use super::{companies::Auth, http, service};
use crate::{App, refusal::Refusal};
use nonlinear_wire::{KeyModel, KeyModelFee, KeyModels, ModelPrice};
use serde_json::{Value, json};

pub(super) fn list(app: &App, id: i64, refresh: bool) -> Result<Value, Refusal> {
    let mut list = app.store.key_models(id)?;
    if refresh {
        let key = app.store.company_key(id)?;
        let load = || -> Result<_, String> {
            let service = service(app, &key)?;
            let row = service.row;
            let path = row
                .list
                .ok_or("This service doesn't list models. Type the model name.")?;
            let agent = http::agent(app.here.port);
            let native = row.auth == Auth::NativeList;
            let mut models = Vec::new();
            let mut seen = std::collections::HashSet::new();
            let mut request = path.to_owned();
            let word = service
                .key
                .as_ref()
                .and_then(|key| std::str::from_utf8(key.open()).ok());
            // Only these two catalogs have a documented cursor. A page can
            // supply the cursor, never the address to ask for the next page.
            for _ in 0..16 {
                let response = service.get(&agent, &request, false)?;
                let raw = response[if native { "models" } else { "data" }]
                    .as_array()
                    .ok_or(http::BROKEN)?;
                for model in raw {
                    let Some(name) = model[if native { "name" } else { "id" }].as_str() else {
                        continue;
                    };
                    let name = if native {
                        name.strip_prefix("models/").unwrap_or(name)
                    } else {
                        name
                    };
                    let title = if native {
                        model["displayName"].as_str()
                    } else {
                        model["name"]
                            .as_str()
                            .or_else(|| model["display_name"].as_str())
                    };
                    if name.is_empty()
                        || name.len() > 512
                        || name.contains(char::is_control)
                        || word.is_some_and(|word| {
                            name.contains(word) || title.is_some_and(|title| title.contains(word))
                        })
                        || !seen.insert(name.to_owned())
                    {
                        continue;
                    }
                    let is_from = row.strict_hosts.is_some();
                    let (price, fees, variable_price) = if is_from {
                        model_price(&model["pricing"])
                    } else {
                        (super::price(&key.row.settings, name), Vec::new(), false)
                    };
                    models.push(KeyModel {
                        name: name.into(),
                        title: title.filter(|s| s.len() <= 512).map(str::to_owned),
                        reads: model["context_length"]
                            .as_u64()
                            .or_else(|| model["inputTokenLimit"].as_u64()),
                        pictures: model["architecture"]["input_modalities"]
                            .as_array()
                            .map(|a| a.iter().any(|v| v == "image")),
                        tools: model["supported_parameters"]
                            .as_array()
                            .map(|a| a.iter().any(|v| v == "tools")),
                        price,
                        fees,
                        variable_price,
                        is_from: is_from
                            || row.prices.iter().any(|p| p.model == name && p.from > 0),
                    });
                }
                let next = match row.auth {
                    Auth::NativeList => response["nextPageToken"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .map(|s| ("pageToken", s)),
                    Auth::Versioned if response["has_more"] == true => Some((
                        "after_id",
                        response["last_id"].as_str().ok_or(http::BROKEN)?,
                    )),
                    _ => None,
                };
                let Some((field, value)) = next else {
                    return Ok(KeyModels {
                        models,
                        as_of: Some(app.store.now()),
                        problem: None,
                    });
                };
                if value.is_empty()
                    || value.len() > 2048
                    || word.is_some_and(|w| value.contains(w))
                    || !value
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"._-=~".contains(&b))
                {
                    return Err(http::BROKEN.into());
                }
                request = format!("{path}&{field}={value}");
            }
            Err(http::BROKEN.into())
        };
        match load() {
            Ok(new) => {
                app.store.cache_key_models(id, key.row.changed_at, &new)?;
                app.live.name(nonlinear_wire::Part::Chats);
                list = new;
            }
            Err(why) => list.problem = Some(why),
        }
    }
    Ok(json!(list))
}

fn quoted(value: &Value) -> Option<f64> {
    value.as_f64().or_else(|| value.as_str()?.parse().ok())
}

fn rate(pricing: &Value, field: &str) -> Option<u64> {
    quoted(&pricing[field])
        .filter(|n| *n >= 0. && *n < 9000.)
        .map(|n| {
            if n == 0. {
                0
            } else {
                ((n * 1e12).round() as u64).max(1)
            }
        })
}

fn model_price(pricing: &Value) -> (Option<ModelPrice>, Vec<KeyModelFee>, bool) {
    let fees: Vec<_> = [
        ("request", KeyModelFee::Request),
        ("image", KeyModelFee::Image),
        ("web_search", KeyModelFee::WebSearch),
        ("internal_reasoning", KeyModelFee::InternalReasoning),
    ]
    .into_iter()
    .filter_map(|(field, fee)| {
        quoted(&pricing[field])
            .is_some_and(|n| n.is_finite() && n != 0.)
            .then_some(fee)
    })
    .collect();
    let price = rate(pricing, "prompt")
        .zip(rate(pricing, "completion"))
        .filter(|rates| *rates != (0, 0) || fees.is_empty())
        .map(|(input, output)| ModelPrice { input, output });
    let variable =
        quoted(&pricing["prompt"]) == Some(-1.) || quoted(&pricing["completion"]) == Some(-1.);
    (price, fees, variable)
}

/// Always ask for the whole list. Never send a key, a model name or a date.
pub(crate) fn public_prices(
    app: &App,
) -> Result<Vec<nonlinear_core::prices::PublicRate>, &'static str> {
    let service = http::Service::public_models(app)?;
    let response = service.get(
        &http::agent(app.here.port),
        service.row.list.ok_or(http::BROKEN)?,
        true,
    )?;
    quotes(&response)
}

fn quotes(response: &Value) -> Result<Vec<nonlinear_core::prices::PublicRate>, &'static str> {
    use nonlinear_core::prices::PublicRate;
    let mut rates = Vec::new();
    let mut aliases = std::collections::BTreeMap::new();
    let models = response["data"].as_array().ok_or(http::BROKEN)?;
    if response.get("error").is_some() || models.is_empty() {
        return Err(http::BROKEN);
    }
    'model: for model in models {
        let name = model["id"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or(http::BROKEN)?;
        let short = name.split_once('/').map(|(_, short)| short);
        // A second provider makes the short name ambiguous even if its own price is unusable.
        let unique = short.filter(|short| aliases.insert(*short, None).is_none());
        if !nonlinear_core::is_a_models_name(name) {
            continue;
        }
        let pricing = &model["pricing"];
        if !pricing["overrides"].is_null() && !pricing["overrides"].is_array() {
            continue;
        }
        let (Some(base), _, _) = model_price(pricing) else {
            continue;
        };
        let mut long = Vec::new();
        if let Some(overrides) = pricing["overrides"].as_array() {
            for entry in overrides {
                let price = |field| {
                    rate(
                        if entry.get(field).is_some() {
                            entry
                        } else {
                            pricing
                        },
                        field,
                    )
                };
                let Some((min, (input, output))) = entry["min_prompt_tokens"]
                    .as_i64()
                    .filter(|n| {
                        *n > 0
                            && entry.as_object().is_some_and(|fields| {
                                fields.keys().all(|key| {
                                    matches!(
                                        key.as_str(),
                                        "min_prompt_tokens"
                                            | "prompt"
                                            | "completion"
                                            | "input_cache_read"
                                            | "input_cache_write"
                                            | "input_cache_write_1h"
                                            | "audio"
                                            | "input_audio_cache"
                                    )
                                })
                            })
                    })
                    .zip(price("prompt").zip(price("completion")))
                else {
                    // A time or unit condition could also change the shortest request.
                    continue 'model;
                };
                long.push((min, ModelPrice { input, output }, price("input_cache_read")));
            }
            long.sort_by_key(|(min, ..)| *min);
            if long.windows(2).any(|pair| pair[0].0 == pair[1].0) {
                continue;
            }
        }
        let quote = PublicRate {
            model: name.into(),
            rate: base,
            cached: rate(pricing, "input_cache_read"),
            long,
        };
        if let Some(short) = unique {
            aliases.insert(short, Some(rates.len()));
        }
        rates.push(quote);
    }
    for (model, index) in aliases {
        if let Some(n) = index {
            let p = &rates[n];
            rates.push(PublicRate {
                model: model.into(),
                rate: p.rate,
                cached: p.cached,
                long: p.long.clone(),
            });
        }
    }
    Ok(rates)
}

#[test]
fn only_complete_prompt_schedules_and_unique_short_names_have_prices() {
    use serde_json::json;
    let model = |id: &str, overrides: Value| json!({"id":id,"pricing":{"prompt":"0.000001","completion":"0.000002","overrides":overrides}});
    let prices = quotes(&json!({"data":[
        model("one/a",json!([{"min_prompt_tokens":32000,"prompt":"0.000003"}])),
        model("two/a",json!([{"utc_start":"01:00"}])),
        model("two/b",json!([{"min_prompt_tokens":32000,"min_unit_index":1}])),
        model("two/c",json!([{"min_prompt_tokens":32000,"utc_days":[1]}])),
        model("two/d",json!({}))
    ]}))
    .unwrap();
    assert_eq!(
        prices.iter().map(|p| p.model.as_str()).collect::<Vec<_>>(),
        ["one/a"]
    );
    assert_eq!(prices[0].long[0].1.input, 3_000_000);
    assert!(quotes(&json!({"data":[{}]})).is_err());
}

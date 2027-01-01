use super::{companies::Auth, http, service};
use crate::{App, refusal::Refusal};
use nonlinear_wire::{KeyModel, KeyModels, ModelPrice};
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
                    let price = if is_from {
                        rate(model, "prompt")
                            .zip(rate(model, "completion"))
                            .map(|(input, output)| ModelPrice { input, output })
                    } else {
                        super::price(&key.row.settings, name)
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

fn rate(model: &Value, field: &str) -> Option<u64> {
    model["pricing"][field]
        .as_str()?
        .parse::<f64>()
        .ok()
        .filter(|n| *n >= 0. && *n < 9000.)
        .map(|n| (n * 1e12).round() as u64)
}

/// Always ask for the whole list. Never send a key, a model name or a date.
pub(crate) fn public_prices(
    app: &App,
) -> Result<Vec<nonlinear_core::prices::PublicRate>, &'static str> {
    use nonlinear_core::prices::PublicRate;
    let service = http::Service::public_models(app)?;
    let response = service.get(
        &http::agent(app.here.port),
        service.row.list.ok_or(http::BROKEN)?,
        true,
    )?;
    let mut rates = Vec::new();
    let mut aliases = std::collections::BTreeMap::new();
    for model in response["data"].as_array().ok_or(http::BROKEN)? {
        let Some(name) = model["id"]
            .as_str()
            .filter(|s| nonlinear_core::is_a_models_name(s))
        else {
            continue;
        };
        let Some((input, output)) = rate(model, "prompt").zip(rate(model, "completion")) else {
            continue;
        };
        let quote = PublicRate {
            model: name.into(),
            rate: ModelPrice { input, output },
            cached: rate(model, "input_cache_read"),
        };
        // Session files often omit the provider. Never choose between two models of the same name.
        if let Some((_, short)) = name.split_once('/') {
            aliases
                .entry(short)
                .and_modify(|n| *n = None)
                .or_insert(Some(rates.len()));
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
            });
        }
    }
    Ok(rates)
}

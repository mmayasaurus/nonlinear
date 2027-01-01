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
                    let quoted = |field: &str| {
                        let value = &model["pricing"][field];
                        value
                            .as_f64()
                            .or_else(|| value.as_str()?.parse::<f64>().ok())
                    };
                    let rate = |field: &str| {
                        quoted(field).filter(|n| *n >= 0. && *n < 9000.).map(|n| {
                            if n == 0. {
                                0
                            } else {
                                ((n * 1e12).round() as u64).max(1)
                            }
                        })
                    };
                    let fees: Vec<_> = [
                        ("request", KeyModelFee::Request),
                        ("image", KeyModelFee::Image),
                        ("web_search", KeyModelFee::WebSearch),
                        ("internal_reasoning", KeyModelFee::InternalReasoning),
                    ]
                    .into_iter()
                    .filter_map(|(field, fee)| {
                        (is_from && quoted(field).is_some_and(|n| n.is_finite() && n != 0.))
                            .then_some(fee)
                    })
                    .collect();
                    let price = if is_from {
                        rate("prompt")
                            .zip(rate("completion"))
                            .filter(|rates| *rates != (0, 0) || fees.is_empty())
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
                        fees,
                        variable_price: is_from
                            && (quoted("prompt") == Some(-1.) || quoted("completion") == Some(-1.)),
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

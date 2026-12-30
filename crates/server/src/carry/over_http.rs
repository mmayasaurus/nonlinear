//! Any carrier that speaks `carry/1` over plain web addresses, as `docs/carrier.md` says.

use std::time::Duration;

use nonlinear_wire::as_seen;
use nonlinear_wire::carry::{
    ANSWER_MOST, About, CARRY, CARRY_HEADER, DoorKey, Down, Frame, Frames, Mark, No, PlaceId,
    PlaceNow, PutAnswer, Taken, Up, bundle, unbundle,
};
use serde::de::DeserializeOwned;
use ureq::Agent;
use ureq::http::{Method, Request};

use super::{Asking, Carrier, CarryError};

/// So much of what something else said is shown.
const SHOWN: usize = 300;

pub struct OverHttp {
    address: String,
    agent: Agent,
    patience: Option<Duration>,
}

impl OverHttp {
    /// A carrier on this Mac, such as `http://127.0.0.1:8080`. Any other address is refused:
    /// what goes over a network needs `https`, and this program has no TLS yet.
    /// `patience` is how long a call may take. `None`: no end.
    pub fn new(address: &str, patience: Option<Duration>) -> Result<OverHttp, String> {
        let port = address
            .trim_end_matches('/')
            .strip_prefix("http://127.0.0.1:");
        match port.and_then(|port| port.parse::<u16>().ok()) {
            Some(_) => OverHttp::typed(address, patience),
            None => Err("Only a carrier on this Mac works so far, such as \
                         http://127.0.0.1:8080."
                .into()),
        }
    }

    /// Any address, because a person typed it just now. For the kit, and never for the app:
    /// without `https` everybody on the way sees the door keys.
    pub fn typed(address: &str, patience: Option<Duration>) -> Result<OverHttp, String> {
        let address = address.trim_end_matches('/');
        let Some((_, name)) = address.split_once("://") else {
            return Err(
                "The address has to begin with http://. This version has no https yet.".to_owned(),
            );
        };
        if address != format!("http://{name}") {
            return Err(
                "The address has to begin with http://. This version has no https yet.".to_owned(),
            );
        }
        if name.is_empty()
            || name.contains(['/', '@', '?', '#'])
            || !name.bytes().all(|b| b.is_ascii_graphic())
        {
            return Err("After http:// comes only a name and maybe a port, such as \
                        http://127.0.0.1:8080."
                .into());
        }
        let agent = Agent::config_builder()
            // The keys are for this carrier alone. No proxy gets to see them, and they are
            // never sent on to another address.
            .proxy(None)
            .max_redirects(0)
            .http_status_as_error(false)
            .user_agent(concat!(
                "Nonlinear/",
                env!("CARGO_PKG_VERSION"),
                " (+https://github.com/mmayasaurus/nonlinear)"
            ))
            .build();
        Ok(OverHttp {
            address: address.into(),
            agent: agent.into(),
            patience,
        })
    }

    /// Sends it, and gives back what a carrier answered if that is a yes. `wait`: so many
    /// seconds more it may take.
    fn send(
        &self,
        method: Method,
        path: &str,
        key: &DoorKey,
        body: Vec<u8>,
        wait: u64,
    ) -> Result<Vec<u8>, CarryError> {
        let request = Request::builder()
            .method(method)
            .uri(format!("{}/v1/{path}", self.address))
            .header("Authorization", format!("Bearer {}", key.as_str()))
            .header("Content-Type", "application/octet-stream")
            .body(body)
            .map_err(|_| CarryError::NotThere)?;
        let patience = self.patience.map(|it| it + Duration::from_secs(wait));
        let request = self
            .agent
            .configure_request(request)
            .timeout_global(patience)
            // DELETE has a body here.
            .allow_non_standard_methods(true)
            .build();
        let mut answer = self.agent.run(request).map_err(|_| CarryError::NotThere)?;
        let status = answer.status().as_u16();
        let headers = answer.headers().clone();
        let body = answer.body_mut().with_config().limit(ANSWER_MOST);
        let body = match body.read_to_vec() {
            Ok(body) => body,
            Err(ureq::Error::BodyExceedsLimit(_)) => {
                let said = "a longer answer than any carrier gives".to_owned();
                return Err(CarryError::NotACarrier(said));
            }
            Err(_) => return Err(CarryError::NotThere),
        };
        response(status, &headers, body, false, Some(key))
    }
}

/// `key` is the one that went along, if one has gone out by then.
pub(super) fn response(
    status: u16,
    headers: &ureq::http::HeaderMap,
    body: Vec<u8>,
    upgrade: bool,
    key: Option<&DoorKey>,
) -> Result<Vec<u8>, CarryError> {
    if headers.get_all(CARRY_HEADER).iter().count() > 1 {
        return Err(strange(status, &body, key));
    }
    let speaks = headers.get(CARRY_HEADER);
    let speaks = speaks.and_then(|speaks| {
        let numbers = speaks.to_str().ok()?.split(',');
        numbers
            .map(|number| number.trim().parse::<u32>().ok())
            .collect::<Option<Vec<u32>>>()
    });
    match speaks {
        Some(speaks) if speaks.contains(&CARRY) => (),
        Some(speaks) => return Err(CarryError::OtherVersion(speaks)),
        // Whoever carries the carrier says this too, and in words of its own.
        None if status == 429 => return Err(CarryError::UsedUp { until: None }),
        None => return Err(strange(status, &body, key)),
    }
    let no = || serde_json::from_slice::<No>(&body).unwrap_or_default();
    Err(match status {
        101 if upgrade => return Ok(body),
        200 | 204 if !upgrade => return Ok(body),
        400 => CarryError::Refused(shown(no().why.unwrap_or_default().as_bytes(), key)),
        404 => CarryError::NotOurs,
        413 => match no().most {
            Some(most) => CarryError::TooBig { most },
            None => strange(status, &body, key),
        },
        429 => CarryError::UsedUp { until: no().until },
        // A fault of its own. Nobody knows whether it was done, so it is asked again.
        503 => CarryError::NotThere,
        507 => CarryError::Full,
        _ => strange(status, &body, key),
    })
}

fn strange(status: u16, body: &[u8], key: Option<&DoorKey>) -> CarryError {
    let said = format!("{status} {}", shown(body, key));
    CarryError::NotACarrier(said.trim_end().into())
}

/// The beginning of what somebody else said, as one line without anything invisible. What
/// listens there may send back our own words, and the key was among them. It goes before
/// anything is cut, or a half of it could be left.
fn shown(body: &[u8], key: Option<&DoorKey>) -> String {
    let mut text = String::from_utf8_lossy(body).into_owned();
    if let Some(key) = key {
        text = text.replace(key.as_str(), "(the key)");
    }
    let beginning: String = text.chars().take(4 * SHOWN).collect();
    let shown: String = as_seen(&beginning).chars().take(SHOWN).collect();
    // It may have sent back only a piece. Eight hex digits are 32 bits of the key.
    // Check what would be seen, since taking out invisible letters can join two pieces.
    if let Some(key) = key {
        let pieces = key.as_str().as_bytes().windows(8);
        if shown
            .as_bytes()
            .windows(8)
            .any(|part| pieces.clone().any(|piece| part.eq_ignore_ascii_case(piece)))
        {
            return "(answer hidden)".into();
        }
    }
    shown
}

fn json<T: DeserializeOwned>(body: &[u8], key: &DoorKey) -> Result<T, CarryError> {
    serde_json::from_slice(body).map_err(|_| strange(200, body, Some(key)))
}

fn unread<T: DeserializeOwned>(body: &[u8], key: &DoorKey) -> Result<(T, Vec<Frame>), CarryError> {
    unbundle(body).ok_or_else(|| strange(200, body, Some(key)))
}

impl Carrier for OverHttp {
    fn line(
        &self,
        doors: &[nonlinear_wire::carry::AtDoor],
        origin: Option<&str>,
    ) -> Result<Box<dyn super::Line>, CarryError> {
        super::line::open(&self.address, self.patience, doors, origin)
    }

    fn about(&self, key: &DoorKey) -> Result<About, CarryError> {
        let body = self.send(Method::GET, "about", key, Vec::new(), 0)?;
        let about: About = json(&body, key)?;
        if about.limits.allowance.len() > nonlinear_wire::carry::ALLOWANCES_MOST {
            return Err(strange(200, &body, Some(key)));
        }
        Ok(about)
    }

    fn place(
        &self,
        home: &DoorKey,
        place: &PlaceId,
        as_it_is: &PlaceNow,
    ) -> Result<(), CarryError> {
        let path = format!("place/{}", place.as_str());
        let as_it_is = serde_json::to_vec(as_it_is).map_err(unsent)?;
        self.send(Method::PUT, &path, home, as_it_is, 0).map(drop)
    }

    fn empty(
        &self,
        home: &DoorKey,
        place: &PlaceId,
        last: Option<&Frame>,
    ) -> Result<(), CarryError> {
        let path = format!("place/{}", place.as_str());
        let last = last.map_or_else(Vec::new, |frame| frame.0.clone());
        self.send(Method::DELETE, &path, home, last, 0).map(drop)
    }

    fn exchange(&self, home: &DoorKey, up: &Up) -> Result<Down, CarryError> {
        let up = bundle(up, &up.frames).map_err(unsent)?;
        let (down, mail) = unread(&self.send(Method::POST, "exchange", home, up, 0)?, home)?;
        Ok(Down { mail, ..down })
    }

    fn after(
        &self,
        key: &DoorKey,
        place: &PlaceId,
        from: Mark,
        how: &Asking,
    ) -> Result<Frames, CarryError> {
        let path = format!(
            "place/{}/after/{}/{}?looking={}&wait={}",
            place.as_str(),
            from.series,
            from.n,
            u8::from(how.looking),
            how.wait
        );
        let (answer, frames) = unread(
            &self.send(Method::GET, &path, key, Vec::new(), how.wait)?,
            key,
        )?;
        Ok(Frames { frames, ..answer })
    }

    fn put(&self, key: &DoorKey, place: &PlaceId, frame: &Frame) -> Result<Taken, CarryError> {
        let path = format!("place/{}", place.as_str());
        let answer = self.send(Method::POST, &path, key, frame.0.clone(), 0)?;
        json::<PutAnswer>(&answer, key).map(|answer| answer.taken)
    }
}

fn unsent(why: serde_json::Error) -> CarryError {
    CarryError::Refused(format!("Nothing was sent. Details: {why}"))
}

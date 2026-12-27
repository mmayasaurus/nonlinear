//! Which address a window may show.

use tauri::Url;

/// Where our own page is in this run. Two starts can have two ports.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ours {
    port: u16,
}

impl Ours {
    pub fn on(port: u16) -> Ours {
        Ours { port }
    }

    /// As a browser gives it in `location.origin`.
    pub fn origin(self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    /// Whether an address is one of ours. Its parts are compared, and never its text: a text
    /// can begin like ours and lead somewhere else.
    pub fn holds(self, url: &Url) -> bool {
        url.scheme() == "http"
            && url.host_str() == Some("127.0.0.1")
            && url.port_or_known_default() == Some(self.port)
            && url.username().is_empty()
            && url.password().is_none()
    }

    /// The whole address of one of our pages, such as `/issues/ABC-12`. Nothing for whatever
    /// isn't one.
    pub fn page(self, address: &str) -> Option<Url> {
        let path =
            address.starts_with('/') && !address.starts_with("//") && !address.contains('\\');
        let url = path.then(|| Url::parse(&format!("{}{address}", self.origin())).ok())??;
        self.holds(&url).then_some(url)
    }
}

#[cfg(test)]
#[path = "address_tests.rs"]
mod address_tests;

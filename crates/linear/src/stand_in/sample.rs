use serde_json::{Value, json};

use super::{Reply, Request};

impl Request {
    /// One team, one record of each shared kind and as many issues, children
    /// per issue (also teams per project), and comments as the test needs.
    pub fn sample(&self, issues: usize, children: usize, comments: usize) -> Reply {
        if self.points > 10000 {
            return Reply::json(400, json!({"errors":[{}]}));
        }
        if self.name == "Templates" {
            return Reply::json(200, json!({"data":{"templates":[{"id":"template"}]}}));
        }
        let Some(list) = self.lists.first() else {
            return Reply::Disconnect;
        };
        let name = list.name.as_str();
        let parent = self.variables["id"].as_str();
        let count = match (name, parent) {
            (_, Some(_)) => children,
            ("issues", _) => issues,
            ("comments", _) => comments,
            _ => 1,
        };
        let mut page = connection(
            name,
            parent.unwrap_or(""),
            self.variables["after"].as_str(),
            list.first,
            count,
        );
        if let Some(id) = parent {
            let root = if name == "teams" { "project" } else { "issue" };
            return Reply::json(200, json!({"data":{root:{name:page,"id":id}}}));
        }
        let Some(nodes) = page["nodes"].as_array_mut() else {
            return Reply::Disconnect;
        };
        for node in nodes {
            if name == "teams" {
                *node = json!({"id":"TST","key":"TST","name":"test"});
            }
            for nested in self.lists.iter().skip(1) {
                node[&nested.name] = connection(
                    &nested.name,
                    node["id"].as_str().unwrap_or(""),
                    None,
                    nested.first,
                    children,
                );
            }
        }
        let mut data = json!({name:page});
        if self.name == "Who" {
            data["viewer"] = json!({"id":"1","name":"test"});
        }
        Reply::json(200, json!({"data":data}))
    }
}

fn connection(name: &str, parent: &str, after: Option<&str>, first: usize, count: usize) -> Value {
    let prefix = format!("next-{parent}-{name}-");
    let start = match after {
        Some(cursor) => match cursor
            .strip_prefix(&prefix)
            .and_then(|s| usize::from_str_radix(s, 16).ok())
        {
            Some(n) if n < count => n,
            _ => return Value::Null,
        },
        None => 0,
    };
    let end = (start + first).min(count);
    let nodes: Vec<_> = (start..end)
        .map(|i| json!({"id":format!("{parent}-{name}-{i}"),"extra":{"whole":[1,null]}}))
        .collect();
    json!({"nodes":nodes,"pageInfo":{"hasNextPage":end<count,"endCursor":format!("{prefix}{end:x}")}})
}

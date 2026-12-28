//! Test records are ordinary JSON. A test can change them between requests.

use serde_json::{Value, json};
use std::io;

use super::query::Pick;
use super::{Reply, Request, Server};

pub struct Workspace {
    pub data: Value,
    pub missing_code: &'static str,
}

impl Workspace {
    /// Counts are for TST. ABC has one issue of its own and shares the project.
    pub fn with(issues: usize, comments: usize, history: usize) -> Self {
        let mut data = json!({
            "viewer":{"id":"person-1","name":"Person 1","displayName":"Person 1"},
            "organization":{"id":"org","name":"Tests","urlKey":"test"},
            "users":[{"id":"person-1","name":"Person 1","displayName":"Person 1","active":true,"isMe":true},
                     {"id":"person-2","name":"Person 2","displayName":"Person 2","active":true,"isMe":false}],
            "teams":[{"id":"TST","key":"TST","name":"Test","issueCount":issues},
                     {"id":"ABC","key":"ABC","name":"Other","issueCount":1}],
            "emojis":[{"id":"emoji","name":"wave","source":"user","url":"https://uploads.linear.app/wave"}],
            "workflowStates":[],"cycles":[],"issues":[],"comments":[],
            "projects":[{"id":"p","name":"Project","status":{"id":"s","type":"started","name":"Started"},
                "accessibleTeams":[{"id":"TST"},{"id":"ABC"}],"teams":[{"id":"TST","key":"TST"},{"id":"ABC","key":"ABC"}],"history":[],"members":[],"attachments":[],"externalLinks":[],"relations":[],"inverseRelations":[]}],
            "issueLabels":[{"id":"label","name":"Shared","team":null},{"id":"other","team":{"id":"ABC"},"name":"Other"}],
            "projectStatuses":[{"id":"s","name":"Started","type":"started"}],
            "documents":[{"id":"d","title":"Document","isWorkspaceLevel":true,"subscribers":[]}],
            "initiatives":[{"id":"initiative","name":"Initiative","links":[],"history":[]}],
            "initiativeToProjects":[{"id":"pair","initiative":{"id":"initiative"},"project":{"id":"p"}}]
        });
        for i in 0..2 {
            data["teams"][i]["organization"] = data["organization"].clone();
            let team = data["teams"][i]["id"].clone();
            data["teams"][i]["memberships"] = json!([{"id":format!("member-{i}"),"team":{"id":team},"user":{"id":"person-1"},"owner":true}]);
        }
        for name in ["projectMilestones", "projectUpdates", "customerNeeds"] {
            data[name] = json!([{"id":name,"project":{"id":"p","accessibleTeams":[{"id":"TST"},{"id":"ABC"}]}}]);
        }
        for name in [
            "templates",
            "externalUsers",
            "projectLabels",
            "initiativeLabels",
            "customers",
            "customViews",
            "initiativeUpdates",
        ] {
            data[name] = json!([{"id":name,"name":"Test"}]);
        }
        for team in ["TST", "ABC"] {
            push(
                &mut data["workflowStates"],
                json!({"id":format!("state-{team}"),"name":"Open","type":"unstarted","team":{"id":team}}),
            );
            push(
                &mut data["cycles"],
                json!({"id":team,"team":{"id":team},"number":1}),
            );
            for i in 0..if team == "TST" { issues } else { 1 } {
                let id = format!("{team}-{}", i + 1);
                let n = if team == "TST" {
                    history / issues + usize::from(i < history % issues)
                } else {
                    0
                };
                let rows: Vec<_> = (0..n).map(|j| line(&id, j)).collect();
                push(
                    &mut data["issues"],
                    json!({"id":id,"identifier":id,"number":i+1,"title":format!("Issue {}",i+1),
                    "description":"A test issue","trashed":false,"previousIdentifiers":[],"team":{"id":team},"state":{"id":format!("state-{team}")},
                    "creator":{"id":"person-1"},"project":{"id":"p"},"priority":0,"labelIds":["label"],
                    "reactionData":{"whole":[1,null]},"history":rows,"releases":[],"relations":[],"inverseRelations":[],"attachments":[],"subscribers":[]}),
                );
            }
        }
        for i in 0..comments {
            let id = format!("TST-{}", i % issues.max(1) + 1);
            push(
                &mut data["comments"],
                json!({"id":format!("comment-{i}"),"body":format!("Comment {i}"),
                "issueId":id,"issue":{"id":id,"team":{"id":"TST"}},"user":{"id":"person-2"}}),
            );
        }
        for rows in data
            .as_object_mut()
            .into_iter()
            .flat_map(|m| m.values_mut())
        {
            for row in rows.as_array_mut().into_iter().flatten() {
                row["createdAt"] = json!("2026-01-01T00:00:00Z");
                row["updatedAt"] = row["createdAt"].clone();
            }
        }
        Self {
            data,
            missing_code: "ENTITY_NOT_FOUND",
        }
    }

    pub fn serve(self) -> io::Result<Server> {
        Server::new(move |r| self.answer(r))
    }

    pub fn answer(&self, r: &Request) -> Reply {
        if r.path != "/graphql" {
            return if r.path == "/file" {
                Reply::text(200, "test file")
            } else {
                Reply::text(404, "")
            };
        }
        match project(&self.data, &r.fields, &self.data["comments"]) {
            Some(data)
                if r.fields
                    .iter()
                    .any(|f| f.args["id"].is_string() && data[&f.name].is_null()) =>
            {
                Reply::json(
                    200,
                    json!({"data":null,"errors":[{"message":"Record not found.","extensions":{"code":self.missing_code}}]}),
                )
            }
            Some(data) => Reply::json(200, json!({"data":data})),
            None => Reply::error(400, "INVALID_CURSOR"),
        }
    }
}

fn line(id: &str, j: usize) -> Value {
    json!({"id":format!("h-{id}-{j}"),"createdAt":"2026-01-01T00:00:00Z","actorId":"person-1","issue":{"id":id},"toTitle":format!("Title {j}")})
}

fn push(list: &mut Value, row: Value) {
    if let Some(rows) = list.as_array_mut() {
        rows.push(row);
    }
}

impl Request {
    pub fn sample(&self, issues: usize, children: usize, comments: usize) -> Reply {
        let mut w = Workspace::with(issues, comments, issues * children);
        if children > 0 {
            for i in 0..issues {
                let issue = &mut w.data["issues"][i];
                let id = issue["id"].clone();
                for field in [
                    "attachments",
                    "inverseRelations",
                    "relations",
                    "subscribers",
                    "releases",
                ] {
                    for j in 0..children {
                        push(
                            &mut issue[field],
                            json!({"id":format!("{field}-{i}-{j}"),"issue":{"id":id},"active":true}),
                        );
                    }
                }
            }
            if issues > 0 {
                w.data["issues"][0]["labelIds"] = json!(["other"]);
            }
            let subs = w.data["issues"][0]["subscribers"].clone();
            if subs.is_array() {
                w.data["documents"][0]["subscribers"] = subs;
            }
            let p = &mut w.data["projects"][0];
            for field in [
                "externalLinks",
                "relations",
                "inverseRelations",
                "history",
                "members",
                "attachments",
            ] {
                for j in 0..children {
                    push(&mut p[field], json!({"id":format!("{field}-{j}")}));
                }
            }
            for j in 2..children {
                push(&mut p["teams"], json!({"id":format!("team-{j}")}));
            }
            for field in ["links", "history"] {
                for j in 0..children {
                    push(
                        &mut w.data["initiatives"][0][field],
                        json!({"id":format!("{field}-{j}")}),
                    );
                }
            }
        }
        w.answer(self)
    }
}

fn matches_filter(value: &Value, filter: &Value) -> bool {
    let Some(obj) = filter.as_object() else {
        return true;
    };
    obj.iter().all(|(k, v)| match k.as_str() {
        "or" => v
            .as_array()
            .is_some_and(|xs| xs.iter().any(|x| matches_filter(value, x))),
        "some" => value
            .as_array()
            .is_some_and(|xs| xs.iter().any(|x| matches_filter(x, v))),
        "eq" => value == v,
        "in" => v.as_array().is_some_and(|xs| xs.contains(value)),
        "null" => value.is_null() == *v,
        _ => matches_filter(&value[k], v),
    })
}

fn project(row: &Value, fields: &[Pick], comments: &Value) -> Option<Value> {
    if row.is_null() || fields.is_empty() {
        return Some(row.clone());
    }
    if let Some(items) = row.as_array() {
        return Some(Value::Array(
            items
                .iter()
                .map(|x| project(x, fields, comments))
                .collect::<Option<_>>()?,
        ));
    }
    let mut out = json!({});
    for f in fields {
        let name = f.name.as_str();
        let mut value = &row[name];
        if let Some(id) = f.args["id"].as_str() {
            let plural = match name {
                "team" => "teams",
                "issue" => "issues",
                "issueLabel" => "issueLabels",
                "document" => "documents",
                "project" => "projects",
                "initiative" => "initiatives",
                _ => return None,
            };
            let Some(found) = row[plural].as_array()?.iter().find(|x| x["id"] == id) else {
                out[name] = Value::Null;
                continue;
            };
            if name == "team" {
                let mut team = found.clone();
                team["projects"] = json!(
                    row["projects"]
                        .as_array()?
                        .iter()
                        .filter(|p| p["teams"]
                            .as_array()
                            .is_some_and(|ts| ts.iter().any(|t| t["id"] == id)))
                        .collect::<Vec<_>>()
                );
                out[name] = project(&team, &f.children, comments)?;
                continue;
            }
            value = found;
        }
        if name == "projects" && value.is_null() && row["id"].is_string() {
            return None;
        }
        let on_issue;
        if name == "comments" && row["id"].is_string() {
            on_issue = Value::Array(
                comments
                    .as_array()?
                    .iter()
                    .filter(|c| c["issueId"] == row["id"])
                    .cloned()
                    .collect(),
            );
            value = &on_issue;
        }
        if let Some(first) = f.args["first"].as_u64() {
            let mut rows = value.as_array()?.iter().filter(|x| {
                (f.args["includeArchived"] == true || x["archivedAt"].is_null())
                    && (f.args["includeDisabled"] == true || x["active"] != false)
                    && matches_filter(x, &f.args["filter"])
            });
            let prefix = format!("next-{}-{name}-", row["id"].as_str().unwrap_or(""));
            if let Some(after) = f.args["after"].as_str() {
                let id = after.strip_prefix(&prefix)?;
                rows.find(|x| x["id"] == id)?;
            }
            let mut nodes = Vec::new();
            let mut cursor = None;
            for item in rows.by_ref().take(first as usize) {
                cursor = Some(format!("{prefix}{}", item["id"].as_str()?));
                nodes.push(project(item, &f.children, comments)?);
            }
            out[name] = json!({"nodes":nodes,"pageInfo":{"hasNextPage":rows.next().is_some(),"endCursor":cursor}});
        } else {
            out[name] = project(value, &f.children, comments)?;
        }
    }
    Some(out)
}

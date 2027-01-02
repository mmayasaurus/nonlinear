use serde_json::{Value, json};

pub fn details(github_id: i64, number: u32, base: &str, head: &str) -> Value {
    let page = |nodes: Vec<Value>| {
        json!({
            "totalCount": nodes.len(), "nodes": nodes, "pageInfo": {"hasNextPage": false, "endCursor": null}
        })
    };
    let at = "2026-12-27T01:09:56Z";
    let post = |id: &str, body: &str| {
        json!({
            "id": id, "body": body, "createdAt": at, "viewerDidAuthor": false,
            "author": {"login": "agent-b", "__typename": "Bot"}
        })
    };
    let thread = |id: &str, old: bool, body: &str| {
        let mut first = post(&format!("comment-{id}"), body);
        first["diffHunk"] = json!(if old {
            "@@ -2 +2 @@\n-old"
        } else {
            "@@ -0,0 +1 @@\n+new"
        });
        json!({
            "id": id, "path": "src/a.rs", "subjectType": "LINE",
            "diffSide": if old { "LEFT" } else { "RIGHT" }, "startDiffSide": null,
            "isResolved": old, "isOutdated": old, "startLine": null, "originalStartLine": null,
            "line": (!old).then_some(1), "originalLine": if old { 2 } else { 1 },
            "comments": page(vec![first])
        })
    };
    let mut review = post("review-1", "Please take another look.");
    review["state"] = json!("COMMENTED");
    json!({"data": {
        "viewer": {"login":"agent-a"},
        "rateLimit": {"cost":1,"limit":5000,"remaining":4999,"resetAt":at},
        "repository": {
            "databaseId": github_id, "isPrivate": true,
            "deployments": {"nodes": [
                {"commitOid": head, "latestStatus":{"state":"SUCCESS","environmentUrl":"https://example.com"}},
                {"commitOid": head, "latestStatus":{"state":"FAILURE","environmentUrl":"https://example.org/away"}}
            ]},
            "pullRequest": {
                "id":"pull-1", "number":number, "headRefOid":head, "baseRefOid":base,
                "changedFiles":1, "updatedAt":at, "body":"[Web Preview](https://example.org)",
                "reviews": page(vec![review]), "comments": page(vec![post("comment-1", "One more thing.")]),
                "reviewThreads": page(vec![
                    thread("thread-1", false, "Please check this line."),
                    thread("thread-2", true, "This was on the old line.")
                ]),
                "statusCheckRollup":{"contexts": page(vec![json!({
                    "id":"check-1","__typename":"CheckRun","name":"Tests","status":"COMPLETED","conclusion":"SUCCESS"
                })])}
            }
        }
    }})
}

use graphql_parser::query::{
    Definition, OperationDefinition, Selection, SelectionSet, Value as Arg, parse_query,
};
use serde_json::Value;

#[derive(Default)]
pub struct Request {
    pub path: String,
    pub query: String,
    pub name: String,
    pub variables: Value,
    pub first: usize,
    pub points: usize,
    pub lists: Vec<List>,
}

pub struct List {
    pub name: String,
    pub first: usize,
    pub archived: bool,
    pub disabled: bool,
}

/// Accept just one explicit, named query. Never choose one operation out of many.
pub fn inspect(query: &str, variables: &Value) -> Option<Request> {
    let doc = parse_query::<String>(query).ok()?;
    let [Definition::Operation(OperationDefinition::Query(op))] = doc.definitions.as_slice() else {
        return None;
    };
    let mut lists = Vec::new();
    let points = cost(&op.selection_set, variables, &mut lists)?.div_ceil(10);
    Some(Request {
        path: "/graphql".into(),
        query: query.into(),
        name: op.name.clone()?,
        variables: variables.clone(),
        first: lists.first().map_or(0, |l| l.first),
        points,
        lists,
    })
}

// In tenths of a point. The connection charges for one object per node.
// "nodes" is the wrapper, and pageInfo occurs only once per connection.
fn cost(set: &SelectionSet<'_, String>, vars: &Value, lists: &mut Vec<List>) -> Option<usize> {
    let mut total = 0;
    for item in &set.items {
        let Selection::Field(field) = item else {
            return None;
        };
        let arg = |key: &str| {
            field
                .arguments
                .iter()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v)
        };
        let nodes = field.selection_set.items.iter().find_map(|s| match s {
            Selection::Field(f) if f.name == "nodes" => Some(f),
            _ => None,
        });
        if let Some(nodes) = nodes {
            let first: usize = match arg("first")? {
                Arg::Int(n) => n.as_i64()?.try_into().ok()?,
                Arg::Variable(name) => vars[name].as_u64()?.try_into().ok()?,
                _ => return None,
            };
            if !(1..=250).contains(&first) {
                return None;
            }
            if matches!(arg("first"), Some(Arg::Variable(_)))
                && !matches!(arg("after"),Some(Arg::Variable(v)) if v=="after")
            {
                return None;
            }
            lists.push(List {
                name: field.name.clone(),
                first,
                archived: arg("includeArchived") == Some(&Arg::Boolean(true)),
                disabled: arg("includeDisabled") == Some(&Arg::Boolean(true)),
            });
            total += first * (10 + cost(&nodes.selection_set, vars, lists)?) + 12;
        } else if field.selection_set.items.is_empty() {
            total += 1;
        } else {
            total += 10 + cost(&field.selection_set, vars, lists)?;
        }
    }
    Some(total)
}

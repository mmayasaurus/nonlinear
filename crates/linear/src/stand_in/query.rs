use graphql_parser::query::{
    Definition, OperationDefinition, Selection, SelectionSet, Value as Arg, parse_query,
};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

use super::fields;

#[derive(Default, Clone)]
pub struct Request {
    pub path: String,
    pub query: String,
    pub name: String,
    pub variables: Value,
    pub first: usize,
    pub points: usize,
    pub lists: Vec<List>,
    pub headers: BTreeMap<String, String>,
    pub(super) fields: Vec<Pick>,
}

#[derive(Clone)]
pub struct List {
    pub name: String,
    pub first: usize,
    pub archived: bool,
    pub disabled: bool,
}

#[derive(Clone)]
pub(super) struct Pick {
    pub name: String,
    pub args: Value,
    pub children: Vec<Pick>,
}

/// Accept just one explicit, named query. Never choose one operation out of many.
pub fn inspect(query: &str, variables: &Value) -> Option<Request> {
    let doc = parse_query::<String>(query).ok()?;
    let [Definition::Operation(OperationDefinition::Query(op))] = doc.definitions.as_slice() else {
        return None;
    };
    if !op.directives.is_empty() {
        return None;
    }
    let mut check = Check {
        vars: variables,
        types: BTreeMap::new(),
        used: BTreeSet::new(),
        lists: Vec::new(),
    };
    for var in &op.variable_definitions {
        if var.default_value.is_some()
            || check
                .types
                .insert(var.name.clone(), var.var_type.to_string())
                .is_some()
        {
            return None;
        }
    }
    let (fields, points) = check.walk("Query", &op.selection_set)?;
    if check.used.len() != check.types.len() {
        return None;
    }
    Some(Request {
        path: "/graphql".into(),
        query: query.into(),
        name: op.name.clone()?,
        variables: variables.clone(),
        first: check.lists.first().map_or(0, |l| l.first),
        points: points.div_ceil(10),
        lists: check.lists,
        fields,
        ..Request::default()
    })
}

struct Check<'a> {
    vars: &'a Value,
    types: BTreeMap<String, String>,
    used: BTreeSet<String>,
    lists: Vec<List>,
}

impl Check<'_> {
    fn value(&mut self, ty: &str, arg: &Arg<'_, String>) -> Option<Value> {
        match arg {
            Arg::Variable(name) => {
                self.used.insert(name.clone());
                let declared = self.types.get(name)?;
                if declared != ty && declared.strip_suffix('!') != Some(ty) {
                    return None;
                }
                let v = &self.vars[name];
                let valid = match ty {
                    "Int" => v.as_u64().is_some(),
                    "ID" | "String" | "String!" => v.is_string(),
                    "[ID!]" => v
                        .as_array()
                        .is_some_and(|vs| vs.iter().all(Value::is_string)),
                    "Boolean" => v.is_boolean(),
                    _ => false,
                };
                (valid || (v.is_null() && !declared.ends_with('!'))).then(|| v.clone())
            }
            Arg::Boolean(b) if ty == "Boolean" => Some(json!(b)),
            Arg::Int(i) if ty == "Int" => Some(json!(i.as_i64()?)),
            Arg::String(s) if matches!(ty, "String" | "String!" | "ID") => Some(json!(s)),
            Arg::Object(map) if !map.is_empty() => {
                let mut obj = json!({});
                for (k, v) in map {
                    obj[k] = self.value(fields::input(ty, k)?, v)?;
                }
                Some(obj)
            }
            Arg::List(vs) => {
                let inner = ty
                    .strip_prefix('[')?
                    .strip_suffix(']')?
                    .trim_end_matches('!');
                Some(Value::Array(
                    vs.iter()
                        .map(|v| self.value(inner, v))
                        .collect::<Option<_>>()?,
                ))
            }
            _ => None,
        }
    }

    // Tenths of a point. A connection charges for its nodes and one pageInfo.
    fn walk(&mut self, parent: &str, set: &SelectionSet<'_, String>) -> Option<(Vec<Pick>, usize)> {
        let mut total = 0usize;
        let mut result = Vec::new();
        for item in &set.items {
            if let Selection::InlineFragment(fragment) = item {
                let [directive] = fragment.directives.as_slice() else {
                    return None;
                };
                let [(key, arg)] = directive.arguments.as_slice() else {
                    return None;
                };
                if fragment.type_condition.is_some() || directive.name != "include" || key != "if" {
                    return None;
                }
                let include = self.value("Boolean", arg)?.as_bool()?;
                let (fields, cost) = self.walk(parent, &fragment.selection_set)?;
                if include {
                    result.extend(fields);
                    total = total.checked_add(cost)?;
                }
                continue;
            }
            let Selection::Field(f) = item else {
                return None;
            };
            if f.alias.is_some() || !f.directives.is_empty() {
                return None;
            }
            let name = f.name.as_str();
            let ty = fields::field(parent, name)?;
            let paged = ty.starts_with('+');
            let child = ty.trim_start_matches('+');
            let by_id = parent == "Query"
                && matches!(
                    name,
                    "team" | "issue" | "issueLabel" | "project" | "document" | "initiative"
                );
            let mut args = json!({});
            for (key, val) in &f.arguments {
                if args.get(key).is_some() {
                    return None;
                }
                let arg_type = match key.as_str() {
                    "id" if by_id => "String!",
                    "first" if paged => "Int",
                    "after" if paged => "String",
                    "includeArchived" if paged || name == "issueCount" => "Boolean",
                    "includeDisabled" if paged && child == "User" => "Boolean",
                    "filter"
                        if parent == "Query"
                            && matches!(
                                name,
                                "issues"
                                    | "comments"
                                    | "documents"
                                    | "customerNeeds"
                                    | "issueLabels"
                                    | "workflowStates"
                                    | "cycles"
                                    | "projectMilestones"
                                    | "projectUpdates"
                                    | "projects"
                                    | "initiativeUpdates"
                            ) =>
                    {
                        child
                    }
                    _ => return None,
                };
                args[key] = self.value(arg_type, val)?;
            }
            if by_id && !args["id"].is_string() {
                return None;
            }
            if ty.is_empty() != f.selection_set.items.is_empty() {
                return None;
            }
            let children = if paged {
                let first = usize::try_from(args["first"].as_u64()?).ok()?;
                if !(1..=250).contains(&first) {
                    return None;
                }
                self.lists.push(List {
                    name: name.into(),
                    first,
                    archived: args["includeArchived"] == true,
                    disabled: args["includeDisabled"] == true,
                });
                let mut nodes = None;
                let mut info = false;
                for part in &f.selection_set.items {
                    let Selection::Field(p) = part else {
                        return None;
                    };
                    if !p.arguments.is_empty() || p.alias.is_some() || !p.directives.is_empty() {
                        return None;
                    }
                    match p.name.as_str() {
                        "nodes" if nodes.is_none() => nodes = Some(&p.selection_set),
                        "pageInfo" if !info => {
                            let mut keys = BTreeSet::new();
                            for item in &p.selection_set.items {
                                let Selection::Field(k) = item else {
                                    return None;
                                };
                                if !k.selection_set.items.is_empty()
                                    || !k.arguments.is_empty()
                                    || k.alias.is_some()
                                    || !k.directives.is_empty()
                                {
                                    return None;
                                }
                                keys.insert(k.name.as_str());
                            }
                            if keys != BTreeSet::from(["hasNextPage", "endCursor"]) {
                                return None;
                            }
                            info = true;
                        }
                        _ => return None,
                    }
                }
                if !info {
                    return None;
                }
                let (kids, cost) = self.walk(child, nodes?)?;
                total = total
                    .checked_add(first.checked_mul(cost.checked_add(10)?)?.checked_add(12)?)?;
                kids
            } else if ty.is_empty() {
                total += 1;
                Vec::new()
            } else {
                let (kids, cost) = self.walk(child, &f.selection_set)?;
                total += 10 + cost;
                kids
            };
            result.push(Pick {
                name: name.into(),
                args,
                children,
            });
        }
        Some((result, total))
    }
}

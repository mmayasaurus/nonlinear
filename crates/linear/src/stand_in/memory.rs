use crate::{Error, Kind, Mark, Page, Raw, RawRead};
use serde_json::Value;
use std::cell::RefCell;
use std::collections::BTreeMap;

#[derive(Default, PartialEq)]
pub struct Memory {
    pub records: RefCell<BTreeMap<(Kind, String), Value>>,
    pub marks: RefCell<BTreeMap<(Kind, String), Mark>>,
}

impl Raw for Memory {
    fn keep(&self, page: &Page) -> Result<(), Error> {
        let key = (page.kind, page.of.clone().unwrap_or_default());
        let mut marks = self.marks.borrow_mut();
        marks.insert(
            key,
            Mark {
                cursor: page.cursor.clone(),
                done: page.done,
            },
        );
        for (id, record) in &page.records {
            assert_eq!(record["id"], *id);
            self.records
                .borrow_mut()
                .insert((page.kind, id.clone()), record.clone());
        }
        Ok(())
    }

    fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error> {
        Ok(self.marks.borrow().clone())
    }
}

impl Memory {
    pub fn count(&self, kind: Kind) -> usize {
        self.records
            .borrow()
            .keys()
            .filter(|(k, _)| *k == kind)
            .count()
    }
}

impl RawRead for Memory {
    fn after(&self, kind: Kind, id: &str, limit: usize) -> Result<Vec<(String, Value)>, Error> {
        use std::ops::Bound::{Excluded, Unbounded};
        Ok(self
            .records
            .borrow()
            .range((Excluded((kind, id.to_owned())), Unbounded))
            .take_while(|((k, _), _)| *k == kind)
            .take(limit)
            .map(|((_, id), row)| (id.clone(), row.clone()))
            .collect())
    }

    fn records(&self, kind: Kind) -> Result<Vec<(String, Value)>, Error> {
        let mut rows: Vec<_> = self
            .records
            .borrow()
            .iter()
            .filter(|((k, _), _)| *k == kind)
            .map(|((_, id), v)| (id.clone(), v.clone()))
            .collect();
        rows.sort_by(|(_, a), (_, b)| {
            a["number"]
                .as_f64()
                .partial_cmp(&b["number"].as_f64())
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        Ok(rows)
    }
    fn get(&self, kind: Kind, id: &str) -> Result<Option<Value>, Error> {
        Ok(self.records.borrow().get(&(kind, id.into())).cloned())
    }
}

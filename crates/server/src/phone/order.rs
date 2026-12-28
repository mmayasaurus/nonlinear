use nonlinear_wire::carry::{Head, Mark, Way};
use nonlinear_wire::phone::{Kind, Verdict};

const TABLE: &str = include_str!("../../../wire/fixtures/order.json");

pub struct Order(pub Mark);

impl Order {
    /// Judge only after opening. Keep the last mark separately for each direction.
    /// A gap can also mean a kind that never belongs here. Only ask for a
    /// whole when a piece or step is missing.
    pub fn judge(&self, head: &Head, kind: Kind) -> Verdict {
        use std::collections::BTreeMap;
        use std::sync::LazyLock;

        #[derive(serde::Deserialize)]
        struct Table {
            rules: BTreeMap<String, [Verdict; 5]>,
        }
        static ORDER: LazyLock<Option<Table>> = LazyLock::new(|| serde_json::from_str(TABLE).ok());

        let row = match (head.way, kind) {
            (Way::ToAll, _) => "refuse",
            (Way::ToPhone, Kind::Cancelled) => "cancelled",
            (Way::ToPhone, Kind::Check) | (Way::ToMac, Kind::Place)
                if head.series == 0 && head.n == 1 && head.piece == (1, 1) =>
            {
                "next"
            }
            (Way::ToPhone, Kind::Place)
                if head.series == 0 && head.n == 2 && head.piece == (1, 1) =>
            {
                "next"
            }
            (Way::ToMac, Kind::Mail) if head.series == 0 => "next",
            (Way::ToPhone, Kind::Whole) if head.series > 0 && head.piece.0 == 1 => "first",
            (Way::ToPhone, Kind::Whole | Kind::Step | Kind::File) if head.series > 0 => "next",
            _ => "refuse",
        };
        let last = self.0;
        let column = if head.series < last.series {
            0
        } else if head.series > last.series {
            4
        } else if head.n <= last.n {
            1
        } else if head.n == last.n + 1 {
            2
        } else {
            3
        };
        ORDER
            .as_ref()
            .and_then(|t| t.rules.get(row))
            .map_or(Verdict::Gap, |r| r[column])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[test]
    #[allow(clippy::unwrap_used)]
    fn every_order_case_has_its_verdict() {
        #[derive(Deserialize)]
        struct Case(Mark, Way, Kind, Mark, (u16, u16), Verdict);
        #[derive(Deserialize)]
        struct Examples {
            cases: Vec<Case>,
        }
        let examples: Examples = serde_json::from_str(TABLE).unwrap();
        assert!(examples.cases.len() >= 57);
        for Case(last, way, kind, mark, piece, want) in examples.cases {
            let head = Head {
                v: 1,
                mailbox: "a".repeat(64),
                way,
                series: mark.series,
                n: mark.n,
                piece,
                fresh: kind == Kind::Whole,
            };
            assert_eq!(
                Order(last).judge(&head, kind),
                want,
                "{last:?} {way:?} {kind:?} {mark:?} {piece:?}"
            );
        }
    }
}

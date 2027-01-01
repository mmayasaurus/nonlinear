//! Two agents that want the same share one question.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::sync::Barrier;
use std::thread;

use super::*;

#[test]
fn a_question_goes_with_the_last_who_asked_it_also_if_both_leave_at_once() {
    let live = Live::new().unwrap();
    let ask = |canvas| CanvasAsk {
        id: Uuid::nil(),
        canvas,
        wants: CanvasWants::Check { thing: 1, after: 0 },
        look: None,
    };
    for canvas in 0..2_000 {
        let both = [0, 1].map(|_| Waits::begin(&live, ask(canvas)).ok().unwrap());
        let at_once = Barrier::new(2);
        thread::scope(|scope| {
            for one in both {
                scope.spawn(|| {
                    at_once.wait();
                    drop(one);
                });
            }
        });
        assert_eq!(live.canvas_asks.open(), [], "after {canvas} times");
    }
}

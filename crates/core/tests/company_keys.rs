use nonlinear_core::{
    company_keys::Hold,
    testing::{Bench, owner_ctx},
};
use nonlinear_wire::{
    ChatBill, ChatPlace, InboxKind, KeyCost, KeyLimit, KeyLimits, KeySettings, NewChat, TellAt,
};

#[test]
fn fifty_messages_cannot_spend_the_same_cent_and_an_unpicked_model_spends_nothing() {
    let b = Bench::quick();
    let store = &b.store;
    let settings = KeySettings {
        name: "Personal".into(),
        company: "service".into(),
        limits: KeyLimits {
            day: KeyLimit::Cents(3),
            month: KeyLimit::Cents(2),
            month_day: 31,
        },
        hosts: None,
        service: None,
        save_work: None,
        retry_seconds: Some(60),
    };
    let id = store
        .save_company_key(&owner_ctx(), None, &settings, None)
        .unwrap();
    let seen = store.company_key(id).unwrap().row.changed_at;
    store
        .company_key_state(&owner_ctx(), id, seen, false, None, Some("1234"))
        .unwrap();
    let row = store.company_key(id).unwrap().row;
    assert_eq!(row.ends_in.as_deref(), Some("1234"));
    let seen = row.changed_at;
    store
        .limit_all_keys(&owner_ctx(), KeyLimit::Cents(1), 0)
        .unwrap();
    let model = "model-a";
    let chat = store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Key { id },
                model: model.into(),
            },
        )
        .unwrap();
    let answer = || {
        let msg = store.chat_say(&owner_ctx(), chat, "Words", &[]).unwrap();
        store.chat_take(msg).unwrap().unwrap()
    };
    let ask = |said| {
        store.hold(&Hold {
            key: id,
            seen,
            said,
            model,
            likely: Some(10_000),
        })
    };
    assert!(ask(answer()).is_err());
    store.pick_key_model(&owner_ctx(), id, model).unwrap();
    let messages: Vec<_> = (0..50).map(|_| answer()).collect();
    let accepted = std::thread::scope(|scope| {
        let requests: Vec<_> = messages
            .into_iter()
            .map(|said| scope.spawn(move || ask(said)))
            .collect();
        requests
            .into_iter()
            .filter_map(|worker| worker.join().unwrap().ok())
            .collect::<Vec<_>>()
    });
    assert_eq!(accepted.len(), 1);
    let (hold, room) = accepted[0];
    assert_eq!(room.unwrap().left, 10_000);
    assert_eq!(store.company_keys().unwrap().held, 10_000);
    let bill = ChatBill {
        key_id: id,
        input: Some(10),
        output: Some(1),
        cost: KeyCost::Reported(1_000),
    };
    store.settle(hold, Some(bill)).unwrap();
    store.settle(hold, None).unwrap();
    assert_eq!(store.company_keys().unwrap().spent, 1_000);
    assert!(store.worth_a_notice(0, 10).unwrap().is_empty());
    // A cheap answer must not lower the reservation for a larger prompt.
    assert!(ask(answer()).is_err());
}

#[test]
fn only_a_settled_bill_crosses_the_key_limit_and_the_agents_own_number() {
    let b = Bench::quick();
    let store = &b.store;
    let settings = KeySettings {
        name: "Personal".into(),
        company: "service".into(),
        limits: KeyLimits {
            day: KeyLimit::Cents(10),
            month: KeyLimit::No,
            month_day: 31,
        },
        hosts: None,
        service: None,
        save_work: Some(75),
        retry_seconds: None,
    };
    let id = store
        .save_company_key(&owner_ctx(), None, &settings, None)
        .unwrap();
    let current = || store.company_key(id).unwrap().row;
    store
        .company_key_state(&owner_ctx(), id, current().changed_at, false, None, None)
        .unwrap();
    store.pick_key_model(&owner_ctx(), id, "model-a").unwrap();
    let chat = store
        .chat_new(
            &owner_ctx(),
            &NewChat {
                place: ChatPlace::Key { id },
                model: "model-a".into(),
            },
        )
        .unwrap();
    let message = store.chat_say(&owner_ctx(), chat, "Words", &[]).unwrap();
    let said = store.chat_take(message).unwrap().unwrap();
    let (hold, _) = store
        .hold(&Hold {
            key: id,
            seen: current().changed_at,
            said,
            model: "model-a",
            likely: Some(90_000),
        })
        .unwrap();
    assert!(store.worth_a_notice(0, 10).unwrap().is_empty());
    let reminds = |chat| store.key_reminder(&current(), chat).unwrap();
    assert!(!reminds(chat));
    let bill = ChatBill {
        key_id: id,
        input: Some(10),
        output: Some(1),
        cost: KeyCost::Reported(80_000),
    };
    store.settle(hold, Some(bill)).unwrap();
    assert!(reminds(chat), "looking uses nothing up");
    store.key_reminded(&current(), chat).unwrap();
    assert!(!reminds(chat));
    assert!(reminds(chat + 1), "another agent has work of its own");
    let notices = store.worth_a_notice(0, 10).unwrap();
    assert_eq!(notices.len(), 1);
    assert!(notices[0].title.as_deref().unwrap().contains("$0.02 left"));
    let (seen, now) = (current().changed_at, store.now());
    let balance = |asked, left| store.company_key_balance(id, seen, asked, left).unwrap();
    assert!(balance(now, 3_000_000));
    assert!(!balance(now - 1, 4_000_000), "an older answer came late");
    assert_eq!(current().left_there.unwrap().0, 3_000_000);

    // What only time brings comes without another paid answer, and once.
    let day = 24 * 60 * 60_000;
    let by_time = vec![
        TellAt::FullAgain,
        TellAt::MuchLeft {
            percent: 10,
            before: day,
        },
    ];
    store
        .tell_at(&owner_ctx(), Some(&format!("key/{id}")), Some(by_time))
        .unwrap();
    let mut last = notices[0].line;
    let mut comes = || {
        store.tick().unwrap();
        store.tick().unwrap();
        let mut new = store.worth_a_notice(last, 10).unwrap();
        new.retain(|one| one.kind == InboxKind::AccountLow);
        assert_eq!(new.len(), 1);
        last = new[0].line;
        new.remove(0).title.unwrap()
    };
    assert!(comes().contains("$0.02 left"));
    b.clock.advance(day);
    assert!(comes().contains("has reset. $0.10 left"));
}

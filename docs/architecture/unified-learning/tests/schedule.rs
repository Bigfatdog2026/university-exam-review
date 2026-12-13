use review_contract::{
    Mastery,
    schedule::{Action::*, Outcome::*, Record},
};

#[test]
fn assisted_redo_keeps_mistake_and_review() {
    let s = Record::default()
        .apply(Review { enabled: true }, 0)
        .unwrap()
        .apply(Graded { outcome: Incorrect }, 1)
        .unwrap()
        .apply(Graded { outcome: Assisted }, 2)
        .unwrap();
    assert!(s.state.wrong && s.state.review);
    assert!(s.apply(Mastered { enabled: true }, 3).is_err());
    let t = s
        .apply(
            Graded {
                outcome: Independent,
            },
            4,
        )
        .unwrap();
    assert!(!t.state.wrong && t.state.review);
    assert_eq!(t.mistakes, 1);
    assert_eq!(t.state.mastery, Mastery::Learning);
    assert_eq!(
        t.apply(Mastered { enabled: true }, 5)
            .unwrap()
            .state
            .mastery,
        Mastery::Mastered
    );
}
#[test]
fn early_repeats_do_not_push_back_due_date() {
    let day = 86400;
    let ok = Graded {
        outcome: Independent,
    };
    let mut s = Record::default()
        .apply(ok, 0)
        .unwrap()
        .apply(ok, 42)
        .unwrap();
    assert_eq!(s.due_at, Some(day));
    for interval in [3, 7, 14, 30, 30] {
        let now = s.due_at.unwrap();
        s = s.apply(ok, now).unwrap();
        assert_eq!(s.due_at, Some(now + interval * day));
    }
    let r = s.apply(FlagWrong, 123 * day).unwrap();
    assert_eq!(r.due_at, Some(124 * day));
    assert_eq!(r.mistakes, 0);
}

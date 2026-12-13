//! Synthetic warm in-process probe. Excludes HTTP, serialization, authentication and I/O.
use review_contract::{Catalog, KnowledgeUnit, Question, search::Filter};
use std::{hint::black_box, sync::Arc, time::Instant};
fn main() {
    let units = [
        include_str!("../fixtures/calculus.md"),
        include_str!("../fixtures/linalg.md"),
        include_str!("../fixtures/c.md"),
    ]
    .map(|s| KnowledgeUnit::parse(s).unwrap())
    .into();
    let mut questions = Vec::new();
    for i in 0..3333 {
        let row: Vec<Question> =
            serde_json::from_str(include_str!("../fixtures/questions.json")).unwrap();
        for mut q in row {
            q.id = format!("{}-{i}", q.id);
            questions.push(q);
        }
    }
    let start = Instant::now();
    let catalog = Arc::new(Catalog::build(units, questions).unwrap());
    println!(
        "3 units + 9999 synthetic questions. build {:?}",
        start.elapsed()
    );
    for raw in [
        r#"{"q":"黎曼和","entity":"question"}"#,
        r#"{"q":"指针 printf","level":"L1","tags":["数组","读程序"]}"#,
        r#"{"q":"矩阵","level":"L1"}"#,
        r#"{"q":"demo-rank-3332"}"#,
    ] {
        let f: Filter = serde_json::from_str(raw).unwrap();
        let run = || black_box(catalog.search(black_box(&f), None)).len();
        for _ in 0..50 {
            run();
        }
        let mut times = Vec::new();
        for _ in 0..500 {
            let now = Instant::now();
            run();
            times.push(now.elapsed());
        }
        times.sort_unstable();
        println!(
            "{raw}: hits={} median={:?} p95={:?}",
            run(),
            times[249],
            times[474]
        );
    }
}

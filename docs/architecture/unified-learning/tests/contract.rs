use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use review_contract::{
    search::{Progress, StudyState},
    *,
};
use serde_json::{Value, json};
use std::sync::Arc;
use tower::ServiceExt;

const MD: [&str; 3] = [
    include_str!("../fixtures/calculus.md"),
    include_str!("../fixtures/linalg.md"),
    include_str!("../fixtures/c.md"),
];
const QUESTIONS: &str = include_str!("../fixtures/questions.json");
fn data() -> (Vec<KnowledgeUnit>, Vec<Question>) {
    (
        MD.iter()
            .map(|s| KnowledgeUnit::parse(s).unwrap())
            .collect(),
        serde_json::from_str(QUESTIONS).unwrap(),
    )
}
fn app() -> axum::Router {
    let (u, q) = data();
    api::router(Arc::new(Catalog::build(u, q).unwrap()))
}
async fn call(url: &str, filter: Option<Value>, user: Option<Progress>) -> (StatusCode, Value) {
    let mut req = Request::builder()
        .method(if filter.is_some() { "POST" } else { "GET" })
        .uri(url)
        .header("content-type", "application/json")
        .body(Body::from(
            filter.map(|f| f.to_string()).unwrap_or_default(),
        ))
        .unwrap();
    if let Some(u) = user {
        req.extensions_mut().insert(Arc::new(u));
    }
    let response = app().oneshot(req).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 1 << 20).await.unwrap();
    let value = if status.is_success() {
        serde_json::from_slice(&body).unwrap()
    } else {
        Value::Null
    };
    (status, value)
}
#[test]
fn parse_strict_markdown() {
    assert!(
        KnowledgeUnit::parse(&MD[2].replace('\n', "\r\n"))
            .unwrap()
            .example
            .contains("printf")
    );
    assert!(KnowledgeUnit::parse(&MD[0].replace("\"tags\":", "\"extra\":true,\"tags\":")).is_err());
    assert!(KnowledgeUnit::parse(&MD[1].replace("<!-- block:model -->", "")).is_err());
    assert!(serde_json::from_str::<Vec<Question>>(&QUESTIONS.replace("L1", "L4")).is_err());
}
#[test]
fn reject_broken_catalog() {
    let (mut u, q) = data();
    u[0].meta.prerequisites.push("riemann-integral".into());
    assert!(Catalog::build(u, q).is_err());
    let (mut u, q) = data();
    u.push(KnowledgeUnit::parse(MD[0]).unwrap());
    assert!(Catalog::build(u, q).is_err());
    let (u, mut q) = data();
    q[0].unit = "array-offset".into();
    assert!(Catalog::build(u, q).is_err());
    let (u, mut q) = data();
    q[1].options[0] = q[1].options[1].clone();
    assert!(Catalog::build(u, q).is_err());
    let (u, mut q) = data();
    q[2].explanation.step = " ".into();
    assert!(Catalog::build(u, q).is_err());
}
#[tokio::test]
async fn public_does_not_disclose_solutions() {
    for (course, id, unit) in [
        ("calculus", "demo-limit", "riemann-integral"),
        ("linalg", "demo-rank", "part-29"),
        ("c", "demo-offset", "array-offset"),
    ] {
        let url = format!("/v1/courses/{course}");
        let (status, q) = call(&format!("{url}/questions/{id}"), None, None).await;
        assert_eq!(status, 200);
        assert!(q.get("explanation").is_none() && q.get("answer").is_none());
        let (status, u) = call(&format!("{url}/units/{unit}"), None, None).await;
        assert_eq!(status, 200);
        assert_eq!(u["questions"], json!([id]));
        assert!(u.get("reasoning").is_none() && u.get("warning").is_none());
    }
    assert_eq!(
        call("/v1/courses/c/questions/demo-limit", None, None)
            .await
            .0,
        404
    );
    let (status, r) = call("/v1/search", Some(json!({"q":"arctan"})), None).await;
    assert_eq!(status, 200);
    assert_eq!(r["items"], json!([]));
}
#[tokio::test]
async fn facets_and_user_isolation() {
    let filter = json!({"q":"指针 ｐｒｉｎｔｆ","course":"c","unit":"array-offset","entity":"question","chapter":"arrays","tags":["数组","读程序"],"level":"L1","kind":"trace","wrong":true,"review":true,"mastery":"learning"});
    let state = StudyState {
        mastery: Mastery::Learning,
        wrong: true,
        review: true,
    };
    let key = Key {
        course: Course::C,
        id: "demo-offset".into(),
        entity: Entity::Question,
    };
    let user = Progress::from([(key, state)]);
    assert_eq!(call("/v1/search", Some(filter.clone()), None).await.0, 401);
    let (status, r) = call("/v1/search", Some(filter.clone()), Some(user)).await;
    assert_eq!(status, 200);
    assert_eq!(r["items"][0]["key"]["id"], "demo-offset");
    let (_, empty) = call("/v1/search", Some(filter), Some(Progress::new())).await;
    assert_eq!(empty["items"], json!([]));
}
#[tokio::test]
async fn cross_course_and_filters() {
    let (status, r) = call("/v1/search", Some(json!({"entity":"question"})), None).await;
    assert_eq!(status, 200);
    assert_eq!(r["items"].as_array().unwrap().len(), 3);
    let (_, r) = call(
        "/v1/search",
        Some(json!({"q":"秩","level":"L2","tags":["参数讨论","指针"]})),
        None,
    )
    .await;
    assert_eq!(r["items"], json!([]));
    assert_eq!(
        call("/v1/search", Some(json!({"chapter":"arrays"})), None)
            .await
            .0,
        422
    );
    assert_eq!(
        call("/v1/search", Some(json!({"user_id":123})), None)
            .await
            .0,
        422
    );
}

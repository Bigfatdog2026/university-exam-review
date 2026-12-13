//! Read-only Axum reference. Authentication and session-controlled reveal
//! belong to the application. Never share the progress extension across users.
use crate::{
    Catalog, Course,
    search::{Filter, Progress},
};
use axum::{
    Extension, Json, Router,
    extract::{DefaultBodyLimit, Path, State},
    http::StatusCode,
    routing::{get, post},
};
use serde_json::{Value, json};
use std::sync::Arc;

pub fn router(catalog: Arc<Catalog>) -> Router {
    Router::new()
        .route("/v1/search", post(search))
        .route("/v1/courses/{course}/units/{id}", get(unit))
        .route("/v1/courses/{course}/questions/{id}", get(question))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .with_state(catalog)
}
type Response = Result<Json<Value>, StatusCode>;

async fn search(
    State(c): State<Arc<Catalog>>,
    user: Option<Extension<Arc<Progress>>>,
    Json(filter): Json<Filter>,
) -> Response {
    if !filter.valid() {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    if filter.personal() && user.is_none() {
        return Err(StatusCode::UNAUTHORIZED);
    }
    let hits = c.search(&filter, user.as_ref().map(|s| s.0.as_ref()));
    Ok(Json(json!({"items":hits})))
}
async fn unit(
    State(c): State<Arc<Catalog>>,
    Path((course, id)): Path<(Course, String)>,
) -> Response {
    let u = c
        .units
        .iter()
        .find(|u| u.meta.course == course && u.meta.id == id)
        .ok_or(StatusCode::NOT_FOUND)?;
    let questions: Vec<_> = c
        .questions
        .iter()
        .filter(|q| q.course == course && (q.unit == id || q.related.contains(&id)))
        .map(|q| &q.id)
        .collect();
    Ok(Json(
        json!({"meta":u.meta,"rule":u.rule,"model":u.model,"example":u.example,"questions":questions}),
    ))
}
async fn question(
    State(c): State<Arc<Catalog>>,
    Path((course, id)): Path<(Course, String)>,
) -> Response {
    let q = c
        .questions
        .iter()
        .find(|q| q.course == course && q.id == id)
        .ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(
        json!({"schema":q.schema,"course":q.course,"id":q.id,"unit":q.unit,"related":q.related,
        "title":q.title,"kind":q.kind,"level":q.level,"tags":q.tags,"source":q.source,"prompt":q.prompt,"options":q.options}),
    ))
}

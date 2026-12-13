#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let file = std::env::args()
        .nth(1)
        .ok_or("expected web/site/learn-data.js")?;
    let text = std::fs::read_to_string(file)?;
    let json = text
        .trim()
        .strip_prefix("globalThis.reviewData=")
        .and_then(|s| s.strip_suffix(';'))
        .ok_or("bad site bundle")?;
    #[derive(serde::Deserialize)]
    struct Site {
        catalog: review_engine::Bundle,
    }
    let catalog = serde_json::from_str::<Site>(json)?.catalog.validate()?;
    println!(
        "{} units, {} questions",
        catalog.units.len(),
        catalog.questions.len()
    );
    if std::env::args().nth(2).as_deref() == Some("--serve") {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:3817").await?;
        println!("Read-only API at http://127.0.0.1:3817/v1");
        axum::serve(listener, review_engine::api::router(catalog.into())).await?;
    }
    Ok(())
}

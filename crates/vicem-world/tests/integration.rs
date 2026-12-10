//! Endpoint tests against the fixture world, served through the real router
//! (`tower::ServiceExt::oneshot` — no socket needed).

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::Value;
use tower::ServiceExt;

use vicem_core::world::{AreaQuery, FixtureWorld, WorldSource};

// The router lives behind the binary crate; the test compiles the same
// module into the test crate and rebuilds the same state.
#[path = "../src/app.rs"]
mod app;

fn service() -> axum::Router {
    let world = FixtureWorld::build();
    app::router(app::AppState { world: Box::new(world), source: "test".into() })
}

async fn get_json(uri: &str) -> (StatusCode, Value) {
    let res = service()
        .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let v = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, v)
}

#[tokio::test]
async fn stats_reports_the_fixture() {
    let (status, v) = get_json("/v1/stats").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(v["source"], "test");
    assert_eq!(v["world"]["placements"], 5);
    assert_eq!(v["world"]["signalisedJunctions"], 1, "camelCase on the wire");
}

#[tokio::test]
async fn placements_endpoint_filters_and_echoes_the_limit() {
    // South of the main street: only the crane (the interior file's desk and
    // chair sit at y≈2, north of this window).
    let (status, v) = get_json("/v1/placements?minX=-1&minY=-32&maxX=65&maxY=-8").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(v["count"], 1, "the crane is the only placement in that window");
    assert_eq!(v["items"][0]["name"], "ig_crane");
    assert!(
        (v["items"][0]["rotationWorld"][2].as_f64().unwrap() - -0.7071).abs() < 1e-4,
        "camelCase keys: rotationWorld[2] ≈ -0.7071 (f32 through f64 JSON)"
    );
    let (_, v) = get_json("/v1/placements?minX=-1&minY=-32&maxX=65&maxY=-8&limit=1").await;
    assert_eq!(v["query"]["limit"], 1, "the effective limit is echoed");
}

#[tokio::test]
async fn junctions_expose_traffic_phases() {
    let (status, v) = get_json("/v1/roads/junctions?minX=150&minY=-20&maxX=210&maxY=20").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(v["count"], 1);
    assert_eq!(v["items"][0]["signalised"], true);
    assert_eq!(v["items"][0]["phases"][0]["duration"], 25.0);
    assert_eq!(v["items"][0]["phases"][0]["lights"][0][1], 0, "(hash, box id) pairs");
}

#[tokio::test]
async fn bad_bbox_is_a_json_400() {
    let (status, v) = get_json("/v1/placements?minX=100&minY=100&maxX=0&maxY=0").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(v["error"].as_str().unwrap().contains("invalid bbox"));
    // Non-numeric params fail query extraction; axum answers 400 itself.
    let (status, _) = get_json("/v1/placements?minX=abc").await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn index_and_health() {
    let (status, v) = get_json("/health").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(v["ok"], true);
    let (_, v) = get_json("/").await;
    assert_eq!(v["service"], "vicem-world");
    assert!(v["endpoints"].as_array().unwrap().len() >= 9);
}

/// The core-level query the endpoint test relies on, cross-checked here so
/// both layers agree (mirrors `world.rs` unit tests without sharing code).
#[tokio::test]
async fn core_fixture_agrees_with_the_endpoint_counts() {
    let world = FixtureWorld::build();
    let q = AreaQuery::new([-1.0, -32.0], [65.0, -8.0]);
    assert_eq!(world.placements(&q).len(), 1);
}

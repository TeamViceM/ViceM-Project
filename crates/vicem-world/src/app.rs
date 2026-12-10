//! The read-only map-query API: the endpoints that make
//! ViceM's server browser real instead of mocked. Wire contract: camelCase
//! JSON, same as the rest of vicem-core (see `vicem_core::world`).
//!
//! Every route takes an XY bbox (`minX`, `minY`, `maxX`, `maxY`, metres,
//! Z-up RAGE world space) and a `limit` (0 = default, clamped server-side).
//! Bad bboxes are a 400 with `{"error": …}`; valid queries never error.

use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;

use vicem_core::world::{AreaQuery, WorldSource};

/// The router's state: one loaded, immutable world.
pub struct AppState {
    pub world: Box<dyn WorldSource>,
    /// Human-readable source description for `/v1/stats` (fixture vs feed).
    pub source: String,
}

/// Bad-request / not-found error shape.
struct ApiError(String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (StatusCode::BAD_REQUEST, Json(json!({ "error": self.0 }))).into_response()
    }
}

/// XY bbox query parameters, as the endpoints take them.
#[derive(Debug, Deserialize)]
pub struct BboxParams {
    #[serde(rename = "minX")]
    min_x: f32,
    #[serde(rename = "minY")]
    min_y: f32,
    #[serde(rename = "maxX")]
    max_x: f32,
    #[serde(rename = "maxY")]
    max_y: f32,
    #[serde(default)]
    limit: usize,
}

impl BboxParams {
    fn query(&self) -> Result<AreaQuery, ApiError> {
        let q = AreaQuery { min: [self.min_x, self.min_y], max: [self.max_x, self.max_y], limit: self.limit };
        if !q.is_valid() || !q.min.iter().all(|v| v.is_finite()) || !q.max.iter().all(|v| v.is_finite()) {
            return Err(ApiError(format!(
                "invalid bbox: minX={} minY={} maxX={} maxY={} (need finite min <= max)",
                self.min_x, self.min_y, self.max_x, self.max_y
            )));
        }
        Ok(q)
    }
}

/// The whole API. GET only; no mutations exist.
pub fn router(state: AppState) -> Router {
    let state = std::sync::Arc::new(state);
    Router::new()
        .route("/", get(index))
        .route("/health", get(health))
        .route("/v1/stats", get(stats))
        .route("/v1/map-files", get(map_files))
        .route("/v1/placements", get(placements))
        .route("/v1/roads/nodes", get(road_nodes))
        .route("/v1/roads/links", get(road_links))
        .route("/v1/roads/junctions", get(road_junctions))
        .route("/v1/lights", get(lights))
        .route("/v1/interiors", get(interiors))
        .with_state(state)
}

async fn index() -> Json<serde_json::Value> {
    Json(json!({
        "service": "vicem-world",
        "endpoints": [
            "/health",
            "/v1/stats",
            "/v1/map-files?minX&minY&maxX&maxY&limit",
            "/v1/placements?minX&minY&maxX&maxY&limit",
            "/v1/roads/nodes?minX&minY&maxX&maxY&limit",
            "/v1/roads/links?minX&minY&maxX&maxY&limit",
            "/v1/roads/junctions?minX&minY&maxX&maxY&limit",
            "/v1/lights?minX&minY&maxX&maxY&limit",
            "/v1/interiors?minX&minY&maxX&maxY&limit",
        ],
        "note": "bbox is metres, Z-up RAGE world space; limit 0 = default (clamped server-side)"
    }))
}

async fn health() -> Json<serde_json::Value> {
    Json(json!({ "ok": true }))
}

async fn stats(State(state): State<std::sync::Arc<AppState>>) -> Json<serde_json::Value> {
    Json(json!({
        "source": state.source,
        "world": state.world.stats(),
    }))
}

macro_rules! area_endpoint {
    ($name:ident, $call:ident) => {
        async fn $name(
            State(state): State<std::sync::Arc<AppState>>,
            Query(params): Query<BboxParams>,
        ) -> Result<Json<serde_json::Value>, ApiError> {
            let q = params.query()?;
            let items = state.world.$call(&q);
            let count = items.len();
            Ok(Json(json!({ "query": params_query(&q), "count": count, "items": items })))
        }
    };
}

/// The effective query echoed back, so a client can see the applied limit.
fn params_query(q: &AreaQuery) -> serde_json::Value {
    json!({ "min": q.min, "max": q.max, "limit": q.limit() })
}

area_endpoint!(map_files, map_files);
area_endpoint!(placements, placements);
area_endpoint!(road_nodes, road_nodes);
area_endpoint!(road_links, road_links);
area_endpoint!(road_junctions, junctions);
area_endpoint!(lights, lights);
area_endpoint!(interiors, interiors);

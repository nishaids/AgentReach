use crate::*;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Query {
    Angular {
        height_m: Metres,
        distance_m: Metres,
    },
    Span {
        eye_m: PointM,
        p1_m: PointM,
        p2_m: PointM,
    },
    Obliquity {
        eye_m: PointM,
        center_m: PointM,
        normal: [f64; 3],
    },
    Bounds {
        height_m: [Metres; 2],
        distance_m: [Metres; 2],
    },
    Feasibility {
        interval_arcmin: Option<[Arcmin; 2]>,
        target_arcmin: Arcmin,
    },
    Michelson {
        high: Ratio,
        low: Ratio,
    },
    Metres {
        length: Length,
    },
    Pareto {
        candidates: Vec<Candidate>,
    },
    Verify {
        before: Box<Profile>,
        after: Box<Profile>,
        confirmed: bool,
        threshold: Ratio,
    },
    Profile {
        record: Box<Profile>,
    },
    Measurement {
        record: Box<Measurement>,
    },
}

fn calculate(s: &str) -> Computed<Value> {
    if s.len() > 262_144 {
        return Err(Error::InvalidRequest);
    }
    let query = serde_json::from_str::<Query>(s).map_err(|_| Error::InvalidRequest)?;
    let result = match query {
        Query::Angular {
            height_m,
            distance_m,
        } => json!(angular(height_m, distance_m)?),
        Query::Span { eye_m, p1_m, p2_m } => json!(span(eye_m, p1_m, p2_m)?),
        Query::Obliquity {
            eye_m,
            center_m,
            normal,
        } => json!(obliquity(eye_m, center_m, normal)?),
        Query::Bounds {
            height_m,
            distance_m,
        } => json!(angular_bounds(height_m, distance_m)?),
        Query::Feasibility {
            interval_arcmin,
            target_arcmin,
        } => json!(feasibility(interval_arcmin, target_arcmin)),
        Query::Michelson { high, low } => json!(michelson(high, low)?),
        Query::Metres { length } => json!(length.metres()?),
        Query::Pareto { candidates } => json!(pareto(&candidates)?),
        Query::Verify {
            before,
            after,
            confirmed,
            threshold,
        } => json!(verify(&before, &after, confirmed, threshold)),
        Query::Profile { record } => json!(record),
        Query::Measurement { record } => json!(record),
    };
    Ok(result)
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen)]
pub fn evaluate(request: &str) -> String {
    match calculate(request) {
        Ok(value) => json!({"value":value}),
        Err(error) => json!({"error":error}),
    }
    .to_string()
}

use agentreach_numerics::*;
use serde_json::{from_str, from_value, json, Value};

fn phone() -> Value {
    from_str(include_str!("../../../packages/fixtures/android.json")).unwrap()
}

#[test]
fn strict_android_exchange() {
    let v = phone();
    let profile: Profile = from_value(v.clone()).unwrap();
    assert_eq!(json!(profile), v);
    for (field, value) in [
        ("schemaVersion", json!(2)),
        ("name", json!(" ")),
        ("isDemo", json!(true)),
        ("createdAt", json!("2024-02-31T11:02:03Z")),
        ("distanceM", json!(0)),
        ("offsetM", json!(13)),
        ("unexpected", json!(1)),
    ] {
        let mut invalid = phone();
        invalid[field] = value;
        assert!(from_value::<Profile>(invalid).is_err());
    }
    let mut missing = v;
    missing.as_object_mut().unwrap().remove("capture");
    assert!(from_value::<Profile>(missing).is_err());
}

#[test]
fn unknown_is_not_zero() {
    let mut m = json!({"schemaVersion":1,"measurementId":"a","metric":"contrast","value":null,"unit":"ratio",
        "method":"ar1","evidenceType":"unknown","measurementQuality":"insufficient","sourceInputs":[],
        "uncertainty":null,"limitations":["missing"],"createdAt":"2025-12-31T01:02:03Z"});
    assert_eq!(json!(from_value::<Measurement>(m.clone()).unwrap()), m);
    let mut invalid = m.clone();
    invalid["measurementQuality"] = json!("valid");
    assert!(from_value::<Measurement>(invalid).is_err());
    m["value"] = json!(0.0);
    assert!(from_value::<Measurement>(m.clone()).is_err());
    m["evidenceType"] = json!("measured");
    m["measurementQuality"] = json!("valid_with_limitations");
    m["uncertainty"] = json!({"low":0.0,"high":0.2});
    assert_eq!(json!(from_value::<Measurement>(m.clone()).unwrap()), m);
    m["uncertainty"]["low"] = json!(0.1);
    assert!(from_value::<Measurement>(m).is_err());
}

#[test]
fn before_after_controls() {
    let a: Profile = from_value(phone()).unwrap();
    let mut change = phone();
    change["createdAt"] = json!("2026-01-01T10:10:10Z");
    change["revisionId"] = json!("second");
    let compare = |v: Value, confirmed| verify(&a, &from_value(v).unwrap(), confirmed, Ratio(0.02));
    assert_eq!(compare(change.clone(), false), Outcome::Inconclusive);
    assert_eq!(
        compare(change.clone(), true),
        Outcome::NoMeasurableImprovement
    );
    change["capture"]["contrast"] = json!(0.9);
    assert_eq!(compare(change.clone(), true), Outcome::Improved);
    change["capture"]["detail"] = json!(0.3);
    assert_eq!(compare(change.clone(), true), Outcome::Inconclusive);
    change["capture"]["contrast"] = json!(0.6);
    assert_eq!(compare(change.clone(), true), Outcome::Degraded);
    change["capture"]["device"] = json!("Other");
    assert_eq!(compare(change, true), Outcome::ConditionsNotComparable);
}

#[test]
fn json_boundary_returns_typed_failures() {
    let run = |s: &str| from_str::<Value>(&evaluate(s)).unwrap();
    assert_eq!(run("bad")["error"], "INVALID_REQUEST");
    assert_eq!(
        run(r#"{"op":"angular","height_m":0.03,"distance_m":0}"#)["error"],
        "NON_POSITIVE_DISTANCE"
    );
    assert!(
        (run(r#"{"op":"angular","height_m":0.03,"distance_m":10}"#)["value"]
            .as_f64()
            .unwrap()
            - 10.313233)
            .abs()
            < 0.000001
    );
}

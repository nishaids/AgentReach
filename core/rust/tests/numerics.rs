use agentreach_numerics::*;
use proptest::prelude::*;
use serde_json::{from_value, json, Value};

#[test]
fn all_reference_cases() {
    let fixtures: Value =
        serde_json::from_str(include_str!("../../../packages/fixtures/golden.json")).unwrap();
    let tol = fixtures["tolerance"]["arcmin_abs"].as_f64().unwrap();
    for row in fixtures["frontal_angular_height"].as_array().unwrap() {
        let h: Length = from_value(row["letter_height"].clone()).unwrap();
        let d: Length = from_value(row["viewing_distance"].clone()).unwrap();
        let angle = angular(h.metres().unwrap(), d.metres().unwrap()).unwrap();
        assert!((angle.0 - row["expected_arcmin"].as_f64().unwrap()).abs() < tol);
    }
    for row in fixtures["off_axis_vector_angle"].as_array().unwrap() {
        let read = |k: &str| from_value(row[k].clone()).unwrap();
        let angle = span(read("eye_m"), read("p1_m"), read("p2_m")).unwrap();
        assert!((angle.0 - row["expected_arcmin"].as_f64().unwrap()).abs() < tol);
    }
    for row in fixtures["invalid_inputs"].as_array().unwrap() {
        let err = if row.get("letter_height_m").is_some() {
            angular(
                Metres(row["letter_height_m"].as_f64().unwrap()),
                Metres(row["viewing_distance_m"].as_f64().unwrap()),
            )
            .unwrap_err()
        } else {
            michelson(
                Ratio(row["i_max"].as_f64().unwrap()),
                Ratio(row["i_min"].as_f64().unwrap()),
            )
            .unwrap_err()
        };
        assert_eq!(json!(err), row["expected_error"]);
    }
    for row in fixtures["michelson_contrast"].as_array().unwrap() {
        let x = michelson(
            Ratio(row["i_max"].as_f64().unwrap()),
            Ratio(row["i_min"].as_f64().unwrap()),
        )
        .unwrap();
        assert!(
            (x.0 - row["expected"].as_f64().unwrap()).abs()
                < fixtures["tolerance"]["contrast_abs"].as_f64().unwrap()
        );
    }
    for row in fixtures["interval_feasibility"].as_array().unwrap() {
        let state = feasibility(
            from_value(row["interval_arcmin"].clone()).unwrap(),
            Arcmin(row["min_threshold_arcmin"].as_f64().unwrap()),
        );
        assert_eq!(json!(state), row["expected"]);
    }
}

#[test]
fn reject_malformed_and_nonphysical_input() {
    for x in [0., -1., f64::INFINITY, f64::NAN] {
        assert!(angular(Metres(x), Metres(1.)).is_err());
        assert!(angular(Metres(1.), Metres(x)).is_err());
    }
    let origin = PointM([0.; 3]);
    assert!(span(origin, origin, PointM([0., 0., 1.])).is_err());
    assert!(obliquity(PointM([0., 0., -1.]), origin, [0., 0., 1.]).is_err());
    assert_eq!(
        obliquity(PointM([0., 0., 1.]), origin, [0., 0., 1.])
            .unwrap()
            .0,
        0.
    );
    assert!(michelson(Ratio(1.1), Ratio(0.)).is_err());
    assert!(angular_bounds([Metres(0.1), Metres(0.2)], [Metres(2.), Metres(1.)]).is_err());
    assert_eq!(
        feasibility(Some([Arcmin(13.), Arcmin(12.)]), Arcmin(10.)),
        Feasibility::Unknown
    );
}

#[test]
fn pareto_keeps_ties_and_matches_exhaustive_oracle() {
    let trials = [(0., 1.), (0., 1.), (1., 1.), (1., 3.), (1., 2.), (2., 4.)];
    for mask in 0..(1 << trials.len()) {
        let all: Vec<_> = trials
            .iter()
            .enumerate()
            .filter(|(i, _)| mask & (1 << i) != 0)
            .map(|(_, &(cost, angle))| Candidate {
                cost,
                angle: Arcmin(angle),
            })
            .collect();
        let oracle: Vec<_> = all
            .iter()
            .enumerate()
            .filter(|(_, a)| {
                !all.iter()
                    .any(|b| b.cost <= a.cost && b.angle.0 >= a.angle.0 && *b != **a)
            })
            .map(|(i, _)| i)
            .collect();
        assert_eq!(pareto(&all).unwrap(), oracle);
    }
}

proptest! {
    #[test]
    fn monotonic_and_bounded(h in 0.0001..0.5, d in 1.0..60.) {
        let a=angular(Metres(h),Metres(d)).unwrap();
        let [min,max]=angular_bounds([Metres(h/2.),Metres(2.*h)],[Metres(d/2.),Metres(2.*d)]).unwrap();
        prop_assert!(min.0<a.0&&a.0<max.0);
        prop_assert!(angular(Metres(2.*h),Metres(d)).unwrap().0>a.0);
        prop_assert!(angular(Metres(h),Metres(2.*d)).unwrap().0<a.0);
        let eye=PointM([0.,0.,d]);
        let top=PointM([0.,h/2.,0.]);
        let bottom=PointM([0.,-h/2.,0.]);
        prop_assert!((span(eye,top,bottom).unwrap().0-a.0).abs()<1e-8);
        prop_assert_eq!(span(eye,top,bottom),span(eye,bottom,top));
        let cm=Length{value:d*100.,unit:Unit::Cm}; prop_assert!((cm.metres().unwrap().0-d).abs()<1e-10);
    }
}

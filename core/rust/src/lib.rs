//! Typed spatial measurements, relative contrast and bounded decisions.
use serde::{Deserialize, Serialize};
mod contracts;
mod dispatch;
#[rustfmt::skip]
pub mod records;
pub use contracts::*;
pub use dispatch::evaluate;

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Error {
    NonPositiveHeight,
    NonPositiveDistance,
    NonFinite,
    InvalidLength,
    InvalidIntensityOrder,
    ZeroDenominator,
    InvalidInterval,
    InvalidCandidate,
    Unsupported,
    InvalidRequest,
    ZeroVector,
}

type Computed<T> = Result<T, Error>;
macro_rules! quantity {
    ($name:ident,$value:ty) => {
        #[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
        #[serde(transparent)]
        pub struct $name(pub $value);
    };
}
quantity!(Metres, f64);
quantity!(PointM, [f64; 3]);
quantity!(Ratio, f64);
quantity!(Arcmin, f64);
quantity!(Degrees, f64);

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Unit {
    Mm,
    Cm,
    M,
    In,
    Ft,
}
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Length {
    pub unit: Unit,
    pub value: f64,
}
impl Length {
    pub fn metres(self) -> Computed<Metres> {
        let value = self.value
            * match self.unit {
                Unit::Mm => 0.001,
                Unit::Cm => 0.01,
                Unit::M => 1.,
                Unit::In => 0.0254,
                Unit::Ft => 0.3048,
            };
        if !value.is_finite() || value <= 0. {
            return Err(Error::InvalidLength);
        }
        Ok(Metres(value))
    }
}

pub fn angular(height: Metres, distance: Metres) -> Computed<Arcmin> {
    if !height.0.is_finite() || !distance.0.is_finite() {
        return Err(Error::NonFinite);
    }
    if height.0 <= 0. {
        return Err(Error::NonPositiveHeight);
    }
    if distance.0 <= 0. {
        return Err(Error::NonPositiveDistance);
    }
    let minutes = (height.0 / distance.0 * 0.5).atan().to_degrees() * 120.;
    if minutes == 0. {
        return Err(Error::InvalidLength);
    }
    Ok(Arcmin(minutes))
}
fn unit([x, y, z]: [f64; 3]) -> Computed<[f64; 3]> {
    let mag = x.hypot(y).hypot(z);
    if !mag.is_finite() {
        return Err(Error::NonFinite);
    }
    if mag == 0. {
        return Err(Error::ZeroVector);
    }
    Ok([x / mag, y / mag, z / mag])
}
fn direction(a: PointM, b: PointM) -> Computed<[f64; 3]> {
    unit(std::array::from_fn(|i| b.0[i] - a.0[i]))
}
// atan2 keeps precision for near-parallel rays and handles obtuse spans.
pub fn span(eye: PointM, top: PointM, bottom: PointM) -> Computed<Arcmin> {
    let [a, b, c] = direction(eye, top)?;
    let [x, y, z] = direction(eye, bottom)?;
    let sine = (b * z - c * y).hypot(c * x - a * z).hypot(a * y - b * x);
    Ok(Arcmin(sine.atan2(a * x + b * y + c * z).to_degrees() * 60.))
}
pub fn obliquity(eye: PointM, centre: PointM, normal: [f64; 3]) -> Computed<Degrees> {
    let [a, b, c] = direction(centre, eye)?;
    let [x, y, z] = unit(normal)?;
    let cosine = a * x + b * y + c * z;
    if cosine <= 0. {
        return Err(Error::Unsupported);
    }
    Ok(Degrees(cosine.min(1.).acos().to_degrees()))
}

pub fn michelson(light: Ratio, dark: Ratio) -> Computed<Ratio> {
    if !(0.0..=1.0).contains(&light.0) || !(0.0..=light.0).contains(&dark.0) {
        return Err(Error::InvalidIntensityOrder);
    }
    let sum = light.0 + dark.0;
    if sum <= 1e-10 {
        return Err(Error::ZeroDenominator);
    }
    Ok(Ratio((light.0 - dark.0) / sum))
}

pub fn angular_bounds([h1, h2]: [Metres; 2], [d1, d2]: [Metres; 2]) -> Computed<[Arcmin; 2]> {
    if h1.0 > h2.0 || d1.0 > d2.0 {
        return Err(Error::InvalidInterval);
    }
    Ok([angular(h1, d2)?, angular(h2, d1)?])
}
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Feasibility {
    Satisfied,
    Violated,
    Unknown,
}
pub fn feasibility(interval: Option<[Arcmin; 2]>, target: Arcmin) -> Feasibility {
    let Some([Arcmin(lo), Arcmin(hi)]) = interval else {
        return Feasibility::Unknown;
    };
    if ![lo, hi, target.0].iter().all(|x| x.is_finite()) || lo > hi || lo < 0. || target.0 < 0. {
        return Feasibility::Unknown;
    }
    if lo >= target.0 {
        Feasibility::Satisfied
    } else if hi < target.0 {
        Feasibility::Violated
    } else {
        Feasibility::Unknown
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Candidate {
    pub cost: f64,
    pub angle: Arcmin,
}
/// Return source indices in original order. Equal-cost equal-angle ties survive.
pub fn pareto(candidates: &[Candidate]) -> Computed<Vec<usize>> {
    if candidates
        .iter()
        .any(|c| !c.cost.is_finite() || !c.angle.0.is_finite() || c.angle.0 < 0. || c.cost < 0.)
    {
        return Err(Error::InvalidCandidate);
    }
    let mut indices: Vec<_> = (0..candidates.len()).collect();
    indices.sort_by(|&i, &j| {
        let a = candidates[i];
        let b = candidates[j];
        (a.cost + 0.)
            .total_cmp(&(b.cost + 0.))
            .then_with(|| b.angle.0.total_cmp(&a.angle.0))
    });
    let mut best: Option<Candidate> = None;
    indices.retain(|&i| {
        let a = candidates[i];
        if let Some(b) = best {
            if a.angle.0 <= b.angle.0 {
                return a == b;
            }
        }
        best = Some(a);
        true
    });
    indices.sort_unstable();
    Ok(indices)
}

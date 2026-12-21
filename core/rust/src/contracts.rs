use crate::Ratio;
use serde::{de::Error, Deserialize, Deserializer, Serialize};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

// serde normally treats an omitted Option field as null. The wire protocol requires it.
fn nullable<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    Option::deserialize(d)
}
fn utc(s: &str) -> Option<OffsetDateTime> {
    if !s.ends_with('Z') || !s.contains('T') {
        return None;
    }
    OffsetDateTime::parse(s, &Rfc3339).ok()
}
fn text(s: &str, max: usize) -> bool {
    !s.trim().is_empty() && s.encode_utf16().count() <= max
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Capture {
    pattern: String,
    session: String,
    device: String,
    contrast: Ratio,
    detail: Ratio,
    quality: String,
    notes: String,
}
impl Capture {
    fn valid(&self) -> bool {
        self.pattern == "AR1"
            && self.quality == "valid_with_limitations"
            && text(&self.device, 100)
            && text(&self.session, 64)
            && text(&self.notes, 500)
            && (0.0..=1.0).contains(&self.contrast.0)
            && (0.0..=1.0).contains(&self.detail.0)
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireProfile {
    schema_version: u8,
    name: String,
    revision_id: String,
    created_at: String,
    is_demo: bool,
    screen_width_m: f64,
    distance_m: f64,
    offset_m: f64,
    #[serde(deserialize_with = "nullable")]
    capture: Option<Capture>,
}

#[derive(Debug, Serialize)]
#[serde(transparent)]
pub struct Profile(WireProfile);
impl<'de> Deserialize<'de> for Profile {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        WireProfile::deserialize(d)?
            .try_into()
            .map_err(D::Error::custom)
    }
}
impl TryFrom<WireProfile> for Profile {
    type Error = &'static str;
    fn try_from(p: WireProfile) -> Result<Self, Self::Error> {
        if p.schema_version != 1
            || !text(&p.name, 80)
            || !text(&p.revision_id, 80)
            || utc(&p.created_at).is_none()
            || !(1.0..=12.0).contains(&p.screen_width_m)
            || !(1.0..=60.0).contains(&p.distance_m)
            || !(-12.0..=12.0).contains(&p.offset_m)
            || p.capture.as_ref().is_some_and(|c| p.is_demo || !c.valid())
        {
            return Err("invalid v1 profile");
        }
        Ok(Self(p))
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum EvidenceType {
    Measured,
    Calculated,
    UserProvided,
    ModelEstimated,
    Simulated,
    Unknown,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Quality {
    Valid,
    ValidWithLimitations,
    Insufficient,
    RecaptureRequired,
    Unsupported,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum MetricUnit {
    Arcmin,
    M,
    Mm,
    Deg,
    Ratio,
    Px,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Interval {
    low: f64,
    high: f64,
}
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WireMeasurement {
    schema_version: u8,
    measurement_id: String,
    metric: String,
    #[serde(deserialize_with = "nullable")]
    value: Option<f64>,
    unit: MetricUnit,
    method: String,
    evidence_type: EvidenceType,
    measurement_quality: Quality,
    source_inputs: Vec<String>,
    #[serde(deserialize_with = "nullable")]
    uncertainty: Option<Interval>,
    limitations: Vec<String>,
    created_at: String,
}

#[derive(Debug, Serialize)]
#[serde(transparent)]
pub struct Measurement(WireMeasurement);
impl<'de> Deserialize<'de> for Measurement {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let m = WireMeasurement::deserialize(d)?;
        if m.schema_version != 1
            || m.measurement_id.trim().is_empty()
            || m.metric.trim().is_empty()
            || m.method.trim().is_empty()
            || utc(&m.created_at).is_none()
        {
            return Err(D::Error::custom("invalid measurement metadata"));
        }
        let valid = match (m.value, m.evidence_type) {
            (None, EvidenceType::Unknown) => {
                m.uncertainty.is_none()
                    && !matches!(
                        m.measurement_quality,
                        Quality::Valid | Quality::ValidWithLimitations
                    )
            }
            (Some(val), kind) if kind != EvidenceType::Unknown => {
                val.is_finite()
                    && m.uncertainty.as_ref().is_none_or(|u| {
                        u.low.is_finite() && u.high.is_finite() && u.low <= val && val <= u.high
                    })
            }
            _ => false,
        };
        if !valid {
            return Err(D::Error::custom("inconsistent evidence"));
        }
        Ok(Self(m))
    }
}
impl Measurement {
    pub fn evidence(&self) -> EvidenceType {
        self.0.evidence_type
    }
    pub fn value(&self) -> Option<f64> {
        self.0.value
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Outcome {
    Improved,
    Degraded,
    NoMeasurableImprovement,
    ConditionsNotComparable,
    Inconclusive,
}
/// Relative camera changes only. No recognition inference.
pub fn verify(before: &Profile, after: &Profile, confirmed: bool, threshold: Ratio) -> Outcome {
    let (a, b) = (&before.0, &after.0);
    let (Some(first), Some(last)) = (&a.capture, &b.capture) else {
        return Outcome::Inconclusive;
    };
    if !confirmed || a.revision_id == b.revision_id || !threshold.0.is_finite() || threshold.0 <= 0.
    {
        return Outcome::Inconclusive;
    }
    if a.name != b.name
        || first.session != last.session
        || first.device != last.device
        || a.screen_width_m != b.screen_width_m
        || a.distance_m != b.distance_m
        || a.offset_m != b.offset_m
        || utc(&a.created_at) >= utc(&b.created_at)
    {
        return Outcome::ConditionsNotComparable;
    }
    let changes = [
        last.contrast.0 - first.contrast.0,
        last.detail.0 - first.detail.0,
    ];
    match (
        changes.iter().any(|x| *x > threshold.0),
        changes.iter().any(|x| *x < -threshold.0),
    ) {
        (true, true) => Outcome::Inconclusive,
        (true, false) => Outcome::Improved,
        (false, true) => Outcome::Degraded,
        (false, false) => Outcome::NoMeasurableImprovement,
    }
}

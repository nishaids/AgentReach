from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator


def utc(value: str) -> str:
    if not value.endswith("Z") or "T" not in value:
        raise ValueError("UTC required")
    datetime.fromisoformat(value[:-1] + "+00:00")
    return value


Timestamp = Annotated[
    str,
    Field(pattern=r"^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$"),
    AfterValidator(utc),
]
Text = Annotated[str, Field(min_length=1, max_length=256)]
Label = Annotated[str, Field(min_length=1, max_length=80, pattern=r"\S")]
Ratio = Annotated[float, Field(ge=0, le=1)]


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class Capture(Strict):
    pattern: Literal["AR1"]
    session: str = Field(min_length=1, max_length=64)
    device: str = Field(min_length=1, max_length=100)
    contrast: Ratio
    detail: Ratio
    quality: Literal["valid_with_limitations"]
    notes: str = Field(min_length=1, max_length=500)


class Profile(Strict):
    schemaVersion: Literal[1]
    name: Label
    revisionId: Label
    createdAt: Timestamp
    isDemo: bool
    screenWidthM: float = Field(ge=1, le=12)
    distanceM: float = Field(ge=1, le=60)
    offsetM: float = Field(ge=-12, le=12)
    capture: Capture | None

    @model_validator(mode="after")
    def provenance(self) -> "Profile":
        if self.isDemo and self.capture:
            raise ValueError("Demo has no observed capture")
        return self


class Interval(Strict):
    low: float
    high: float


class Measurement(Strict):
    schemaVersion: Literal[1]
    measurementId: Text
    metric: Text
    method: Text
    unit: Literal["arcmin", "m", "mm", "deg", "ratio", "px"]
    value: float | None
    evidenceType: Literal[
        "measured",
        "calculated",
        "user_provided",
        "model_estimated",
        "simulated",
        "unknown",
    ]
    measurementQuality: Literal[
        "valid",
        "valid_with_limitations",
        "insufficient",
        "recapture_required",
        "unsupported",
    ]
    sourceInputs: list[Text]
    limitations: list[Text]
    uncertainty: Interval | None
    createdAt: Timestamp

    @model_validator(mode="after")
    def validate_metric(self) -> "Measurement":
        if self.value is None:
            if (
                self.evidenceType != "unknown"
                or self.uncertainty
                or self.measurementQuality.startswith("valid")
            ):
                raise ValueError("Missing measure")
        elif self.evidenceType == "unknown" or (
            self.uncertainty
            and not self.uncertainty.low <= self.value <= self.uncertainty.high
        ):
            raise ValueError("Invalid measurement")
        return self

"""Validate API access tokens using administrator-pinned public signing keys."""

import hashlib
import json
from typing import Any
from urllib.parse import urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from fastapi import HTTPException
from pydantic import Field, field_validator

from .contracts import Strict


class Issuer(Strict):
    issuer: str
    audience: str = Field(min_length=1)
    keys: list[dict[str, Any]] = Field(min_length=1, max_length=16)

    @field_validator("issuer")
    @classmethod
    def require_https(cls, value: str) -> str:
        url = urlsplit(value)
        if (
            url.scheme != "https"
            or not url.hostname
            or url.query
            or url.fragment
            or url.username
        ):
            raise ValueError("Expected an HTTPS issuer URL")
        return value


class AccessTokens:
    def __init__(self, cfg: Issuer):
        self.cfg = cfg
        self.keys: dict[str, RSAPublicKey] = {}
        for jwk in cfg.keys:
            kid = jwk.get("kid")
            if (
                not isinstance(kid, str)
                or not kid
                or kid in self.keys
                or jwk.get("kty") != "RSA"
                or jwk.get("use", "sig") != "sig"
                or jwk.get("alg", "RS256") != "RS256"
                or jwk.get("key_ops", ["verify"]) != ["verify"]
                or not {"n", "e"}.issubset(jwk)
                or set(jwk).intersection({"d", "p", "q", "dp", "dq", "qi", "oth"})
            ):
                raise ValueError("Expected unique, public RS256 verification keys")
            key = jwt.PyJWK.from_dict(jwk, algorithm="RS256").key
            if not isinstance(key, RSAPublicKey) or key.key_size < 2048:
                raise ValueError("Expected an RSA public key of at least 2048 bits")
            self.keys[kid] = key

    def owner(self, token: str, required: list[str]) -> str:
        try:
            header = jwt.get_unverified_header(token)
            kid = header.get("kid")
            if (
                not isinstance(kid, str)
                or kid not in self.keys
                or header.get("typ") != "at+jwt"
            ):
                raise HTTPException(401)
            claims = jwt.decode(
                token,
                self.keys[kid],
                algorithms=["RS256"],
                issuer=self.cfg.issuer,
                audience=self.cfg.audience,
                options={"require": ["exp", "iat", "sub", "scope", "iss", "aud"]},
            )
            subject, scope = claims["sub"], claims["scope"]
            if (
                not isinstance(subject, str)
                or not 1 <= len(subject) <= 256
                or not isinstance(scope, str)
                or type(claims["exp"]) is not int
                or type(claims["iat"]) is not int
                or not 0 < claims["exp"] - claims["iat"] <= 3600
            ):
                raise HTTPException(401)
        except (jwt.PyJWTError, TypeError, ValueError, OverflowError, RecursionError):
            raise HTTPException(401) from None
        if not set(required).issubset(scope.split()):
            raise HTTPException(403)
        namespace = json.dumps([self.cfg.issuer, subject]).encode()
        return "oidc:" + hashlib.sha256(namespace).hexdigest()

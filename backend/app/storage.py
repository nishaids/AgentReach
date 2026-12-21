"""Optional offline JSON archive adapter. Database profiles are never mirrored automatically."""

import asyncio
import os
import re
import tempfile
from pathlib import Path

from .contracts import Profile


class ProfileFiles:
    def __init__(self, root: Path):
        self.root = root.resolve()

    def path(self, key: str) -> Path:
        if not re.fullmatch("[a-zA-Z0-9_-]{1,64}", key):
            raise ValueError("Invalid identifier")
        return self.root / ("profile-" + key + ".json")

    async def write(self, key: str, profile: Profile) -> None:
        dest = self.path(key)

        def commit() -> None:
            self.root.mkdir(mode=0o700, exist_ok=True, parents=True)
            with tempfile.NamedTemporaryFile(dir=self.root, delete=False) as file:
                try:
                    file.write(profile.model_dump_json().encode())
                    file.close()
                    os.replace(file.name, dest)
                finally:
                    file.close()
                    Path(file.name).unlink(missing_ok=True)

        await asyncio.to_thread(commit)

    async def read(self, key: str) -> Profile:
        path = self.path(key)

        def load() -> Profile:
            if path.is_symlink():
                raise ValueError("Invalid path")
            with path.open("rb") as f:
                data = f.read(32769)
                if len(data) > 32768:
                    raise ValueError("File too large")
                return Profile.model_validate_json(data)

        return await asyncio.to_thread(load)

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self.path(key).unlink, missing_ok=True)

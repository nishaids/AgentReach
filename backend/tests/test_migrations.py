from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect


def test_migration(tmp_path, monkeypatch):
    url = "sqlite:///" + (tmp_path / "schema.db").as_posix()
    monkeypatch.setenv("AR_DATABASE_URL", url.replace("sqlite:", "sqlite+aiosqlite:"))
    cfg = Config("alembic.ini")
    command.upgrade(cfg, "v1")
    engine = create_engine(url)
    assert set(inspect(engine).get_table_names()) == {
        "alembic_version",
        "profiles",
        "operations",
        "shares",
    }
    command.upgrade(cfg, "head")
    assert "owner_quotas" in inspect(engine).get_table_names()
    assert {i["name"] for i in inspect(engine).get_indexes("shares")} == {
        "ix_share_owner_key",
        "ix_share_expiry",
    }
    command.check(cfg)
    command.downgrade(cfg, "v1")
    assert "owner_quotas" not in inspect(engine).get_table_names()
    assert inspect(engine).get_indexes("shares") == []
    command.downgrade(cfg, "base")
    assert inspect(engine).get_table_names() == ["alembic_version"]
    engine.dispose()

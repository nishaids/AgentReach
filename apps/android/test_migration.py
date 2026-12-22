"""Exercise the actual generated Room migration SQL using host SQLite."""
import json
from pathlib import Path
import re
import sqlite3
import unittest

APP = Path(__file__).resolve().parent / "app"
SCHEMAS = APP / "schemas/dev.agentreach.Store"


class MigrationTest(unittest.TestCase):
    def test_retention_and_delete_cascade(self):
        before = json.loads((SCHEMAS / "1.json").read_text(encoding="utf-8"))
        create = before["database"]["entities"][0]["createSql"]
        migration = (
            APP / "build/generated/source/kapt/debug/dev/agentreach/Store_AutoMigration_1_2_Impl.java"
        ).read_text(encoding="utf-8")
        statements = re.findall(r'SQLite.execSQL\(connection, "(.*?)"\);', migration)
        self.assertTrue(statements)
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("pragma foreign_keys=on")
        db.execute(create.replace("${TABLE_NAME}", "Entry"))
        db.execute("insert into Entry values ('v1', '2026-01-01T00:00:00Z','{}')")
        for statement in statements:
            db.execute(statement)
        self.assertEqual(db.execute("select json from Entry").fetchall(), [("{}",)])
        insert = "insert into PendingSync values ('x','room',?,null,0)"
        db.execute(insert, ("v1",))
        migration_v3 = (
            APP / "build/generated/source/kapt/debug/dev/agentreach/Store_AutoMigration_2_3_Impl.java"
        ).read_text(encoding="utf-8")
        changes = re.findall(r'SQLite.execSQL\(connection, "(.*?)"\);', migration_v3)
        self.assertTrue(changes)
        for change in changes:
            db.execute(change)
        self.assertEqual(db.execute("select json, burstJson from Entry").fetchall(), [("{}", None)])
        self.assertEqual(db.execute("select revisionId from PendingSync").fetchall(), [("v1",)])
        db.execute("insert into Entry values ('v3', '2026-01-01T08:00:00Z','{}','{}')")
        self.assertEqual(db.execute("select burstJson from Entry where revisionId='v3'").fetchone(), ("{}",))
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(insert, ("v1",))
        db.execute("delete from Entry")
        self.assertFalse(db.execute("select * from PendingSync").fetchall())
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(insert, ("v1",))


if __name__ == "__main__":
    unittest.main()

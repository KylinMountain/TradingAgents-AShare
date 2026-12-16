import json
import sqlite3
from contextlib import closing
from unittest.mock import patch
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from tradingagents.dsh_research.__main__ import dispatch, load_evidence


class ResearchJournalTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "journal.db"
        self.fixture = Path(temp.name) / "evidence.json"
        self.fixture.write_text(json.dumps({
            "symbol": "SYNTH", "trade_date": "2026-01-05", "horizon": "short",
            "observations": [{"id": "obs1", "text": "Synthetic and fixed"}],
        }))
        self.evidence = load_evidence(self.fixture)
        self.digest = self.status()["evidence_sha256"]

    def status(self):
        return dispatch(self.db, self.evidence, {"op": "status", "run_id": "test"})

    def record(self, team, role, **result):
        return dispatch(self.db, self.evidence, {
            "op": "record_role", "run_id": "test", "evidence_sha256": self.digest,
            "team_id": team, "role": role,
            "result": {"text": role, "evidence_ids": ["obs1"], **result},
        })

    def test_parallel_teams_and_finalization(self):
        self.record("challenge", "counter_analyst")
        self.record("challenge", "risk_reviewer")
        self.record("interpretation", "evidence_analyst")
        view = self.record("interpretation", "evidence_editor")
        self.assertIsNone(view["report"])
        with self.assertRaisesRegex(ValueError, "invalid role result"):
            self.record("management", "supervisor")
        self.assertIsNone(self.status()["report"])
        result = self.record("management", "supervisor", conflict="disagreement", resolution="narrow scope")
        report = result["report"]
        self.assertEqual("completed", report["status"])
        self.assertIsNone(report["final_trade_decision"])
        self.assertEqual("disagreement", report["result_data"]["conflict"])
        self.assertEqual(result, self.record("management", "supervisor", conflict="disagreement", resolution="narrow scope"))
        self.assertEqual(result, self.status())

    def test_reject_wrong_digest_order_team_and_ids_without_advancing(self):
        with self.assertRaisesRegex(ValueError, "prior stages"):
            self.record("challenge", "risk_reviewer")
        with self.assertRaisesRegex(ValueError, "team/role"):
            self.record("interpretation", "counter_analyst")
        with self.assertRaisesRegex(ValueError, "evidence references"):
            self.record("challenge", "counter_analyst", evidence_ids=["missing"])
        with self.assertRaisesRegex(ValueError, "different evidence"):
            dispatch(self.db, {**self.evidence, "horizon": "medium"}, {"op": "status", "run_id": "test"})
        before = self.status()
        self.digest = "wrong"
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            self.record("challenge", "counter_analyst")
        self.assertEqual(before, self.status())
        self.assertIsNone(before["report"])

    def test_conflicting_replay_rejected(self):
        original = self.record("interpretation", "evidence_analyst")
        with self.assertRaisesRegex(ValueError, "conflicting stage replay"):
            self.record("interpretation", "evidence_analyst", text="rewritten")
        self.assertEqual(original, self.status())

    def test_cli_demo_is_stable_across_processes(self):
        args = [sys.executable, "-m", "tradingagents.dsh_research", "--db", str(self.db), "--evidence", str(self.fixture)]
        demo = subprocess.check_output([*args, "--demo", "test"])
        self.assertEqual(demo, subprocess.check_output([*args, "--demo", "test"]))
        self.assertEqual(demo, subprocess.check_output(args, input=b'{"op":"status","run_id":"test"}'))
        data = json.loads(demo)
        self.assertEqual("synthetic_only", data["mode"])
        self.assertEqual("fixture_demo", data["origin"])
        self.assertEqual(5, len(data["stages"]))
        with self.assertRaisesRegex(ValueError, "cannot mix"):
            self.record("interpretation", "evidence_analyst")

    def test_oversize_text_or_response_cannot_be_persisted(self):
        before = self.status()
        with self.assertRaisesRegex(ValueError, "4096 UTF-8 bytes"):
            self.record("interpretation", "evidence_analyst", text="证" * 1366)
        with patch("tradingagents.dsh_research.__main__.MAX_RESPONSE", 100):
            with self.assertRaisesRegex(ValueError, "transport byte limit"):
                self.record("interpretation", "evidence_analyst")
        self.assertEqual(before, self.status())
        record = self.record("interpretation", "evidence_analyst", text="证" * 1365 + ".")
        self.assertIn("evidence_analyst", record["stages"])

    def test_oversize_supervisor_note_keeps_report_unpublished(self):
        for team, role in (
            ("interpretation", "evidence_analyst"),
            ("interpretation", "evidence_editor"),
            ("challenge", "counter_analyst"),
            ("challenge", "risk_reviewer"),
        ):
            self.record(team, role)
        with self.assertRaisesRegex(ValueError, "2048 UTF-8 bytes"):
            self.record("management", "supervisor", conflict="A" * 2049, resolution="B")
        self.assertIsNone(self.status()["report"])

    def test_json_escaping_and_duplicated_projection_are_bounded(self):
        refs = [f"obs{i}" for i in range(16)]
        self.evidence["observations"] = [{"id": ref, "text": "synthetic"} for ref in refs]
        self.digest = dispatch(self.db, self.evidence, {
            "op": "status", "run_id": "escape-test",
        })["evidence_sha256"]

        def put(team, role, **notes):
            return dispatch(self.db, self.evidence, {
                "op": "record_role", "run_id": "escape-test",
                "team_id": team, "role": role, "evidence_sha256": self.digest,
                "result": {"text": "\x01" * 4096, "evidence_ids": refs, **notes},
            })

        put("interpretation", "evidence_analyst")
        put("interpretation", "evidence_editor")
        put("challenge", "counter_analyst")
        put("challenge", "risk_reviewer")
        with self.assertRaisesRegex(ValueError, "transport byte limit"):
            put("management", "supervisor", conflict="\x02" * 2048, resolution="\x03" * 2048)
        state = dispatch(self.db, self.evidence, {"op": "status", "run_id": "escape-test"})
        self.assertEqual(4, len(state["stages"]))
        self.assertIsNone(state["report"])

    def test_refuses_unrelated_db_and_symlink_before_mutation(self):
        foreign_db = self.db.with_name("foreign.sqlite")
        with closing(sqlite3.connect(foreign_db)) as db, db:
            db.execute("CREATE TABLE legacy_reports (id TEXT)")
            db.execute("INSERT INTO legacy_reports VALUES ('unchanged')")
        before = foreign_db.read_bytes()
        link = self.db.with_name("link.sqlite")
        link.symlink_to(foreign_db)
        req = {"op": "status", "run_id": "foreign"}
        with self.assertRaisesRegex(ValueError, "not a research journal"):
            dispatch(foreign_db, self.evidence, req)
        with self.assertRaisesRegex(ValueError, "symbolic link"):
            dispatch(link, self.evidence, req)
        self.assertEqual(before, foreign_db.read_bytes())
        with closing(sqlite3.connect(foreign_db)) as db:
            self.assertEqual([("legacy_reports",)], db.execute("SELECT name FROM sqlite_schema").fetchall())

    def test_reject_non_synthetic_symbol(self):
        self.fixture.write_text(json.dumps({**self.evidence, "symbol": "000001"}))
        with self.assertRaisesRegex(ValueError, "invalid synthetic evidence"):
            load_evidence(self.fixture)


if __name__ == "__main__":
    unittest.main()

import argparse
import hashlib
import json
import re
import sqlite3
import sys
from contextlib import closing
from datetime import date
from pathlib import Path

ROLES = (
    ("interpretation", "evidence_analyst"),
    ("interpretation", "evidence_editor"),
    ("challenge", "counter_analyst"),
    ("challenge", "risk_reviewer"),
    ("management", "supervisor"),
)
MODE = "synthetic_only"
MAX_INPUT = 64_000
MAX_RESPONSE = 255_999  # newline included; Node caps stdout at 256,000
MAX_ROLE_TEXT = 4096
MAX_SYNTHESIS_NOTE = 2048
MAX_ROLE_REFERENCES = 16
MAX_REFERENCE_BYTES = 64
APPLICATION_ID = 0x54414453  # TADS


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)


def load_evidence(path):
    with path.open("rb") as f:
        raw = f.read(MAX_INPUT + 1)
    if len(raw) > MAX_INPUT:
        raise ValueError("evidence too large")
    evidence = json.loads(raw)
    if (
        not isinstance(evidence, dict)
        or set(evidence) != {"symbol", "trade_date", "horizon", "observations"}
        or evidence["symbol"] != "SYNTH"
        or evidence["horizon"] not in ("short", "medium")
        or not isinstance(evidence["trade_date"], str)
        or date.fromisoformat(evidence["trade_date"]).isoformat() != evidence["trade_date"]
    ):
        raise ValueError("invalid synthetic evidence")
    obs = evidence["observations"]
    if not isinstance(obs, list) or not obs or any(
        not isinstance(item, dict) or set(item) != {"id", "text"}
        or any(not isinstance(item[k], str) or not item[k].strip() for k in ("id", "text"))
        for item in obs
    ):
        raise ValueError("invalid observations")
    if len({item["id"] for item in obs}) != len(obs):
        raise ValueError("duplicate observation IDs")
    if any(len(item["id"].encode()) > MAX_REFERENCE_BYTES for item in obs):
        raise ValueError("observation ID exceeds byte limit")
    return evidence


def validate_result(result, role, evidence):
    fields = {"text", "evidence_ids"}
    if role == "supervisor":
        fields |= {"conflict", "resolution"}
    ids = {item["id"] for item in evidence["observations"]}
    if (
        not isinstance(result, dict)
        or set(result) != fields
        or any(not isinstance(result[k], str) or not result[k].strip() for k in fields - {"evidence_ids"})
        or not isinstance(result["evidence_ids"], list)
        or not result["evidence_ids"]
        or any(not isinstance(i, str) or i not in ids for i in result["evidence_ids"])
        or len(set(result["evidence_ids"])) != len(result["evidence_ids"])
    ):
        raise ValueError("invalid role result or evidence references")
    if len(result["text"].encode()) > MAX_ROLE_TEXT:
        raise ValueError("role text exceeds 4096 UTF-8 bytes")
    if any(len(result[key].encode()) > MAX_SYNTHESIS_NOTE for key in fields & {"conflict", "resolution"}):
        raise ValueError("synthesis note exceeds 2048 UTF-8 bytes")
    if len(result["evidence_ids"]) > MAX_ROLE_REFERENCES:
        raise ValueError("role evidence references exceed 16")


def project(run_id, evidence, digest, stages):
    supervisor = stages["supervisor"]["result"]
    # Names/types are a subset of api.main.ReportDetailResponse, not an API object.
    return {
        "id": run_id,
        "symbol": evidence["symbol"],
        "trade_date": evidence["trade_date"],
        "status": "completed",
        "decision": None,
        "market_report": stages["evidence_editor"]["result"]["text"],
        "investment_plan": None,
        "final_trade_decision": None,
        "result_data": {
            "mode": MODE,
            "evidence_sha256": digest,
            "horizon": evidence["horizon"],
            "conflict": supervisor["conflict"],
            "resolution": supervisor["resolution"],
            "synthesis": supervisor["text"],
            "stages": stages,
        },
    }


def require_journal_path(path):
    if path.is_symlink():
        raise ValueError("research journal path must not be a symbolic link")
    if path.exists() and not path.is_file():
        raise ValueError("research journal path must be a regular file")
    if path.exists() and path.stat().st_size:
        uri = path.resolve().as_uri() + "?mode=ro&immutable=1"
        with closing(sqlite3.connect(uri, uri=True)) as probe:
            if probe.execute("PRAGMA application_id").fetchone()[0] != APPLICATION_ID:
                raise ValueError("existing database is not a research journal")



def dispatch(db_path, evidence, request, *, origin="external_role_submission"):
    if not isinstance(request, dict) or request.get("op") not in ("status", "record_role"):
        raise ValueError("unknown operation")
    op = request["op"]
    allowed = {"op", "run_id"} | (
        {"evidence_sha256", "team_id", "role", "result"} if op == "record_role" else set()
    )
    if set(request) != allowed:
        raise ValueError("invalid request fields")
    run_id = request["run_id"]
    if not isinstance(run_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", run_id):
        raise ValueError("invalid run ID")
    digest = hashlib.sha256(canonical(evidence).encode()).hexdigest()
    if op == "record_role" and request["evidence_sha256"] != digest:
        raise ValueError("evidence digest mismatch")
    db_path = Path(db_path)
    require_journal_path(db_path)
    with closing(sqlite3.connect(db_path, isolation_level=None)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        app_id = db.execute("PRAGMA application_id").fetchone()[0]
        if app_id != APPLICATION_ID:
            if app_id or db.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
                raise ValueError("existing database is not a research journal")
            db.execute(f"PRAGMA application_id = {APPLICATION_ID}")
        db.execute("CREATE TABLE IF NOT EXISTS research_journal (run_id TEXT PRIMARY KEY, digest TEXT NOT NULL, stages TEXT NOT NULL)")
        row = db.execute("SELECT digest, stages FROM research_journal WHERE run_id = ?", (run_id,)).fetchone()
        if row and row[0] != digest:
            raise ValueError("run ID already bound to different evidence")
        stages = json.loads(row[1]) if row else {}
        recorded_origin = next((stage["origin"] for stage in stages.values()), None)
        if op == "record_role":
            if recorded_origin is not None and recorded_origin != origin:
                raise ValueError("cannot mix fixture demo and external role submissions")
            team, role, result = (request[key] for key in ("team_id", "role", "result"))
            if (team, role) not in ROLES:
                raise ValueError("invalid team/role")
            validate_result(result, role, evidence)
            record = {"team_id": team, "result": result, "origin": origin}
            recorded_origin = origin
            if role in stages:
                if stages[role] != record:
                    raise ValueError("conflicting stage replay")
            else:
                predecessors = {
                    "evidence_editor": ("evidence_analyst",),
                    "risk_reviewer": ("counter_analyst",),
                    "supervisor": tuple(role for _, role in ROLES[:-1]),
                }.get(role, ())
                if any(predecessor not in stages for predecessor in predecessors):
                    raise ValueError("required prior stages missing")
                stages[role] = record
        next_team, next_role = next(((team, role) for team, role in ROLES if role not in stages), (None, None))
        view = {
            "mode": MODE,
            "run_id": run_id,
            "evidence_sha256": digest,
            "evidence": evidence,
            "origin": recorded_origin,
            "next_team": next_team,
            "next_role": next_role,
            "stages": stages,
            "report": project(run_id, evidence, digest, stages) if "supervisor" in stages else None,
        }
        # Guard actual serialized bytes (including JSON escaping and report duplication)
        # before any successful stage is persisted.
        if len(canonical(view).encode()) + 1 > MAX_RESPONSE:
            raise ValueError("research response exceeds transport byte limit")
        db.execute(
            "INSERT INTO research_journal VALUES (?, ?, ?) ON CONFLICT(run_id) DO UPDATE SET stages = excluded.stages",
            (run_id, digest, canonical(stages)),
        )
        return view


def demo(db, evidence, run_id):
    messages = {
        "evidence_analyst": "Fixture interpretation: the first observation supports a narrow descriptive claim.",
        "evidence_editor": "Fixture edit: the claim is illustrative and limited to this snapshot.",
        "counter_analyst": "Fixture challenge: one restricted snapshot does not establish a persistent pattern.",
        "risk_reviewer": "Fixture risk review: missing coverage precludes extrapolation.",
        "supervisor": "Fixture synthesis: document the observed pattern with a scope limit.",
    }
    view = dispatch(db, evidence, {"op": "status", "run_id": run_id})
    if view["origin"] not in (None, "fixture_demo"):
        raise ValueError("cannot reuse an externally submitted run ID for fixture demo")
    while view["next_role"]:
        role = view["next_role"]
        result = {"text": messages[role], "evidence_ids": [evidence["observations"][0]["id"]]}
        if role == "supervisor":
            result.update(conflict="Descriptive support vs limited coverage", resolution="Report only the fixed snapshot, without extrapolation.")
        view = dispatch(db, evidence, {
            "op": "record_role", "run_id": run_id, "evidence_sha256": view["evidence_sha256"],
            "team_id": view["next_team"], "role": role, "result": result,
        }, origin="fixture_demo")
    return view


def main():
    parser = argparse.ArgumentParser(description="Synthetic journal only: no models, network or trades.")
    parser.add_argument("--evidence", required=True, type=Path)
    parser.add_argument("--db", required=True, type=Path)
    parser.add_argument("--demo", metavar="RUN_ID", help="Run deterministic fixture stages (not native DSH)")
    args = parser.parse_args()
    try:
        evidence = load_evidence(args.evidence)
        if args.demo:
            view = demo(args.db, evidence, args.demo)
        else:
            raw = sys.stdin.buffer.read(MAX_INPUT + 1)
            if len(raw) > MAX_INPUT:
                raise ValueError("request too large")
            view = dispatch(args.db, evidence, json.loads(raw))
        print(canonical(view))
    except (ValueError, OSError, sqlite3.Error) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

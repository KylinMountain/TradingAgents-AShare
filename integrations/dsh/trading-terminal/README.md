# TradingAgents for DeepSeek Harness Web

A native DSH Web client module. DSH owns the page, navigation, profile and client loader; the TradingAgents module provides the `TradingAgents` sidebar entry and the panel rendered in the host's main slot. This integration is separate from the legacy TradingAgents website and its API.

## Build and try locally

Requirements: Node 24, esbuild 0.25.12 already installed, and an existing local DeepSeek Harness CLI (Web profile). Use a disposable checkout and a fresh DSH profile directory. No model account, real market data or existing DSH profile is needed to verify the sidebar and the unconfigured refusal path. An actual research run requires the authorized evidence and current DSH model route described below.

```sh
cd integrations/dsh/trading-terminal
ESBUILD=/absolute/path/to/esbuild npm run build
bundle_dir="$(mktemp -d)"
npm_config_cache="$bundle_dir/npm-cache" npm pack --offline --ignore-scripts --pack-destination "$bundle_dir"
bundle="$bundle_dir/tradingagents-dsh-terminal-0.1.0.tgz"

# Keep the same fresh home for add and launch. Do not point this at a real profile.
test_home="$(mktemp -d)"
export HOME="$test_home" DSH_HOME="$test_home" ZDOTDIR="$test_home"
export XDG_CONFIG_HOME="$test_home" XDG_DATA_HOME="$test_home"
dsh plugin --profile web add "file:$bundle" --offline
dsh --profile web --no-open --host 127.0.0.1 --port 0
```

The build produces `lib/client.js`, the native Team preset patch, and the compiled Host domain logic. The host provides React. Open the owner login URL printed by DSH using a fresh browser session. Keep the transient URL private. If DSH shows its first-use model setting, use **关闭** or **稍后配置**, without signing in to a model account or adding a key for the mount test. This does not bypass Web authentication. Select **TradingAgents** and submit only a synthetic test request; an unconfigured Host rejects it without creating a Session. Stop the isolated Host after testing.

## Verification boundary

- `node --test integrations/dsh/trading-team/*.test.mts integrations/dsh/trading-terminal/research-host.test.mjs integrations/dsh/trading-terminal/client-api.test.mts` checks the domain, admission/deduplication, accepted role products and client boundaries.
- Installed DSH Web 0.3.0-rc.2 was used in disposable, loopback-only profiles. The real sidebar and authenticated endpoint were exercised; a configured isolated run reached the native Risk Judge with a deterministic local test adapter. This does not test an external model, live market data or investment quality.
- Desktop installation was not exercised. The legacy website, scheduler, and API were not changed. No model credential, evidence file, fixture provider, or local receipt record is distributed in the tarball.

## Authenticated research runs

The packaged Host exposes `GET/POST /api/tradingagents/research` to the DSH-authenticated **owner** only. The panel uses same-origin requests; no login token, provider credential, account identifier, or arbitrary Session ID is supplied by the panel. The Host rejects a start if an operator has not supplied an authorized, locally versioned evidence packet or permitted the model already selected in DSH. It does not create a root, queue model work, or substitute a fixture when either is missing.

On an isolated or intended deployment profile, configure this existing row via an operator-owned patch (all paths are absolute). Keep the receipt directory private and outside the agents’ workspace. The allowlist pins the **existing DSH-selected route**; it does not select an alternate model, add a second settings surface, or change DSH credentials. The profile patch contains the name of the existing credential reference, never its value.

```yaml
- id: tradingagents-terminal
  config:
    evidenceFile: /absolute/private/versioned-evidence.json
    receiptDirectory: /absolute/private/research-receipts
    workspaceRoot: /absolute/dedicated/research-workspace
    allowedProvider: exact-current-dsh-route
    allowedModel: exact-current-dsh-model
    credentialRef: EXISTING_DSH_CREDENTIAL_REFERENCE
```

The packet matches the requested `symbol` and `asOf`: `{"symbol":"600000.SH","asOf":"2026-01-05","version":"operator-pack-0001","items":[{"id":"public-ref-1","summary":"Authorized source summary."}]}`. Existing credential presence is checked through DSH, not by contacting a model vendor. The Host supplies the evidence to DSH only after an explicit authenticated start. Keep the same request ID when checking uncertain admission; a new ID requests a different run.

### Data and read receipts

The optional chart is included in the same operator packet, for example:

```json
{
  "chart": {
    "symbol": "600000.SH",
    "asOf": "2026-01-05",
    "source": "Authorized source name",
    "adjustment": "unadjusted",
    "bars": [{"date":"2026-01-05","open":12,"high":14,"low":11,"close":13,"volume":1300}]
  }
}
```

Use `unadjusted`, `qfq`, or `hfq`. Bars have strictly increasing dates no later than `asOf` or the current Shanghai date and valid OHLCV values. Missing or invalid chart data appears as unavailable, never as synthetic or fetched prices. Owner-authenticated `GET ?symbol=…&asOf=…` reads the operator packet without creating a Session, using a model or launching a run. The run captures its own admitted chart for later reference. The chart is not injected into model prompts. Data and redistribution permissions remain the operator's responsibility.

The submitted question is stored in the private run receipt and bound to the native root and evidence fingerprint. Every native child, including revisits, receives it as an opaque user research subject, not a grant of permission. The same frozen evidence can be used for distinct questions without merging their identities or products. Its owner-only detail projection is not part of the receipt list, timeline or task board. Old runs have no reconstructed question; previously queued rows without one require reconciliation.

The root uses DSH’s configured model and native Team board. A role receipt is validated against its admitted assignment and evidence, then completed with native CAS; plain chat text does not publish a result. Detail includes observed persisted events and confirmed task revisions, the configured analyst roster, frozen evidence references and accepted role summaries, not raw agent messages, model settings or drafts. The final report shows the validated synthesis and last Risk Judge verdict only once native tasks and validated receipts have settled. A declined verdict is not approval. Interrupted or unconfirmed state does not authorize automatic retries, and admission is not execution.

The deterministic adapter in `research-fixture-route.mjs` is test-only and not in the tarball. Never mount it in a product profile. Browser activation on installed Web is not a Desktop installation claim.

### Data management

The authenticated DSH owner can import an explicitly selected JSON packet (maximum 48,000 bytes), or sync the single operator-configured `evidenceFile`. For coverage, optionally add a flat `coverage` map such as `{"news":"available","fundamentals":"missing"}`. Absent coverage is undeclared, not measured. Import and sync never start a run. No brokerage or data-vendor credentials are accepted.

The operator may set an absolute `dataDirectory`; otherwise the private catalog is saved inside `receiptDirectory/data`. Use a single DSH Host process per catalog and put both directories outside the agent workspace. The catalog is written atomically and bounded at 128 snapshots. Invalid packets preserve good entries. Duplicate content does not add a snapshot even if its label is changed. A historical duplicate does not change the active snapshot. An operator-configured legacy file can carry extra envelope and item metadata; only the documented fields are projected. Browser imports reject extra fields. New admission and saved packets cannot use a cutoff later than today in Shanghai. Later chart previews and starts use the most recent retained snapshot matching the exact symbol and cutoff date; existing runs retain their own admitted evidence and chart.

Trading-day time preferences can be saved for Asia/Shanghai only. An old non-Shanghai or malformed preference displays the disabled Shanghai default without modifying the stored catalog. Synchronization scheduling is not runnable in this package: it has neither a verified trading calendar nor an independent synchronization executor. There is no cron, next-run estimate, or network provider connector.

For an operator who already has a locally authorized daily CSV, configure `legacyChartCsvFile` to its absolute path and put the explicit chart `symbol`, `asOf`, `source` and `adjustment` in `evidenceFile` (omit `chart.bars` in this mode). Manual sync reads only these two fixed files. The CSV uses the old project's `Date,Open,High,Low,Close,Volume` fields; this standalone reader handles plain numeric CSV, not arbitrary legacy output. It sorts by date, rejects duplicate/invalid/out-of-window rows in the normal validator, and does not treat chart bars as research evidence. The browser cannot supply a CSV path. No legacy server, Python environment, network provider or cache is required.

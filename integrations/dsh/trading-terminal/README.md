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

The root uses DSH’s configured model and native Team board. A role receipt is validated against its admitted assignment and evidence, then completed with native CAS; plain chat text does not publish a result. The panel shows accepted summaries with frozen evidence references, not private prompts, unaccepted drafts, or an outbound order. A declined research verdict is not approval. Native session state and the local receipt binding are separate: do not retry an ambiguous receipt automatically and do not infer delivery from queued status.

The deterministic adapter in `research-fixture-route.mjs` is test-only and not in the tarball. Never mount it in a product profile. Browser activation on installed Web is not a Desktop installation claim.

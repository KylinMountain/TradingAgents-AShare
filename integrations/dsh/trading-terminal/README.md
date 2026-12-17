# TradingAgents for DeepSeek Harness Web

A native DSH Web client module. DSH owns the page, navigation, profile and client loader; the TradingAgents module provides the `TradingAgents` sidebar entry and the panel rendered in the host's main slot. This integration is separate from the legacy TradingAgents website and its API.

## Build and try locally

Requirements: Node 24, esbuild 0.25.12 already installed, and an existing local DeepSeek Harness CLI (Web profile). Use a disposable checkout and a fresh DSH profile directory. No model account, backend, real market data or existing DSH profile is needed.

```sh
cd integrations/dsh/trading-terminal
ESBUILD=/absolute/path/to/esbuild npm run build
bundle_dir="$(mktemp -d)"
npm pack --offline --ignore-scripts --pack-destination "$bundle_dir"
bundle="$bundle_dir/tradingagents-dsh-terminal-0.1.0.tgz"

# Keep the same fresh home for add and launch. Do not point this at a real profile.
test_home="$(mktemp -d)"
export HOME="$test_home" DSH_HOME="$test_home" ZDOTDIR="$test_home"
export XDG_CONFIG_HOME="$test_home" XDG_DATA_HOME="$test_home"
dsh plugin --profile web add "file:$bundle" --offline
dsh --profile web --no-open --host 127.0.0.1 --port 0
```

The generated `lib/client.js` is built locally and included in the npm tarball; it is not checked in. The host provides React. Open the loopback URL printed by DSH. If the host displays a first-use prompt, dismiss it with its **关闭** action, without signing in or adding a key. Then select **TradingAgents**. Use **发起合成分析** to navigate the synthetic workflow. Stop the isolated host after testing. These are development commands, not a production install or public publish command.

## Read path and verification boundary

- The client manifest and Cordis bundle register the module with DSH's client loader. The React entry renders inside DSH's main slot; it does not serve a standalone HTML page.
- The synthetic terminal can switch among local runs and retain demo identifiers in the same-tab session. It does not store entered questions in session storage. The example is synthetic, not a source of market data or investment advice.
- The Web bridge subscribes to the host’s already-authorized Sessions projection and considers only the fixed synthetic root `ta-synthetic-team-root`. The pure `panel-read.mts` adapter projects that exact frame into a limited read DTO. Its synthetic fixtures, stale-frame checks and allowlist unit tests do not grant data access. This Web package does not configure a live report source, submit model work or persist results to the legacy server.
- Host target for the isolated verification is installed DSH Web 0.3.0-rc.2. Desktop was not exercised: the installed packaged Desktop's default profile and updater were not launched against a normal user's environment. Web mounting does not demonstrate Desktop compatibility, actual research execution or adjustment of existing DSH profiles.

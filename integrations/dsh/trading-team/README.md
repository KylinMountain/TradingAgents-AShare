# Native DSH trading research roles (synthetic only)

The catalog records seven default analysts and eight subsequent research, proposal and risk roles from legacy main `63b25eda`. The coordinator is a new orchestration preset, not an extra legacy role. The scaffold does not implement production evidence retrieval, market orders, scheduling or custom agent/session loops.

## Compose, do not simulate delegation

`composeTradingTeam(tradingRoles, defaultAnalystIds)` produces Cordis patch rows for a profile that already provides the native preset registry and in-process `spawn` backend. For every selected role the coordinator receives a fixed `ta_delegate_<role-id>` tool mapped to that role's independent native preset. Leaving `allowedAgentPresets` unset prevents the model from overriding the target preset; omit unselected analysts rather than faking successful results. Each child preset declares no live data/action tools here. Data tool names in role specs document evidence provenance expected from the domain boundary, not model-callable live tools.

The coordinator supplies each fresh child a standalone task from `renderRoleAssignment`: include the same synthetic evidence digest, only its projected fields, and no unrelated role outputs. Do not use `fork`, which can copy the parent's finished transcript. Later roles see approved upstream fields per their role declarations, not the whole transcript. Projection accepts own fields and declared dotted leaves; a trailing `?` marks optional input. A dotted field can be provided flat or nested, never both; the rendered record uses the canonical dotted key. The caller must still prepare safe, synthetic, minimal records inside any whitelisted whole object. The field projection and role prompt are not permissions. Keep unsafe tools out of global scope; if you compose with another profile, independently verify what it exposes to each child before real workloads.

## Verification levels

1. `node --test integrations/dsh/trading-team/*.test.mts` runs Node 24 synthetic, deterministic business/shape tests.
2. `node integrations/dsh/trading-team/native-smoke.mts /absolute/path/to/dsh` boots an empty-bundle temporary profile with a clean environment, real Cordis/DSH services, no LLM adapter, and verifies active preset module ownership and an empty global tool list. Tested on installed 0.3.0-rc.2. Upstream docs were read at 0.3.0-rc.3 source `d87fa15e`, not run.
3. A real managed child activation using a verified offline test provider and authorization tests for each bound agent scope remain to be proven. No actual role model replies, live market data, or trade actions were produced by this smoke test.

# RIL

**The open standard for proving and governing what AI does.**

Simple laws first, proofs when you need them.

---

## Start with Simple Laws (10 Seconds)

```ril
ril "Simple Read Access" version 1

law allow-public-read
  says "Agents may read public docs unless suspended."
  why  "Read-only access to public documents is safe."
  on action read of Doc
  permit when resource.public == true
  forbid when principal.suspended == true

test active-reads-public
  for "allow-public-read"
  principal User::"alice" { suspended: false }
  resource Doc::"readme" { public: true }
  expect allow

test suspended-denied
  for "allow-public-read"
  principal User::"mallory" { suspended: true }
  resource Doc::"readme" { public: true }
  expect deny
```

**Verify instantly:**
```sh
ril check laws.ril  # checks laws + tests
```

---

## Install (One Command)

```sh
# macOS / Linux (one-line, verifies SHA-256):
curl -fsSL https://github.com/retvest/RIL/releases/latest/download/install.sh | sh

# Or via pip (Python SDK + ril binary):
pip install retvest-ril

# Install seatbelt for Claude Code, Cursor, Codex, or MCP:
ril seatbelt install --agent claude-code
ril seatbelt install --agent cursor
ril seatbelt install --agent codex
ril seatbelt install --agent mcp
ril seatbelt install --agent all  # All agents
```

Release binaries are pre-built and verified against `SHA256SUMS.txt` (see [SECURITY.md](SECURITY.md)).

---

## AI Agent Integration

### TypeScript (npm: `@retvest/ril`)

```typescript
import { RilClient, governTool } from "@retvest/ril";

async function readDoc(docId: string) {
  return await fetch(`/api/docs/${docId}`).then((r) => r.json());
}

const client = new RilClient();
const governedReadDoc = governTool(readDoc, {
  client,
  lawFile: "laws.ril",
  action: "read",
  actor: 'Agent::"assistant"',
  onAsk: async (decision) => await promptHuman(decision),
});

await governedReadDoc("secret-123"); // Throws RilDeniedError if forbidden
```

### Python (PyPI: `retvest-ril`, module `ril_sdk`)

```python
from ril_sdk import RilClient, ril_govern

client = RilClient()

@ril_govern(client, "laws.ril", "execute_code", actor="Agent::ai")
def run_code(code: str):
    exec(code)

run_code("rm -rf /")  # Raises RilDeniedError
```

---

## When You Need Formal Guarantees

Add **state machines**, **bounded promises**, and **algebraic proofs**:

```ril
ril "Settlement with Formal Guarantees" version 1

machine settlement
  states Pending, Committed, Settled
  initial Pending
  terminal Settled
  var approved: bool = false
  transition approve: Pending -> Pending when !approved set approved = true
  transition commit: Pending -> Committed when approved
  transition settle: Committed -> Settled
  invariant no-commit-without-approval: state == Committed => approved
  eventually reaches-settled: state == Settled

promise settle-within-deadline
  says "Every transfer settles within 30 seconds."
  why  "Financial operations need bounded completion."
  for  "settle_transfer"
  requires "approved"
  ensures  "settled"
  invariant "no_double_spend"
  within 30s
  on_breach freeze

law require-treasurer
  says "Only treasurers may settle transfers."
  why  "Financial operations are restricted by role."
  on action settle of Transfer
  permit when principal.role == "treasurer"
  forbid when principal.suspended == true

proof forbid-wins
  proves "require-treasurer"
  for_all permit: bool, ask: bool
  assert verdict(permit, ask, true) == deny

test treasurer-can-settle
  for "require-treasurer"
  principal User::"alice" { role: "treasurer", suspended: false }
  resource Transfer::"t1" { amount: 1000 }
  expect allow
```

**What RIL verifies:**
- ✅ State machine: safety invariants, deadlock freedom, liveness
- ✅ Promise: runtime obligation tracking with bounded deadlines
- ✅ Law: fail-closed authorization at every tool call
- ✅ Proof: algebraic properties (forbid always denies)
- ✅ All tests pass across 3 evaluators

---

## 30-Second Quickstart

```sh
# 1. See the full RIL grammar (~600 tokens, ideal for humans & AI agents):
ril spec

# 2. Verify machines, promises, laws, proofs, and tests:
ril check examples/settlement.ril

# 3. Generate enterprise packs with built-in laws:
ril new --pack quorum-settlement --out settlement.ril
ril check settlement.ril

# 4. Import existing Cedar policies or CODEOWNERS:
ril import --from cedar policy.cedar --out laws.ril
ril import --from codeowners CODEOWNERS --out laws.ril

# 5. Generate zero-dependency Rust or TypeScript runtime guards:
ril codegen laws.ril --lang rust --out laws.rs
ril codegen laws.ril --lang ts --out laws.ts

# 6. Run compliance audit pack (EU AI Act, SOC 2, ISO/IEC 42001):
ril audit-pack laws.ril --framework all --out audit.json --markdown audit.md
ril verify-audit-pack audit.json

# 7. Run live editor diagnostics (VS Code / Cursor / Neovim):
ril lsp

# 8. Run local interactive playground:
node playground/server.mjs
# Open http://localhost:3000
```

---

## Enterprise Packs (Pre-Built, Audited Governance)

```sh
# Quorum settlement (2-of-3 approval, state machine verified)
ril new --pack quorum-settlement

# PII audit and access controls (PII governance policy pack)
ril new --pack pii-audit-access

# PR and deploy safety gates (CI/CD governance)
ril new --pack pr-deploy-safety
```

Each pack includes:
- Complete `machine` with verified invariants
- `promise` blocks with bounded deadlines
- `law` blocks with inline `test` coverage
- `proof` blocks for critical properties
- Evidence for `ril audit-pack`, which maps to EU AI Act, SOC 2, and ISO/IEC 42001

---

## Multi-Agent Seatbelt (Fail-Closed Hook)

**What it is:** A tool-call hook that enforces `laws.ril` BEFORE file writes reach disk.

**What it does:**
- Intercepts Edit/Write tool calls from Claude Code, Cursor, Codex, MCP servers
- Evaluates every write against your laws
- Blocks `forbid` violations, requests approval for `ask` rules
- Logs every decision to tamper-evident audit ledger

**What it is NOT:**
- NOT an OS container or kernel sandbox (it's a hook inside the agent process)
- NOT protection against shell escapes or native modules
- NOT a static analyzer (enforces laws, not code quality)

**Install:**
```sh
ril seatbelt install --agent claude-code
ril seatbelt install --agent all  # Claude Code, Cursor, Codex, MCP
```

---

## Documentation & Specifications

- [**RIL 0.4 Complete Specification**](docs/RIL-SPEC-0.4.md) — Unified language, verification, and receipt standard (laws, tests, machines, promises, proofs)
- [Conformance Suite](conformance/README.md) — 11 cross-engine compatibility vectors
- [60-Second Governance Quickstart](docs/QUICKSTART.md) — Govern Claude Code and verify receipts
- [DESIGN.md](docs/DESIGN.md) — Architecture and design principles
- [RECOVERY.md](docs/RECOVERY.md) — Durable fleet state enrollment and cold restore
- [SECURITY.md](SECURITY.md) — Vulnerability reporting, verification, and trust boundaries

---

## Honest Limits & Trust

### What RIL Proves (and How)

✅ **Authorization laws are fail-closed:** Every `forbid` dominates; errors apply the rule (never weaken it)  
✅ **State machines are deadlock-free:** BFS model checking explores all reachable states  
✅ **Promises are deadline-bounded:** Runtime guard tracks `requires`/`ensures`/`invariant` and fires `on_breach`  
✅ **Proofs are verified:** `ril check` verifies `proof` blocks directly over their finite/boolean domain; `ril laws prove --emit-proofs <dir>` also emits `.tla`, `.lean`, and `.bend` proof artifacts for external verification  
✅ **Receipts are tamper-evident:** Ed25519 signatures, offline verifiable, deterministic replay  
✅ **Audit packs are re-derivable:** Cryptographically signed, mapped to EU AI Act / SOC 2 / ISO/IEC 42001  

### What RIL Does NOT Prove

❌ **Seatbelt is not a sandbox:** It's a fail-closed hook, not an OS container. Shell escapes can bypass it.  
❌ **Machine verification is bounded:** Only covers declared state space, not arbitrary heap code.  
❌ **Promises don't verify implementation:** They track obligations at runtime, not prove the code is correct.  
❌ **Audit packs are not automatic certification:** They provide verifiable evidence for auditors, not legal judgment.  
❌ **Attribute schemas are planned:** Typos in unreferenced attributes are caught via tests and runtime errors (fail-closed).  
❌ **Coverage is explicit:** RIL only sees actions that pass through it; absence of record ≠ "nothing happened".  

**Trust model:** RIL proves what it verifies, within stated bounds. Read [docs/RIL-SPEC-0.4.md](docs/RIL-SPEC-0.4.md) §9 for complete honest boundaries.

**Verification:** Every RIL release includes SHA-256 checksums (`SHA256SUMS.txt`) and Ed25519-signed receipts. Conformance suite (`conformance/`) is the normative compatibility definition.

---

## Performance

Measured with `node benchmarks/bench.mjs` (30 iterations after 3 warmups, wall-clock including process start) on an Apple M5 Pro, 30 November 2026:

- **`ril check examples/settlement.ril`** (full parse + BFS model check + proofs + inline tests): 13.9 ms median, 14.7 ms p95
- **`ril check packs/quorum-settlement.ril`:** 13.8 ms median
- **`ril codegen examples/settlement.ril --lang rust`:** 13.3 ms median
- **`ril audit-pack examples/settlement.ril`:** 13.4 ms median

Run `node benchmarks/bench.mjs` on your own hardware; see [benchmarks/README.md](benchmarks/README.md).

---

## Examples

- [examples/settlement.ril](examples/settlement.ril) — Payment settlement with machine-checked quorum
- [examples/ai_promises_laws_proofs.ril](examples/ai_promises_laws_proofs.ril) — Complete formal verification example
- [packs/quorum-settlement.ril](packs/quorum-settlement.ril) — Enterprise 2-of-3 approval pack
- [packs/pii-audit-access.ril](packs/pii-audit-access.ril) — PII governance policy pack (not a GDPR/CCPA certification)
- [packs/pr-deploy-safety.ril](packs/pr-deploy-safety.ril) — CI/CD safety gates

---

## GitHub Action & CI/CD

Non-weakening PR gate:

```yaml
- uses: retvest/ril@v1
  with:
    command: check
    fail-on-weakening: true
```

See [action.yml](action.yml) for full CI/CD integration.

---

## Contributing

RIL is open for contributions under Apache-2.0 license (specification, conformance suite, reference evaluator). See [docs/RIL-SPEC-0.4.md](docs/RIL-SPEC-0.4.md) for normative reference.

**Report issues:** https://github.com/retvest/RIL/issues  
**Discuss:** https://github.com/retvest/RIL/discussions

---

*The first prototype (237,000 lines of Python and Rust) was retired on 13 November 2026 and remains in git history.*

## Licensing

- **Specification, conformance suite, examples, packs, SDKs, playground, and installers:** Apache-2.0 (`LICENSE`).
- **Pre-built `ril` engine binaries:** Retvest Binary License (`BINARY-LICENSE.txt`).

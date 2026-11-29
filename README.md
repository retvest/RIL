<p align="center"><img src="assets/ril-logo.svg" alt="RIL by Retvest" width="280" /></p>

# RIL

**The open policy language, formal verifier, and tamper-evident control plane for AI agents.**

Write one `.ril` file to specify finite-state machines (`machine`), bounded runtime contracts (`promise`), authorization/budget rules (`law`), algebraic invariants (`proof`), and inline `test` blocks — verify it in **~6 ms** (`ril check`), prevent PR policy weakening (`ril laws diff` & `extends`), migrate from AWS Cedar / `CODEOWNERS` / MCP in one command (`ril import`), generate typed Rust & TypeScript guards (`ril codegen`), and ship Ed25519-signed EU AI Act / SOC 2 / ISO 42001 compliance bundles (`ril audit-pack`).

[Try RIL in your browser](https://retvest.com/developers/#ril-playground) ·
[Download v0.3.1](https://github.com/retvest/RIL/releases/tag/v0.3.1) ·
[PyPI (`pip install retvest-ril`)](https://pypi.org/project/retvest-ril/) ·
[Read RIL 0.3 Spec](docs/RIL-SPEC-0.3.md)

## 10-Second Example: State Machine + Law + Inline Test

```ril
ril "Payment Settlement" version 3

machine settlement-flow
  states Pending, Committed, Fulfilled, Breached
  initial Pending
  terminal Fulfilled, Breached
  var approvals: int(0..3) = 0
  var frozen: bool = false
  transition approve: Pending -> Pending when !frozen && approvals < 3 set approvals = approvals + 1
  transition commit: Pending -> Committed when !frozen && approvals >= 2
  transition fulfill: Committed -> Fulfilled when !frozen
  transition breach: Committed -> Breached set frozen = true
  invariant quorum-before-commit: state == Committed => approvals >= 2
  eventually reaches-terminal: state == Fulfilled || state == Breached

law allow-public-read
  says "Agents may read public docs unless suspended."
  why  "Read-only access to public documents is safe for active principals."
  on action read of Doc
  permit when resource.public == true
  forbid when principal.suspended == true

test suspended-user-is-denied
  for "allow-public-read"
  principal User::"mallory" { suspended: true }
  resource Doc::"readme" { public: true }
  expect deny
```

Run `ril check` — RIL exhaustively model-checks reachable states, deadlocks, invariants, liveness, algebraic proofs, and inline tests (printing the shortest counterexample trace if anything breaks).

## Remove one rule. Watch the PR check fail.

This file-access policy denies a credentials read. The proposed version drops
that deny rule. RIL flags the change before it can pass a required CI check.

[![RIL playground showing allow, hold, deny, and a failed policy check](assets/ril-policy-demo.gif)](https://retvest.com/developers/#ril-playground)

Open the [original policy](examples/file-access/laws.ril) and the
[proposed policy](examples/file-access/weakened.ril). The only policy change
is the removed `forbid` line.

```sh
ril laws diff examples/file-access/laws.ril examples/file-access/weakened.ril
```

```text
WEAKENED protect-files: removed or altered Forbid rule
BLOCKED: one or more laws were removed or weakened (owner approval required).
```

The command exits with code `1`. You can also layer org baselines with `extends "org-baseline.ril"` — RIL mathematically proves child policies can only tighten, never loosen, parent laws or machine invariants.

## Quickstart

### 1. Install

- **Python standalone (SDK + `ril` CLI):**
  ```sh
  pip install retvest-ril
  ril --version
  ```
  *(Automatically downloads, SHA-256 verifies against `SHA256SUMS.txt`, and caches the matching native binary on first run; set `RIL_NO_AUTO_DOWNLOAD=1` for air-gapped environments.)*
- **Direct native binaries:** Download from [v0.3.1][release] (macOS arm64; cross-platform archives on [v0.2.1](https://github.com/retvest/RIL/releases/tag/v0.2.1)) and verify against [SHA256SUMS.txt][checksums].

### 2. Core Workflows

```sh
# Scaffold an enterprise starter pack and formally verify it
ril new --pack quorum-settlement --out settlement.ril
ril check settlement.ril

# Migrate existing AWS Cedar, CODEOWNERS, or MCP configs with auto-generated parity tests
ril import --from cedar policy.cedar --out migrated.ril
ril check migrated.ril

# Generate zero-dependency typed Rust or TypeScript runtime state machines
ril codegen examples/settlement.ril --lang rust --out settlement.rs
ril codegen examples/settlement.ril --lang ts   --out settlement.ts

# Generate and independently verify an EU AI Act / SOC 2 / ISO 42001 compliance bundle
ril audit-pack examples/settlement.ril --framework all --out audit.json --markdown audit.md
ril verify-audit-pack audit.json

# Launch the zero-dependency local interactive playground (http://127.0.0.1:8787)
node playground/server.mjs
```

### 3. Govern AI Agent Tools in 5 Lines

**Python (`pip install retvest-ril`)** — works with sync & `async def` tools (OpenAI Agents SDK, Anthropic Tool Use, LangGraph):

```python
from ril_sdk import RilClient, ril_govern

client = RilClient()

@ril_govern(client, "settlement.ril", action="read", actor='Agent::"assistant"')
async def read_doc(doc_id: str) -> str:
    return f"content:{doc_id}"
```

**TypeScript / Node ([sdks/ts](sdks/ts/))** — works with plain tool handlers & Vercel AI SDK `{ execute }` objects:

```js
import { RilClient, wrapTools } from "./sdks/ts/src/index.mjs";

const client = new RilClient();
const tools = wrapTools({ readDoc }, { client, lawFile: "settlement.ril" });
```

## Integrations, Packs & Specs

| Surface | Start here |
| --- | --- |
| Specification & Conformance | [RIL 0.3 Spec](docs/RIL-SPEC-0.3.md) · [LAWS-SPEC.md](LAWS-SPEC.md) · [11-Vector Conformance Suite](conformance/) |
| Enterprise Packs | [Quorum Settlement](packs/quorum-settlement.ril) · [PR Deploy Safety](packs/pr-deploy-safety.ril) · [PII Audit Access](packs/pii-audit-access.ril) |
| AI Agent SDKs | [Python SDK (`retvest-ril`)](sdks/python/) · [TypeScript SDK (`@retvest/ril`)](sdks/ts/) |
| Interactive Playground & Benchmarks | [Local Playground](playground/) · [Reproducible Benchmarks](benchmarks/) |
| Coding Agents & CI | [Claude Code](examples/claude-code-mcp/) · [GitHub Action](action.yml) · [Homebrew Formula](packaging/homebrew/ril.rb) |
| Language Starters | [Rust + Kani](examples/rust-kani/) · [Python FastAPI](examples/python-fastapi/) · [TypeScript Next.js](examples/typescript-nextjs/) |

## Licensing

| Component | License |
| --- | --- |
| Native engine (`ril` and `ril.exe`), including the reference evaluator, model checker, prover, and verifier | Proprietary, closed source and free of charge under the [Retvest Free Binary License](BINARY-LICENSE.txt) |
| [Language specifications](docs/RIL-SPEC-0.3.md) & [LAWS-SPEC.md](LAWS-SPEC.md), [11-case conformance suite](conformance/), [starter & enterprise packs](packs/), [Python & TypeScript SDKs](sdks/), [playground](playground/), [benchmarks](benchmarks/), [editor grammar](editors/), and installer scripts ([shell](install.sh) and [PowerShell](install.ps1)) | [Apache-2.0 (Part II of LICENSE)](LICENSE) |

Retvest is an independent, non-commercial software project. See
[CONTRIBUTING.md](CONTRIBUTING.md) to contribute a starter policy, conformance
case, or editor integration.

[release]: https://github.com/retvest/RIL/releases/tag/v0.3.1
[checksums]: https://github.com/retvest/RIL/releases/download/v0.3.1/SHA256SUMS.txt

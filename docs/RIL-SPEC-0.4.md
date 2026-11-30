# RIL Specification 0.4 — Complete Language, Verification, and Receipt Standard

**Status:** Implementable Reference Specification 0.4  
**Canonical Conformance Suite:** `conformance/001-*.json` through `conformance/011-*.json`  
**Last Updated:** 30 November 2026

## Purpose and Scope

RIL is an open, neutral, fail-closed language and control plane for proving and governing what AI systems do. Any conforming implementation MUST pass every vector in `conformance/` and produce identical canonical RFC 8785 digests, verdicts, and verification failures.

This specification defines:
- The complete RIL language grammar (laws, tests, machines, promises, proofs)
- Verification semantics for state machines, temporal obligations, and algebraic proofs
- The cryptographic receipt and audit-pack standard
- Multi-agent seatbelt installation and import procedures
- Honest boundaries: what RIL does and does NOT guarantee

---

## §1. Overview and Layered Adoption

RIL adopts a **"simple laws first, proofs when you need them"** philosophy. You can adopt RIL incrementally:

### Layer 1: Authorization Laws + Inline Tests (Start Here)
Write `law` blocks with `permit`, `ask`, and `forbid` rules, plus `test` blocks to verify them. This gives you fail-closed governance at every tool-call boundary.

```ril
ril "My First Laws" version 1

law allow-public-read
  says "Agents may read public docs unless suspended."
  why  "Read-only access to public documents is safe for active principals."
  on action read of Doc
  permit when resource.public == true
  forbid when principal.suspended == true

test active-user-reads-public-doc
  for "allow-public-read"
  principal User::"alice" { suspended: false }
  resource Doc::"readme" { public: true }
  expect allow
```

### Layer 2: State Machines (When You Need Protocol Safety)
Add `machine` blocks to verify state-machine properties: deadlock freedom, safety invariants, and liveness guarantees.

### Layer 3: Bounded Promises (When You Need Runtime Obligations)
Add `promise` blocks with `requires`, `ensures`, `invariant`, `within`, and `on_breach` to track bounded temporal obligations that are verified at runtime.

### Layer 4: Algebraic Proofs (When You Need Mathematical Guarantees)
Add `proof` blocks with `for_all` and `assert` to prove algebraic properties about your laws, promises, and machines.

---

## §2. File Structure and Lexical Rules

### 2.1 File Header

A `.ril` file is UTF-8 (at most 1 MiB) beginning with:
```ril
ril "<Name>" version <WholeNumber>
```

The legacy alias `laws "<Name>" version <WholeNumber>` is accepted for backwards compatibility.

**Optional extends clause:**
```ril
extends "../base.ril"
```

When present, the file extends another RIL file. The extension MUST NOT weaken the base (see §2.6 Non-Weakening Evolution).

### 2.2 Comments

Line comments start with `#` and extend to the end of the line:
```ril
# This is a comment
law allow-read  # trailing comment
```

### 2.3 Identifiers and Names

- **Law/machine/promise/proof/test IDs:** `[a-z][a-z0-9-]{0,63}` (lowercase, hyphens, max 64 chars)
- **Action verbs:** Cedar-compatible identifiers (e.g., `read`, `write`, `execute_code`)
- **Entity types:** Cedar-compatible type names (e.g., `Doc`, `User`, `Transfer`)
- **Variable names (in machines):** `[a-z][a-z0-9_]*`

### 2.4 String Literals

Strings use double quotes with escapes: `\"`, `\\`, `\n`, `\t`. Strings stay on one line. Unicode is NFC-normalized.

```ril
says "An agent may read \"public\" documents.\nSecond line."
```

### 2.5 Top-Level Blocks

Top-level blocks may appear in any order:

1. **`law <id>`** — Authorization rule with `on action`, `permit`/`ask`/`forbid` conditions
2. **`test <id>`** — Executable inline test (`for`, `principal`, `resource`, `context`, `expect`)
3. **`machine <id>`** — Finite-state protocol with safety/liveness verification
4. **`promise <id>`** — Bounded runtime temporal obligation
5. **`proof <id>`** — Quantified algebraic proof

### 2.6 Canonical Form and Digest

The canonical form:
- Sorts `law`, `machine`, `promise`, `proof`, `test` blocks by `id`
- Sorts rules within each law by kind (`forbid`, `ask`, `permit`), then condition text
- Removes comments and normalizes whitespace
- Serializes via RFC 8785 (JSON Canonicalization Scheme)
- Computes SHA-256 digest

Reordering blocks or comments MUST NOT change the digest.

### 2.7 Non-Weakening Evolution

`ril laws diff <base> <head>` MUST exit non-zero if `head`:
- Deletes a law
- Adds a new `permit` rule to an existing law
- Broadens `allow_models` or loosens a budget cap
- Removes a `requires`, `ensures`, or `invariant` clause from a promise
- Downgrades `on_breach` severity (`freeze` > `deny` > `ask`)
- Removes or loosens a machine `invariant`

---

## §3. Authorization Laws (`law`)

### 3.1 Grammar

```
law <id>
  says "<one-sentence description, ≤200 chars>"
  why  "<reason, ≤300 chars>"
  on action <verb> of <Type>
  [permit when <condition>]*
  [ask when <condition>]*
  [forbid when <condition>]*
  [evidence proved by <tool> "<target>" [in "<scope>"]]
  [evidence tested by command "<command>"]
  [evidence watched]
```

**Example:**
```ril
law transfer-rbac
  says "Only an active treasurer may settle a transfer."
  why  "Settlement moves money; it is limited to the treasury role."
  on action settle of Transfer
  permit when principal.role == "treasurer"
  forbid when principal.suspended == true
  forbid when resource.requester == principal.name
```

### 3.2 Condition Expressions

Exactly Cedar's condition language, **minus arithmetic operators**. Arithmetic is intentionally excluded from `law` conditions to keep runtime evaluation O(1) and Cedar-compatible. (Arithmetic IS allowed in `machine` transitions where bounded model checking verifies it.)

**Allowed operators:**
- Comparison: `==`, `!=`, `<`, `<=`, `>`, `>=`
- Logical: `&&`, `||`, `!`
- Set/membership: `in`, `has`, `.contains`, `.containsAll`, `.containsAny`
- Conditionals: `if <cond> then <expr> else <expr>`
- Attribute access: `principal.role`, `resource.amount`, `context.audit`
- Literals: integers (64-bit), strings, booleans, entity references (`User::"alice"`), sets, records

**NOT allowed:**
- Arithmetic: `+`, `-`, `*`, `/`, `%` (use them in `machine` transitions instead!)
- User-defined functions
- Loops or recursion

**Condition end:** A `when` clause ends at the end of the line or at `#`, unless a bracket is open.

**Size limits:** At most 512 tokens and 32 levels of nesting per condition.

### 3.3 Decision Semantics (Verdict Algebra)

For one action request, every law whose `on action` matches is evaluated:

1. **Forbid dominates:** If any `forbid` rule applies → `deny`
2. **Ask beats permit:** Otherwise, if any `ask` rule applies → `hold` (requires approval)
3. **Permit allows:** Otherwise, if any `permit` rule applies → `allow`
4. **Default deny:** Otherwise → `deny`

**Errors fail closed:** If a condition cannot be evaluated (missing attribute, type mismatch):
- In a `forbid` or `ask` rule: the rule **applies** (fail-closed)
- In a `permit` rule: the rule **does not apply**

This is deliberately stricter than Cedar's default error handling.

### 3.4 Guarantees

- **Total:** Every request gets exactly one answer
- **Deterministic:** Same law set + same request = same answer, on any machine, any year
- **Order-free:** Reordering laws in the file changes nothing
- **Monotone in forbid:** Adding a `forbid` can never turn a deny into an allow

### 3.5 Entity Attributes and Context

Laws see:
- `principal.<attribute>` — from the verified identity token (e.g., `principal.role`, `principal.suspended`)
- `resource.<attribute>` — from entity lookup (see `entities.toml`)
- `context.<attribute>` — from the action request (e.g., `context.audit`, `context.agent.type`)
- `action` — the action being evaluated

**Entity lookup:** `entities.toml` beside `laws.ril` defines SQL queries for entity attributes. The full snapshot is stored in every decision record for offline replay.

---

## §4. Inline Tests (`test`)

### 4.1 Grammar

```
test <id>
  for "<law-id>"
  principal <Type>::"<id>" { <attributes> }
  resource <Type>::"<id>" { <attributes> }
  [context { <attributes> }]
  expect allow | ask | hold | deny
```

**Note:** `ask` and `hold` are synonyms (both mean "requires approval").

**Example:**
```ril
test suspended-user-is-denied
  for "allow-public-read"
  principal User::"mallory" { suspended: true }
  resource Doc::"readme" { public: true }
  expect deny
```

### 4.2 Verification

Every test MUST be verified across all three evaluators:
1. Reference evaluator (`ril-core/src/laws/eval.rs`)
2. Cedar-compiled engine
3. Fast parallel evaluator (`fast_eval`)

Identical verdicts are required. Any discrepancy is a conformance failure.

---

## §5. State Machines (`machine`)

### 5.1 Complete Grammar

```
machine <id>
  states <State1>, <State2>, ...
  initial <State>
  terminal <State1>, <State2>, ...
  [var <name>: bool | int(lo..hi) = <init>]*
  transition <name>: <FromState> -> <ToState> [when <expr>] [set <var> = <expr>, ...]
  [invariant <name>: <expr>]*
  [eventually <name>: <expr>]*
```

**Example:**
```ril
machine quorum-settlement
  states Proposed, Quorate, Committed, Settled, Breached
  initial Proposed
  terminal Settled, Breached
  var approvals: int(0..3) = 0
  var reserved: bool = false
  var frozen: bool = false
  transition reserve: Proposed -> Proposed when !reserved && !frozen set reserved = true
  transition approve: Proposed -> Proposed when !frozen && approvals < 3 set approvals = approvals + 1
  transition reach_quorum: Proposed -> Quorate when !frozen && approvals >= 2 && reserved
  transition commit: Quorate -> Committed when !frozen
  transition settle: Committed -> Settled when !frozen
  transition breach: Committed -> Breached set frozen = true
  invariant quorum-before-commit: (state == Committed || state == Settled) => approvals >= 2
  invariant no-settle-when-frozen: state == Settled => !frozen
  eventually reaches-terminal: state == Settled || state == Breached
```

### 5.2 Transition Expressions

**Unlike `law` conditions, `machine` transitions MAY use arithmetic** (`+`, `-`, `*`, but checked for integer bounds at model-checking time).

**Available in transitions:**
- All comparison and logical operators from §3.2
- Arithmetic: `+`, `-`, `*` (checked against `int(lo..hi)` bounds)
- Special variable `state` (current state name)
- All declared `var` names

### 5.3 Verification Semantics (BFS Model Checking)

A conforming `machine` verifier MUST exhaustively explore all reachable `(state, vars)` configurations and:

1. **Safety:** Reject any reachable state violating an `invariant` with a step-by-step counterexample trace
2. **Terminal immutability:** Reject any `terminal` state with an outgoing transition
3. **Deadlock detection:** Reject any non-terminal reachable state with zero enabled transitions (when terminals are declared)
4. **Bounds enforcement:** Reject any `int(lo..hi)` update outside `[lo, hi]`
5. **Liveness (strong fairness):** For every `eventually` property `P`, verify that every reachable state has a finite path to a state satisfying `P`

**Shortest counterexample:** On failure, report the shortest trace from initial state to the violating state.

---

## §6. Bounded Runtime Promises (`promise`)

### 6.1 Grammar

```
promise <id>
  says "<description>"
  why  "<reason>"
  for  "<action-name>"
  requires "<precondition1>", "<precondition2>", ...
  ensures  "<postcondition1>", "<postcondition2>", ...
  invariant "<invariant1>", "<invariant2>", ...
  within <duration> (e.g., "30s", "5m", "1h")
  on_breach ask | deny | freeze
  [evidence proved by <tool> "<target>"]
  [evidence tested by command "<command>"]
```

**Example:**
```ril
promise settle-transfer
  says "Every admitted transfer settles within 30s without double-spend."
  why  "Financial actions must carry bounded, machine-checked obligations."
  for  "settle_transfer"
  requires "authorized", "funds_reserved", "quorum_reached"
  ensures  "ledger_balanced", "receipt_recorded"
  invariant "no_double_spend"
  within 30s
  on_breach freeze
```

### 6.2 Runtime Semantics: How `requires`/`ensures` Work

**IMPORTANT:** The `requires` and `ensures` strings are NOT passive documentation labels. Here's how they work at runtime:

1. **`requires` = Precondition checking:**
   - `RuntimeGuard` checks that every listed precondition string was actually recorded by a prior governed action
   - Request arguments CANNOT forge preconditions (the guard only trusts the append-only audit log)
   - If any `requires` condition is missing from the audit trail → the promise is NOT admitted, and the action is refused

2. **`ensures` = Postcondition obligations:**
   - After the action completes, the system MUST record each `ensures` string as fulfilled
   - These become `requires` preconditions for downstream actions
   - If any `ensures` is NOT recorded within the `within` deadline → `on_breach` fires

3. **`invariant` = Continuous monitoring:**
   - The named invariants are checked throughout the promise lifetime
   - Violation triggers `on_breach` immediately

4. **`within` = Deadline tracking:**
   - The promise must complete (all `ensures` recorded) within the specified duration
   - Exceeding the deadline triggers `on_breach`

5. **`on_breach` = Consequence:**
   - `freeze` — Freeze the resource and all related resources permanently
   - `deny` — Deny all future actions on this resource
   - `ask` — Require human approval for future actions on this resource

**Example of runtime flow:**
```
1. Action "settle_transfer" is requested
2. RuntimeGuard checks: were "authorized" and "funds_reserved" previously recorded? 
   - If NO → refuse the action
   - If YES → admit the action and start deadline timer
3. Action executes
4. Within 30s, system must record "ledger_balanced" and "receipt_recorded"
5. If deadline expires without all `ensures` → freeze the transfer
```

---

## §7. Algebraic Proofs (`proof`)

### 7.1 Grammar

```
proof <id>
  proves "<law-id | promise-id | machine-id>"
  [for_all <var>: bool | int(lo..hi) | breach]*
  assert <expr>
  [by auto | lean | bend | z3]
```

**Example:**
```ril
proof forbid-wins-over-permit
  proves "transfer-rbac"
  for_all permit: bool, ask: bool
  assert verdict(permit, ask, true) == deny

proof quorum-implies-second-approver
  proves "settle-transfer"
  for_all approvals: int(0..3)
  assert (approvals >= 2) => (approvals >= 1)
```

### 7.2 Built-in Functions

**`verdict(permit: bool, ask: bool, forbid: bool) -> Verdict`**

Returns the verdict according to the precedence rules:
- If `forbid` → `deny`
- Else if `ask` → `hold` (or `ask`, synonyms)
- Else if `permit` → `allow`
- Else → `deny` (default deny)

This function is available in all proof contexts and encodes the core verdict algebra from §3.3.

**Other built-in functions:**
- `promise(requires_met: bool, ensures_met: bool, invariant_held: bool, within_deadline: bool, on_breach: BreachAction) -> Verdict`
- `promise_with_laws(requires_met: bool, ensures_met: bool, invariant_held: bool, within_deadline: bool, on_breach: BreachAction, permit: bool, ask: bool, forbid: bool) -> Verdict`

### 7.3 Quantifiers

- `for_all approvals: int(0..3)` — Universal quantification over bounded integers
- `for_all suspended: bool` — Universal quantification over booleans
- `for_all breach: breach` — Universal quantification over breach actions (`ask`, `deny`, `freeze`)

### 7.4 Verification

Proofs are verified using SMT solvers (Z3) or proof assistants (Lean, Bend). The `by` clause is optional and serves as a hint.

---

## §8. Multi-Agent Seatbelt, Importers, Codegen, and Audit Packs

### 8.1 Multi-Agent Seatbelt (`ril seatbelt`)

The seatbelt is a **fail-closed hook** that intercepts file writes from AI coding agents and enforces governance rules BEFORE the write reaches disk.

**Installation:**
```sh
ril seatbelt install --agent claude-code    # Claude Code
ril seatbelt install --agent cursor         # Cursor
ril seatbelt install --agent codex          # GitHub Codex
ril seatbelt install --agent mcp            # MCP servers
ril seatbelt install --agent all            # All supported agents
```

**How it works:**
1. Intercepts file-write tool calls (Edit, Write, etc.)
2. Evaluates the write against `laws.ril` in the repository
3. Blocks writes that violate `forbid` rules
4. Requests approval for writes matching `ask` rules
5. Logs every decision to the tamper-evident audit ledger

**What it is NOT:**
- NOT an OS container or kernel sandbox (it's a tool-call hook)
- NOT a static analyzer (it enforces laws, not code quality)
- NOT a replacement for code review (it's a governance layer)

### 8.2 Importers (`ril import`)

Convert existing policies to RIL:

```sh
# Import Cedar policies
ril import --from cedar policy.cedar --out laws.ril

# Import CODEOWNERS
ril import --from codeowners CODEOWNERS --out laws.ril

# Import MCP policies
ril import --from mcp-policy policy.json --out laws.ril
```

### 8.3 Codegen (`ril codegen`)

Generate zero-dependency runtime guards in Rust or TypeScript:

```sh
ril codegen laws.ril --lang rust --out laws.rs
ril codegen laws.ril --lang ts --out laws.ts
```

**Generated guards:**
- Type-safe evaluation functions
- No external dependencies
- Identical verdict semantics to the reference evaluator
- Embeds canonical law set digest

### 8.4 Signed Audit Packs (`ril audit-pack`)

Generate cryptographically signed audit evidence for compliance frameworks:

```sh
# Generate audit pack (JSON + Markdown)
ril audit-pack laws.ril --framework soc2,iso27001,gdpr,hipaa,eu-ai-act --out audit.json --markdown audit.md

# Verify audit pack signature
ril verify-audit-pack audit.json
```

**What audit packs contain:**
- Complete law set with canonical digest
- Evidence of verification (test results, proof outputs, model-check traces)
- Mapping to compliance controls (EU AI Act Article 12, SOC 2 CC6.1, ISO/IEC 42001, etc.)
- Ed25519 signature over the entire pack
- Re-derivable from source (anyone with `laws.ril` can regenerate identical pack)

**What audit packs are NOT:**
- NOT automatic legal certification (they provide verifiable evidence, not legal judgment)
- NOT a substitute for auditor review (they're input to the audit process)
- NOT a guarantee of complete compliance (they prove what RIL verified, within stated bounds)

---

## §9. Honest Boundaries — What RIL Does NOT Prove

### 9.1 Seatbelt Limitations

**What `ril seatbelt` IS:**
- A fail-closed tool-call hook for supported AI agents
- Enforces `laws.ril` at every file write
- Logs decisions to tamper-evident audit ledger

**What it is NOT:**
- NOT an OS container (does not isolate network, filesystem, processes)
- NOT a kernel sandbox (agent can still bypass with unsupported tools)
- NOT protection against compromised agent harness (hook runs inside the agent's process)

**Attack surface:** An agent that gains raw filesystem access (via shell escape, native module, etc.) can bypass the seatbelt.

### 9.2 Machine Model Checking Limitations

**What `machine` verification DOES:**
- Exhaustively explores all reachable states in the declared state space
- Proves safety invariants and deadlock freedom for that bounded model
- Verifies liveness properties (strong fairness)

**What it does NOT:**
- NOT verification of arbitrary heap code (only the declared state/var space)
- NOT protection against implementation bugs outside the model (e.g., SQL injection in an action handler)
- NOT a substitute for property-based testing or formal proof of the full implementation

**Coverage:** Model checking proves properties about the protocol-level state machine, not the entire application.

### 9.3 Promise Runtime Limitations

**What `promise` DOES:**
- Tracks bounded temporal obligations at runtime
- Verifies `requires` preconditions against the audit log
- Monitors `invariant` violations
- Triggers `on_breach` on deadline expiry

**What it does NOT:**
- NOT verification that the underlying code correctly enforces the promise (that's tested separately)
- NOT protection against clock skew (uses local monotonic clock)
- NOT a substitute for distributed transaction protocols (promises are local to one RIL instance)

### 9.4 Audit Pack Limitations

**What `ril audit-pack` DOES:**
- Produces cryptographically signed, re-derivable evidence
- Maps verification results to compliance controls (EU AI Act Article 12, SOC 2, ISO/IEC 42001)
- Proves that RIL verified the stated properties

**What it does NOT:**
- NOT automatic legal certification (auditors and legal counsel must still review)
- NOT a guarantee of full compliance (compliance requires more than just this evidence)
- NOT protection against mis-specified laws (garbage in, garbage out)

**Use correctly:** Audit packs are **input to** an audit process, not a replacement for it.

### 9.5 Attribute Schema and Typo Detection

**Current state:**
- Attribute names in conditions are NOT validated against a schema (schema support is planned)
- Typos in unreferenced attribute names (e.g., `resource.amouunt` instead of `resource.amount`) are currently caught via:
  1. Inline `test` blocks that exercise the condition
  2. Differential checks between evaluators
  3. Runtime errors (fail-closed: typo in `forbid` → rule applies; typo in `permit` → rule does not apply)

**Future:** Attribute schema validation is planned for RIL 0.5+.

### 9.6 Coverage Boundaries

**What RIL records:**
- Every action that passes through `ril serve`, `ril hook`, or `ril mcp-gateway`
- Coverage map: which agents, tools, and repositories are governed

**What RIL does NOT record:**
- Actions that bypass RIL entirely (e.g., direct database access, unmonitored tools)
- Complete system activity (only governed actions are visible)

**Export semantics:** Absence of a record is never shown as "nothing happened". Coverage is explicitly stated in every export.

---

## §10. Offline Cryptographic Receipts

Every governed action recorded by `ril serve` / `ril hook` / `ril mcp-gateway` binds:

- `tenant`
- `action_id`
- `principal`
- `agent` (type, version)
- `model_claims`
- `decision` (verdict, deciding law IDs, errors)
- `law_set` (SHA-256 digest of canonical law set)
- `entity_sources` (SHA-256 digest of `entities.toml`)
- `entities_snapshot` (full entity attribute snapshot for replay)
- `approval_preview_digest`
- `effect`
- `outcome` (`done` | `denied` | `failed` | `unknown` | `reconciled`)

into an **append-only Merkle hash chain** signed with **Ed25519**, verifiable offline via:

```sh
ril verify-receipt receipt.json
```

**Replay:** Anyone with a receipt, the law set it names, and the entity snapshot can re-run the decision with the reference checker and MUST get the same verdict.

**Receipt guarantees:**
- Tamper-evident (hash chain)
- Non-repudiable (Ed25519 signature)
- Offline verifiable (no network required)
- Deterministic replay (same inputs → same verdict)

---

## §11. Conformance Suite

The canonical conformance suite lives in `conformance/` and defines RIL compatibility:

- `conformance/001-*.json` through `conformance/011-*.json`
- Each vector specifies: law set, action request, expected verdict, expected deciding laws, expected errors
- Any implementation claiming RIL 0.4 conformance MUST pass 100% of vectors
- Identical canonical digests, verdicts, and error maps required

**Run conformance:**
```sh
cargo test --test conformance
```

---

## §12. References and Further Reading

- [DESIGN.md](DESIGN.md) — Architecture and design principles
- [QUICKSTART.md](QUICKSTART.md) — 60-second governance quickstart
- [RECOVERY.md](RECOVERY.md) — Durable fleet state enrollment and cold restore
- [STANDARDS.md](../STANDARDS.md) — Verified engineering standards
- [Conformance Suite](../conformance/README.md) — Cross-engine compatibility vectors

---

## Appendix A: Complete Grammar (EBNF)

```ebnf
file        = header ( law | test | machine | promise | proof )* ;
header      = "ril" string "version" integer [ "extends" string ] ;

law         = "law" id says why on_clause rule* evidence* ;
says        = "says" string ;
why         = "why" string ;
on_clause   = "on" "action" verb "of" type ;
rule        = ( "permit" | "ask" | "forbid" ) [ "when" condition ] ;
evidence    = "evidence" ( "proved" "by" tool string [ "in" string ]
                        | "tested" "by" "command" string
                        | "watched" ) ;

test        = "test" id "for" string
              "principal" entity
              "resource" entity
              [ "context" record ]
              "expect" ( "allow" | "ask" | "hold" | "deny" ) ;

machine     = "machine" id
              "states" id ( "," id )*
              "initial" id
              "terminal" id ( "," id )*
              var*
              transition+
              invariant*
              eventually* ;
var         = "var" id ":" type "=" expr ;
transition  = "transition" id ":" id "->" id [ "when" expr ] [ "set" assignment ( "," assignment )* ] ;
assignment  = id "=" expr ;
invariant   = "invariant" id ":" expr ;
eventually  = "eventually" id ":" expr ;

promise     = "promise" id says why for_clause
              requires ensures invariant_list within on_breach evidence* ;
for_clause  = "for" string ;
requires    = "requires" string ( "," string )* ;
ensures     = "ensures" string ( "," string )* ;
invariant_list = "invariant" string ( "," string )* ;
within      = "within" duration ;
on_breach   = "on_breach" ( "ask" | "deny" | "freeze" ) ;

proof       = "proof" id "proves" string [ for_all ]* "assert" expr [ "by" prover ] ;
for_all     = "for_all" id ":" type ;

entity      = type "::" string record ;
record      = "{" [ field ( "," field )* ] "}" ;
field       = id ":" literal ;

condition   = expr ;
expr        = /* Cedar condition syntax, see §3.2 */ ;
type        = "bool" | "int" "(" integer ".." integer ")" | "breach" | id ;
duration    = integer ( "s" | "m" | "h" ) ;
verb        = id ;
tool        = "kani" | "verus" | "lean" | "cedar-analysis" | "quint" | "bend" | "tlaplus" ;
prover      = "auto" | "lean" | "bend" | "z3" ;

id          = [a-z] [a-z0-9-]* ;
string      = '"' ( [^"\\] | "\\" ( '"' | "\\" | "n" | "t" ) )* '"' ;
integer     = [0-9]+ ;
```

---

**End of RIL Specification 0.4**

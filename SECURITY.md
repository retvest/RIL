# Security Policy

## Reporting a Vulnerability

Do not open a public issue for vulnerabilities. Email **security@retvest.com** with subject prefix `[VULN]`.

We aim to reply within 72 hours.

## Scope

In scope for this repository (`ril-core`, the `ril` binary):

- `ril serve`, the HTTP service: harness tokens, platform-signed identity tokens, tenant and
  harness isolation, approvals and four eyes, execution claims, HTTPS, problem documents.
- The Claude Code and Codex hook adapters and the MCP gateway (stdio and streamable HTTP
  upstreams): fail-closed decisions, forwarding only allowed calls.
- The ledger and its record: append-only triggers, hash chains, seals, seal signatures, the file
  and Object Lock anchors, `ril verify` and `ril explain`.
- RIL Laws and Cedar policies: the laws parser, canonical form and digest, evaluation, entity
  reads, policy reload.
- Staged PostgreSQL writes, the coverage map and `ril export-otel` (what leaves the ledger).

Out of scope:

- Issuing identities and platform sessions (`retvest-platform`), the customer's PostgreSQL server,
  host, network and key custody, and the storage behind an anchor.
- The harnesses themselves (Claude Code, Codex, MCP servers) and what an allowed tool does.
- Retvest App, Sidekick, SDK and site surfaces, owned by their repositories.

## Data Handling

Do not commit customer data, provider responses, `.ril_runs/`, local vault
contents, private evidence refs, secrets, `.env` files, or generated package
artifacts. RIL proof artifacts can contain source paths and excerpts; keep local
proof runs under `.ril_runs/` or `/private/tmp`.

## Verification and Trust

### Binary Verification

RIL releases include `SHA256SUMS.txt` for binary integrity verification:

```sh
# Download one release's archive and its checksums. Pick the version and your platform:
# aarch64-apple-darwin, x86_64-unknown-linux-gnu or aarch64-unknown-linux-gnu (.tar.gz),
# or x86_64-pc-windows-gnu (.zip).
V=0.5.0
curl -LO https://github.com/retvest/RIL/releases/download/v$V/ril-$V-aarch64-apple-darwin.tar.gz
curl -LO https://github.com/retvest/RIL/releases/download/v$V/SHA256SUMS.txt

# Verify (macOS/Linux)
shasum -a 256 --ignore-missing -c SHA256SUMS.txt
```

### Receipt and Audit Pack Verification

RIL receipts and audit packs use **Ed25519 signatures** for tamper-evidence:

```sh
# Generate a seal signing key for your deployment; save the public key it prints as seal.pub.pem
ril keygen --out seal.key

# Verify a receipt
ril verify-receipt receipt.json --public-key seal.pub.pem

# Verify an audit pack
ril verify-audit-pack audit.json --public-key seal.pub.pem
```

**Public keys:** Keys are generated per deployment with `ril keygen`. Supply the deployment's public key with `--public-key` when running `ril verify-receipt` or `ril verify-audit-pack`.

### Conformance Verification

`conformance/001-*.json` through `conformance/011-*.json` are the normative cross-engine test vectors that define RIL compatibility (see [conformance/README.md](conformance/README.md)). Run them with `cargo test --test conformance` in the engine repository, or evaluate each vector's `.ril` source with `ril check`.

## Safe Harbor

Good-faith research that avoids data exfiltration, denial of service, and
unauthorized access is welcome. Give Retvest reasonable time to remediate before
public disclosure.

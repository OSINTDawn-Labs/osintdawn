# OSINTDawn Desktop — Implementation Plan

> **Execution method already supplied by the owner:** autonomous execution, no
> step-by-step approval. Required skill: `executing-plans`.

**Goal:** A real, local-first OSINT workstation: workspaces, cases, sources,
evidence vault with custody chain, entities/relationships, knowledge base with
wikilinks/backlinks, mind maps, whiteboard, timeline, structured analysis
(claims / competing hypotheses), Data Lab, search, reports, audit, retention,
backup/restore, diagnostics.

**Architecture:** React (JSX via `htm`, no TypeScript) frontend talking over a
token-guarded loopback HTTP API to a Node backend. The backend owns all file
system access, persistence, hashing, encryption and audit. Persistence is an
append-only, hash-chained, AES-free design: JSONL write-ahead log + snapshot,
encrypted at rest with XChaCha20-Poly1305 and Argon2id from `@noble` (MIT).
A Tauri shell is scaffolded for the future but cannot be built in this
environment (no Rust toolchain, no WebKitGTK/GTK dev libraries) and is
documented as a release gate.

**Tech Stack:** Node 22 (MIT), React 19 (MIT), `htm` (MIT), `@noble/hashes`
(MIT), `@noble/ciphers` (MIT), `fflate` (MIT), esbuild (dev, MIT).

**Spec:** owner's master prompt (conversation), summarized in
`docs/IMPLEMENTATION_STATUS.md`.

## Global Constraints

- No network at runtime; no telemetry; CSP restricts `connect-src` to self.
- MIT-only dependency policy; audit script must fail on unapproved licenses.
- No TypeScript. No Rust code claimed as verified unless compiled.
- Evidence files are never executed; import pipeline quarantines and sniffs.
- Timestamps are local UTC + timezone, never claimed as independent attestation.
- Never claim encryption "production ready" while the DB engine decision is open.
- Original user data is never deleted by migrations/tests/resets.
- UI in Brazilian Portuguese, i18n-ready.

## Review Focus

- Truncated/corrupted WAL after a crash: reopen must recover the last good
  transaction, never silently lose the previous one.
- Path traversal via imported file names (`../`, absolute paths, symlinks).
- Malformed CSV/XLSX/JSON: importer must reject with a clear error, no partial
  committed dataset.
- Wrong workspace password: unlock must fail closed, no plaintext written.
- Markdown containing raw HTML/`javascript:` links: renderer must escape first.

---

## Tasks

1. Repository governance: LICENSE (MIT), SECURITY.md, CONTRIBUTING.md,
   CODE_OF_CONDUCT.md, THIRD_PARTY_NOTICES.md, brand asset placeholders.
2. Core persistence: document store (collections, indexes, referential
   validation, transactions, WAL, snapshot, hash chain) + crash recovery tests.
3. Crypto: Argon2id KDF, XChaCha20-Poly1305 AEAD, key hierarchy, encrypted
   store wrapper, tamper tests.
4. Audit service: hash-chained audit events, verifier.
5. Workspaces service: create/open/lock/unlock/list/rename/archive/export.
6. Domain repositories: cases, sources, entities, relationships, claims,
   hypotheses, events, notes, tasks, mindmaps, whiteboards, datasets, reports.
7. Evidence vault: quarantine, MIME sniffing, SHA-256, encrypted object store,
   custody events, derivative links, verification, controlled export.
8. Import pipeline: CSV/TSV/JSON/JSONL/XLSX/Markdown/TXT, limits, formula
   neutralization on export, XXE-safe XML parsing.
9. Knowledge base: Markdown renderer (escape-first), wikilinks, backlinks,
   tags, versions.
10. Search: accent-folded tokenizer (pt-BR), inverted index, rebuild, saved
    searches.
11. Structured analysis: claim×evidence matrix, ACH, contradictions/gaps
    (suggestions only, human review).
12. Backup/restore: encrypted package, manifest, verification, restore into new
    workspace, crash safety.
13. Reports: template rendering, citations, immutable snapshot with hashes.
14. Retention/governance, diagnostics, settings.
15. HTTP API: token auth, path-scoped workspace, validation, audit on writes.
16. Frontend shell: sidebar, tabs, command palette, theme, context panel, status
    bar; module views wired to real API.
17. Tests: unit, integration, security, recovery.
18. License audit + SBOM + notices.
19. Tauri scaffold (unbuilt, clearly labelled) + packaging docs.
20. Documentation set + status/traceability/security reports.

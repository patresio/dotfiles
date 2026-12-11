---
name: database-engineering
description: Design and change relational databases safely — domain-to-schema modeling, constraints and integrity, transaction boundaries, indexes and query analysis, backward-compatible migrations (expand/contract), rollback and recovery, and protection of production data. Use when creating or altering tables, migrations or ORM models, writing or tuning queries, choosing keys/indexes/constraints, planning a data backfill, or when any change could touch real data. Provider-neutral.
---

# Database engineering

The database is the last line of defense for integrity and the hardest thing to undo. Model so illegal states cannot be stored; migrate so the old and new application versions both work during the rollout; never touch real data without a way back.

## 1. Model

- Start from the domain document: entities, their identity, lifecycle, invariants. One table per entity/relationship; one fact in one place. Denormalize only for a measured read need, and name the source of truth.
- Keys: a surrogate primary key (uuid/bigint identity) plus natural uniqueness as a `UNIQUE` constraint. Foreign keys always, with an explicit `ON DELETE` (RESTRICT by default; CASCADE only for owned children; SET NULL when the reference is optional).
- Encode rules in the schema: `NOT NULL` by default, `CHECK` for ranges/enums/state combinations, `UNIQUE` (partial when scoped, e.g. one active row per owner), exclusion constraints for overlaps. Money as integer minor units or `numeric`, never float. Timestamps as `timestamptz` UTC with `created_at`/`updated_at`. Enums via check/lookup table when values change often.
- Multi-tenant: `tenant_id` on every tenant-owned table, part of unique constraints and foreign keys (composite FK) so cross-tenant references are impossible; consider row-level security as defense in depth (see `security-engineering`).
- Soft delete or history only when required by a requirement (audit, undo, legal); then make queries and unique constraints aware of it.

## 2. Transactions and consistency

- One use case = one transaction; keep it short; no network calls inside. Pick the weakest isolation that preserves the invariant and enforce the invariant with a constraint or an atomic statement (`INSERT … ON CONFLICT`, `UPDATE … WHERE version = $n`, `SELECT … FOR UPDATE`) rather than read-then-write in application code.
- Retries must be safe: idempotency key (unique) or natural key. Deadlock avoidance: lock rows in a consistent order.

## 3. Queries and indexes

- Every foreign key and every `WHERE`/`ORDER BY` used by a hot path needs a supporting index; composite order = equality columns first, then range/sort. Partial indexes for status-filtered queues; covering indexes only when measured.
- Analyze before and after: `EXPLAIN (ANALYZE, BUFFERS)` on production-like data volume (generate it); look for seq scans on large tables, row-estimate errors, sorts spilling to disk, N+1 patterns. Record the before/after in the PR.
- Keyset pagination for large lists; avoid `OFFSET` deep pages, `SELECT *`, functions on indexed columns, and unbounded `IN` lists.

## 4. Migrations — backward-compatible by default (expand → migrate → contract)

1. **Expand**: add nullable column / new table / new index (`CREATE INDEX CONCURRENTLY` on large Postgres tables; set lock/statement timeouts). App code still works without it.
2. **Deploy** code that writes both and reads the new one with fallback.
3. **Backfill** in batches (bounded size, resumable, idempotent, off-peak, with progress logging), then add `NOT NULL`/constraints using the safe pattern (`ADD CONSTRAINT … NOT VALID` then `VALIDATE`).
4. **Contract** in a later release: drop old column/table only after nothing reads it.
- Renames and type changes are expand/contract, never in place. A migration is one reviewable file, deterministic, no data-dependent branching, tested from an empty database and from a copy of the previous schema.
- Follow the project's migration tool and naming (Prisma, Drizzle, Alembic, Flyway, Rails…); never hand-edit an applied migration; never mix schema and large data changes in one transaction.

## 5. Rollback and recovery

- For each migration write the down path or state explicitly why it is forward-only and what the recovery is (restore point, reverse backfill script, feature flag off). Before a destructive or large change: confirm a verified backup/branch/PITR point exists and record its identifier.
- Test: apply on a disposable copy (branch/clone/docker), run the application test suite, run the down path, re-apply.

## 6. Production data protection

- Never run write, DDL or delete statements against real data without explicit owner authorization in this task; read-only inspection first, with a transaction you roll back. Use a copy or a database branch for experiments. Never paste real rows, emails or documents into code, tests, commits or logs — use synthetic fixtures.
- Credentials from environment only; least-privilege roles (app role cannot DROP/ALTER); migrations run with a separate role.
- Secrets/PII columns: minimize, encrypt or hash where required, exclude from logs and backups shared outside the team.

## Validation checklist (report the evidence)

Schema diff reviewed · constraints cover each stated invariant (list them) · migration applied from scratch and from previous schema · down/recovery path tried · old app version still works against the new schema · EXPLAIN for new/changed hot queries · tests cover constraint violations and concurrent writers · no real data touched.

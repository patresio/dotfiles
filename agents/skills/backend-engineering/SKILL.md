---
name: backend-engineering
description: Implement APIs, services and business rules professionally — layering, input validation, error model, transactions, idempotency, authorization at the boundary, observability, configuration and tests at the public seam. Use when building or changing HTTP/RPC endpoints, server actions, services, jobs, integrations or business rules in any backend stack, or reviewing backend code for production readiness.
---

# Backend engineering

Work from the contract (requirements, API contract, ADR). If one is missing for a non-trivial change, write the three-line version into the task first. Pair with `tdd` for the loop, `database-engineering` for persistence, `security-engineering` for every endpoint that touches identity or data.

## Procedure for a new endpoint / use case

1. **Learn the project's way.** Find a similar existing endpoint end to end (route → validation → service → data → response → test) and copy its structure, naming, error format and logging. Consistency beats your preference.
2. **Write the failing test at the public seam** (HTTP request or service call with a real test database when the project has one): happy path, validation failure, unauthenticated, wrong role, other tenant/owner's object, duplicate/retry, not found.
3. **Boundary layer.** Parse and validate input against a schema (type, range, length, format, enum); reject unknown fields where the project does; never trust client-side checks, ids, prices, roles or ownership from the body. Output uses an explicit response shape — never return the persistence entity.
4. **Authorization.** Authenticate, then authorize the specific object and action (`can(user, action, resource)`), in the server code path, before reading or writing. Tenant/owner scoping goes into the query, not a post-filter.
5. **Service layer.** Business rules live here, expressed in domain terms, independent of HTTP. One use case = one transaction boundary: open it here, not in controllers or repositories. Keep side effects (email, webhooks, queues) after commit (outbox or after-commit hook) so a rollback never leaks them.
6. **Failure model.** Typed domain errors mapped to stable HTTP status + machine-readable code + safe message. Unexpected errors: log with correlation id, return generic 500. Timeouts and retries on every outbound call, with bounded backoff; idempotency key or natural uniqueness for any operation a client may retry (payments, submissions).
7. **Concurrency.** Decide the rule for simultaneous writers: unique constraint, optimistic version column, `SELECT … FOR UPDATE`, or an atomic `UPDATE … WHERE state = …`. Test it with two concurrent requests when the invariant matters.
8. **Observability.** Structured logs with request id and actor id (never secrets, tokens, full PII); metrics/health where the project has them; errors reach the project's error tracker.
9. **Config.** All environment-specific values from env/config with validation at startup; no secrets in code, logs or tests; `.env.example` updated with names only.
10. **Performance guardrails.** Pagination on every list; no N+1 (check the query count in a test or log); limits on body size, batch size and expensive filters.

## Validation (before reporting done)

- Run the affected test files and the project's type-check/lint; report real output.
- Exercise the endpoint for real once (curl/httpie or the test client) for the happy path and one forbidden path; show status codes.
- Re-read the diff for: any query not scoped by tenant/owner, any unvalidated input, any secret or token in logs, any side effect before commit, any list without a limit.
- Migrations or contract changes: confirm backward compatibility with the previous app version (`database-engineering`).

## Do not

Put business rules in controllers or SQL strings assembled by hand; swallow exceptions; return stack traces or internal ids' existence differences to unauthorized callers; add a dependency for something the standard library or existing stack already does; change public contracts without updating the contract document and callers.

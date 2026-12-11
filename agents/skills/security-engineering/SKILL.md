---
name: security-engineering
description: Apply security during design and implementation — threat modeling, authentication and sessions, authorization and object-level access control, tenant isolation, input validation, sensitive data exposure, secure errors, secrets management and security regression tests. Use when a feature handles identity, permissions, user data, uploads, payments, admin areas, external input or multi-tenant data; when asked to harden, audit or fix security; and before implementing any endpoint, form or query that crosses a trust boundary.
---

# Security engineering

Security is a property of the design and of every change, not a final review. Do the threat model before coding, put the controls in the code path that cannot be bypassed (the server), and prove each with a failing-then-passing test. An independent review receipt (`review`, `delegate`) is still required for security, authorization, tenant and schema changes; this skill makes that review find little.

## 1. Threat model (10 minutes, written in the task or the document)

1. List assets (data, money, admin power), actors (anonymous, user, other tenant's user, admin, internal service, attacker with a stolen token) and entry points (routes, forms, uploads, webhooks, jobs, CLI).
2. Draw trust boundaries. For each entry point crossing one, apply STRIDE quickly: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege. Write the abuse cases as concrete sentences ("a logged-in user changes `matchId` to another organizer's match").
3. Each abuse case gets: a control, the place it lives, and a test. Unmitigated cases become explicit pendências with the risk stated.

## 2. Controls to implement

- **Authentication**: use the platform/library mechanism (don't hand-roll crypto or sessions). Passwords: argon2id/bcrypt via library, rate limit and lockout/backoff on login, generic error messages, secure session cookies (`HttpOnly`, `Secure`, `SameSite`), rotation on login/privilege change, logout invalidates server-side, CSRF protection for cookie sessions. Admin areas: server-side check on every route and action, not just hidden UI.
- **Authorization (object-level)**: for every read/write, check the actor may perform *this action on this object* (ownership, role, tenant) in server code. Deny by default. Never accept ids/roles/prices/owner from the client as truth. Test IDOR: user A requests user B's id on every endpoint that takes an id.
- **Tenant isolation**: tenant id comes from the authenticated session, never the request; it is part of every query/unique key; cross-tenant tests for every endpoint; consider database row-level security as defense in depth.
- **Input validation**: schema validation at the boundary (type, size, range, format, allow-list); parameterized queries only; output encoding for the context (HTML/JS/URL); file uploads: allow-list type by content, size limit, random server name, stored outside the web root/with safe headers; SSRF: allow-list outbound hosts, block internal ranges; redirects: allow-list.
- **Sensitive data**: classify (credentials, tokens, PII, financial, minors); collect the minimum; encrypt in transit, protect at rest as required; never in URLs, logs, error messages, analytics, client bundles or test fixtures; explicit response DTOs; mask in admin UIs.
- **Secure errors**: same message/timing for "user not found" vs "wrong password"; 404 vs 403 consistent with the disclosure policy; no stack traces, SQL or internal paths to clients; log detail server-side with a correlation id.
- **Secrets**: only in environment/secret manager; `.env` ignored by git, `.env.example` with names; never printed, logged, committed or sent to tools; if one leaks, rotate first, then clean history. Check with a secret scanner and `git log -p` on suspicious paths when auditing.
- **Abuse resistance**: rate limits on auth, expensive and public write endpoints; request size limits; pagination caps; webhook signature verification and replay protection; security headers (CSP, HSTS, frame-ancestors, nosniff) on web apps.
- **Dependencies**: lockfile committed; `npm audit`/equivalent triaged; no new dependency for trivial needs.

## 3. Security regression tests (required with every control)

Write tests that fail without the control: unauthenticated → 401; wrong role → 403; other tenant/owner object → 403/404; invalid/oversized/malicious input → 4xx without side effects; mass-assignment of protected fields ignored; rate limit triggers; secrets absent from responses and logs (assert on serialized output). Keep them in the normal suite.

## 4. Auditing existing code ("corrija toda a segurança do backend")

1. Enumerate entry points mechanically (routes/handlers/actions/jobs) into a table: auth required? authorization check? tenant scoping? input validation? Use `graph-investigation` or `rg` on the framework's routing.
2. Fix by risk: missing authorization/tenant scoping → injection → secrets/PII exposure → authentication weaknesses → hardening. Each fix has its regression test and its row updated.
3. Record findings and decisions in the project's security document (create it if none exists); leave unrelated business logic alone.

## Do not

Rely on client-side checks, obscurity or UI hiding; disable a check to make a test pass; weaken branch protection or authorization for convenience; print or request real credentials; test against production or real user data.

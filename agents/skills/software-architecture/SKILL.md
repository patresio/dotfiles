---
name: software-architecture
description: Design and record software architecture — system and module boundaries, domain model, data ownership, API contracts, dependencies, alternatives with trade-offs, ADRs and diagrams — grounded in the existing code. Use when a feature crosses modules, a new service/module/integration is proposed, a technology choice or schema/API contract must be decided, a refactor changes structure, or an architecture document or ADR is requested or stale.
---

# Software architecture

Architecture is the set of decisions that are expensive to change. Make few, make them explicit, and make them fit the code that exists. Use `docs` for file locations and validation, `graph-investigation` to learn the real structure, `database-engineering` and `security-engineering` for those decisions.

## Method

1. **Map the existing system first.** Entry points, modules and their dependency direction, where data is owned, how it is deployed, the conventions in use. Use the code graph or `rg`; cite files. Existing constraints (framework, hosting, team size, conventions, ADRs already accepted) are inputs, not obstacles. Do not redesign what works.
2. **State the forces.** From the requirements: the 3–5 quality attributes that actually matter here (consistency of money? offline use? time to ship? tenant isolation?) in priority order. Everything else is not a driver.
3. **Draw the boundaries.** A module is defined by what it owns (data + rules), what it exposes (a small interface), what it hides. Dependencies point toward stable code (domain ← application ← adapters); no cycles; shared database tables only through one owner. If two modules always change together, they are one module.
4. **Model the domain.** Entities with identity and lifecycle, value objects, invariants stated as sentences, aggregates = the unit that must be consistent in one transaction. Name things with the glossary vocabulary. Draw the state machine for anything with a status.
5. **Define contracts before code.** For each API: resource/operation, request and response shapes, error model (codes, retryability), authentication/authorization requirement, idempotency, pagination/filtering, versioning and compatibility rule. For events/queues: schema, ordering, at-least-once handling.
6. **Generate real alternatives** (2–3, not strawmen), including "do nothing/extend what exists". Compare on the forces with concrete costs: migration effort, operational burden, lock-in, failure modes, what becomes impossible. Recommend one and say what would change your mind.
7. **Record it.** ADR (context, forces, alternatives, decision, consequences, status; `DECISAO_PENDENTE: <pergunta>` if only the owner can decide). Architecture doc (components, flows, data ownership, contracts, failure handling, security boundaries, deployment). Update, do not duplicate, the owning document.
8. **Plan the implementation order**: thin vertical slice first, then dependent slices; name independent parts that can proceed in parallel with disjoint paths, and which engineer/skill each needs. Migration/rollback strategy for anything that changes data or contracts.

## Diagrams

Mermaid in the document: component/context diagram (boundaries), sequence diagram for the 1–3 critical flows (include the failure branch), state diagram for lifecycles, ER diagram for owned data. One diagram answers one question; label arrows with what travels.

## Validation

- Every requirement lands on a component; every component traces to a requirement.
- Dependency check: no new cycle (`graph-investigation`, or import graph via the project's tooling).
- Walk each critical flow against the contracts: who authenticates, who authorizes, where is the transaction, what happens on timeout/retry/duplicate.
- Show the design against the code: list files/modules that change and anything the design assumes exists that does not.

## Do not

Introduce a service, queue, cache or framework without a force that demands it; choose by fashion; leave a decision implicit; write an ADR after the fact that hides the alternatives; design beyond the requested scope.

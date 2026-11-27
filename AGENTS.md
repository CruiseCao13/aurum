# AGENTS.md — Aurum engineering instructions

Read PRD.md and DESIGN_SYSTEM.md before changes. Latest explicit product requirements supersede older brainstorming. Owner is a non-developer product owner; make ordinary technical decisions independently and give concise evidence-based reports. Do not ask them to copy code or resolve routine technical choices.

## First task (V0.0 / V0.1)
1. Inspect repository and relevant upstream projects (Sure, Ghostfolio, Actual Budget, Securo) and reusable UI, charts, authentication and finance libraries. Verify source and license, recent maintenance, supported APIs, tests and actual reuse cost. Prefer a coherent architecture; do not run four full applications or force incompatible frameworks together. Record sources, licensing obligations and selected/rejected approaches in ARCHITECTURE.md and THIRD_PARTY_NOTICES.md. Verify market data rights separately.
2. Choose a small maintainable stack that can run and test in this environment and deploy a responsive PWA. Keep the financial core separate from UI and provider adapters. Document decision and dependency versions.
3. Build the V0.1 running prototype with synthetic fixture data, never real owner balances. Implement five navigation destinations plus clearly labeled mock login, functional settings (system/light/dark/Aurum, system/zh/en, SGD/USD/CNY), chart drill-down, basic persistent demo CRUD and capture review. Label mock integrations. Do not implement real authentication as a pretend security boundary; no real data until production safeguards are tested.
4. Run lint/typecheck, unit and integration tests, browser end-to-end tests and actual build/start. Capture screenshots of all main pages on mobile and desktop, all themes, language variants and failure states where feasible. Inspect visual quality, fix defects, repeat boundedly. Record actual results, commands, device sizes, limitations and artifacts. Do not claim screenshots/tests that weren't produced.
5. Deliver branch/PR and preview/run instructions if supported, summary of what's working, open issues and next steps. Stop before live credentials, paid resources or production release.

## Engineering process
Small coherent changes with regression tests; no unnecessary rewrites or multi-agent orchestration. Keep requirements, architecture, data model, roadmap, changelog and runbook aligned with code. Prefer built-in CI and standard GitHub feedback/issues over bespoke automation. Never change production automatically on feedback. Keep main usable; develop on branches and use reviewed PRs. Do not bypass failing tests or weaken tests to claim success. Report blockers rather than inventing results.

## Finance, privacy, security
Use exact monetary arithmetic, explicit currencies/timezones, deterministic calculations and canonical data model. Test transfers, broker equity double counting, duplicate imports, liabilities, receivables, FX and historical valuations. Use synthetic fixtures only in repo/CI. Never commit passwords, MFA secrets, brokerage keys, bank statements, personal balances, database dumps or tokens. Ignore sensitive files; use server-side secret storage and example placeholders. No public signup or public financial previews. No trading or order APIs. Validate untrusted documents and API responses; least privilege, secure sessions, authorization and backup/restore before production. Do not transmit user data to AI or external services without explicit approval.

## Reuse and licensing
Reuse mature components and proven business logic where practical; maintain provenance, notices and applicable license obligations. Do not copy proprietary code/assets or assume open-source licenses are interchangeable. Prefer source inspection and documented evaluation over speculation. Network unavailable: state limitation and continue only safe local work.

## Cost and execution bounds
US$500 is maximum proposed incremental development AI spend, not a spending authorization. Current stage: no extra paid usage; use existing capacity only. Do not purchase services, enable paid APIs, deploy production infrastructure or expand permissions without owner approval. Set task limits and at most three attempts for recurring failures before documenting blocker. If usage cannot be measured, say so; do not claim a hard cap is enforced by a soft alert. No uncontrolled agent loops.

## Definition of done
Actual code runs, relevant tests pass, visual evidence reviewed, docs updated, no secrets in changes; report exact failures and unverified assumptions. Release only after applicable acceptance gates. Owner needs only to evaluate product experience and approve major cost/security/production decisions.

## V0.1.1 / V0.2 delivery

Preserve PR #1. Commit preview feasibility, brand/Overview/Assets, remaining UI, and financial core as reversible review points. Verify actual production builds in Chromium and WebKit when available. Provide owner-accessible HTTPS only through a verified private route. An external service authorization or paid deployment needs explicit owner approval. Continue independent synthetic work while awaiting that decision. Record any preview or real-device limitation with the actual cause in the verification report.

## Round 3 engineering

Preserve the PR #2 branch and commit the audit, journal, import, reconciliation and UI independently. Use original synthetic inputs only. Financial regressions include balance invariants, idempotency, source ancestry, opposite movements at different dates, exact FX and report differences. Evidence unsupported by a parser remains explicitly marked. No AI or browser route can bypass the deterministic posting validator.

## Round 4 verification

Keep the PR #3 base untouched. Report parser and matching denominators against checked-in synthetic data. Check PDF upload through the bundled same-origin worker in Chromium and WebKit. Package only verified static output. No real financial input or cloud configuration changes are part of synthetic verification.

## Round 5 private foundation

Keep the deployed branch and its Access policy intact. Validate private changes in isolated Workerd with synthetic identity and data. Prove D1 batch rollback, concurrent revision safety, exact replay and independent recovery. Production resources, real documents, paid services and actual broker consent require a separate owner decision. Preserve the private API and ledger compatibility through releases, and label browser emulation and hosted tests separately.


## Staging changes and directory ownership

Keep shared financial calculations in `src/finance/`, authenticated IO in `src/server/` and UI components in `src/`. Declare D1 changes in numbered migrations and include them in independent SQLite restore. Keep synthetic test inputs in `tests/fixtures/`, public demo assets in `public/` and release evidence under `docs/`. Store generated build and test output in ignored directories. Before removing a seemingly unused module or asset, check all build modes, demo downloads, archived evidence and migration/restore entry points. Keep new release-blocking regressions in the existing Workers Builds gate defined in RELEASE_SPEC.md.

## Product lifecycle

Design user-facing data tools for repeatable long-term use. Keep backup, restore and reset entries visible with their prerequisites explained in context. Require isolated verification, selection of the target, a recovery copy of the current data and explicit confirmation for full-ledger replacement. Keep development-only cleanup in synthetic fixtures and provide durable audit records for product operations.

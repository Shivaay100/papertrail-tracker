# PaperTrail — Globeia engineering take-home

PaperTrail is a document-order operations app built with React, TypeScript, Express, Prisma and SQLite. It includes a ranked daily worklist, an operations dashboard, an audit trail and a customer-facing status page.

The visual direction takes general dashboard-layout cues from [Kiranism/next-shadcn-dashboard-starter](https://github.com/Kiranism/next-shadcn-dashboard-starter) (MIT)—especially clear navigation and table hierarchy. PaperTrail's styles and components are original; no template code or assets were copied.

## Run locally

Requirements: Node.js 20+ and npm. After cloning, run:

1. `npm install`
2. Copy `.env.example` to `.env`, then run `npm run db:setup` (PowerShell: `Copy-Item .env.example .env; npm run db:setup`; macOS/Linux: `cp .env.example .env && npm run db:setup`)
3. `npm run dev`

Open **http://localhost:5173**. The API runs at **http://localhost:4000**. Run tests with `npm test`.

## What is included

- Operations dashboard with open, late, at-risk and delivered counts; filter the order list by stage or health.
- A 10-order daily focus list. Its deterministic ranking is the starting point, not a mandate: search alternatives, swap picks, and reset to the recommended 10. The list is capped at ten, while every eligible order stays available to compare.
- Server-side validation for stage progression, hold reasons, resume behavior and delivered-order restrictions.
- Order history recording who changed what and when.
- Customer tracking requiring both order reference and email; the response excludes staff names, internal hold notes, history and priority scores.
- Automated tests for working-day calculations, late/at-risk boundaries, workflow transitions and recommendation eligibility.

## Business rules and assumptions

1. **Demo date:** `TODAY` is `2027-01-11` in `src/rules.ts`. Change it there to move the comparison date. This fixed clock is used for due-date health and demo workflow timestamps.
2. **Due dates:** Day 1 is the first Monday–Friday after receipt. Weekends are skipped; public holidays are not. Due dates use the original receipt date and service target, not the current stage date.
3. **At risk:** An undelivered order is at risk when due today or one/two working days away. Late means its due date has passed; late takes precedence.
4. **On hold:** Orders keep their prior stage in `heldFrom` and return to it on resume. A new hold requires a reason; delivered orders cannot be held or advanced. Imported PT-1009 has a missing reason and is preserved with a data-quality warning.
5. **Untidy data:** Emails are trimmed and lowercased on import and lookup. PT-1007 and PT-1008 remain distinct because they have different references.
6. **Prioritization:** Exclude delivered and held orders. Rank overdue orders first, then those due today/soon; a near customer `neededBy` date and later-stage quick win add smaller tie-breaking boosts. Ties resolve by due date then reference. Staff can override the suggested picks when they know more than the data.
7. **Identity:** A typed actor name is required for mutations, but it is not authentication. Production would need authenticated staff identities and authorization.

## Part 2 — how the 10 are picked (under 200 words)

The worklist excludes delivered orders and orders already on hold, because held work is blocked until someone resolves its reason. It ranks overdue orders first, with more overdue working days receiving a higher score. Next come orders due today or within two working days. A customer `neededBy` date within five working days adds a smaller urgency bonus. Finally, orders closer to completion receive a modest quick-win bonus. Ties resolve by due date and then reference, so the result is deterministic and each order has a plain-language reason.

This can pick badly when an order has an urgent visa appointment or a complex external dependency not represented by `neededBy` or the target date. The operator can swap the ranked suggestions for alternatives. Before building more, I would ask whether she wants to optimize for avoiding SLA breaches, meeting customer deadlines, unblocking held work, or maximizing completed orders—and how she wants those trade-offs weighted.

## New tool — personalize before submitting

This project uses **Prisma ORM** with SQLite. The schema, client setup and idempotent seed script are in place. The take-home asks you to name a tool you had never used before; only keep Prisma here if that is true for you. Explain how you learned it and one thing that confused you, or replace this section with the tool you genuinely learned while building.

## AI use

An AI assistant helped inspect and improve the existing project, implement the editable worklist, and check the workflow and prioritization edge cases. The initial recommendations endpoint returned only ten orders, which made it impossible to compare alternatives; I changed it to return the full ranked candidate list and kept the ten-order limit in the selection UI. I ran `npm test` (10 tests) and `npm run build` (TypeScript check and Vite production build). Before submitting, add the exact AI tools/prompts you used and any additional checks you personally performed.

## Unfinished / next steps

- Add authenticated staff accounts, role-based access, rate limiting and stronger customer lookup protections.
- Add pagination, concurrency-safe updates, API integration tests and browser end-to-end tests.
- Add deployment configuration and production database/secrets management.
- Record the requested 3–5 minute walkthrough and commit the work in meaningful increments.

**Time spent:** Replace this with your actual time before submission.

## Project structure

```text
prisma/schema.prisma   relational SQLite schema
prisma/seed.ts         imports the supplied sample data
orders.json            sample rows
src/rules.ts           due dates, status, transitions, prioritization
src/server.ts          Express API and server-side validation
src/App.tsx            React operations and customer views
src/styles.css         responsive dashboard styles
src/worklist.css       worklist selection styles
tests/rules.test.ts    business-rule tests
```

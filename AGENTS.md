# AGENTS.md

## Stack & Runtime
- **Language:** TypeScript (ESM, strict mode, erasable syntax only)
- **Runtime:** Node.js >= 22 (on this macOS workstation use `/opt/homebrew/bin` in `PATH`, which provides Node 25+)
- **Tests:** Native `node:test` + `node:assert/strict`

## Commands
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run test` — run unit/integration tests in `tests/**/*.test.ts`
- `npm run build` — emit compiled JS to `dist/`
- `npm run verify` — full required verification gate (`typecheck` + `test` + `build`)

## Directory Map
- `src/` — application source code (use explicit `.ts` relative imports)
- `tests/` — test files mirroring `src/` structure (`*.test.ts`)
- `specs/` — feature specifications written before implementation (`specs/<ISSUE-KEY>.md`)
- `WORKFLOW.md` — autonomous SDLC state machine, Linear board contract, and agent roles

## Conventions & Boundaries
- Keep functions small, typed, and deterministic; inject time/IO dependencies for testability.
- Every behavior change must include or update tests under `tests/`.
- Run `npm run verify` before opening or updating any Pull Request.
- Never commit secrets, `.env` files, or destructive production migrations.
- **Red zones (always require explicit human sign-off):** authentication/security logic, billing/payments, production database schema migrations, CI/CD deployment secrets.

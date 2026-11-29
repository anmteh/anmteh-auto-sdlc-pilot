# Spec: TON-5 — Pilot: Add lightweight HTTP server with /health and /metrics endpoints

## 1. Context & Goal
Currently `auto-sdlc-pilot` only exports `getHealthStatus()` (`src/health.ts`) and prints a single JSON snapshot from `src/index.ts`.

This feature adds a zero-dependency Node.js HTTP service built on native `node:http` with:
- A reusable `createServer()` module serving `GET /health` and `GET /metrics`
- Deterministic in-memory uptime and request metrics
- Configurable port (`PORT` env var, default `3000`) and graceful shutdown on `SIGINT`/`SIGTERM`
- Unit and integration tests using `node:test` on ephemeral ports (`0`)

This serves as the pilot end-to-end validation of the autonomous SDLC loop (Spec -> Atomic Tasks -> Isolated Worktree Coding -> Independent Review -> PR -> Unblocking).

## 2. Non-Goals
- External web frameworks or runtime dependencies (e.g., Express, Fastify, Prometheus client libraries)
- Authentication, authorization, TLS termination, or rate limiting
- Persistent storage, external telemetry exporters, or Prometheus text exposition format (JSON metrics only)
- Request body parsing, CORS headers, or additional business endpoints beyond `/health` and `/metrics`

## 3. Technical Design

### Modules / Files to Add or Modify
- `src/metrics.ts` (new) — deterministic in-memory `MetricsCollector`
- `src/server.ts` (new) — reusable `createServer()` using `node:http`
- `src/index.ts` (modify) — `parsePort()`, `startServer()`, CLI entrypoint, `SIGINT`/`SIGTERM` graceful shutdown
- `package.json` (modify) — add `"start": "node dist/index.js"` script
- `tests/metrics.test.ts` (new) — unit tests for metrics collector
- `tests/server.test.ts` (new) — HTTP integration tests on ephemeral port `0`
- `tests/index.test.ts` (new) — unit/integration tests for `parsePort()`, startup, and graceful shutdown

Existing `src/health.ts` and `tests/health.test.ts` remain backward-compatible and unchanged.

### Public Interfaces & Data Structures
All code must comply with repository TypeScript settings: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `erasableSyntaxOnly` (no enums or constructor parameter properties), and explicit `.ts` relative imports.

#### `src/metrics.ts`
```ts
export interface MetricsSnapshot {
  readonly uptimeSeconds: number;
  readonly startedAt: string;
  readonly totalRequests: number;
  readonly requestsByRoute: Readonly<Record<string, number>>;
  readonly requestsByStatus: Readonly<Record<string, number>>;
}

export interface MetricsCollector {
  recordRequest(route: string, statusCode: number): void;
  getSnapshot(): MetricsSnapshot;
}

export interface MetricsCollectorOptions {
  readonly now?: () => number;
}

export function createMetricsCollector(
  options?: MetricsCollectorOptions,
): MetricsCollector;
```
- `now` defaults to `Date.now`.
- `startedAtMs = now()` is captured on collector creation; `startedAt` is `new Date(startedAtMs).toISOString()`.
- `uptimeSeconds = Math.max(0, Number(((now() - startedAtMs) / 1000).toFixed(3)))`.
- `getSnapshot()` returns defensive shallow copies of `requestsByRoute` and `requestsByStatus`.

#### `src/server.ts`
```ts
import type { Server } from "node:http";
import type { MetricsCollector } from "./metrics.ts";

export interface CreateServerOptions {
  readonly now?: () => Date;
  readonly metrics?: MetricsCollector;
}

export function createServer(options?: CreateServerOptions): Server;
```
- If `options?.metrics` is omitted, defaults to `createMetricsCollector({ now: () => now().getTime() })` so an injected `now` drives both `/health` timestamps and `/metrics` uptime deterministically.
- Routing uses `new URL(req.url ?? "/", "http://localhost").pathname` (query strings ignored) and normalized `method = (req.method ?? "GET").toUpperCase()`:
  - `GET /health` -> `200`, `Content-Type: application/json; charset=utf-8`, body `getHealthStatus(now())`; records `("GET /health", 200)`.
  - `GET /metrics` -> `200`, `Content-Type: application/json; charset=utf-8`, body `metrics.getSnapshot()` (snapshot captured prior to recording the current request so counters reflect all preceding requests); synchronously records `("GET /metrics", 200)` immediately before `res.end()`.
  - Non-`GET` on `/health` or `/metrics` -> `405`, `Allow: GET`, JSON `{ error: "Method Not Allowed", method, path: pathname }`; records `("METHOD_NOT_ALLOWED", 405)`.
  - Unknown pathname -> `404`, JSON `{ error: "Not Found", path: pathname }`; records `("NOT_FOUND", 404)`.
  - Malformed `req.url` -> `400`, JSON `{ error: "Bad Request" }`; records `("BAD_REQUEST", 400)`.
  - Unexpected synchronous handler error -> `500`, JSON `{ error: "Internal Server Error" }`; records `("INTERNAL_ERROR", 500)`.
- Fixed route labels (`NOT_FOUND`, `METHOD_NOT_ALLOWED`, `BAD_REQUEST`, `INTERNAL_ERROR`) keep metric cardinality bounded against arbitrary client URLs.

#### `src/index.ts`
```ts
export interface StartServerOptions {
  readonly port?: number;
  readonly host?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly logger?: (message: string) => void;
  readonly errorLogger?: (message: string) => void;
  readonly signalTarget?: SignalTarget;
  readonly onExit?: (code: number) => void;
  readonly serverOptions?: CreateServerOptions;
}

export interface RunningServer {
  readonly server: Server;
  readonly host: string;
  readonly port: number;
  shutdown(signal?: string): Promise<void>;
}

export function parsePort(rawPort: string | undefined, defaultPort?: number): number;
export function startServer(options?: StartServerOptions): Promise<RunningServer>;
```
- `parsePort` defaults to `3000` when `rawPort` is `undefined` or whitespace-only, accepts integer strings in `[0, 65535]`, and throws `RangeError` otherwise.
- `startServer` binds `createServer(options?.serverOptions)` to `(port, host)` (default `host = "127.0.0.1"`), logs structured JSON `{ event: "server_started", host, port }`, registers `SIGINT`/`SIGTERM` handlers on `signalTarget` (default `process`), and exposes idempotent `shutdown(signal?)` that removes signal listeners, closes the server cleanly, and logs `{ event: "server_stopped", signal }`.
- Direct CLI execution is guarded by `process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href` so importing the module in tests has no side effects.

### Edge Cases & Error Handling
- Negative clock skew in metrics collector clamps `uptimeSeconds` to `0`.
- Query parameters on `/health?foo=1` and `/metrics?bar=2` resolve cleanly to `/health` and `/metrics`.
- Arbitrary unknown paths never grow `requestsByRoute` unboundedly (grouped under `NOT_FOUND`).
- Invalid `PORT` values (non-numeric, negative, float, `> 65535`) fail fast with `RangeError` (CLI logs error JSON and sets `process.exitCode = 1`).
- Repeated `SIGINT`/`SIGTERM` signals during shutdown reuse the in-flight close promise (idempotent) and detach listeners to prevent listener leaks in tests.

### Red-Zone Impact
None — zero external runtime dependencies, no auth/security logic, no billing/payments, no production DB migrations, no CI/CD secrets.

## 4. Acceptance Criteria
- [ ] `src/metrics.ts` provides a deterministic `createMetricsCollector()` tracking uptime, `startedAt`, `totalRequests`, `requestsByRoute`, and `requestsByStatus` with isolated snapshots.
- [ ] `src/server.ts` exports a zero-dependency `createServer()` using `node:http` serving `GET /health` (200 JSON), `GET /metrics` (200 JSON), `405` + `Allow: GET` on unsupported methods for known routes, and `404` JSON on unknown routes.
- [ ] `src/index.ts` configures `PORT` (default `3000`, validated `0..65535`) and `HOST` (default `127.0.0.1`), starts the server, and supports idempotent graceful shutdown on `SIGINT`/`SIGTERM`.
- [ ] `package.json` provides `"start": "node dist/index.js"`.
- [ ] Unit and integration tests in `tests/metrics.test.ts`, `tests/server.test.ts`, and `tests/index.test.ts` cover all endpoints, counters, error responses, port parsing, and graceful shutdown using ephemeral port `0`.
- [ ] `export PATH="/opt/homebrew/bin:$PATH" && npm run verify` passes with zero errors.

## 5. Verification Plan
- Each child task runs `export PATH="/opt/homebrew/bin:$PATH" && npm run verify` (`tsc --noEmit`, `node --experimental-strip-types --test 'tests/**/*.test.ts'`, `tsc -p tsconfig.build.json`) in its isolated worktree prior to PR creation.
- Integration tests bind to `127.0.0.1` on port `0` (ephemeral OS-assigned port) and always close servers in cleanup hooks so tests never conflict or hang.
- After all child tasks merge, `npm run verify` and a manual smoke run (`npm start`) confirm `/health` and `/metrics` respond as specified and exit cleanly on `SIGINT`.

## 6. Task Breakdown
1. **TON-6** — Implement deterministic metrics collector module (`src/metrics.ts`, `tests/metrics.test.ts`)
2. **TON-7** — Implement reusable HTTP server with `/health` and `/metrics` endpoints (`src/server.ts`, `tests/server.test.ts`) — Blocked by `TON-6`
3. **TON-8** — Wire CLI entrypoint with `PORT` config and graceful shutdown (`src/index.ts`, `package.json`, `tests/index.test.ts`) — Blocked by `TON-7`

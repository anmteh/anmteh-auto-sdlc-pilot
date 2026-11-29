import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createMetricsCollector,
  type MetricsCollector,
  type MetricsCollectorOptions,
  type MetricsSnapshot,
} from "../src/metrics.ts";

describe("createMetricsCollector", () => {
  it("returns an empty initial snapshot with ISO startedAt and zero uptime", () => {
    const startMs = Date.parse("2026-11-29T00:00:00.000Z");
    const options: MetricsCollectorOptions = { now: () => startMs };
    const collector: MetricsCollector = createMetricsCollector(options);

    const snapshot: MetricsSnapshot = collector.getSnapshot();

    assert.deepEqual(snapshot, {
      uptimeSeconds: 0,
      startedAt: "2026-11-29T00:00:00.000Z",
      totalRequests: 0,
      requestsByRoute: {},
      requestsByStatus: {},
    });
  });

  it("tracks deterministic uptimeSeconds and clamps negative clock skew to 0", () => {
    let currentMs = Date.parse("2026-11-29T12:00:00.000Z");
    const collector = createMetricsCollector({ now: () => currentMs });

    currentMs += 1234;
    assert.equal(collector.getSnapshot().uptimeSeconds, 1.234);

    currentMs += 2500.6;
    assert.equal(collector.getSnapshot().uptimeSeconds, 3.735);

    // Negative clock skew clamps to +0
    currentMs = Date.parse("2026-11-29T11:59:55.000Z");
    const skewedSnapshot = collector.getSnapshot();
    assert.equal(skewedSnapshot.uptimeSeconds, 0);
    assert.equal(Object.is(skewedSnapshot.uptimeSeconds, 0), true);

    // Tiny negative skew that rounds to -0.000 also clamps to +0
    currentMs = Date.parse("2026-11-29T12:00:00.000Z") - 0.1;
    const tinySkewSnapshot = collector.getSnapshot();
    assert.equal(Object.is(tinySkewSnapshot.uptimeSeconds, 0), true);
  });

  it("records request counts accurately across routes and status codes", () => {
    let currentMs = Date.parse("2026-11-29T01:00:00.000Z");
    const collector = createMetricsCollector({ now: () => currentMs });

    collector.recordRequest("GET /health", 200);
    collector.recordRequest("GET /health", 200);
    collector.recordRequest("GET /metrics", 200);
    collector.recordRequest("NOT_FOUND", 404);
    collector.recordRequest("METHOD_NOT_ALLOWED", 405);
    collector.recordRequest("NOT_FOUND", 404);

    currentMs += 500;

    assert.deepEqual(collector.getSnapshot(), {
      uptimeSeconds: 0.5,
      startedAt: "2026-11-29T01:00:00.000Z",
      totalRequests: 6,
      requestsByRoute: {
        "GET /health": 2,
        "GET /metrics": 1,
        NOT_FOUND: 2,
        METHOD_NOT_ALLOWED: 1,
      },
      requestsByStatus: {
        "200": 3,
        "404": 2,
        "405": 1,
      },
    });
  });

  it("isolates returned snapshots from external mutation and subsequent recordings", () => {
    const startMs = Date.parse("2026-11-29T02:00:00.000Z");
    const collector = createMetricsCollector({ now: () => startMs });

    collector.recordRequest("GET /health", 200);
    const firstSnapshot = collector.getSnapshot();

    // Mutate the returned snapshot maps externally
    const mutableRoutes = firstSnapshot.requestsByRoute as Record<string, number>;
    const mutableStatuses = firstSnapshot.requestsByStatus as Record<string, number>;
    mutableRoutes["GET /health"] = 999;
    mutableRoutes["INJECTED"] = 42;
    mutableStatuses["200"] = 999;
    mutableStatuses["500"] = 1;

    // Record another request after snapshot was taken
    collector.recordRequest("GET /metrics", 200);
    const secondSnapshot = collector.getSnapshot();

    assert.deepEqual(secondSnapshot, {
      uptimeSeconds: 0,
      startedAt: "2026-11-29T02:00:00.000Z",
      totalRequests: 2,
      requestsByRoute: {
        "GET /health": 1,
        "GET /metrics": 1,
      },
      requestsByStatus: {
        "200": 2,
      },
    });

    // Ensure firstSnapshot did not receive later internal updates
    assert.equal(firstSnapshot.totalRequests, 1);
    assert.equal(firstSnapshot.requestsByRoute["GET /metrics"], undefined);
    assert.equal(firstSnapshot.requestsByStatus["200"], 999);
    assert.equal(firstSnapshot.requestsByStatus["500"], 1);
  });

  it("uses Date.now by default when options or now are omitted", (t) => {
    let fakeNowMs = Date.parse("2026-11-29T03:00:00.000Z");
    t.mock.method(Date, "now", () => fakeNowMs);

    const collectorNoArgs = createMetricsCollector();
    const collectorEmptyOptions = createMetricsCollector({});

    fakeNowMs += 250;

    assert.deepEqual(collectorNoArgs.getSnapshot(), {
      uptimeSeconds: 0.25,
      startedAt: "2026-11-29T03:00:00.000Z",
      totalRequests: 0,
      requestsByRoute: {},
      requestsByStatus: {},
    });

    assert.deepEqual(collectorEmptyOptions.getSnapshot(), {
      uptimeSeconds: 0.25,
      startedAt: "2026-11-29T03:00:00.000Z",
      totalRequests: 0,
      requestsByRoute: {},
      requestsByStatus: {},
    });
  });

  it("handles Object.prototype property names safely as route labels", () => {
    const collector = createMetricsCollector({ now: () => 0 });

    collector.recordRequest("constructor", 200);
    collector.recordRequest("toString", 404);
    collector.recordRequest("__proto__", 400);

    const snapshot = collector.getSnapshot();
    assert.equal(snapshot.totalRequests, 3);
    assert.equal(snapshot.requestsByRoute["constructor"], 1);
    assert.equal(snapshot.requestsByRoute["toString"], 1);
    assert.equal(Object.getOwnPropertyDescriptor(snapshot.requestsByRoute, "__proto__")?.value, 1);
    assert.equal(Object.getPrototypeOf(snapshot.requestsByRoute), Object.prototype);
  });
});

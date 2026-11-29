import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getHealthStatus } from "../src/health.ts";

describe("getHealthStatus", () => {
  it("returns ok status with ISO timestamp", () => {
    const fixedDate = new Date("2026-11-29T00:00:00.000Z");
    const result = getHealthStatus(fixedDate);

    assert.deepEqual(result, {
      status: "ok",
      service: "auto-sdlc-pilot",
      timestamp: "2026-11-29T00:00:00.000Z",
    });
  });
});

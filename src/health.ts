export interface HealthStatus {
  readonly status: "ok";
  readonly service: string;
  readonly timestamp: string;
}

export function getHealthStatus(now: Date = new Date()): HealthStatus {
  return {
    status: "ok",
    service: "auto-sdlc-pilot",
    timestamp: now.toISOString(),
  };
}

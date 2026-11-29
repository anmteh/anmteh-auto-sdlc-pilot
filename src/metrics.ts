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
): MetricsCollector {
  const now = options?.now ?? Date.now;
  const startedAtMs = now();
  const startedAt = new Date(startedAtMs).toISOString();

  let totalRequests = 0;
  const requestsByRoute = new Map<string, number>();
  const requestsByStatus = new Map<string, number>();

  return {
    recordRequest(route: string, statusCode: number): void {
      const statusKey = String(statusCode);
      totalRequests += 1;
      requestsByRoute.set(route, (requestsByRoute.get(route) ?? 0) + 1);
      requestsByStatus.set(statusKey, (requestsByStatus.get(statusKey) ?? 0) + 1);
    },

    getSnapshot(): MetricsSnapshot {
      const elapsedSeconds = Number(((now() - startedAtMs) / 1000).toFixed(3));
      const uptimeSeconds = Math.max(0, elapsedSeconds);

      return {
        uptimeSeconds,
        startedAt,
        totalRequests,
        requestsByRoute: Object.fromEntries(requestsByRoute),
        requestsByStatus: Object.fromEntries(requestsByStatus),
      };
    },
  };
}

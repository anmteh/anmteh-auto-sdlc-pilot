import { getHealthStatus } from "./health.ts";

export function main(): void {
  const health = getHealthStatus();
  console.log(JSON.stringify(health));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

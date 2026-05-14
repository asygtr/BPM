const baseUrl = process.env.LOAD_TEST_BASE_URL ?? "http://localhost:3000";
const concurrency = Number(process.env.LOAD_TEST_CONCURRENCY ?? "10");
const durationSeconds = Number(process.env.LOAD_TEST_DURATION_SECONDS ?? "20");
const cookieHeader = process.env.LOAD_TEST_COOKIE ?? "";
const targets = (process.env.LOAD_TEST_TARGETS ?? "/api/health,/api/search/global?q=yazici")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

if (!Number.isFinite(concurrency) || concurrency <= 0) {
  throw new Error("LOAD_TEST_CONCURRENCY must be a positive number.");
}

if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
  throw new Error("LOAD_TEST_DURATION_SECONDS must be a positive number.");
}

if (targets.length === 0) {
  throw new Error("At least one target path must be provided.");
}

const endAt = Date.now() + durationSeconds * 1000;
const samples = [];

function pickTarget(index) {
  return targets[index % targets.length];
}

async function worker(workerIndex) {
  let requestIndex = 0;

  while (Date.now() < endAt) {
    const path = pickTarget(requestIndex + workerIndex);
    const started = performance.now();
    let ok = false;
    let status = 0;

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: cookieHeader
          ? {
              cookie: cookieHeader,
            }
          : undefined,
      });
      ok = response.ok;
      status = response.status;
      await response.arrayBuffer();
    } catch {
      ok = false;
    } finally {
      samples.push({
        path,
        ok,
        status,
        durationMs: performance.now() - started,
      });
    }

    requestIndex += 1;
  }
}

await Promise.all(Array.from({ length: concurrency }, (_, index) => worker(index)));

const total = samples.length;
const failures = samples.filter((sample) => !sample.ok).length;
const durations = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
const p50 = percentile(durations, 0.5);
const p95 = percentile(durations, 0.95);
const p99 = percentile(durations, 0.99);
const average = durations.reduce((sum, value) => sum + value, 0) / Math.max(total, 1);

console.log(JSON.stringify({
  baseUrl,
  concurrency,
  durationSeconds,
  totalRequests: total,
  failures,
  successRate: total > 0 ? Number((((total - failures) / total) * 100).toFixed(2)) : 0,
  averageMs: round(average),
  p50Ms: round(p50),
  p95Ms: round(p95),
  p99Ms: round(p99),
  targets,
}, null, 2));

function percentile(values, ratio) {
  if (values.length === 0) {
    return 0;
  }

  const index = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * ratio) - 1));
  return values[index];
}

function round(value) {
  return Math.round(value * 100) / 100;
}

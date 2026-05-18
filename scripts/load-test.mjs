const baseUrl = process.env.LOAD_TEST_BASE_URL ?? "http://localhost:3000";
const concurrency = Number(process.env.LOAD_TEST_CONCURRENCY ?? "10");
const durationSeconds = Number(process.env.LOAD_TEST_DURATION_SECONDS ?? "20");
const cookieHeader = process.env.LOAD_TEST_COOKIE ?? "";
const scenarioName = process.env.LOAD_TEST_SCENARIO ?? "mixed";
const thinkTimeMs = Number(process.env.LOAD_TEST_THINK_TIME_MS ?? "0");
const customTargets = (process.env.LOAD_TEST_TARGETS ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

if (!Number.isFinite(concurrency) || concurrency <= 0) {
  throw new Error("LOAD_TEST_CONCURRENCY must be a positive number.");
}

if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
  throw new Error("LOAD_TEST_DURATION_SECONDS must be a positive number.");
}

if (!Number.isFinite(thinkTimeMs) || thinkTimeMs < 0) {
  throw new Error("LOAD_TEST_THINK_TIME_MS must be zero or a positive number.");
}

const scenarios = {
  health: [
    { path: "/api/health", weight: 1, label: "health" },
  ],
  search: [
    { path: "/api/search/global?q=yazici", weight: 2, label: "search-yazici" },
    { path: "/api/search/global?q=izin", weight: 1, label: "search-izin" },
    { path: "/api/search/global?q=departman", weight: 1, label: "search-departman" },
  ],
  dashboard: [
    { path: "/", weight: 4, label: "home" },
    { path: "/tickets", weight: 2, label: "tickets" },
    { path: "/incoming-tickets", weight: 2, label: "incoming" },
    { path: "/request", weight: 1, label: "request-form" },
    { path: "/api/search/global?q=yazici", weight: 1, label: "search-yazici" },
  ],
  mixed: [
    { path: "/", weight: 4, label: "home" },
    { path: "/tickets", weight: 2, label: "tickets" },
    { path: "/incoming-tickets", weight: 2, label: "incoming" },
    { path: "/request", weight: 1, label: "request-form" },
    { path: "/api/search/global?q=yazici", weight: 2, label: "search-yazici" },
    { path: "/api/search/global?q=izin", weight: 1, label: "search-izin" },
    { path: "/api/health", weight: 1, label: "health" },
  ],
};

const selectedTargets =
  customTargets.length > 0
    ? customTargets.map((path) => ({ path, weight: 1, label: path }))
    : scenarios[scenarioName];

if (!selectedTargets?.length) {
  throw new Error(`Unknown scenario '${scenarioName}'. Available scenarios: ${Object.keys(scenarios).join(", ")}`);
}

const weightedTargets = expandTargets(selectedTargets);
const endAt = Date.now() + durationSeconds * 1000;
const samples = [];
const pathStats = new Map();
const warnings = [];

if (!cookieHeader && selectedTargets.some((target) => isLikelyProtectedPath(target.path))) {
  warnings.push(
    "LOAD_TEST_COOKIE tanimli degil. Korumali endpoint ve sayfalarda sonuc gercek oturum trafigini temsil etmeyebilir."
  );
}

function expandTargets(targets) {
  return targets.flatMap((target) => Array.from({ length: Math.max(1, target.weight) }, () => target));
}

function pickTarget(index) {
  return weightedTargets[index % weightedTargets.length];
}

async function worker(workerIndex) {
  let requestIndex = 0;

  while (Date.now() < endAt) {
    const target = pickTarget(requestIndex + workerIndex);
    const started = performance.now();
    let ok = false;
    let status = 0;
    let errorMessage = null;

    try {
      const response = await fetch(`${baseUrl}${target.path}`, {
        headers: buildHeaders(),
      });
      ok = response.ok;
      status = response.status;
      await response.arrayBuffer();
    } catch (error) {
      ok = false;
      errorMessage = error instanceof Error ? error.message : "Unknown fetch error";
    } finally {
      const durationMs = performance.now() - started;
      const sample = {
        path: target.path,
        label: target.label,
        ok,
        status,
        durationMs,
        errorMessage,
      };

      samples.push(sample);
      recordPathSample(sample);
    }

    requestIndex += 1;

    if (thinkTimeMs > 0) {
      await sleep(thinkTimeMs);
    }
  }
}

function buildHeaders() {
  return cookieHeader
    ? {
        cookie: cookieHeader,
      }
    : undefined;
}

function recordPathSample(sample) {
  const current = pathStats.get(sample.path) ?? {
    label: sample.label,
    total: 0,
    failures: 0,
    durations: [],
    statuses: new Map(),
  };

  current.total += 1;
  if (!sample.ok) {
    current.failures += 1;
  }
  current.durations.push(sample.durationMs);
  current.statuses.set(sample.status, (current.statuses.get(sample.status) ?? 0) + 1);
  pathStats.set(sample.path, current);
}

function summarizePathStats() {
  return Array.from(pathStats.entries()).map(([path, stats]) => {
    const durations = stats.durations.slice().sort((a, b) => a - b);
    return {
      path,
      label: stats.label,
      totalRequests: stats.total,
      failures: stats.failures,
      successRate: stats.total > 0 ? round(((stats.total - stats.failures) / stats.total) * 100) : 0,
      averageMs: round(durations.reduce((sum, value) => sum + value, 0) / Math.max(stats.total, 1)),
      p95Ms: round(percentile(durations, 0.95)),
      p99Ms: round(percentile(durations, 0.99)),
      statuses: Object.fromEntries(Array.from(stats.statuses.entries()).sort((a, b) => a[0] - b[0])),
    };
  });
}

await Promise.all(Array.from({ length: concurrency }, (_, index) => worker(index)));

const total = samples.length;
const failures = samples.filter((sample) => !sample.ok).length;
const durations = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
const p50 = percentile(durations, 0.5);
const p95 = percentile(durations, 0.95);
const p99 = percentile(durations, 0.99);
const average = durations.reduce((sum, value) => sum + value, 0) / Math.max(total, 1);

console.log(
  JSON.stringify(
    {
      baseUrl,
      scenario: scenarioName,
      concurrency,
      durationSeconds,
      thinkTimeMs,
      totalRequests: total,
      failures,
      successRate: total > 0 ? round(((total - failures) / total) * 100) : 0,
      requestsPerSecond: round(total / durationSeconds),
      averageMs: round(average),
      p50Ms: round(p50),
      p95Ms: round(p95),
      p99Ms: round(p99),
      likelyAuthIssue: hasLikelyAuthIssue(),
      warnings,
      targets: selectedTargets,
      perPath: summarizePathStats(),
      sampleErrors: samples.filter((sample) => sample.errorMessage).slice(0, 10),
    },
    null,
    2
  )
);

function hasLikelyAuthIssue() {
  const unauthorizedCount = samples.filter((sample) => sample.status === 401).length;
  return unauthorizedCount > 0 && unauthorizedCount === failures;
}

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLikelyProtectedPath(path) {
  return (
    path === "/" ||
    path.startsWith("/tickets") ||
    path.startsWith("/incoming-tickets") ||
    path.startsWith("/request") ||
    path.startsWith("/api/search/") ||
    path.startsWith("/api/admin/")
  );
}

type MetricAggregate = {
  count: number;
  totalMs: number;
  avgMs: number;
  maxMs: number;
  minMs: number;
  lastMs: number;
  lastAt: string;
};

type SlowEvent = {
  key: string;
  durationMs: number;
  recordedAt: string;
  meta?: Record<string, string | number | boolean | null>;
};

type PerformanceStore = {
  metrics: Map<string, MetricAggregate>;
  slowEvents: SlowEvent[];
  startedAt: string;
};

const MAX_SLOW_EVENTS = 120;
const SLOW_QUERY_MS = 250;
const SLOW_OPERATION_MS = 400;

const globalPerformanceStore = globalThis as typeof globalThis & {
  __iticketPerformanceStore?: PerformanceStore;
};

function getStore() {
  if (!globalPerformanceStore.__iticketPerformanceStore) {
    globalPerformanceStore.__iticketPerformanceStore = {
      metrics: new Map(),
      slowEvents: [],
      startedAt: new Date().toISOString(),
    };
  }

  return globalPerformanceStore.__iticketPerformanceStore;
}

function clampSlowEvents(events: SlowEvent[]) {
  if (events.length > MAX_SLOW_EVENTS) {
    events.splice(0, events.length - MAX_SLOW_EVENTS);
  }
}

export function recordMetric(
  key: string,
  durationMs: number,
  meta?: Record<string, string | number | boolean | null>
) {
  const store = getStore();
  const current = store.metrics.get(key);
  const nextCount = (current?.count ?? 0) + 1;
  const nextTotal = (current?.totalMs ?? 0) + durationMs;

  store.metrics.set(key, {
    count: nextCount,
    totalMs: round(nextTotal),
    avgMs: round(nextTotal / nextCount),
    maxMs: round(Math.max(current?.maxMs ?? 0, durationMs)),
    minMs: round(
      current ? Math.min(current.minMs, durationMs) : durationMs
    ),
    lastMs: round(durationMs),
    lastAt: new Date().toISOString(),
  });

  if (durationMs >= SLOW_OPERATION_MS) {
    store.slowEvents.push({
      key,
      durationMs: round(durationMs),
      recordedAt: new Date().toISOString(),
      meta,
    });
    clampSlowEvents(store.slowEvents);
  }
}

export async function timeAsync<T>(
  key: string,
  fn: () => Promise<T>,
  meta?: Record<string, string | number | boolean | null>
) {
  const started = performance.now();
  try {
    return await fn();
  } finally {
    recordMetric(key, performance.now() - started, meta);
  }
}

export function recordPrismaQuery(params: {
  model?: string | null;
  action?: string | null;
  durationMs: number;
  query?: string | null;
}) {
  const key = `db.${params.model ?? "raw"}.${params.action ?? "query"}`;
  recordMetric(key, params.durationMs, {
    model: params.model ?? "raw",
    action: params.action ?? "query",
  });

  if (params.durationMs >= SLOW_QUERY_MS) {
    const store = getStore();
    store.slowEvents.push({
      key: "db.slow-query",
      durationMs: round(params.durationMs),
      recordedAt: new Date().toISOString(),
      meta: {
        model: params.model ?? "raw",
        action: params.action ?? "query",
        queryPreview: truncate(params.query ?? "", 180),
      },
    });
    clampSlowEvents(store.slowEvents);
  }
}

export function getPerformanceSnapshot() {
  const store = getStore();

  return {
    startedAt: store.startedAt,
    metricCount: store.metrics.size,
    metrics: Array.from(store.metrics.entries())
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => b.avgMs - a.avgMs),
    slowEvents: [...store.slowEvents].reverse(),
  };
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function truncate(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1)}...`;
}

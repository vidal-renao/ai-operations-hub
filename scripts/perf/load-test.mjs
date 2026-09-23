#!/usr/bin/env node

const baseUrl = process.env.PERF_BASE_URL?.replace(/\/$/, '');
const tenantSlug = process.env.PERF_TENANT_SLUG;
const sessionCookie = process.env.PERF_SESSION_COOKIE;
const apiKey = process.env.PERF_API_KEY;
const requests = Number(process.env.PERF_REQUESTS ?? 100);
const concurrency = Number(process.env.PERF_CONCURRENCY ?? 10);

if (!baseUrl) {
  console.error('PERF_BASE_URL is required.');
  process.exit(2);
}

function p95(values) {
  if (values.length === 0) return Infinity;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

async function runScenario(name, url, options, thresholdMs) {
  const timings = [];
  let failures = 0;
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor++;
      if (index >= requests) return;
      const start = performance.now();
      try {
        const response = await fetch(url, { redirect: 'manual', ...options });
        const elapsed = performance.now() - start;
        if (response.status >= 200 && response.status < 400) timings.push(elapsed);
        else failures++;
        await response.arrayBuffer();
      } catch {
        failures++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));
  const value = p95(timings);
  const passed = failures === 0 && value <= thresholdMs;
  console.log(JSON.stringify({ scenario: name, requests, concurrency, successes: timings.length, failures, p95Ms: Math.round(value), thresholdMs, passed }));
  return passed;
}

const scenarios = [];
if (tenantSlug && sessionCookie) {
  scenarios.push({
    name: 'dashboard',
    url: baseUrl + '/app/' + encodeURIComponent(tenantSlug) + '/dashboard',
    options: { headers: { cookie: sessionCookie } },
    thresholdMs: 1500,
  });
} else {
  console.warn('SKIP dashboard: PERF_TENANT_SLUG and PERF_SESSION_COOKIE are required for authenticated measurement.');
}

if (apiKey) {
  scenarios.push({
    name: 'search',
    url: baseUrl + '/api/v1/search?q=incident',
    options: { headers: { authorization: 'Bearer ' + apiKey } },
    thresholdMs: 800,
  });
} else {
  console.warn('SKIP search: PERF_API_KEY is required for tenant-scoped measurement.');
}

if (scenarios.length === 0) {
  console.error('No measurable NFR scenario is configured; refusing to report a false pass.');
  process.exit(2);
}

let ok = true;
for (const scenario of scenarios) {
  ok = (await runScenario(scenario.name, scenario.url, scenario.options, scenario.thresholdMs)) && ok;
}
process.exit(ok ? 0 : 1);

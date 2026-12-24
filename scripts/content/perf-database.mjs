// QA02: reproducible measurement of the 5,000-row database read target.
// Run alone (`npm run perf:database`), not inside the parallel unit suite,
// so CPU contention from other workers cannot decide the result.
//
//   PERF_SAMPLES=30 PERF_ROWS=5000 PERF_JSON=out.json npm run perf:database
import { rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import {
  createLargeDatabase,
  DATABASE_GET_TARGET_MS,
  LARGE_DATABASE_ROWS,
  sampleDatabaseGet,
  summarize,
} from './database-perf-fixture.mjs';

const rows = Number(process.env.PERF_ROWS ?? LARGE_DATABASE_ROWS);
const samples = Number(process.env.PERF_SAMPLES ?? 20);
const warmup = 3;
const load = os.loadavg()[0];
const cpus = os.availableParallelism?.() ?? os.cpus().length;

const { root, db, pageId, added, importMs } = await createLargeDatabase({
  rows,
});
try {
  if (added !== rows) throw new Error(`imported ${added} of ${rows} rows`);
  await sampleDatabaseGet(db, pageId, warmup, rows);
  const stats = summarize(await sampleDatabaseGet(db, pageId, samples, rows));
  const pass = stats.median < DATABASE_GET_TARGET_MS;
  const result = {
    rows,
    samples,
    warmup,
    targetMs: DATABASE_GET_TARGET_MS,
    importMs: Math.round(importMs),
    getMs: Object.fromEntries(
      Object.entries(stats).map(([k, v]) => [k, Number(v.toFixed(1))])
    ),
    loadavg1: Number(load.toFixed(2)),
    cpus,
    node: process.version,
    pass,
  };
  console.log(
    `database get, ${rows} rows: median ${result.getMs.median} ms, p95 ${result.getMs.p95} ms, min ${result.getMs.min} ms (target median < ${DATABASE_GET_TARGET_MS} ms; import ${result.importMs} ms; load ${result.loadavg1}/${cpus} cpus)`
  );
  if (load > cpus)
    console.warn(
      'warning: 1-minute load average exceeds CPU count; result may reflect contention, rerun on an idle machine'
    );
  if (process.env.PERF_JSON)
    await writeFile(
      process.env.PERF_JSON,
      `${JSON.stringify(result, null, 2)}\n`
    );
  if (!pass) process.exitCode = 1;
} finally {
  await rm(root, { recursive: true, force: true });
}

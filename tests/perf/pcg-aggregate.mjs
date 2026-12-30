// Summarize complete paired data while retaining every observation.
import { readFileSync, writeFileSync } from 'node:fs';
import { quantile, validatePaired } from './pcg-validation.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Provide paired.json and aggregate output');
const source = JSON.parse(readFileSync(input));
const { seeds, legacy } = validatePaired(source);
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const metrics = {
  readyMs: run => run.readyMs,
  frameMedianMs: (run, phase) => quantile(run[phase].frames, .5),
  frameP95Ms: (run, phase) => quantile(run[phase].frames, .95),
  frameMeanMs: (run, phase) => mean(run[phase].frames),
  frameCount: (run, phase) => run[phase].frames.length,
  fps: (run, phase) => 1000 / mean(run[phase].frames),
  elapsedMs: (run, phase) => run[phase].elapsedMs,
  taskSeconds: (run, phase) => run[phase].mainThreadTaskSeconds,
  pageP95Ms: (run, phase) => quantile(run[phase].pageUpdateMs, .95),
  callsMedian: (run, phase) => quantile(run[phase].drawing.map(d => d.calls), .5),
  trianglesMedian: (run, phase) => quantile(run[phase].drawing.map(d => d.triangles), .5),
  routeMeters: (run, phase) => run[phase].routeDistance,
};
const result = {
  source: input, hashes: source.hashes, pairs: source.pairs,
  instrumented: source.instrumented ?? null, legacySeedInventory: legacy, scenarios: {},
};
for (const seed of seeds) {
  const rows = source.runs.filter(row => row.seed === seed);
  const phases = result.scenarios[seed] = {};
  for (const phase of ['stationary', 'motion']) {
    phases[phase] = {};
    for (const [name, metric] of Object.entries(metrics)) {
      const values = [];
      for (let pair = 0; pair < source.pairs; pair++) {
        const base = rows.find(row => row.pair === pair && row.version === 'base').raw.runs[0];
        const candidate = rows.find(row => row.pair === pair && row.version === 'candidate').raw.runs[0];
        const a = metric(base, phase), b = metric(candidate, phase);
        if (!Number.isFinite(a) || !Number.isFinite(b)) {
          throw Error(`Missing ${name}: ${seed}/${pair}/${phase}`);
        }
        values.push({ pair, base: a, candidate: b, difference: b - a, ratio: a ? b / a : null });
      }
      const differences = values.map(value => value.difference);
      phases[phase][name] = {
        pairs: values, medianDifference: quantile(differences, .5),
        minDifference: quantile(differences, 0), maxDifference: quantile(differences, 1),
        medianRatio: quantile(values.map(value => value.ratio), .5),
      };
    }
  }
}
writeFileSync(output, JSON.stringify(result, null, 2) + '\n');

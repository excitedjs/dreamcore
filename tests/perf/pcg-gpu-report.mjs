// Query results are diagnostic only: group by run and phase before pairing.
import { readFileSync, writeFileSync } from 'node:fs';
import { quantile, validatePaired } from './pcg-validation.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Provide paired.json and output path');
const source = JSON.parse(readFileSync(input));
const { legacy } = validatePaired(source, { gpu: true });
const records = source.runs.map(row => {
  const gpu = row.raw.runs[0].gpu, groups = {};
  for (const sample of gpu.results) {
    const key = `${sample.phase}/${sample.label}`;
    (groups[key] ??= []).push(sample.ms);
  }
  return {
    pair: row.pair, seed: row.seed, version: row.version,
    available: gpu.available, disjoint: gpu.disjoint, pending: gpu.pending,
    groups: Object.fromEntries(Object.entries(groups).map(([key, values]) => [key, {
      samples: values.length, medianMs: quantile(values, .5), p95Ms: quantile(values, .95),
    }])),
  };
});
const pairs = [];
for (const base of records.filter(record => record.version === 'base')) {
  const candidate = records.find(record => record.version === 'candidate' &&
    record.pair === base.pair && record.seed === base.seed);
  for (const key of Object.keys(base.groups)) {
    const before = base.groups[key], after = candidate.groups[key];
    if (after) pairs.push({
      pair: base.pair, seed: base.seed, pass: key, base: before,
      candidate: after, differenceMs: after.medianMs - before.medianMs,
    });
  }
}
writeFileSync(output, JSON.stringify({
  source: input, hashes: source.hashes, legacySeedInventory: legacy,
  instrumented: true, records, pairs,
}, null, 2) + '\n');

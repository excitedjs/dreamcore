// Produce a compact table from a validated aggregate; raw paired values remain authoritative.
import { readFileSync } from 'node:fs';
import { quantile } from './pcg-validation.mjs';
const [file] = process.argv.slice(2);
if (!file) throw Error('Provide aggregate.json');
const data = JSON.parse(readFileSync(file));
if (!data.scenarios || !data.pairs) throw Error('Invalid aggregate');
const n = value => Number.isFinite(value) ? value.toFixed(2) : 'n/a';
const values = metric => {
  if (!metric?.pairs?.length || metric.pairs.length !== data.pairs) throw Error('Incomplete aggregate metric');
  return [quantile(metric.pairs.map(pair => pair.base), .5),
    quantile(metric.pairs.map(pair => pair.candidate), .5)];
};
const cell = metric => values(metric).map(n).join(' → ');
console.log('| Scene | Ready ms (base → candidate) | Stationary mean ms | Route mean ms | Route p95 ms | Route paired mean delta range ms |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const [scene, phases] of Object.entries(data.scenarios)) {
  const stat = phases.stationary, route = phases.motion;
  const changes = route.frameMeanMs.pairs.map(pair => pair.difference);
  console.log(`| ${scene} | ${cell(stat.readyMs)} | ${cell(stat.frameMeanMs)} | ${cell(route.frameMeanMs)} | ${cell(route.frameP95Ms)} | ${n(quantile(changes, 0))} to ${n(quantile(changes, 1))} |`);
}

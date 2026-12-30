// Inspect raw standalone runs, including failures and sample counts.
import { readFileSync } from 'node:fs';
import { quantile } from './pcg-validation.mjs';

const files = process.argv.slice(2);
if (!files.length) throw Error('Provide benchmark JSON files');
for (const file of files) {
  const source = JSON.parse(readFileSync(file));
  if (!Array.isArray(source.runs) || !source.runs.length) throw Error(`No runs in ${file}`);
  console.log('\n' + file, JSON.stringify(source.host), JSON.stringify(source.settings));
  for (const run of source.runs) {
    if (run.error) {
      console.log(JSON.stringify({ seed: run.seed, failure: run.error, errors: run.errors }));
      continue;
    }
    const phases = {};
    for (const phase of ['stationary', 'motion']) {
      const sample = run[phase];
      if (!sample?.frames?.length) throw Error(`Missing ${phase} frames in ${file}`);
      const meanMs = sample.frames.reduce((a, b) => a + b, 0) / sample.frames.length;
      phases[phase] = {
        count: sample.frames.length, elapsedMs: sample.elapsedMs ?? null,
        medianMs: quantile(sample.frames, .5), p95Ms: quantile(sample.frames, .95),
        meanMs, fps: 1000 / meanMs, taskSeconds: sample.mainThreadTaskSeconds,
        pageMedianMs: quantile(sample.pageUpdateMs, .5),
        pageP95Ms: quantile(sample.pageUpdateMs, .95),
        calls: quantile(sample.drawing.map(d => d.calls), .5),
        triangles: quantile(sample.drawing.map(d => d.triangles), .5),
        resident: quantile(sample.drawing.map(d => d.pages?.pages), .5),
        visible: quantile(sample.drawing.map(d => d.pages?.visible), .5),
        routeMeters: sample.routeDistance ?? null, workerRequests: sample.requests,
        stream: sample.stream,
      };
    }
    console.log(JSON.stringify({ seed: run.seed, readyMs: run.readyMs, phases }));
  }
}

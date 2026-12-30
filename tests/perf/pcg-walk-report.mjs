// Walking is a separate live-input protocol, not part of flight FPS statistics.
import { readFileSync, writeFileSync } from 'node:fs';
import { quantile, validatePaired } from './pcg-validation.mjs';
const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Provide paired walking manifest and output');
const source = JSON.parse(readFileSync(input));
validatePaired(source);
const runs = source.runs.map(row => {
  if (row.raw.settings.movement !== 'walk') throw Error('Manifest contains a non-walking run');
  const run = row.raw.runs[0], motion = run.motion, frames = motion.frames;
  if (row.seed !== 'dongfeng' && !motion.windowShifts?.length) throw Error('Walking run has no window shift');
  return {
    pair: row.pair, seed: row.seed, version: row.version,
    headless: row.raw.settings.headless, quality: run.settings.quality,
    viewport: run.settings.viewport, internalSize: run.settings.resolution,
    rayMode: run.settings.worldRays, pose: row.raw.settings.poseId,
    durationMs: motion.elapsedMs, samples: frames.length, distanceM: motion.routeDistance,
    meanMs: frames.reduce((a, b) => a + b, 0) / frames.length,
    medianMs: quantile(frames, .5), p95Ms: quantile(frames, .95),
    maxMs: Math.max(...frames), windowShifts: motion.windowShifts,
    eyeHeightRange: [Math.min(...motion.drawing.map(f => f.position[1] - f.floorY)),
      Math.max(...motion.drawing.map(f => f.position[1] - f.floorY))],
  };
});
writeFileSync(output, JSON.stringify({ source: input, hashes: source.hashes, runs }, null, 2) + '\n');

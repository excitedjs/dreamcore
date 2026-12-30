// Reject incomplete, failed or duplicated paired evidence before aggregating it.
export function validatePaired(source, { gpu = false } = {}) {
  if (!Number.isInteger(source.pairs) || source.pairs < 1 || !Array.isArray(source.runs)) {
    throw Error('Invalid paired manifest');
  }
  const legacy = !Array.isArray(source.seeds);
  if (legacy && process.env.ALLOW_LEGACY !== '1') {
    throw Error('Manifest predates explicit seed inventory; set ALLOW_LEGACY=1 to inspect it');
  }
  const seeds = legacy ? [...new Set(source.runs.map(row => row.seed))] : source.seeds;
  if (!seeds.length || new Set(seeds).size !== seeds.length) throw Error('Invalid seed inventory');
  for (const seed of seeds) {
    for (let pair = 0; pair < source.pairs; pair++) {
      for (const version of ['base', 'candidate']) {
        const matches = source.runs.filter(row => row.seed === seed && row.pair === pair && row.version === version);
        if (matches.length !== 1) throw Error(`Missing or duplicate row: ${seed}/${pair}/${version}`);
        const row = matches[0], run = row.raw?.runs?.[0];
        if (row.code !== 0 || row.raw?.runs?.length !== 1 || !run || run.error || run.errors?.length) {
          throw Error(`Failed raw run: ${seed}/${pair}/${version}`);
        }
        if (!['stationary', 'motion'].every(phase => Array.isArray(run[phase]?.frames) && run[phase].frames.length)) {
          throw Error(`Missing frame data: ${seed}/${pair}/${version}`);
        }
        if (gpu && (!run.gpu?.available || !Array.isArray(run.gpu.results) || !run.gpu.results.length)) {
          throw Error(`Missing GPU query data: ${seed}/${pair}/${version}`);
        }
      }
    }
  }
  if (source.runs.length !== seeds.length * source.pairs * 2) throw Error('Unexpected extra rows');
  return { seeds, legacy };
}

export function quantile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p, low = Math.floor(i), high = Math.ceil(i);
  return sorted[low] + (sorted[high] - sorted[low]) * (i - low);
}

// A local position without its anchor is not a world-space camera pose.
export function assertAbsolutePose(actual, { requested = null, reference = null } = {}) {
  if (!Array.isArray(actual?.position) || actual.position.length !== 3 ||
      !actual.position.every(Number.isFinite) || !Array.isArray(actual.anchor) ||
      actual.anchor.length !== 2 || !actual.anchor.every(Number.isInteger) ||
      !Number.isFinite(actual.worldX) || !Number.isFinite(actual.worldZ) ||
      !Number.isFinite(actual.yaw) || !Number.isFinite(actual.pitch)) {
    throw Error('Incomplete or non-finite camera position/anchor');
  }
  const expectedX = actual.position[0] + 36 * actual.anchor[0];
  const expectedZ = actual.position[2] + 36 * actual.anchor[1];
  if (Math.hypot(actual.worldX - expectedX, actual.worldZ - expectedZ) > 1e-6) {
    throw Error('Camera world position and anchor disagree');
  }
  if (requested) {
    if (![requested.worldX, requested.worldZ, requested.yaw, requested.pitch].every(Number.isFinite) ||
        Math.hypot(actual.worldX - requested.worldX, actual.worldZ - requested.worldZ) > .05 ||
        Math.abs(actual.yaw - requested.yaw) > .001 || Math.abs(actual.pitch - requested.pitch) > .001) {
      throw Error('Requested world camera pose could not be reproduced');
    }
  }
  if (reference) {
    assertAbsolutePose(reference);
    if (Math.hypot(actual.worldX - reference.worldX, actual.worldZ - reference.worldZ) > .05 ||
        Math.abs(actual.position[1] - reference.position[1]) > .05 ||
        actual.anchor.some((value, i) => value !== reference.anchor[i]) ||
        Math.abs(actual.yaw - reference.yaw) > .001 || Math.abs(actual.pitch - reference.pitch) > .001) {
      throw Error('Reference world camera pose, height or anchor mismatch');
    }
  }
}

// frames[i] is the interval between drawing[i] and drawing[i+1].
export function extractWindowShifts(frames, drawing) {
  if (!Array.isArray(frames) || !Array.isArray(drawing) || drawing.length !== frames.length + 1) {
    throw Error('Frame intervals and draw samples are misaligned');
  }
  return drawing.slice(1).flatMap((frame, i) => frame.moves !== drawing[i].moves ? [{
    index: i, intervalMs: frames[i], moves: frame.moves, position: frame.position,
  }] : []);
}

export function assertWalkGround(drawing, seeded) {
  if (!drawing.length || drawing.some(frame => frame.flying || !Number.isFinite(frame.floorY) ||
      !Array.isArray(frame.position) || !Number.isFinite(frame.position[1]) ||
      Math.abs(frame.position[1] - frame.floorY - 1.58) > .2 ||
      (seeded && frame.supported !== true))) {
    throw Error('Walking route lost ground support or eye height');
  }
}

// Pure invariants for pose validation, grounded walking, and shift/interval alignment.
import assert from 'node:assert/strict';
import { assertAbsolutePose, assertWalkGround, extractWindowShifts } from './pcg-validation.mjs';

const pose = { position: [2, 5.8, -3], anchor: [38, -3], worldX: 1370, worldZ: -111, yaw: -1.2, pitch: 0 };
assert.doesNotThrow(() => assertAbsolutePose(pose, { reference: { ...pose } }));
assert.throws(() => assertAbsolutePose({ ...pose, worldX: undefined }), /non-finite/);
assert.throws(() => assertAbsolutePose({ ...pose, worldZ: NaN }), /non-finite/);
assert.throws(() => assertAbsolutePose({ ...pose, anchor: [39, -3] }), /anchor disagree/);
assert.throws(() => assertAbsolutePose({ ...pose, position: [2, 6.1, -3] }, { reference: pose }), /height/);
assert.throws(() => assertAbsolutePose(pose, { requested: { worldX: NaN, worldZ: -111, yaw: -1.2, pitch: 0 } }), /Requested/);
const drawing = [
  { moves: 1, position: [0, 1.58, 0], floorY: 0, flying: false, supported: true },
  { moves: 2, position: [1, 1.58, 0], floorY: 0, flying: false, supported: true },
  { moves: 2, position: [2, 1.58, 0], floorY: 0, flying: false, supported: true },
  { moves: 3, position: [3, 1.58, 0], floorY: 0, flying: false, supported: true },
];
assert.deepEqual(extractWindowShifts([11, 29, 43], drawing).map(x => [x.index, x.intervalMs]), [[0, 11], [2, 43]]);
assert.throws(() => extractWindowShifts([11], drawing), /misaligned/);
assert.doesNotThrow(() => assertWalkGround(drawing, true));
assert.throws(() => assertWalkGround([{ ...drawing[0], floorY: 0, supported: false }], true), /support/);
assert.throws(() => assertWalkGround([{ ...drawing[0], position: [0, 2.2, 0] }], true), /height/);
console.log('PCG benchmark pose, ground and shift-index invariants pass');

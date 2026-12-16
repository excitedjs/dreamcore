"""Bake directional single-bounce diffuse transport from work/triangles.bin.

Run from the project root: work/.venv/Scripts/python.exe tools/bake/transport.py [rays]
Output: gzip of little-endian RGB565, texture 96 x 216 x 96, x fastest.
Each 24-voxel Y slab represents hours 6, 7.5, ..., 18. Decode normalized
RGB565 by squaring each channel and multiplying by ENCODING_SCALE. See the
sampling formula printed at the end. No direct sun or sky is included.
"""
import gzip
import sys
import time
from pathlib import Path

import numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

W, H, D = 96, 24, 96
PHASES = 9
N = int(sys.argv[1]) if len(sys.argv) > 1 else 512
if N < 1:
    raise ValueError('ray count must be positive')
SCALE = 0.5
MAX_DIST = 32.0
EPS = 0.035
T0 = time.monotonic()
tri = np.fromfile('work/triangles.bin', dtype=np.float32).reshape(-1, 12)
scene = EmbreeScene()
mesh = TriangleMesh(scene, np.ascontiguousarray(tri[:, :9].reshape(-1, 3, 3)))
# Vertex tint is supplied in the same gamma-like convention as trace.py.
albedo = np.clip(tri[:, 9:12] ** 2, 0, .74).astype('f')
z, y, x = np.indices((D, H, W), dtype=np.float32)
coords = np.stack((-82 + (x + .5) * 164 / W,
                   (y + .5) * 25.5 / H,
                   -82 + (z + .5) * 164 / D), axis=-1).reshape(-1, 3)
vol = np.zeros((len(coords), PHASES, 3), dtype=np.float32)
suns = []
for phase in np.linspace(0, np.pi, PHASES):
    v = np.array([.536 * np.cos(phase), 1.137 * np.sin(phase), -.884], dtype='f')
    suns.append(v / np.linalg.norm(v))
suns = np.array(suns)
# Uniform sphere sampling: average reflected radiance is the cosine-weighted
# irradiance of an isotropic receiver divided by pi.  The source Lambertian
# BRDF contributes rho/pi, cancelling the receiver's isotropic integral pi.
u = (np.arange(N, dtype='f') + .5) / N
sy = 1 - 2 * u
sr = np.sqrt(np.maximum(0, 1 - sy * sy))
base = np.arange(N, dtype='f') * np.float32(2.399963229728653)
chunk = 1024
for begin in range(0, len(coords), chunk):
    pos = coords[begin:begin + chunk]
    # A per-probe azimuth rotation decorrelates structured sampling errors.
    ids_probe = np.arange(begin, begin + len(pos), dtype=np.uint32)
    h = ids_probe * np.uint32(747796405) + np.uint32(2891336453)
    h = ((h >> ((h >> 28) + 4)) ^ h) * np.uint32(277803737)
    h = (h >> 22) ^ h
    angle = base[None, :] + (h.astype('f') / np.float32(4294967296.0) * np.float32(2*np.pi))[:, None]
    ray = np.stack((np.sin(angle) * sr, np.broadcast_to(sy, angle.shape),
                    np.cos(angle) * sr), axis=-1).reshape(-1, 3).astype('f')
    origin = np.repeat(pos, N, axis=0)
    result = scene.run(origin, np.ascontiguousarray(ray), output=1)
    distance = result['tfar']
    valid = (result['primID'] >= 0) & (distance > EPS) & (distance < MAX_DIST)
    if valid.any():
        idx = np.flatnonzero(valid)
        normal = result['Ng'][valid].copy()
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
        # Two-sided geometry: use the side seen by this probe.
        facing = np.einsum('ij,ij->i', normal, ray[valid])
        normal *= np.where(facing > 0, -1, 1)[:, None]
        point = origin[valid] + ray[valid] * distance[valid, None] + normal * EPS
        rho = albedo[result['primID'][valid]]
        # Smoothly remove far-field contributions, retaining full nearby energy.
        t = np.clip((MAX_DIST - distance[valid]) / 16., 0, 1)
        fade = t*t*(3-2*t)
        probe = idx // N
        for k, sun in enumerate(suns):
            cosine = normal @ sun
            active = cosine > 0
            if not active.any():
                continue
            points = np.ascontiguousarray(point[active])
            dirs = np.broadcast_to(sun, points.shape).copy()
            visibility = scene.run(points, dirs, query='DISTANCE') > 1.e6
            values = rho[active] * (fade[active] * cosine[active] * visibility / N)[:, None]
            np.add.at(vol[begin:begin + len(pos), k], probe[active], values)
    if begin % (chunk * 20) == 0:
        print('probes', begin, '/', len(coords), 'seconds', round(time.monotonic()-T0, 1), flush=True)

vol = vol.reshape(D, H, W, PHASES, 3)
# One small, geometry-aware neighbor filter. Each edge is traced in world space;
# contributions do not diffuse through a wall. Identical weights in every phase
# avoid temporal changes caused by the denoiser.
sumvol = vol.copy() * 4
weights = np.full((D, H, W, 1, 1), 4, dtype='f')
grid = coords.reshape(D, H, W, 3)
for axis in range(3):
    a = [slice(None)] * 3
    b = [slice(None)] * 3
    a[axis] = slice(0, -1)
    b[axis] = slice(1, None)
    a, b = tuple(a), tuple(b)
    pa = np.ascontiguousarray(grid[a].reshape(-1, 3))
    delta = np.ascontiguousarray((grid[b] - grid[a]).reshape(-1, 3))
    # Distance query is parametric: t=1 reaches the other probe.
    visible = (scene.run(pa, delta, query='DISTANCE') > .995).reshape(grid[a].shape[:-1] + (1, 1))
    sumvol[a] += vol[b] * visible
    sumvol[b] += vol[a] * visible
    weights[a] += visible
    weights[b] += visible
vol = sumvol / weights
print('linear range', float(vol.min()), float(vol.max()), 'clipped components', int((vol > SCALE).sum()), flush=True)
# Arrange slab index in Y: data[z, phase*H+y, x], x is fastest.
encoded = np.rint(np.sqrt(np.clip(vol / SCALE, 0, 1)) * np.array([31, 63, 31], dtype='f')).astype(np.uint16)
packed = (encoded[..., 0] << 11) | (encoded[..., 1] << 5) | encoded[..., 2]
packed = packed.transpose(0, 3, 1, 2).reshape(D, PHASES * H, W).astype('<u2')
raw = packed.tobytes()
out = Path('assets/sunbounce.gz')
out.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
assert gzip.decompress(out.read_bytes()) == raw
print('texture', W, H*PHASES, D, 'raw', len(raw), 'gzip', out.stat().st_size, flush=True)
for ix, iy, iz in [(48, 1, 48), (48, 12, 48), (24, 1, 24), (72, 1, 72), (48, 1, 24)]:
    print('probe', (ix, iy, iz), 'world', grid[iz, iy, ix].tolist(), 'phases 0,4,8', vol[iz, iy, ix, [0,4,8]].round(5).tolist(), flush=True)
print('elapsed', round(time.monotonic()-T0, 1), 'seconds', flush=True)


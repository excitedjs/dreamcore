"""Offline tileable Perlin and Worley noise for cloud density and edge erosion."""
import gzip
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter

rng = np.random.default_rng(1771998)
n = 96
xyz = (np.indices((n, n, n), dtype='f') + .5) / n
pts = np.ascontiguousarray(xyz.reshape(3, -1).T)

def perlin(freq):
    direction = rng.standard_normal((freq, freq, freq, 3)).astype('f')
    direction /= np.maximum(1.e-6, np.linalg.norm(direction, axis=-1, keepdims=True))
    scaled = xyz * freq
    cell = scaled.astype(np.int32)
    rel = scaled - cell
    t = rel**3 * (rel * (6 * rel - 15) + 10)
    energy = np.zeros((n,n,n), dtype='f')
    for b in np.ndindex(2,2,2):
        offsets = np.array(b, dtype=np.int32)[:,None,None,None]
        weight = np.where(offsets, t, 1.-t).prod(axis=0)
        vec = direction[tuple((cell + offsets) % freq)]
        energy += ((rel - offsets)*vec.transpose(3,0,1,2)).sum(axis=0) * weight
    return energy

def worley(freq):
    key = np.indices((freq,)*3).reshape(3,-1).T
    centers = (key + rng.random(key.shape)) / freq
    d = cKDTree(centers, boxsize=1.).query(pts, k=1, workers=6)[0]
    return 1. - np.clip(d.reshape((n,)*3) * freq, 0., 1.)

def normalize(x,sigma):
    return (x - x.mean()) * sigma / x.std() + .5

large = perlin(4)+.61*perlin(8)+.31*perlin(16)+.136*perlin(32)
w1,w2,w3,w4 = [worley(f) for f in (5,10,20,36)]
base = normalize(large + .44*w1 + .24*w2 + .115*w3, .186)
edge = normalize(.57*w2+.33*w3+.19*w4, .19)
out = (np.clip(np.stack([base,edge],axis=-1),0,1) * 255 + .5).astype('u1')
blob = gzip.compress(out.tobytes(), compresslevel=9, mtime=0)
Path('assets/cloudvolume.gz').write_bytes(blob)
print(out.shape, len(blob))


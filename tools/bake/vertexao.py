"""Bake short-range cosine-weighted visibility for the snapshot exported by vertexao.mjs."""
import gzip
import sys
import time
from pathlib import Path
import numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

RAYS = 32
RADIUS = 0.85
NORMAL_OFFSET = 0.025
INSET = 0.015


def directions(n):
    # Equal-weight cosine distribution, deterministic golden-angle azimuth.
    u = (np.arange(n, dtype=np.float32) + .5) / n
    angle = np.arange(n, dtype=np.float32) * 2.39996323
    return np.stack((np.sqrt(u)*np.cos(angle), np.sqrt(u)*np.sin(angle), np.sqrt(1-u)), axis=1)


def visibility(scene, positions, normals, inset):
    length = np.linalg.norm(normals, axis=1)
    normal = normals / np.maximum(length[:, None], 1e-12)
    # Project the inset into the tangent plane; cap it for tiny faces.
    inset = inset - normal * np.sum(inset * normal, axis=1)[:, None]
    ilen = np.linalg.norm(inset, axis=1)
    inset *= np.minimum(1, INSET / np.maximum(ilen, 1e-12))[:, None]
    origin = positions + inset + normal * NORMAL_OFFSET
    helper = np.zeros_like(normal)
    helper[np.arange(len(normal)), np.argmin(np.abs(normal), axis=1)] = 1
    tangent = np.cross(helper, normal)
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1)[:, None], 1e-12)
    bitangent = np.cross(normal, tangent)
    samples = directions(RAYS)
    ray = (tangent[:, None, :] * samples[None, :, 0, None] +
           bitangent[:, None, :] * samples[None, :, 1, None] +
           normal[:, None, :] * samples[None, :, 2, None]).reshape(-1, 3)
    origins = np.repeat(origin, RAYS, axis=0)
    distance = scene.run(np.ascontiguousarray(origins), np.ascontiguousarray(ray), query='DISTANCE')
    # Linear distance fade avoids a hard cutoff and double-darkening distant features.
    occlusion = np.clip(1 - distance / RADIUS, 0, 1).reshape(-1, RAYS).mean(axis=1)
    return 1 - occlusion


def self_test():
    # Starting just above the receiver must not intersect its own surface.
    scene = EmbreeScene()
    mesh = TriangleMesh(scene, np.array([[[-5,-5,0],[5,-5,0],[5,5,0]],[[-5,-5,0],[5,5,0],[-5,5,0]]], dtype=np.float32))
    position = np.array([[0,0,0]], dtype=np.float32)
    normal = np.array([[0,0,1]], dtype=np.float32)
    clear = visibility(scene, position, normal, np.zeros((1,3), dtype=np.float32))[0]
    assert clear == 1, clear
    print('Self-test own surface visibility', float(clear), flush=True)
    # A broad plate above a receiver must darken it; a distant plate must not.
    for height, expected in [(0.2, True), (2.0, False)]:
        scene = EmbreeScene()
        mesh = TriangleMesh(scene, np.array([[[-5,-5,height],[5,-5,height],[5,5,height]],[[-5,-5,height],[5,5,height],[-5,5,height]]], dtype=np.float32))
        value = visibility(scene, np.array([[0,0,0]], dtype=np.float32), np.array([[0,0,1]], dtype=np.float32), np.zeros((1,3), dtype=np.float32))[0]
        assert (value < .85) == expected, (height, value)
        print('Self-test plate', height, 'visibility', round(float(value), 4), flush=True)


def main():
    start = time.monotonic()
    self_test()
    verts = np.fromfile('work/vertexao-vertices.bin', dtype=np.float32).reshape(-1, 10)
    triangles = np.fromfile('work/vertexao-triangles.bin', dtype=np.float32).reshape(-1, 3, 3)
    if not len(verts) or not len(triangles) or not np.isfinite(verts).all() or not np.isfinite(triangles).all():
        raise ValueError('Empty or invalid snapshot')
    scene = EmbreeScene()
    mesh = TriangleMesh(scene, np.ascontiguousarray(triangles))
    result = np.full(len(verts), 255, dtype=np.uint8)
    selected = np.flatnonzero((verts[:, 9] == 1) & (np.linalg.norm(verts[:, 3:6], axis=1) > 1e-6))
    for j in range(0, len(selected), 8192):
        idx = selected[j:j+8192]
        value = visibility(scene, verts[idx, :3], verts[idx, 3:6], verts[idx, 6:9])
        if not np.isfinite(value).all():
            raise ValueError('Nonfinite visibility')
        result[idx] = np.rint(np.clip(value, 0, 1) * 255).astype(np.uint8)
    encoded = gzip.compress(result.tobytes(), compresslevel=8, mtime=0)
    if gzip.decompress(encoded) != result.tobytes():
        raise ValueError('Compression round trip failed')
    out = Path('assets/corners.gz')
    out.write_bytes(encoded)
    print(f'Bake: {len(result)} bytes raw, {len(encoded)} bytes gzip; min/mean/p5/median = {result.min()}/{result.mean():.2f}/{np.percentile(result,5):.0f}/{np.median(result):.0f}; below 250: {(result<250).mean()*100:.2f}%; {time.monotonic()-start:.1f} s', flush=True)


if __name__ == '__main__':
    main()

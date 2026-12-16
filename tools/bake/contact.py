"""Bake a near-field visibility texture for surfaces up to ground-floor height."""
import numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh
from scipy.ndimage import gaussian_filter
from pathlib import Path
import time
t0 = time.monotonic()
tri = np.fromfile('work/triangles.bin',np.float32).reshape(-1,12)
# Retain small low fixtures, benches, tree roots and building bases.
points = tri[:,:9].reshape(-1,3,3)
low = points[:,:,1].min(axis=1)<2.1
scene=EmbreeScene()
mesh=TriangleMesh(scene,np.ascontiguousarray(points[low]))
S=2048
N=64
rng=np.random.default_rng(631)
dest=np.zeros((S,S),dtype=np.float32)
u=(np.arange(N,dtype=np.float32)+.48)/N
r=np.sqrt(1-u*u)
for row in range(0,S,8):
    z,x=np.mgrid[row:row+8,0:S]
    x,z=((x+.5)/S-.5)*164.,((z+.5)/S-.5)*164.
    pos=np.column_stack((x.ravel(),np.full(x.size,.696),z.ravel())).astype('f')
    down=np.zeros_like(pos)
    down[:,1]=-1
    pos[:,1]=np.maximum(.0,pos[:,1]-scene.run(pos,down,query='DISTANCE'))+.016
    phi=(np.arange(N)*2.39996323+rng.random()*6.2831).astype('f')
    dirs=np.stack([r*np.sin(phi),u,r*np.cos(phi)],axis=1)
    dist=scene.run(np.repeat(pos,N,axis=0),np.tile(dirs,(len(pos),1)),query='DISTANCE').reshape(-1,N)
    blocked=np.maximum(0.,1.-dist/1.24)**2
    vis=(1.-blocked.mean(axis=1)).clip(0.,1.)
    dest[row:row+8]=vis.reshape(8,S)
out=np.rint(gaussian_filter(dest,.622)*255).clip(0,255).astype('u1')
Path('work/contact.bin').write_bytes(out.tobytes())
print('near-field traces',S*S*N,'avg visibility',dest.mean(),'time',time.monotonic()-t0)


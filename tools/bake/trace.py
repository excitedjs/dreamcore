"""Trace diffuse sky visibility, a first surface bounce, and occluded luminaire irradiance.
The output is a world-space light volume. Its four channels can be relit independently.
Runtime never needs Python, Embree, a service or an external file.
"""
import gzip, json, sys, time
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

start = time.monotonic()
n = int(sys.argv[1]) if len(sys.argv)>1 else 128
triangles = np.fromfile('work/triangles.bin',np.float32).reshape(-1,12)
scene = EmbreeScene()
geom = TriangleMesh(scene, np.ascontiguousarray(triangles[:,:9].reshape(-1,3,3)))
reflectance = (triangles[:,9:]**2).mean(axis=1).clip(.022,.74)
lights = json.loads(Path('work/map.json').read_text())['lights']

# x fastest for WebGL's texture3D. Probe centres at [-81.5,81.5] and 0.29 + .75 i.
W,H,D = 164,34,164
z,y,x = np.indices((D,H,W),dtype=np.float32)
coords = np.stack([x-81.5, y*.75+.29, z-81.5],axis=-1).reshape(-1,3)
baked = np.zeros((len(coords),4),np.float32)
rng = np.random.default_rng(1983)
for l,(lx,ly,lz,p,kind) in enumerate(lights):
    delta = np.array([lx,ly,lz],np.float32)-coords
    r2 = np.einsum('ij,ij->i',delta,delta)
    radius = 4+4.7*p
    which = np.where(r2<radius**2)[0]
    if len(which)==0:continue
    rays = np.ascontiguousarray(delta[which])
    # Soft penumbra via four independent positions on a small area source.
    visibility = np.zeros(len(which),np.float32)
    for i in range(4):
        offset=rng.uniform(-.119,.119,3).astype('f')
        d = scene.run(coords[which],np.ascontiguousarray(rays+offset),query='DISTANCE')
        visibility += (d>.995)*.25
    attenuation=(1-r2[which]/radius**2)**2/(.79+r2[which])
    dir_mask=.19+.81*np.clip(.62+rays[:,1]*.52,0,1) if kind==0 else 1
    baked[which,2+int(kind==1)]+=visibility*attenuation*dir_mask*p*2.37

print('sources',len(lights),'time',round(time.monotonic()-start,2),flush=True)
u = (np.arange(n,dtype='f')+.5)/n
# Low-discrepancy hemisphere, rotated in blocks to avoid ringing around railings.
chunk=8192
for j in range(0,len(coords),chunk):
    pos=coords[j:j+chunk]
    a = (np.arange(n,dtype='f')*2.39996323+rng.random()*6.28318).astype('f')
    r = np.sqrt(1-u**2)
    dirs=np.stack([np.sin(a)*r,u,np.cos(a)*r],axis=-1).astype('f')
    orig=np.repeat(pos,n,axis=0)
    ray=np.tile(dirs,(len(pos),1))
    result=scene.run(orig,ray,output=1)
    dist=result['tfar']
    ids=result['primID']
    hit=ids>=0
    # Unobstructed rays reach the sky. Distant occluders fade into aerial perspective.
    sky=np.where(hit,np.minimum(dist/46,1)*.46,1)
    sky=sky.reshape(-1,n)
    baked[j:j+chunk,0]=(sky*(.45+1.1*u)).mean(axis=1)
    if hit.any():
        normal=result['Ng'][hit]
        normal/=np.maximum(1e-6,np.sqrt(np.einsum('ij,ij->i',normal,normal)))[:,None]
        normal*=np.where(np.einsum('ij,ij->i',normal,ray[hit])>0,-1,1)[:,None]
        pt=orig[hit]+ray[hit]*dist[hit,None]+normal*.045
        # Trace through the first hit point to a second sky direction. The sampled
        # hemisphere is oriented by the surface normal (cosine distribution).
        secondary=rng.standard_normal(pt.shape,dtype=np.float32)
        secondary/=np.maximum(1e-6,np.sqrt(np.einsum('ij,ij->i',secondary,secondary)))[:,None]
        secondary+=normal
        bounce=scene.run(np.ascontiguousarray(pt),np.ascontiguousarray(secondary),query='DISTANCE')
        weight=np.where(bounce>1e6,1,.115*np.minimum(bounce/9,1))
        energy=np.zeros(len(ray),np.float32)
        energy[hit]=reflectance[ids[hit]]*weight
        baked[j:j+chunk,1]=energy.reshape(-1,n).mean(axis=1)
    if j%(chunk*20)==0:print('sky rays',j,len(coords),'elapsed',round(time.monotonic()-start,1),flush=True)
vol=baked.reshape(D,H,W,4)
for c,scale in enumerate([.47,.82,.57,.57]):
    vol[...,c]=gaussian_filter(vol[...,c],scale)
# Nonlinear packing keeps very dim and very bright street lights in 8 bits.
vol[...,1]=np.sqrt(vol[...,1])
vol[...,2:]=np.sqrt(vol[...,2:]/(1+vol[...,2:]))
encoded=np.rint(np.clip(vol,0,1)*255).astype('u1')
out=Path('assets/irradiance.gz')
out.write_bytes(gzip.compress(encoded.tobytes(),compresslevel=8,mtime=0))
print('Baked',encoded.shape,encoded.reshape(-1,4).mean(axis=0),out.stat().st_size,'bytes,',round(time.monotonic()-start,1),'s')


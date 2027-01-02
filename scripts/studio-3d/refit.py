"""Blender 5. Refit the saved V7.3 garment in its existing registered topology."""
import sys
from pathlib import Path
import numpy as np
from numpy import pi, sin, cos
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
sys.dont_write_bytecode=True
from export_hoodie import export, SHAPES
from pattern import bell, smooth, fold

sc=bpy.context.scene
if Path(bpy.data.filepath).name!='ONYX-hoodie-v7.3.blend' or sc.get('onyx_cut'):
    raise ValueError('Run the fitting once from the original ONYX-hoodie-v7.3.blend')
sc['onyx_cut']='7.4'
sc.frame_set(1)
mesh={k:bpy.data.objects[k].data for k in ('front','back','inside','shell')}
def read(name,key):
    m=mesh[name]
    a=np.empty(3*len(m.vertices),'f')
    m.shape_keys.key_blocks[key].data.foreach_get('co',a)
    return a.reshape(-1,3).astype(float)*1000

def ring(data,face,side):
    j=10670+side*4214
    return data[face][j:j+4214].reshape(86,49,3)

def length(a):
    return float(np.linalg.norm(np.diff(a,axis=0),axis=-1).sum())

def metrics(data,side):
    pair=np.concatenate([ring(data,label,side)[:,:48] for label in ('front','back')],axis=1)
    return np.array([length(pair.mean(axis=1)),sum(length(ring(data,label,side)[-1]) for label in ('front','back'))])

# Shorten along each posed grainline. The whole armhole loop is stationary,
# the lower band retains its knitted height. Work on both sides of each seam
# with the same cross-section centre, including the two interior returns.
def fit(data,key,k):
    strand=[ring(data,f,k) for f in ('front','back')]
    center=np.concatenate([a[:,:48] for a in strand],axis=1).mean(axis=1)
    d=1-2*k
    t=np.minimum(1,np.arange(86)[:,None]/76)
    phase=int(key[-1])*pi/4 if key.startswith(('Step','Wave')) else 0
    swing=d*sin(phase-.39) if key.startswith('Step') else 0
    delay=sin(phase-.95*d) if key.startswith('Wave') else 0
    shift=-.056*(center[np.minimum(76,np.arange(86))]-center[0])
    shift*=smooth(np.arange(86)/13)[:,None]
    for j,a in enumerate(strand):
        phi=(1-2*j)*pi*np.arange(49)[None,:]/48
        p,q=sin(phi),cos(phi)
        # Oblique compression is strongest on the inside of the elbow and
        # under the wrist. The ribs stay in contact with the rolled cuff.
        elbow=t-.556+.071*q-.028*p+.021*d-.018*swing
        relief=-2.7*fold(elbow,.043)*(.5+.5*p*p)*(1+.25*swing)
        relief+=4.2*fold(t-.764-.048*d*q+.077*p+.019*d,.042)*(.63+.37*cos(phi*2+.42))
        relief-=3.7*fold(t-.862+.070*q+.043*d*p+.015*d-.009*delay,.037)*(.6-.40*q)
        relief+=2.7*fold(t-.912+.046*p-.027*d*q,.044)*(.7+.30*q)
        relief+=2.1*sin(5*phi+.65*d+2*t)*bell(t-.94,.062)
        relief*=(1-smooth((t-.946)/.054))*(.68 if key=='T-Pose' else 1)
        radius=a-center[:,None,:]
        norm=np.maximum(np.linalg.norm(radius,axis=2),1)
        scale=.041*smooth((t-.44)/.5)+(.019*bell(t-.915,.077)-.013*bell(t-.982,.027))*(1-smooth((t-.96)/.04))
        delta=shift[:,None,:]+radius*(scale+relief/norm)[...,None]
        # Settle sharp changes along the grain without smoothing away the cuff seam.
        trial=a+delta
        for _ in range(3):
            trial[49:73] += .22*(trial[48:72]+trial[50:74]-2*trial[49:73])
        delta=trial-a
        # The folded hem cord and inner sleeve are separate unprintable pieces.
        shell=j*1708+1022+k*343
        data['shell'][shell:shell+343].reshape(49,7,3)[:]+=delta[-1,:,None,:]
        inside=j*2083+873+k*441
        data['inside'][inside:inside+441].reshape(9,49,3)[:]+=shift[-1]+.041*.884*radius[-9:]
        a+=delta
for key in ['Basis']+SHAPES:
    data={name:read(name,key) for name in mesh}
    for side in (0,1):
        before=metrics(data,side)
        fit(data,key,side)
        after=metrics(data,side)
        if key in ['Basis','T-Pose','Hanger','Held','Step2','Wave3']:
            print('change',key,side,np.round((after/before-1)*100,2))
    for name,m in mesh.items():
        a=(data[name]*.001).astype('f').ravel()
        m.shape_keys.key_blocks[key].data.foreach_set('co',a)
        if key=='Basis':m.vertices.foreach_set('co',a)
        m.update()
# Continuous seam coordinates, evaluated with the vertices and separate from ink.
def finish(label):
    m=bpy.data.objects[label].data
    seam=np.zeros((len(m.vertices),2),'f')
    seam[:,0]=128
    def patch(start,rows,cols,fn):
        v,u=np.mgrid[0:rows,0:cols]
        dist,along=fn(u/(cols-1),v/(rows-1))
        seam[start:start+rows*cols]=np.stack((np.minimum(128,dist),along),axis=-1).reshape(-1,2)
    if label in ('front','back'):
        patch(0,101,97,lambda u,v:(np.minimum.reduce([np.minimum(u,1-u)*465,(1-v)*665,v*665]),v*660+u*475))
        patch(9797,9,97,lambda u,v:(v*68,u*446))
        for k in range(2):
            patch(10670+4214*k,77,49,lambda u,v:(np.minimum.reduce([v*560,(1-v)*560,(1-u)*205]),u*239+v*580))
            patch(14443+4214*k,9,49,lambda u,v:(np.minimum(v,1-v)*61,u*133))
        if label=='front':
            patch(19098,41,57,lambda u,v:(np.minimum(np.minimum(u,1-u)*336,np.minimum(v,1-v)*193),u*340+v*232))
    elif label=='hood':
        patch(0,49,89,lambda u,v:(np.minimum(np.abs(u-.5)*410,v*220),u*352+v*210))
    else:
        for i in range(2):
            patch(534+i*1845,45,41,lambda u,v:(u*(1-v)*154,v*168))
    for i,name in enumerate(['seamDistance','seamLength']):
        attr=m.attributes.new(name,'FLOAT','POINT')
        attr.data.foreach_set('value',np.ascontiguousarray(seam[:,i]))
for name in ['front','back','rim','hood']:finish(name)

rig=bpy.data.objects['ONYX | pose controls']
bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='EDIT')
for side,s in [('L',1),('R',-1)]:
    upper=rig.data.edit_bones['Upper.'+side]
    lower=rig.data.edit_bones['Lower.'+side]
    upper.tail=(.331*s,.020,-.092)
    lower.head=upper.tail
    lower.tail=(.449*s,-.096,-.393)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'authoring/studio-3d/ONYX-hoodie-v7.4.blend'),compress=True)
export(ROOT)
if '--clay' in sys.argv:
    for name,frame,deg in [('front',1,0),('side',1,90),('spread',11,0),('held',21,20),('hanger',31,-24),('stride',57,65)]:
        sc.frame_set(frame)
        sc.camera.data.ortho_scale=1.89 if frame==11 else 1.055
        sc.camera.location=(2.8*sin(deg*pi/180),-2.8*cos(deg*pi/180),0)
        sc.camera.rotation_euler=(-sc.camera.location).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=str(ROOT/'.cache/v74'/('clay-'+name+'.png'))
        bpy.ops.render.render(write_still=True)

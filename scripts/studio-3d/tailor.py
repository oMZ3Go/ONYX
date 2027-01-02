"""Blender 5. Refit the saved V7.4 garment in its existing registered topology."""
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
from pattern import smooth

sc=bpy.context.scene
if Path(bpy.data.filepath).name!='ONYX-hoodie-v7.4.blend' or sc.get('onyx_cut')!='7.4':
    raise ValueError('Run the fitting once from the original ONYX-hoodie-v7.4.blend')
sc['onyx_cut']='7.5'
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

# Trim only the grainline, leaving both shoulder and knit band intact.
# The same displacement on both half panels preserves every joined edge,
# the cuff bore and the compressed folds from 7.4 in every pose.
def fit(data,key,k):
    strand=[ring(data,face,k) for face in ('front','back')]
    center=np.concatenate([a[:,:48] for a in strand],axis=1).mean(axis=1)
    row=np.arange(86)
    shift=-.015*(center[np.minimum(76,row)]-center[0])*smooth(row/13)[:,None]
    for j,a in enumerate(strand):
        a+=shift[:,None,:]
        shell=j*1708+1022+k*343
        data['shell'][shell:shell+343]+=shift[-1]
        inside=j*2083+873+k*441
        data['inside'][inside:inside+441]+=shift[-1]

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
rig=bpy.data.objects['ONYX | pose controls']
bpy.context.view_layer.objects.active=rig
bpy.ops.object.mode_set(mode='EDIT')
for side,s in [('L',1),('R',-1)]:
    upper=rig.data.edit_bones['Upper.'+side]
    lower=rig.data.edit_bones['Lower.'+side]
    upper.tail=(.331*s,.020,-.092)
    lower.head=upper.tail
    lower.tail=(.446*s,-.096,-.385)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'authoring/studio-3d/ONYX-hoodie-v7.5.blend'),compress=True)
export(ROOT)
if '--clay' in sys.argv:
    for name,frame,deg in [('front',1,0),('side',1,90),('rear',1,180),('spread',11,0),('held',21,20),('hanger',31,-24),('stride',57,65)]:
        sc.frame_set(frame)
        sc.camera.data.ortho_scale=1.89 if frame==11 else 1.055
        sc.camera.location=(2.8*sin(deg*pi/180),-2.8*cos(deg*pi/180),0)
        sc.camera.rotation_euler=(-sc.camera.location).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=str(ROOT/'.cache/v75'/('clay-'+name+'.png'))
        bpy.ops.render.render(write_still=True)

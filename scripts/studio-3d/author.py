"""ONYX V7.3 garment, in millimetre-like drafting coordinates.
Run from the root with blender -b --factory-startup --python-exit-code 1 -P scripts/studio-3d/author.py
"""
import sys
import gzip
from pathlib import Path
import struct
import numpy as np
from numpy import exp, sin, cos, pi, sqrt, abs
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
sys.dont_write_bytecode=True
from pattern import Garment
from export_hoodie import export, SHAPES
CACHE = ROOT / ".cache/v73"
AUTHOR = ROOT / "authoring/studio-3d"
AUTHOR.mkdir(parents=True,exist_ok=True)
CACHE.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.name = 'ONYX • Cotton pullover'
sc.render.fps = 24
sc.frame_start,sc.frame_end=1,185
for frame,label in [(1,'Relaxed'),(11,'T-Pose'),(21,'Held up'),(31,'Hanger'),(41,'Relaxed'),(49,'Walk IN'),(81,'Walk OUT'),(89,'Wave IN'),(185,'Wave OUT')]:
    sc.timeline_markers.new(label,frame=frame)

def read_pattern():
    raw=gzip.decompress((ROOT/'public/studio-3d/hoodie-v1.bin').read_bytes())
    assert raw[:8]==b'ONYX3D01'
    i=8
    while i<len(raw):
        label,count,n=struct.unpack_from('<8sII',raw,i)
        name=label.rstrip(b'\0').decode()
        i+=16
        b=np.frombuffer(raw,'<i2',6*count,i).reshape(-1,6)
        xyz=b[:,:3].astype(float)/16
        uv=b[:,3:5].view('<u2').astype(float)/32
        detail=b[:,5:].copy().view('B').reshape(-1,2).astype(float)/255
        i+=count*12
        faces=np.frombuffer(raw,'<u2',n,i).reshape(-1,3)
        i+=n*2
        yield name,xyz,uv,detail,faces

uv_map={name:uv for name,_,uv,_,_ in read_pattern()}
def local(xyz):
    return np.ascontiguousarray(np.column_stack((xyz[:,0],-xyz[:,2],440-xyz[:,1]))*.001,dtype=np.float32)

# The rig uses a single action with independent shape channels for the cloth.
# Each pose remains sculptable. Local axes match the physical wearer.
rig_data=bpy.data.armatures.new("Garment controls")
rig=bpy.data.objects.new("ONYX | pose controls",rig_data)
sc.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bone=rig_data.edit_bones.new("Cloth")
bone.head=(0,0,-.4)
bone.tail=(0,0,.29)
for side,s in [('L',1),('R',-1)]:
    b=rig_data.edit_bones.new('Upper.'+side)
    b.head=(.212*s,0,.243)
    b.tail=(.338*s,.021,-.112)
    b.parent=bone
    c=rig_data.edit_bones.new('Lower.'+side)
    c.head=b.tail
    c.tail=(.462*s,-.101,-.424)
    c.parent=b
bpy.ops.object.mode_set(mode='OBJECT')
rig.display_type='WIRE'
rig.show_in_front=False
controller=rig.pose.bones['Cloth']
for key in SHAPES:
    controller[key]=0.
    controller.id_properties_ui(key).update(min=0.,max=1.)
for f in [1,11,21,31,41]+list(range(49,82,4))+[85]+list(range(89,186,12)):
    for i,key in enumerate(SHAPES):
        controller[key]=float(f==11+i*10 if i<3 else 49<=f<=81 and (f-49)%32==4*(i-3) if i<11 else f>=89 and (f-89)%96==12*(i-11))
        controller.keyframe_insert(data_path='["'+key+'"]',frame=f,group='Cloth')
    for s,side in [(1,'L'),(-1,'R')]:
        for segment in ['Upper.','Lower.']:
            b=rig.pose.bones[segment+side]
            b.rotation_mode='XYZ'
            b.rotation_euler[0]=s*(.36 if segment=='Upper.' else .12)*sin((f-49)*pi/16-(.13 if segment=='Upper.' else .46)) if 49<=f<=81 else 0
            b.rotation_euler[1]=s*(1.235 if segment=='Upper.' else -.07) if f==11 else 0
            b.keyframe_insert(data_path="rotation_euler",frame=f,group=side)
rig.animation_data.action.name='ONYX • poses, walk 49–81, breeze 89–185'
for bag in rig.animation_data.action.layers[0].strips[0].channelbags:
    for curve in bag.fcurves:
        for pt in curve.keyframe_points:
            pt.interpolation='LINEAR'

def drive(obj,key,prop='value',inverse=False):
    driver=obj.driver_add(prop).driver
    var=driver.variables.new()
    var.name='weight'
    target=var.targets[0]
    target.id=rig
    target.data_path='pose.bones["Cloth"]["'+key+'"]'
    driver.expression='weight<.5' if inverse else 'weight'

def material(name,color):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*color,1)
    mat.use_nodes=True
    node=mat.node_tree.nodes.get('Principled BSDF')
    node.inputs['Base Color'].default_value=(*color,1)
    node.inputs['Roughness'].default_value=.86
    node.inputs['Sheen Weight'].default_value=.16
    return mat
cotton=material('Brushed cotton',(.57,.53,.49))
lining=material('Interior',(.19,.17,.16))
rib=material('Rib knit',(.40,.37,.31))
metal=material('Hanger • graphite',(.034,.043,.052))
objs={}
for key in ['Rest']+SHAPES:
    panels=Garment(key).make(uv_map)
    for label,(arr,uv,detail,faces) in panels.items():
        assert np.isfinite(arr).all(),label
        if key=='Rest':
            _,uv,detail,faces=panels[label]
            mesh=bpy.data.meshes.new('Cotton | '+label)
            mesh.from_pydata(local(arr).tolist(),[],faces.tolist())
            mesh.update()
            mesh.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
            obj=bpy.data.objects.new(label,mesh)
            objs[label]=obj
            sc.collection.objects.link(obj)
            obj.parent=rig
            obj['surface']=label
            obj['print']=label in ['front','back','hood','rim']
            obj.data.materials.append(lining if label in ['lining','inside'] else cotton)
            obj.data.materials.append(rib)
            mesh.polygons.foreach_set('material_index',(detail[faces[:,0],1]>.5).astype(np.int32))
            layer=mesh.uv_layers.new(name='ONYX 1774 x 887')
            normalized=uv/[1774,887]
            normalized[:,1]=1-normalized[:,1]
            layer.data.foreach_set('uv',normalized[faces.flatten()].astype('f').ravel())
            for i,channel in enumerate(('occlusion','ribbing')):
                attr=mesh.attributes.new(channel,'FLOAT','POINT')
                attr.data.foreach_set('value',detail[:,i].astype('f'))
            obj.shape_key_add(name="Basis")
            if label in ['front','back']:
                for k,side in enumerate(('L','R')):
                    a=10670+4214*k
                    obj.vertex_groups.new(name="Sleeve."+side).add(list(range(a,a+4214)),1,'REPLACE')
                    # Smooth elbow weights used as the corrective sculpt masks.
                    upper=obj.vertex_groups.new(name="Upper."+side)
                    lower=obj.vertex_groups.new(name="Lower."+side)
                    for j in range(86):
                        w=float(np.clip((j/76-.37)/.29,0,1))
                        w=w*w*(3-2*w)
                        ids=list(range(a+49*j,a+49*(j+1)))
                        upper.add(ids,1-w,'REPLACE')
                        lower.add(ids,w,'REPLACE')
                    obj.vertex_groups.new(name="Cuff."+side).add(list(range(a+3773,a+4214)),1,'REPLACE')
                obj.vertex_groups.new(name="Waistband").add(list(range(9797,10670)),1,'REPLACE')
                if label=='front':obj.vertex_groups.new(name='Pouch').add(list(range(19098,len(arr))),1,'REPLACE')
        else:
            shape=objs[label].shape_key_add(name=key,from_mix=False)
            shape.data.foreach_set('co',local(arr).ravel())
            drive(shape,key)

# A narrow graphite hanger, hook and shoulder support. Outside all print UV.
bpy.ops.object.select_all(action='DESELECT')
curve=bpy.data.curves.new('Bent steel','CURVE')
curve.dimensions='3D'
curve.bevel_depth=.0052
curve.bevel_resolution=3
curve.resolution_u=5
curve.use_fill_caps=True
for pts in [
  [(0,99,0),(0,37,0),(24,13,0),(27,-12,0),(5,-27,0),(-17,-20,0),(-25,-8,0)],
  [(-216,178,0),(-180,143,0),(-121,128,0),(-56,113,0),(0,94,0),(56,113,0),(121,128,0),(180,143,0),(216,178,0)],
  [(-216,178,0),(-174,208,0),(0,219,0),(174,208,0),(216,178,0)]]:
    line=curve.splines.new('BEZIER')
    line.bezier_points.add(len(pts)-1)
    for b,pt in zip(line.bezier_points,local(np.array(pts))):
        b.co=pt
        b.handle_left_type=b.handle_right_type='AUTO'
        if len(pts)>4 and pts[0][0]!=0:b.radius=2.1
hanger=bpy.data.objects.new('hanger',curve)
sc.collection.objects.link(hanger)
bpy.context.view_layer.objects.active=hanger
hanger.select_set(True)
bpy.ops.object.convert(target='MESH')
hanger=bpy.context.object
hanger.data.materials.append(metal)
hanger['surface']='hanger'
drive(hanger,'Hanger','hide_render',True)
drive(hanger,'Hanger','hide_viewport',True)

def aim(o,pt=(0,0,0)):
    o.rotation_euler=(Vector(pt)-o.location).to_track_quat('-Z','Y').to_euler()
for location,size,power in [((-1.15,-1.2,1.42),1.1,50),((1.3,-1.8,.65),1.55,27),((1.35,1.36,1.58),1.5,53),((-.95,1.41,.2),1.4,19)]:
    bpy.ops.object.light_add(type='AREA',location=location)
    light=bpy.context.object
    light.data.energy=power
    light.data.shape='DISK'
    light.data.size=size
    aim(light)
bpy.ops.object.camera_add(location=(0,-2.8,.06))
sc.camera=bpy.context.object
sc.camera.data.type='ORTHO'
sc.camera.data.ortho_scale=1.05
aim(sc.camera)
sc.world=bpy.data.worlds.new("Stone")
sc.world.color=(.12,.13,.145)
sc.render.engine="CYCLES"
sc.cycles.samples=6
sc.cycles.use_denoising=True
sc.render.resolution_x=sc.render.resolution_y=480
sc.render.resolution_percentage=100
sc.frame_set(1)
bpy.context.view_layer.update()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(AUTHOR/'ONYX-hoodie-v7.3.blend'),compress=True)
export(ROOT)
if '--clay' in sys.argv:
    for name,frame,angle in [('front',1,0),('back',1,180),('side',1,90),('rear',1,142),('quarter',1,39),('neck',1,16),('T',11,0),('held',21,15),('hanger',31,-24),('stride',57,65),('wave',125,26)]:
        sc.frame_set(frame)
        sc.camera.data.ortho_scale=2.02 if frame==11 else 1.055
        sc.camera.location=(2.8*sin(angle*pi/180),-2.8*cos(angle*pi/180),3.7 if name=="neck" else 0)
        aim(sc.camera)
        sc.render.filepath=str(CACHE/('clay-'+name+'.png'))
        bpy.ops.render.render(write_still=True)

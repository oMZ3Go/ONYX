"""Export edited Blender shape keys and registered charts as a bounded indexed stream."""
import gzip
from pathlib import Path
import struct
import numpy as np
import bpy
SHAPES=['T-Pose','Held','Hanger']+['Step'+str(k) for k in range(8)]+['Wave'+str(k) for k in range(8)]
def xyz(data,n):
    out=np.empty(3*n,'f')
    data.foreach_get('co',out)
    v=out.reshape(-1,3)*1000
    return np.column_stack((v[:,0],440-v[:,2],-v[:,1]))
def export(root):
    cut=bpy.context.scene.get('onyx_cut')
    sewn=cut in ('7.4','7.5')
    blob=bytearray(b'ONYX3D05' if sewn else b'ONYX3D04')
    for label in ('front','back','inside','shell','hood','rim','lining','hanger'):
        obj=bpy.data.objects[label]
        mesh=obj.data
        mesh.calc_loop_triangles()
        n=len(mesh.vertices)
        tri=np.empty(3*len(mesh.loop_triangles),np.int32)
        mesh.loop_triangles.foreach_get("vertices",tri)
        assert n<65536 and tri.max()<n
        blob.extend(struct.pack('<8sII',label.encode(),n,len(tri)))
        raw=np.zeros((n,8 if sewn else 6),'<i2')
        base=xyz(mesh.vertices,n)
        raw[:,:3]=np.rint(base*16)
        raw[:,5]=255
        if label!='hanger':
            uv=np.empty(len(mesh.loops)*2,'f')
            mesh.uv_layers[0].data.foreach_get('uv',uv)
            ids=np.empty(len(mesh.loops),np.int32)
            mesh.loops.foreach_get('vertex_index',ids)
            uv=uv.reshape(-1,2)
            uv[:,1]=1-uv[:,1]
            raw[ids,3:5]=np.rint(uv*[1774*32,887*32]).astype('<u2').view('<i2')
            if not np.all(raw[ids,3:5].view('<u2')==np.rint(uv*[1774*32,887*32]).astype('<u2')):
                raise ValueError('Split vertices at UV islands before exporting '+label)
            for k,channel in enumerate(('occlusion','ribbing')):
                attr=np.empty(n,'f')
                mesh.attributes[channel].data.foreach_get('value',attr)
                raw.view('B')[:,10+k]=np.rint(np.clip(attr,0,1)*255)
        if sewn:
            for column,name in enumerate(('seamDistance','seamLength'),6):
                a=np.zeros(n,'f')
                if name in mesh.attributes:
                    mesh.attributes[name].data.foreach_get('value',a)
                elif column==6:a.fill(128)
                raw[:,column]=np.rint(a*16)
        blob.extend(raw.tobytes())
        blob.extend(tri.astype('<u2').tobytes())
        if label!='hanger':
            for key in SHAPES:
                target=xyz(mesh.shape_keys.key_blocks[key].data,n)
                offsets=np.rint((target-base)*8).astype('i4')
                delta=np.diff(offsets,axis=0,prepend=np.zeros((1,3),np.int32))
                assert np.max(np.abs(delta))<32768
                blob.extend(delta.T.astype('<i2').tobytes())
        print(label,n,'vertices',len(tri)//3,'triangles')
    out=root/'public/studio-3d'/('hoodie-v6.bin' if cut=='7.5' else 'hoodie-v5.bin' if sewn else 'hoodie-v4.bin')
    out.write_bytes(gzip.compress(blob,compresslevel=8,mtime=0))
    print(blob[:8].decode(),out.stat().st_size,'bytes',flush=True)
if __name__=='__main__':export(Path(__file__).resolve().parents[2])

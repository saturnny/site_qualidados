import sys,json,gzip,os,time,bpy
from kit import *;import scenes
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.view_settings.view_transform='Standard';return sc
def material(emi=0,name='m'):
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;b=nt.nodes['Principled BSDF'];a=nt.nodes.new('ShaderNodeAttribute');a.attribute_name='col';nt.links.new(a.outputs['Color'],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.85
    if emi:nt.links.new(a.outputs['Color'],b.inputs['Emission Color']);b.inputs['Emission Strength'].default_value=emi
    return m
lin=lambda c:tuple(((v+.055)/1.055)**2.4 if v>.04045 else v/12.92 for v in c)
def tomesh(M,name,off=(0,0,0)):
    V=np.concatenate(M.V)+np.array(off);me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in V],[],M.F)
    li=[];
    for f,c in zip(M.F,M.fc):
        for i in f:li+=[*lin(M.vc.get(i,c)),1]
    at=me.color_attributes.new('col','FLOAT_COLOR','CORNER');at.data.foreach_set('color',li)
    me.polygons.foreach_set('use_smooth',M.sm);me.materials.append(bpy.data.materials.get('m') or material());me.materials.append(bpy.data.materials.get('lampada') or material(3,'lampada'))
    me.polygons.foreach_set('material_index',[1 if q==LAMP else 0 for q in M.fm]);me.update()
    o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);return o
SUN=(math.radians(52),0,math.radians(-58))   # sol à esquerda da câmera
def light(s,night,off=(0,0,0)):
    for l in [o for o in bpy.data.objects if o.type=='LIGHT']:bpy.data.objects.remove(l)
    w=bpy.data.worlds.get('W') or bpy.data.worlds.new('W');bpy.context.scene.world=w;w.use_nodes=True;bg=[n for n in w.node_tree.nodes if n.type=='BACKGROUND'][0]
    bg.inputs[0].default_value=(.10,.16,.38,1) if night else (.62,.76,1,1);bg.inputs[1].default_value=.32 if night else .62
    L=bpy.data.lights.new('sol','SUN');L.energy=.25 if night else 3.6;L.color=(.5,.65,1) if night else (1,.88,.70);L.angle=.03;o=bpy.data.objects.new('sol',L);o.rotation_euler=SUN;bpy.context.scene.collection.objects.link(o)
    if night:
        for x,y,z,c,p in s.lights:
            L=bpy.data.lights.new('p','POINT');L.energy=p*9;L.color=c;L.shadow_soft_size=.35;o=bpy.data.objects.new('p',L);o.location=(x,y,z);bpy.context.scene.collection.objects.link(o)
def camera(s,c=None):
    c=c or s.cam;t=c.get('t') or c['p'];a,e=math.radians(c['az']),math.radians(c['el']);d=c['d'];p=(t[0]+d*cos(e)*sin(a),t[1]-d*cos(e)*cos(a),t[2]+d*sin(e))
    cd=bpy.data.cameras.new('c');cd.angle=math.radians(38);cd.clip_end=1000;o=bpy.data.objects.new('c',cd);o.location=p
    import mathutils;o.rotation_euler=(mathutils.Vector(t)-mathutils.Vector(p)).to_track_quat('-Z','Y').to_euler();bpy.context.scene.collection.objects.link(o);bpy.context.scene.camera=o
def preview(name,out,night=False,c=None,W=960,H=600,spp=24):
    sc=clear();s=scenes.ALL[name]();tomesh(s.A,'A');tomesh(s.B,'B');light(s,night);camera(s,c and s.pois[c-1]);sc.render.resolution_x=W;sc.render.resolution_y=H;sc.cycles.samples=spp;sc.cycles.use_denoising=True;sc.render.filepath=out;bpy.ops.render.render(write_still=True)
    print(name,'A',len(s.A.F),'B',len(s.B.F),'verts',s.A.n+s.B.n,'luzes',len(s.lights))
if __name__=='__main__' and sys.argv[1]=='p':
    preview(sys.argv[2],sys.argv[3],len(sys.argv)>4 and sys.argv[4]=='n')
def bake(name,out,W=1024):
    t0=time.time();sc=clear();s=scenes.ALL[name]();A=tomesh(s.A,'A');B=tomesh(s.B,'B');sc.cycles.use_light_tree=True
    bpy.context.view_layer.objects.active=A;A.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.0016,area_weight=0,scale_to_bounds=False);bpy.ops.object.mode_set(mode='OBJECT')
    me=A.data;uv=np.empty(len(me.loops)*2,'f');me.uv_layers.active.data.foreach_get('uv',uv);uv=uv.reshape(-1,2);ar=0
    for p in me.polygons:
        q=uv[list(p.loop_indices)];ar+=abs(np.dot(q[:,0],np.roll(q[:,1],1))-np.dot(q[:,1],np.roll(q[:,0],1)))/2
    print(name,'uso do atlas',round(ar,2),round(time.time()-t0),'s',flush=True)
    mats=[m for m in me.materials]+[m for m in B.data.materials];res={}
    B.data.color_attributes.new('dia','FLOAT_COLOR','CORNER');B.data.color_attributes.new('noite','FLOAT_COLOR','CORNER')
    for mode in('dia','noite'):
        light(s,mode=='noite');im=bpy.data.images.new(mode,W,W,float_buffer=True,alpha=False)
        for m in set(mats):
            nt=m.node_tree;n=nt.nodes.get('alvo') or nt.nodes.new('ShaderNodeTexImage');n.name='alvo';n.image=im;nt.nodes.active=n
        kw=dict(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'})
        sc.cycles.samples=int(os.environ.get('SPP',64 if mode=='dia' else 110));B.select_set(False);A.select_set(True);bpy.context.view_layer.objects.active=A;bpy.ops.object.bake(**kw,margin=6)
        a=np.empty(W*W*4,'f');im.pixels.foreach_get(a);res[mode]=a.reshape(W,W,4)[:,:,:3].copy()
        A.select_set(False);B.select_set(True);bpy.context.view_layer.objects.active=B;B.data.color_attributes.active_color=B.data.color_attributes[mode];sc.cycles.samples=72;bpy.ops.object.bake(target='VERTEX_COLORS',**kw)
        print(name,mode,round(time.time()-t0),'s',flush=True)
    import pickle,dn
    ga,gb=dump(A,s.A,uv),dump(B,s.B)
    for k in res:res[k]=dn.denoise(res[k])
    d=dict(name=name,A=ga,B=gb,lm=res,meta=dict(cam=s.cam,pois=s.pois,boxes=getattr(s,'boxes',{}),smoke=s.smoke,flares=s.flares,lights=[(x,y,z,c,p) for x,y,z,c,p in s.lights],paths=s.paths,dyn=getattr(s,'dyn',{})))
    pickle.dump(d,open(out,'wb'));print(name,'pronto',round(time.time()-t0),'s',flush=True)
def dump(o,M,uv=None):
    me=o.data;me.calc_loop_triangles();n=len(me.loops);vi=np.empty(n,'i');me.loops.foreach_get('vertex_index',vi);co=np.empty(len(me.vertices)*3,'f');me.vertices.foreach_get('co',co);no=np.array([tuple(c.vector) for c in me.corner_normals],'f')
    tri=np.empty(len(me.loop_triangles)*3,'i');me.loop_triangles.foreach_get('loops',tri);lp=np.repeat(np.arange(len(M.F)),[len(f) for f in M.F])
    col=np.array([M.vc.get(i,c) for f,c in zip(M.F,M.fc) for i in f],'f')
    r=dict(pos=co.reshape(-1,3)[vi],nor=no,col=col,mat=np.array(M.fm)[lp],reg=np.array(M.fr)[lp],z0=np.array(M.fz,'f')[lp],part=np.array(M.fp)[lp],d=np.array([M.vd.get(i,0) for f in M.F for i in f],'f'),tri=tri)
    if uv is not None:r['uv']=uv
    else:
        for k in('dia','noite'):
            if k in me.color_attributes:
                a=np.empty(n*4,'f');me.color_attributes[k].data.foreach_get('color',a);r[k]=a.reshape(-1,4)[:,:3].copy()
    return r
def bakemovers(out):
    sc=clear();ms=scenes.movers();obs=[];light(None,False)if 0 else None
    for i,(n,s) in enumerate(ms.items()):obs.append((n,s,tomesh(s.B,n,(i*200,0,0))))
    class E:lights=[]
    for _,_,o in obs:
        for k in('dia','noite'):o.data.color_attributes.new(k,'FLOAT_COLOR','CORNER')
    for mode in('dia','noite'):
        light(E,mode=='noite')
        for n,s,o in obs:
            for x in bpy.data.objects:x.select_set(False)
            o.select_set(True);bpy.context.view_layer.objects.active=o;o.data.color_attributes.active_color=o.data.color_attributes[mode];sc.cycles.samples=160;bpy.ops.object.bake(target='VERTEX_COLORS',type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'})
    r={}
    for i,(n,s,o) in enumerate(obs):
        d=dump(o,s.B);d['pos'][:,0]-=i*200;r[n]=d
    import pickle;pickle.dump(r,open(out,'wb'));print('peças prontas',len(r))
if __name__=='__main__':
    if sys.argv[1]=='b':bake(sys.argv[2],sys.argv[3])
    if sys.argv[1]=='m':bakemovers(sys.argv[2])

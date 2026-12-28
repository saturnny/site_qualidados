# testa o Denoise do compositor do Blender numa imagem em memória
import bpy,numpy as np,time
def denoise(a):
    """a: (h,w,3) float linear, passa pelo nó Denoise do compositor"""
    h,w=a.shape[:2];sc=bpy.context.scene
    im=bpy.data.images.new('ent',w,h,float_buffer=True,alpha=False);im.colorspace_settings.name='Non-Color'
    b=np.ones((h,w,4),'f');b[:,:,:3]=a;im.pixels.foreach_set(b.ravel());im.update()
    ng=bpy.data.node_groups.new('limpa','CompositorNodeTree');ng.interface.new_socket('Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    i=ng.nodes.new('CompositorNodeImage');i.image=im;d=ng.nodes.new('CompositorNodeDenoise');o=ng.nodes.new('NodeGroupOutput')
    ng.links.new(i.outputs[0],d.inputs['Image']);ng.links.new(d.outputs[0],o.inputs[0]);old=sc.compositing_node_group;sc.compositing_node_group=ng
    keep=(sc.render.resolution_x,sc.render.resolution_y,sc.render.engine);sc.render.resolution_x=w;sc.render.resolution_y=h;sc.render.resolution_percentage=100
    f=bpy.app.tempdir+'dn.exr';sc.render.image_settings.file_format='OPEN_EXR';sc.render.image_settings.color_depth='32';sc.render.filepath=f;sc.view_settings.view_transform='Raw'
    if hasattr(sc.render,'compositor_device'):sc.render.compositor_device='CPU'
    if not sc.camera:
        c=bpy.data.objects.new('cd',bpy.data.cameras.new('cd'));sc.collection.objects.link(c);sc.camera=c
    s=sc.cycles.samples if sc.render.engine=='CYCLES' else 0
    vis=[(q,q.hide_render) for q in bpy.data.objects]
    for q,_ in vis:q.hide_render=True
    sc.cycles.samples=1;bpy.ops.render.render(write_still=True)
    for q,v in vis:q.hide_render=v
    r=bpy.data.images.load(f,check_existing=False);r.colorspace_settings.name='Non-Color';e=np.empty(w*h*4,'f');r.pixels.foreach_get(e);sc.compositing_node_group=old;sc.view_settings.view_transform='Standard'
    if s:sc.cycles.samples=s
    return e.reshape(h,w,4)[:,:,:3].copy()
if __name__=='__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.engine='CYCLES'
    g=np.random.RandomState(1);a=np.ones((512,512,3),'f')*.5;a[:,256:]=1.5;n=a*g.gamma(4,.25,a.shape).astype('f');t=time.time();r=denoise(n)
    print('OK erro antes',float(abs(n-a).mean()),'depois',float(abs(r-a).mean()),'cantos',r[10,10],r[10,500],round(time.time()-t,1),'s')

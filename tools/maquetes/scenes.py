from kit import *
def lerp(a,b,t): t=max(0,min(1,t)); return tuple(a[i]+(b[i]-a[i])*t for i in range(3))
def ss(a,b,x): t=max(0,min(1,(x-a)/(b-a))); return t*t*(3-2*t)
def noise(x,y): return .5+.25*sin(x*.31+y*.17)+.25*sin(y*.43-x*.23+1.7)
def scatter(s,n,ok,fn,xr=(-49,49),yr=(-39,39),gap=2):
    pts=[]
    for _ in range(n*30):
        if len(pts)>=n:break
        x,y=s.r.uniform(*xr),s.r.uniform(*yr)
        if s.clip(x,y)!=(x,y) or not ok(x,y) or any(hypot(x-a,y-b)<gap for a,b in pts):continue
        pts.append((x,y));fn(x,y)
def poi(s,r,label,p,d,az,el): s.pois.append(dict(r=r,p=p,d=d,az=az,el=el))
def letters(s,txt,x,y,z,size,col,depth=.12,mat=LAMP,rot=0):
    import bpy
    cu=bpy.data.curves.new('t','FONT');cu.body=txt;cu.font=bpy.data.fonts.load('p700.ttf');cu.size=size;cu.align_x='CENTER';cu.align_y='CENTER';cu.resolution_u=3;cu.extrude=depth/2
    o=bpy.data.objects.new('t',cu);bpy.context.scene.collection.objects.link(o);dg=bpy.context.evaluated_depsgraph_get();dg.update();m=o.evaluated_get(dg).to_mesh()
    V=[(x+v.co.x,y-v.co.z,z+v.co.y) for v in m.vertices];F=[tuple(p.vertices) for p in m.polygons];s.B.add(V,F,col,mat);bpy.data.objects.remove(o)

def ssa():
    s=Scene('ssa',11)
    coast=lambda x:-15+2.2*sin(x*.11+.6)+1.3*sin(x*.27)
    def h(x,y):
        c=coast(x)
        if y<c-1:return -.75
        z=-.75+ss(c-1,c+6.5,y)*1.35
        hill=15*math.exp(-((x+24)**2/560+(y-33)**2/300))+7*math.exp(-((x-40)**2/260+(y-37)**2/190))
        return z+hill*ss(c+19,c+30,y)
    def cf(x,y):
        c=coast(x)
        if y<c:
            return C['wsand']
        if y<c+1.6:return lerp(C['wsand'],C['sand'],(y-c)/1.6)
        if y<c+6.8:return C['sand']
        return lerp(C['conc'],lerp(C['green'],C['green3'],noise(x,y)),ss(c+17,c+21,y))
    s.terrain(50,40,h,cf);s.shore(coast)
    X=np.linspace(-49.4,49.4,60)
    s.part(.5);s.strip([(x,coast(x)+8.2) for x in X],2.6,C['cream'],.14);s.strip([(x,coast(x)+12.6) for x in X],6,C['asph'],.1);s.strip([(x,coast(x)+16.7) for x in X],2.2,C['cream'],.14)
    for i in range(0,59,1):
        if i%2:s.strip([(X[i],coast(X[i])+12.6),(X[i]+.9,coast(X[i]+.9)+12.6)],.16,C['white'],.16,fine=True)
    for x in range(-44,46,8):
        s.region(3);s.palm(x+s.r.uniform(-1,1),coast(x)+8.4,s.r.uniform(.9,1.2));s.region(0)
        s.lamp(x+4,coast(x+4)+9.3,3.4,70)
    cols=[C['red'],C['yel'],C['blue'],C['white'],hx('3E9C6A')]
    s.region(3)
    for i in range(26):
        x=s.r.uniform(-44,44);y=coast(x)+s.r.uniform(2.6,5.6);z=s.h(x,y);s.part(z);s.tube([(x,y,z),(x+.15,y,z+1.5)],.05,C['white'],0,4);s.cyl(x+.15,y,z+1.35,1,.42,s.r.choice(cols),0,8,.05,cap=False,fine=True);s.box(x+1.1,y,z+.1,1.3,.5,.16,C['white'],0,s.r.uniform(-.5,.5),fine=True)
    for i in range(15):
        x=33+s.r.gauss(0,5);y=coast(x)-s.r.uniform(-.8,3.4);s.part(-.6);s.blob(x,y,-.5,s.r.uniform(.6,1.7),C['rock'],.7,MATTE,.3)
    s.region(0)
    # sede
    s.region(1);hx0,hy=8,coast(8)+27.6;z=.62;s.part(z)
    s.box(hx0,hy-.4,z-.6,24,14.4,.72,C['conc']);
    for f in range(4):
        zz=z+.15+f*2.1;s.box(hx0,hy,zz,17,9,1.75,C['glass'],GLASS);s.box(hx0,hy,zz+1.75,17.7,9.7,.35,C['white'],bottom=True)
        if f:
            for i in range(14):s.box(hx0-8.4+i*1.292,hy-4.55,zz,.12,.12,1.75,C['steel'],METAL,fine=True)
            for i in range(8):s.box(hx0+8.55,hy-4.4+i*1.25,zz,.12,.12,1.75,C['steel'],METAL,fine=True)
            s.lt(hx0-4,hy-5.6,zz+1,26);s.lt(hx0+4,hy-5.6,zz+1,26)
    zz=z+.15+8.4;s.box(hx0,hy,zz,17.7,9.7,2,C['cream'],top=C['conc']);s.box(hx0,hy,zz+2,18,10,.25,C['white'],top=C['conc2'])
    for i in range(12):s.box(hx0-8.1+i*1.47,hy-4.9,zz+.3,.7,.1,1.4,C['wsand'],fine=True)
    s.box(hx0,hy-4.2,zz+2.25,12.5,.6,2.5,C['wine']);letters(s,'QUALIDADOS',hx0,hy-4.56,zz+3.5,1.75,C['white']);s.lt(hx0,hy-6.5,zz+4,120,(1,.9,.8))
    s.cyl(hx0+5,hy+2,zz+2.25,1,1.5,C['blue'],0,14);s.box(hx0-4,hy+2,zz+2.25,3,2.4,1.2,C['steel2'],METAL)
    s.box(hx0,hy-6,z,5,2.6,.2,C['white'],top=C['white']);s.box(hx0,hy-6.1,z+2,5.4,3,.22,C['wine'],bottom=True)
    for a in(-2.4,2.4):s.box(hx0+a,hy-7.3,z,.16,.16,2,C['steel'],METAL,fine=True)
    for i in range(9):
        x=hx0-10.5+i*2.4 if i<4 else hx0+2.6+(i-4)*2.0;s.strip([(x,hy-8.2),(x,hy-5.9)],.08,C['white'],.16,fine=True)
    for x in (hx0-10.6,hx0+10.6,hx0-10.6,hx0+10.8):s.tree(x,hy+s.r.uniform(-3,3),1.0)
    s.region(0)
    used=lambda x,y:abs(x-hx0)<15 and y<hy+8
    # quadras à beira da avenida
    for x in range(-44,46,7):
        y=coast(x)+22
        if used(x,y):continue
        if s.r.random()<.72:s.tower(x,y+.5,5,5.4,s.r.randint(6,13) if x<-8 or x>26 else 4,s.r.choice((C['white'],C['cream'],hx('DFD3C3'),hx('C8D3D8'),hx('E8C9A8'))),s.r.uniform(-.06,.06))
        else:s.house(x,y,5,5,3,s.r.choice((C['yel'],C['cream'],hx('D98C6A'))),0)
    s.region(2);pal=[hx('D8714C'),hx('E8B45A'),hx('F0E2C8'),hx('6FA7B5'),hx('C95B4C'),hx('E9CFA6'),hx('93B47C'),hx('DD9A77'),hx('F4EFE6'),hx('B7583F')]
    def hs(x,y):s.house(x,y,s.r.uniform(2.3,3.2),s.r.uniform(2.3,3.1),s.r.uniform(1.7,3.6),s.r.choice(pal),s.r.uniform(-.35,.35)+(0 if s.r.random()<.5 else pi/2),s.r.random()<.62)
    scatter(s,150,lambda x,y:y>coast(x)+27 and not used(x,y) and x<27,hs,gap=3.35)
    scatter(s,30,lambda x,y:y>coast(x)+28 and x>=27,hs,gap=3.5)
    s.region(0)
    for x,y,n in((-46,30,11),(-9,36,10),(15,36,12),(24,35,9),(-34,36,8),(46,22,9)):s.tower(x,y,4.6,4.6,n,s.r.choice((C['white'],C['cream'])))
    scatter(s,42,lambda x,y:y>coast(x)+19 and not (abs(x-hx0)<10.5 and abs(y-hy)<9),lambda x,y:s.tree(x,y,s.r.uniform(.7,1.05)),gap=2.6)
    s.paths['rua']=[[float(x),float(coast(x)+11.2),.72] for x in X[::3]];s.paths['rua2']=[[float(x),float(coast(x)+14),.72] for x in X[::-3]]
    poi(s,1,'',(hx0,hy,5),44,-32,17);poi(s,2,'',(-22,26,9),50,-28,24);poi(s,3,'',(22,-9,1),44,-62,16)
    s.cam=dict(t=(2,2,3),d=122,az=-30,el=27)
    return s

def plant(s,cx,cy,big):
    """unidade de processo"""
    H=1.25 if big else 1
    s.column(cx-6,cy+2,15*H,1.15,plat=4);s.column(cx-2.6,cy+3,10*H,.85,C['steel2'],3);s.column(cx+.6,cy+1.6,18*H,.95,plat=5);s.column(cx+3.4,cy+3,8*H,1.1,C['white'],2)
    s.frame(cx+8,cy+2,5,4,3);s.frame(cx-11.5,cy+1.5,4.4,4,2);s.furnace(cx+14.5,cy+1,1,9*H)
    s.exch(cx-9,cy-4.6,2);s.exch(cx-3.6,cy-4.6,2);s.exch(cx+2,cy-4.6,2)
    s.part(.3)
    for i in range(9):s.box(cx-10+i*2.4,cy-6.9,.3,.9,.6,.55,C['wine'] if i%3 else C['yel'],fine=True)
    for a,b,z0 in((-6,.6,9),(-2.6,3.4,7.5),(.6,3.4,6)):s.tube([(cx+a,cy+2.3,z0*H),(cx+a,cy-.2,z0*H),(cx+b,cy-.2,z0*H-1),(cx+b,cy+2,z0*H-1)],.17,C['steel'],METAL)

def pad(s,x,y,w,d,col=None,z=.0):
    s.part(0);s.box(x,y,z,w,d,.22,col or C['conc'])
def dike(s,x,y,w,d):
    s.part(0);t=.35;H=.75
    for a,b,p,q in((0,-d/2,w,t),(0,d/2,w,t),(-w/2,0,t,d),(w/2,0,t,d)):s.box(x+a,y+b,0,p,q,H,C['cream'])

def cam():
    s=Scene('cam',5)
    h=lambda x,y:.9*ss(33,40,abs(y))*noise(x,y)
    cf=lambda x,y:lerp(C['green'],C['green3'],noise(x*1.6,y*1.4))
    s.terrain(50,40,h,cf);s.part(0)
    for y in(-22,3,29):s.strip([(-49.6,y),(49.6,y)],4.4,C['asph'],.12)
    for x in(-19,17):s.strip([(x,-39.6),(x,34)],4.4,C['asph'],.14)
    for y in(-22,3):
        for x in range(-46,48,4):s.strip([(x,y),(x+1.6,y)],.16,C['white'],.18,fine=True)
    s.region(1);pad(s,-1,16,31,20,z=.02);plant(s,-3,17,False);pad(s,34,16,28,20,z=.02)
    s.frame(28,20,6,5,4);s.column(36,19,14,1,plat=4);s.column(39.5,20,9,.8,C['white'],3);s.column(42.6,18,16,.8,C['steel2'],4);s.exch(30,11,3);s.exch(36,11,3);s.furnace(43.5,10.5,.8,7);s.rack(-17,8.2,47,8.2,2.8,2.4,6);s.region(0)
    s.region(2);pad(s,-34,-9.5,25,20,C['conc2'],.0)
    for i in range(3):
        for j in range(2):s.tank(-41.6+i*7.8,-14+j*8.6,3.05,4.4+(i+j)%2*.8,floating=(i+j)%3==0)
    dike(s,-34,-9.6,24,18.6)
    pad(s,-34,16,25,20,C['conc2'],.0)
    for i in range(2):
        for j in range(2):s.tank(-40+i*11.6,11.4+j*9.6,4.1,5.4,C['white'] if (i+j)%2 else C['cream'],floating=i==j)
    dike(s,-34,16,24,19);s.region(0)
    pad(s,-1,-9.5,30,19,z=.02);s.region(3);s.cooling(-1,-5,9);s.cooling(-1,-12.5,9);s.region(0)
    pad(s,34,-9.5,27,19,z=.02)
    for i in range(4):s.sphere(26+i*6.6,-5,2.3)
    for i in range(6):s.hcyl(25+i*3.6,-13.6,1.7,1.1,7,C['white'],0,pi/2);
    for i in range(6):
        for t in(-2,2):s.box(25+i*3.6,-13.6+t,.2,1.6,.4,.9,C['conc'],fine=True)
    s.rack(-15,-1.2,48,-1.2,2.8,2.2,5)
    s.part(0);s.box(-8,-31,0,14,6,3.4,C['white'],top=C['conc2']);s.windows(-8,-31,.3,14,6,3,2,8);s.box(-8,-34.1,3.0,14.4,.3,.5,C['wine']);s.box(12,-32,0,9,7,3.8,C['steel2'],METAL,top=C['steel'])
    for i in range(7):s.part(0);
    for x in range(-44,48,11):s.lamp(x,-19.4,4,90);s.lamp(x+5,5.8,4,90)
    scatter(s,95,lambda x,y:(y<-25.5 or y>32 ) and not(-17<x<19 and -37<y<-26) and abs(x+19)>3.5 and abs(x-17)>3.5 and abs(y-29)>4,lambda x,y:s.tree(x,y,s.r.uniform(.8,1.35)),gap=2.5)
    s.paths['rua']=[[x,-23.1,.15] for x in(-48,48)];s.paths['rua2']=[[x,1.9,.15] for x in(48,-48)]
    poi(s,1,'',(2,16,6),50,-24,20);poi(s,2,'',(-34,2,2),50,-48,24);poi(s,3,'',(-1,-9,2),38,-20,22)
    s.cam=dict(t=(0,-1,2),d=122,az=-32,el=29);return s

def ship_hull(s,x,y,z,L,W,H,col,bcol,deck,taper=.22,fine=False):
    V=[];n=22;sec=[]
    for i in range(n+1):
        t=i/n;u=-L/2+L*t;w=W/2*(1-ss(1-taper,1,t)**1.6*.96)*(1-.12*ss(.08,0,t));sec.append((u,w,.6*ss(.8,1,t)))
    def lay(zz,k,sh): return [(x+u+(sh*ss(.85,1,(u+L/2)/L)),y-w*k,zz+up*(zz>z+H*.9)) for u,w,up in sec]+[(x+u+(sh*ss(.85,1,(u+L/2)/L)),y+w*k,zz+up*(zz>z+H*.9)) for u,w,up in sec[::-1]]
    a,b,c=lay(z,.86,-1),lay(z+H*.38,1,0),lay(z+H,1,1);N=len(a)
    for lo,hi,cc in((a,b,bcol),(b,c,col)):s.m(fine).add(lo+hi,[(i,(i+1)%N,N+(i+1)%N,N+i) for i in range(N)],cc,0,True)
    s.m(fine).add(c,[tuple([i,i+1,N-2-i,N-1-i]) for i in range(n)],deck,0)

def mat():
    s=Scene('mat',9)
    cl=lambda x:-17+2.4*sin(x*.09+1)+1.1*sin(x*.23)
    def h(x,y):
        c=cl(x)
        if y<c-1:return -.75
        return -.75+ss(c-1,c+3.4,y)*.75+.8*ss(33,40,y)*noise(x,y)
    def cf(x,y):
        c=cl(x)
        if y<c:
            return C['wsand']
        return lerp(C['sand'],lerp(C['green'],C['green3'],noise(x*1.5,y*1.3)),ss(c+1,c+4,y))
    s.terrain(50,40,h,cf);s.shore(cl);s.part(0)
    for y in(-9.4,12.6,35):s.strip([(-49.6,y),(49.6,y)],3.8,C['asph'],.12)
    for x in(-20,20):s.strip([(x,-10),(x,34)],3.8,C['asph'],.14)
    s.region(1);pad(s,0,1.6,36,17.6,z=.02);plant(s,-2,1.5,True)
    # vaso da parada
    s.part(.2);px,py=-13.5,-3.2;s.cyl(px,py,.2,2,1.2,C['conc'],0,20);s.cyl(px,py,1.4,1.7,9,C['steel'],METAL,20,cap=False,seg=2);s.dome(px,py,10.4,1.7,1.2,C['steel'],METAL,20,4);s.region(0)
    pad(s,35,1.6,26,17.6,z=.02);s.region(1);s.furnace(27,3,1.15,11);s.column(33,4,19,1.2,plat=5);s.column(36.6,3,13,1.5,C['white'],3);s.column(40.4,4.4,22,.9,C['steel2'],5);s.frame(45,2,4,5,3);s.exch(33,-3.6,3);s.exch(39,-3.6,3);s.region(0);s.rack(-17,-7,48,-7,2.8,2.2,6);s.rack(-17,9.6,48,9.6,2.8,2.4,6)
    s.region(2);pad(s,1.4,23.8,35,18.6,C['conc2'],0)
    for i in range(4):
        for j in range(2):s.tank(-11.4+i*8.6,19.6+j*8.6,3.35,4.8+(i*j)%2,floating=(i+2*j)%3==0)
    dike(s,1.4,23.8,34,17.6)
    pad(s,-35,12.4,26,42,C['conc2'],0)
    for i in range(2):
        for j in range(3):s.tank(-41+i*11.6,-1.2+j*12.4,4.7,6.2,C['white'] if (i+j)%2 else C['cream'],floating=(i+j)%2==0)
    dike(s,-35,11.6,24.6,38);s.region(0)
    pad(s,35,23.8,26,18.6,z=.02)
    for i in range(3):s.sphere(27+i*7,20,2.4)
    s.cooling(34,28.4,8);s.flare(46,27,21)
    # píer e navio
    s.region(3);s.part(-.6);x0=4;ys=cl(x0);s.box(x0,(ys-33)/2+1,.5,2.6,ys+35,.35,C['conc'],bottom=True)
    for y in np.arange(-33,ys,3.4):
        for a in(-1,1):s.cyl(x0+a,y,-1,.22,1.6,C['conc2'],0,8,fine=True)
    s.box(x0,-31.4,.5,17,3,.4,C['conc'],bottom=True)
    for a in(-7,-3.5,3.5,7):s.cyl(x0+a,-31.4,-1,.4,1.6,C['conc2'],0,10,fine=True)
    for i in range(3):s.tube([(x0-.8+i*.8,ys+4,1.2),(x0-.8+i*.8,-31,1.2)],.16,(C['steel'],C['wine'],C['gold'])[i])
    s.lattice(x0-2.5,-31.6,.9,1.1,.6,5,3,C['yel']);s.lattice(x0+2.5,-31.6,.9,1.1,.6,5,3,C['yel'])
    for a in(-6,0,6):s.lamp(x0+a,-30.4,3.2,60)
    s.region(0)
    for x in range(-44,48,11):s.lamp(x,-11.8 if x>-22 else -8,4,90);s.lamp(x+5,14.9,4,90)
    scatter(s,60,lambda x,y:y>cl(x)+3 and (y>37 or y<-12.6) and not(abs(x-4)<4),lambda x,y:s.tree(x,y,s.r.uniform(.7,1.2)),gap=2.3)
    s.paths['rua']=[[x,-10.3,.15] for x in(-48,48)];s.paths['rua2']=[[x,13.5,.15] for x in(48,-48)]
    s.dyn=dict(vaso=(px,py))
    poi(s,1,'',(-9,0,6),42,-30,17);poi(s,2,'',(-22,16,2),58,-40,27);poi(s,3,'',(4,-26,2),42,-52,18)
    s.cam=dict(t=(0,-1,3),d=124,az=-28,el=28);return s

def p58():
    s=Scene('p58',4)
    h=lambda x,y:.22*sin(x*.42+y*.2)+.16*sin(y*.55-x*.13)
    def cf(x,y):
        d=max(abs(x)/40,abs(y-1)/11);col=lerp(C['sea'],C['deep'],.25+.5*noise(x,y));e=hypot(max(0,abs(x)-34),y-1)
        ell=max(0,abs(x)-30);r=hypot(ell,(y-1));f=max(0,1-abs(r-8.2)/1.5)*.65 if r<11 else 0;return col
    s.terrain(50,40,h,cf,step=1.25,bot=-9,side=(hx('1E7E97'),hx('0C3B5C')),matf=lambda x,y:WATER,dist=lambda x,y:max(0,hypot(max(0,abs(x)-31),y-1)-7.2))
    s.part(-1);ship_hull(s,0,1,-1.6,76,14,6.6,C['red'],hx('5A1218'),C['conc2'],.13);dz=5.0
    s.region(1);cols=[C['steel'],C['white'],C['steel2']]
    for i in range(7):
        x=-12+i*6.6
        for j,y in enumerate((-2.6,4.4)):
            s.part(dz);lv=s.r.randint(2,3);s.box(x,y,dz,.01,.01,.01,C['conc'],fine=True)
            for a in(-2.6,2.6):
                for b in(-2.4,2.4):s.box(x+a,y+b,dz,.25,.25,1+lv*2.1,C['yel'] if j else C['dark'],fine=True)
            for l in range(lv):
                zz=dz+1+l*2.1;s.box(x,y,zz,5.8,5.4,.18,C['conc2'],bottom=True);k=s.r.random()
                if k<.45:s.hcyl(x,y-.8,zz+.95,.7,3.4,s.r.choice(cols),METAL);s.hcyl(x,y+1.2,zz+.8,.5,3.4,s.r.choice(cols),METAL)
                elif k<.7:s.box(x-1,y,zz+.18,2.6,3.6,1.5,s.r.choice((C['cream'],C['steel2'],C['wine'])));s.cyl(x+1.6,y,zz+.18,.7,1.7,C['steel'],METAL,14)
                else:
                    for q in(-1.6,0,1.6):s.cyl(x+q,y-.5,zz+.18,.55,1.7,s.r.choice(cols),METAL,12)
                for b in(-2.7,2.7):s.tube([(x-2.9,y+b,zz+.75),(x+2.9,y+b,zz+.75)],.04,C['yel'],0,4)
            s.lt(x,y-3.2 if not j else y+3.2,dz+3.4,34);s.lt(x+1,y,dz+1+lv*2.1+1.2,20)
    s.part(dz);
    for q in range(4):s.tube([(-16,.2+q*.5,dz+1.7),(32,.2+q*.5,dz+1.7)],.17,(C['gold'],C['steel'],C['wine'],C['steel'])[q])
    s.column(-8.6,6.9,9,.7,plat=3);s.column(16.4,6.6,11,.7,C['white'],3)
    for x,y in((-1,1),(20,1)):
        s.part(dz);s.cyl(x,y,dz,.7,7.4,C['yel'],0,14);s.box(x,y,dz+7.4,2,1.7,1.5,C['yel']);s.lattice2=0
        a=.5;P=[(x,y,dz+8.4),(x+9*cos(a),y+9*sin(a)-4,dz+12.6)];s.tube(P,.24,C['yel'],0,4);s.tube([(x,y,dz+10.4),P[1]],.05,C['dark'],0,3);s.tube([P[1],(P[1][0],P[1][1],dz+7)],.04,C['dark'],0,3)
    s.region(2);s.part(dz);bx=-27.5
    for f in range(6):
        s.box(bx,1,dz+f*1.75,9,11.4,1.5,C['white']);s.box(bx,1,dz+f*1.75+1.5,9.7,12.1,.25,C['cream'],bottom=True);s.windows(bx,1,dz+f*1.75,9,11.4,1.5,1,9,0,.5,.45,lit=.7)
    s.box(bx,1,dz+10.5,6,9,1.6,C['glass'],GLASS);s.box(bx,1,dz+12.1,6.8,9.8,.25,C['white'],bottom=True)
    s.box(bx-6.6,1,dz,3,5,8,C['wine'],top=C['steel2']);s.cyl(bx-6.6,-.4,dz+8,.6,2.4,C['dark'],0,12);s.cyl(bx-6.6,2.4,dz+8,.6,2.4,C['dark'],0,12);s.smoke.append((bx-6.6,1,dz+10.4,.9))
    hxp=bx-4;hz=dz+13.4;s.part(hz);s.cyl(hxp,1,hz,4.9,.3,hx('3F6B57'),0,8);s.ring(hxp,1,hz+.3,3.3,3.55,.03,C['yel'],0,28)
    for a in(-.85,.85):s.box(hxp+a,1,hz+.3,.35,2.6,.04,C['white'],fine=True)
    s.box(hxp,1,hz+.3,1.5,.35,.04,C['white'],fine=True);s.box(hxp,1,dz+10,1,1,3.4,C['steel2'],METAL)
    for i in range(8):a=pi/8+i*pi/4;s.lt(hxp+4.6*cos(a),1+4.6*sin(a),hz+.7,7,(.3,1,.5))
    s.region(3);s.part(dz+.5)
    A=np.array((33.5,1,dz+.6));B_=np.array((46.5,-3.5,dz+17));d=B_-A
    for k in range(9):
        p,q=A+d*k/9,A+d*(k+1)/9;w=1.1-.06*k;w2=1.1-.06*(k+1)
        O=[np.array((0,w,0)),np.array((0,-w,0)),np.array((-w,0,w*.9))];O2=[o*w2/w for o in O]
        for i in range(3):s.tube([p+O[i],q+O2[i]],.09,C['red'],0,4);s.tube([p+O[i],q+O2[(i+1)%3]],.06,C['white'],0,3);s.tube([p+O[i],p+O[(i+1)%3]],.06,C['red'],0,3)
    s.tube([A,B_+d*.02],.18,C['steel2'],METAL);t=B_+d*.04;s.flares.append(tuple(t));s.lt(t[0],t[1],t[2]+1.2,900,(1,.45,.14));s.region(0)
    for x in range(-33,36,8):s.part(dz);s.tube([(x,-5.9,dz),(x,-5.9,dz+.9)],.04,C['yel'],0,3)
    s.tube([(-36,-5.95,dz+.9),(31,-5.95,dz+.9)],.045,C['yel'],0,4);s.tube([(-36,7.95,dz+.9),(31,7.95,dz+.9)],.045,C['yel'],0,4)
    for x in(-34,-20,-6,8,22):s.box(x,-6.05,3.2,3,.2,.9,C['white'],fine=True)
    letters(s,'P-58',-30,-6.12,1.9,2.5,C['white'],.1,MATTE)
    s.dyn=dict(heli=(hxp,1,hz+.3))
    poi(s,1,'',(8,1,9),46,-28,20);poi(s,2,'',(-29,1,14),38,-50,18);poi(s,3,'',(42,-2,15),40,-20,8)
    s.cam=dict(t=(1,0,6),d=112,az=-30,el=20);return s

def arx():
    s=Scene('arx',21);cx,cy=-18.6,-4;L=7
    def prof(x,y):
        r=hypot((x-cx)/1.12,y-cy)+.9*sin(math.atan2(y-cy,x-cx)*3+1);return r
    def h(x,y):
        r=prof(x,y);R=26
        g=1.0*ss(26,38,abs(y))*noise(x,y)+2.2*ss(10,0,hypot(x-34,y+30))*0
        if r>=R:return .4+g
        k=(R-r)/3.1;f=math.floor(k);t=k-f
        return max(-L*1.75-1,.4-(f+ss(.0,.34,t))*1.9)
    def cf(x,y):
        r=prof(x,y);R=26
        if r<R:
            k=(R-r)/3.1;f=math.floor(k);t=k-f;wall=t<.36;c=(C['ochre'],hx('C97B4A'),hx('A9583A'),hx('D19A66'))[f%4]
            if r<4.6:return hx('3E8E93')
            return lerp(c,C['ochre2'],.55) if wall else lerp(c,(.9,.72,.52),.22)
        return lerp(hx('C08A55'),lerp(hx('8FA050'),C['green'],noise(x*1.3,y)),ss(R,R+4,r))
    s.terrain(50,40,lambda x,y:.4+ss(26,38,abs(y))*noise(x,y),cf,step=1.25,bot=-17,side=(hx('A8623C'),hx('6E3D28')),skip=lambda x,y:prof(x,y)<26.9,anyskip=True)
    s.part(-14);s.A.reg=1;N=96;rows=[(29.4,.43,hx('97A152')),(28,.46,hx('AE9853')),(26.4,.46,hx('C08A55'))];z0=.4
    for f in range(7):
        r=26-3.1*f;c=(C['ochre'],hx('C97B4A'),hx('A9583A'),hx('D19A66'))[f%4];dk=lerp(c,C['ochre2'],.5);lt=lerp(c,(.93,.76,.56),.3)
        rows+=[(r,z0,lt),(r,z0,dk),(r-.95,z0-1.9,dk),(r-.95,z0-1.9,lt)];z0-=1.9
    rows.append((4.0,z0,hx('C97B4A')));V=[];cs=[]
    for r,zz,c in rows:
        for i in range(N):
            a=2*pi*i/N;rr=r-.9*sin(a*3+1)*min(1,r/18)+.16*sin(a*17+r)+.1*sin(a*31+r*2);x=cx+1.12*rr*cos(a);y=cy+rr*sin(a);x=max(-49.95,x);V.append((*s.clip(x,y),zz+(ss(26,38,abs(y))*noise(x,y) if r>26 else 0)));cs.append(c)
    s.A.add(V,[(j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i) for j in range(len(rows)-1) if rows[j][:2]!=rows[j+1][:2] for i in range(N)],C['ochre'],0,False,vcol=cs)
    b=s.A.n;s.A.add([(cx+1.12*6*cos(2*pi*i/40),cy+6*sin(2*pi*i/40),z0+.35) for i in range(40)],[tuple(range(40))],hx('3E9A9C'),WATER)
    for q in range(40):s.A.vd[b+q]=5.6
    s.A.reg=0
    s.region(2);pad(s,31,7,32,22,z=.55);z=.77;s.h0=s.h;s.h=lambda x,y:z if (15<x<47 and -4<y<18) else s.h0(x,y)
    def shed(x,y,w,d,H,col,roof):
        s.part(z);s.box(x,y,z,w,d,H,col);V=[(x-w/2-.2,y-d/2-.2,z+H),(x+w/2+.2,y-d/2-.2,z+H),(x+w/2+.2,y+d/2+.2,z+H),(x-w/2-.2,y+d/2+.2,z+H),(x-w/2-.2,y,z+H+d*.18),(x+w/2+.2,y,z+H+d*.18)]
        s.A.add(V,[(0,1,5,4),(2,3,4,5),(3,0,4),(1,2,5)],roof,METAL);s.windows(x,y,z+H*.45,w,d,H*.4,1,10,0,.7,.5,lit=.6);s.lt(x-w*.25,y-d/2-1,z+H*.8,30);s.lt(x+w*.25,y-d/2-1,z+H*.8,30)
    shed(25,12,15,8,5,C['cream'],C['wine']);shed(39.5,12,11,8,6.6,C['white'],C['steel']);shed(41,1.5,9,6.4,4,C['steel2'],C['wine2'])
    s.region(3)
    for x,H in((31.2,17),(34.6,14)):s.part(z);s.cyl(x,4.6,z,.95,H,C['white'],0,18,.65,cap=False,seg=3);s.cyl(x,4.6,z+H*.8,.74,H*.08,C['red'],0,18,cap=False,fine=True);s.cyl(x,4.6,z+H*.93,.7,H*.06,C['red'],0,18,cap=False,fine=True);s.smoke.append((x,4.6,z+H,1.2));s.lt(x,3.2,z+3,34)
    def conveyor(a,b):
        a,b=np.array(a,float),np.array(b,float);d=b-a;n=int(np.linalg.norm(d)/3);s.part(z);nn=np.array((-d[1],d[0],0));nn/=np.linalg.norm(nn)
        V=[tuple(p+nn*q*.75+np.array((0,0,zz))) for p in(a,b) for q,zz in((-1,0),(1,0),(1,1.1),(-1,1.1))]
        s.A.add(V,[(0,4,5,1)[::-1],(1,5,6,2)[::-1],(2,6,7,3)[::-1],(3,7,4,0)[::-1],(3,2,1,0),(4,5,6,7)],C['steel'],METAL)
        for i in range(1,n):
            p=a+d*i/n;g=s.h(p[0],p[1])
            if p[2]-g>1:
                for q in(-.7,.7):s.tube([(p[0]+nn[0]*q,p[1]+nn[1]*q,g),(p[0]+nn[0]*q*.7,p[1]+nn[1]*q*.7,p[2])],.1,C['dark'],0,4)
    conveyor((9.4,-3,1.6),(20,3.4,7));conveyor((21,4.6,7),(33,11,6.6))
    s.frame(20.6,4,4.4,4,3,2.1);s.region(0)
    s.part(.5);s.box(8,-4,.4,5,4.6,3.6,C['steel2'],METAL,top=C['dark']);s.box(8,-4,4,3,3,1.2,C['yel'],taper=.4)
    s.tank(24,1.4-1.5,2,3);s.tank(29.4,-1,1.7,3.4,C['cream'])
    for x,y,r,H,c in((17,-20,6.4,5.6,hx('B98A5E')),(28,-22,5.4,4.8,hx('8C7565')),(38,-19,6.6,6,hx('C49A6C'))):s.part(.4);s.cyl(x,y,.2,r,H,c,0,26,.25,cap=False,seg=4)
    s.region(1);s.region(0)
    s.part(.4);s.strip([(9,8),(14,-10),(26,-11.4),(48,-11)],3.4,hx('CFA878'),.16)
    for x in range(16,48,8):s.lamp(x,-8.4,4,80)
    scatter(s,115,lambda x,y:prof(x,y)>28.5 and not(13<x<49 and -14<y<20) and all(hypot(x-a,y-b)>8 for a,b in((17,-20),(28,-22),(38,-19))) and not(5<x<16 and -12<y<10),lambda x,y:s.tree(x,y,s.r.uniform(.7,1.25),s.r.choice((C['green'],C['green3'],hx('9AA04E'),C['green2']))),gap=2.4)
    P=[]
    for i in range(90):
        t=i/89;a=.15-t*2*pi*1.55;R=26-3.1*(t*5.2)-1.75;x=cx+1.12*R*cos(a);y=cy+R*sin(a)
        rr=prof(x,y);x=cx+(x-cx)*(R/rr);y=cy+(y-cy)*(R/rr);f=min(6,int((26-prof(x,y))/3.1));P.append([float(x),float(y),float(.4-1.9*(26-R)/3.1)])
    s.paths['mina']=P
    for i in range(0,90,9):x,y,q=P[i];s.lt(x,y,q+3,46)
    poi(s,1,'',(cx,cy,-5),56,-30,36);poi(s,2,'',(32,8,4),44,-24,20);poi(s,3,'',(29,3,8),34,-46,12)
    s.boxes={1:((-46,-31,-14),(6,23,1))}
    s.cam=dict(t=(0,-1,-1),d=122,az=-30,el=33);return s
ALL=dict(ssa=ssa,cam=cam,mat=mat,p58=p58,arx=arx)

# ---------- peças móveis, compartilhadas
def movers():
    out={}
    def new(n):
        s=Scene(n,3);out[n]=s;return s
    for n,c in(('carro1',C['wine']),('carro2',C['white']),('carro3',C['steel'])):new(n).car(c)
    s=new('caminhao');s.box(.3,0,.75,4.4,1.7,1.5,C['white'],top=C['cream'],fine=True,bottom=True);s.box(-2.6,0,.45,1.3,1.6,1.7,C['wine'],fine=True,bottom=True);s.box(-3.0,0,1.25,.6,1.4,.7,C['glass'],GLASS,fine=True)
    for a in(-2.5,.3,1.8):
        for b in(-.75,.75):s.tube([(a,b-.14,.42),(a,b+.14,.42)],.42,C['dark'],0,10,caps=True)
    s=new('fora');s.box(-.3,0,.8,3.6,2,.35,C['dark'],fine=True,bottom=True);V=[(-2.4,-1.3,1.5),(1.6,-1.3,1.2),(1.6,1.3,1.2),(-2.4,1.3,1.5),(-3,-1.5,2.9),(2.2,-1.5,2.7),(2.2,1.5,2.7),(-3,1.5,2.9)];s.B.add(V,[(3,2,1,0),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)],C['yel']);s.blob(-.5,0,2.75,1.35,C['ochre2'],.55,MATTE);s.box(2.1,-.5,1.2,1,1,1.3,C['yel'],fine=True);s.box(2.45,-.5,1.7,.4,.9,.6,C['glass'],GLASS,fine=True)
    for a in(-1.4,1.7):
        for b in(-1.05,1.05):s.tube([(a,b-.25,.7),(a,b+.25,.7)],.7,C['dark'],0,12,caps=True)
    s=new('navio');ship_hull(s,0,0,-1.2,34,7,4.6,hx('26313C'),C['wine2'],C['wine'],.16,True);s.box(-13,0,3.4,4.4,6,3.6,C['white'],fine=True);s.box(-12.6,0,7,2.6,6.6,1,C['glass'],GLASS,fine=True);s.box(-12.8,0,8,3.4,6.8,.25,C['white'],fine=True);s.cyl(-14,0,8.2,.6,1.6,C['wine'],0,10,fine=True)
    for q in(-1.5,-.5,.5,1.5):s.tube([(-10,q,3.9),(13,q,3.9)],.13,C['steel'])
    for x in(-6,-1,4,9):s.box(x,0,3.4,.3,5.6,.7,C['gold'],fine=True)
    s.tube([(1,0,3.4),(1,0,7.4),(4.6,0,6.8)],.14,C['yel'],0,6)
    s=new('apoio');ship_hull(s,0,0,-.8,13,3.8,2.5,C['gold'],C['wine2'],C['conc2'],.3,True);s.box(2,0,1.7,3.4,3,2,C['white'],fine=True);s.box(2.3,0,3.7,2,2.6,.9,C['glass'],GLASS,fine=True);s.box(2.2,0,4.6,2.5,3,.2,C['white'],fine=True);s.box(-3,0,1.7,3.6,2.2,.8,C['wine'],fine=True);s.tube([(2.2,0,4.8),(2.2,0,6.6)],.07,C['dark'],0,4)
    s=new('barco');ship_hull(s,0,0,-.3,4.4,1.5,.9,C['white'],C['blue'],C['cream'],.4,True);s.tube([(.2,0,.5),(.2,0,5)],.06,C['steel2']);
    for y_,o_ in((-.05,1),(.05,-1)):s.B.add([(.1,y_,1),(-2,y_,1.1),(.1,y_,4.8),(.35,y_,1),(1.9,y_,.9),(.35,y_,4)],[(1,0,2)[::o_],(3,4,5)[::o_]],C['white'])
    s=new('heli');s.dome(0,0,0,1.15,1,C['wine'],METAL,14,8,fine=True,full=True);s.dome(.55,0,.1,.85,.8,C['glass'],GLASS,12,6,fine=True,full=True);s.tube([(-.7,0,.25),(-4,0,.7)],.22,C['wine'],METAL,8);s.box(-4,0,.5,.7,.12,1.5,C['white'],fine=True);s.tube([(0,0,.9),(0,0,1.45)],.1,C['dark'],0,6)
    for b in(-.7,.7):s.tube([(-1.2,b,-1.2),(1.2,b,-1.2)],.07,C['dark'],0,5);s.tube([(.4,b,-1.2),(.4,b*.6,-.6)],.05,C['dark'],0,4)
    s=new('rotor')
    for a in range(4):c,q=cos(a*pi/2),sin(a*pi/2);s.B.add([(-.16*q,.16*c,0),(.16*q,-.16*c,0),(3.6*c+.12*q,3.6*q-.12*c,0),(3.6*c-.12*q,3.6*q+.12*c,0)],[(0,1,2,3),(3,2,1,0)],C['dark'])
    s=new('drone');s.box(0,0,-.22,1.3,.9,.44,C['wine'],METAL,fine=True,bottom=True,taper=.14);s.dome(.45,0,-.25,.28,.28,C['dark'],GLASS,10,6,fine=True,full=True)
    for a in(-1,1):
        for b in(-1,1):s.tube([(a*.4,b*.3,.05),(a*1.35,b*1.2,.12)],.09,C['dark'],METAL,6);s.cyl(a*1.35,b*1.2,.0,.17,.3,C['gold'],METAL,10,fine=True);s.box(a*1.35,b*1.2,-.12,.14,.14,.1,C['white'] if a>0 else C['red'],LAMP,fine=True)
    s=new('helice');s.B.add([(-.85,-.07,0),(.85,-.07,0),(.85,.07,0),(-.85,.07,0)],[(0,1,2,3),(3,2,1,0)],C['steel'])
    s=new('guindaste');s.box(0,0,1.5,3.4,2.4,1.9,C['yel'],fine=True,bottom=True);s.box(-2.1,0,1.5,1,2.4,1.5,C['dark'],fine=True);s.box(1,-.9,2.2,1.1,.7,1.1,C['glass'],GLASS,fine=True)
    A=np.array((1.4,0,2.6));B_=np.array((9.2,0,17.5));d=B_-A
    for k in range(10):
        p,q=A+d*k/10,A+d*(k+1)/10
        for a,b in((-.42,-.3),(.42,-.3),(.42,.3),(-.42,.3)):
            o=np.array((b*.9,a,b*-.5));s.tube([p+o,q+o],.07,C['yel'],0,4)
        for a in(-.42,.42):s.tube([p+np.array((-.27,a,.15)),q+np.array((.27,a,-.15))],.045,C['yel'],0,3)
    s.tube([(-1.6,0,3.4),(-1,0,7),tuple(B_)],.05,C['dark'],0,3)
    s=new('esteira')
    for b in(-1.35,1.35):s.box(0,b,.0,4.6,.8,1.15,C['dark'],fine=True)
    s.box(0,0,.7,2,2,.8,C['steel2'],METAL,fine=True)
    s=new('carga');s.tube([(0,0,0),(0,0,-5)],.045,C['dark'],0,3);s.hcyl(0,0,-6,.62,3.4,C['wine'],METAL,0,fine=True);s.tube([(-1.2,0,-5.5),(0,0,-4.6),(1.2,0,-5.5)],.04,C['dark'],0,3)
    s=new('andaime')# um nível de andaime em volta do vaso
    R=2.5
    for a,b in((-1,-1),(1,-1),(1,1),(-1,1)):
        s.box(a*R,b*R,0,.13,.13,1.9,C['yel'],fine=True)
    for q in(-1,1):
        s.box(0,q*R,1.75,2*R+.9,.95,.12,C['wsand'],fine=True,bottom=True);s.box(q*R,0,1.76,.95,2*R+.9,.12,C['wsand'],fine=True,bottom=True)
        s.tube([(-R,q*(R+.4),2.45),(R,q*(R+.4),2.45)],.05,C['yel'],0,4);s.tube([(q*(R+.4),-R,2.45),(q*(R+.4),R,2.45)],.05,C['yel'],0,4);s.tube([(-R,q*R,0),(R,q*R,1.8)],.045,C['yel'],0,4)
    return out

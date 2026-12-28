import math, random, numpy as np
from math import sin,cos,pi,hypot
def hx(h): h=h.lstrip('#'); return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
C=dict(white=hx('F2EDE4'),cream=hx('E6DAC4'),steel=hx('C9CCD0'),steel2=hx('A9AEB6'),dark=hx('3B3E45'),conc=hx('BDB7AC'),conc2=hx('A39D92'),asph=hx('4A4A50'),wine=hx('8E1B2F'),wine2=hx('6B1520'),gold=hx('C9A961'),yel=hx('E7B23A'),
 terra=hx('B9603F'),terra2=hx('A04E33'),glass=hx('2B4A5C'),glass2=hx('3F6F86'),green=hx('5E8B45'),green2=hx('3F7038'),green3=hx('7FA353'),sand=hx('E9D3A4'),wsand=hx('C9AD7C'),sea=hx('2C94A6'),deep=hx('12597A'),shal=hx('6CC6C0'),trunk=hx('7A5A3E'),rock=hx('55504E'),earth=hx('8A5A3C'),earth2=hx('6E4530'),red=hx('C8352C'),blue=hx('2F6FA8'),ochre=hx('B4633A'),ochre2=hx('8F4527'))
MATTE,METAL,GLASS,LAMP,WATER,LEAF=0,1,2,3,4,5
class Mesh:
    """V verts, F faces; cada face tem cor (ou cor por vértice), material, região e base (z0)"""
    def __init__(s): s.V=[];s.F=[];s.fc=[];s.fm=[];s.fr=[];s.fz=[];s.fp=[];s.sm=[];s.vc={};s.vd={};s.n=0;s.part=0;s.reg=0;s.z0=0
    def add(s,V,F,col,mat=0,smooth=False,vcol=None,uvc=None):
        V=np.asarray(V,float);b=s.n;s.V.append(V);s.n+=len(V)
        for f in F:
            s.F.append([b+i for i in f]);s.fc.append(col);s.fm.append(mat);s.fr.append(s.reg);s.fz.append(s.z0);s.fp.append(s.part);s.sm.append(smooth)
        if vcol is not None:
            for i,c in enumerate(vcol): s.vc[b+i]=c
class Scene:
    def __init__(s,name,seed=7):
        s.name=name;s.A=Mesh();s.B=Mesh();s.lights=[];s.smoke=[];s.flares=[];s.movers=[];s.paths={};s.pois=[];s.r=random.Random(seed);s._p=0;s.h=lambda x,y:0
    def part(s,z0=0,reg=None):
        s._p+=1
        for m in (s.A,s.B):
            m.part=s._p;m.z0=z0
            if reg is not None:m.reg=reg
    def region(s,r): s.A.reg=s.B.reg=r
    def m(s,fine): return s.B if fine else s.A
    # ---- primitivas
    def quad(s,p,col,mat=0,fine=False): s.m(fine).add(p,[(0,1,2,3)],col,mat)
    def box(s,x,y,z,w,d,h,col,mat=0,rot=0,fine=False,bottom=False,top=None,taper=0):
        c,n=cos(rot),sin(rot);V=[]
        for k,(zz,t) in enumerate(((z,0),(z+h,taper))):
            for a,b in ((-1,-1),(1,-1),(1,1),(-1,1)):
                u,v=a*(w/2-t),b*(d/2-t);V.append((x+u*c-v*n,y+u*n+v*c,zz))
        F=[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        if bottom:F.append((3,2,1,0))
        if top is None: F.append((4,5,6,7))
        s.m(fine).add(V,F,col,mat)
        if top is not None: s.m(fine).add(V[4:],[(0,1,2,3)],top,mat)
    def cyl(s,x,y,z,r,h,col,mat=0,n=20,r2=None,cap=True,fine=False,capcol=None,seg=1):
        r2=r if r2 is None else r2;V=[];F=[]
        for k in range(seg+1):
            t=k/seg;rr=r+(r2-r)*t
            V+=[(x+rr*cos(2*pi*i/n),y+rr*sin(2*pi*i/n),z+h*t) for i in range(n)]
        for k in range(seg): F+=[(k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i) for i in range(n)]
        s.m(fine).add(V,F,col,mat,True)
        if cap and r2>0.01: s.m(fine).add(V[-n:],[tuple(range(n))],capcol or col,mat)
    def dome(s,x,y,z,r,h,col,mat=0,n=20,k=5,fine=False,full=False):
        V=[];F=[];a0=-pi/2 if full else 0
        for j in range(k+1):
            a=a0+(pi/2-a0)*j/k
            V+=[(x+r*cos(a)*cos(2*pi*i/n),y+r*cos(a)*sin(2*pi*i/n),z+h*sin(a)) for i in range(n)]
        for j in range(k):F+=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for i in range(n)]
        s.m(fine).add(V,F,col,mat,True)
    def tube(s,P,r,col,mat=METAL,n=6,fine=True,caps=False):
        P=[np.array(p,float) for p in P];V=[];F=[]
        for i,p in enumerate(P):
            d=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]);d/=np.linalg.norm(d)+1e-9
            u=np.cross(d,(0,0,1) if abs(d[2])<.9 else (1,0,0));u/=np.linalg.norm(u);v=np.cross(d,u)
            V+=[tuple(p+r*(u*cos(2*pi*k/n)+v*sin(2*pi*k/n))) for k in range(n)]
        for i in range(len(P)-1):F+=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for k in range(n)]
        if caps:F+=[tuple(range(n))[::-1],tuple(range((len(P)-1)*n,len(P)*n))]
        s.m(fine).add(V,F,col,mat,True)
    def ring(s,x,y,z,r,r2,h,col,mat=0,n=20,fine=True):
        V=[]
        for rr,zz in ((r,z),(r2,z),(r2,z+h),(r,z+h)):V+=[(x+rr*cos(2*pi*i/n),y+rr*sin(2*pi*i/n),zz) for i in range(n)]
        F=[]
        for j in range(4):
            if j==3:continue
            F+=[(j*n+i,j*n+(i+1)%n,((j+1)%4)*n+(i+1)%n,((j+1)%4)*n+i) for i in range(n)]
        s.m(fine).add(V,[f if True else f for f in F],col,mat)
    def hcyl(s,x,y,z,r,L,col,mat=METAL,ang=0,n=14,fine=False):
        c,q=cos(ang),sin(ang);V=[];F=[]
        prof=[(-L/2-r*.45,r*.1),(-L/2-r*.35,r*.6),(-L/2,r),(L/2,r),(L/2+r*.35,r*.6),(L/2+r*.45,r*.1)]
        for t,rr in prof:
            V+=[(x+t*c-rr*cos(2*pi*i/n)*q,y+t*q+rr*cos(2*pi*i/n)*c,z+rr*sin(2*pi*i/n)) for i in range(n)]
        for j in range(len(prof)-1):F+=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for i in range(n)]
        s.m(fine).add(V,F,col,mat,True)
    def blob(s,x,y,z,r,col,sq=.85,mat=LEAF,j=.22):
        g=(1+5**.5)/2;V0=[(-1,g,0),(1,g,0),(-1,-g,0),(1,-g,0),(0,-1,g),(0,1,g),(0,-1,-g),(0,1,-g),(g,0,-1),(g,0,1),(-g,0,-1),(-g,0,1)]
        F0=[(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
        a=s.r.random()*6;V=[]
        for v in V0:
            v=np.array(v)/np.linalg.norm(v)*r*(1+s.r.uniform(-j,j));V.append((x+v[0]*cos(a)-v[1]*sin(a),y+v[0]*sin(a)+v[1]*cos(a),z+v[2]*sq))
        s.B.add(V,F0,col,mat,False)
    # ---- terreno
    def terrain(s,hw,hd,hf,cf,rad=9,step=1.25,bot=-6,side=(C['earth'],C['earth2']),matf=None,skip=None,dist=None,anyskip=False):
        s.h=hf;nx=int(2*hw/step);ny=int(2*hd/step);V=[];cols=[]
        def cl(x,y):
            ax,ay=abs(x)-(hw-rad),abs(y)-(hd-rad)
            if ax>0 and ay>0:
                d=hypot(ax,ay)
                m_=max(ax,ay);k=m_/d
                return math.copysign(hw-rad+ax*k,x),math.copysign(hd-rad+ay*k,y)
            return x,y
        s.clip=cl
        for j in range(ny+1):
            for i in range(nx+1):
                x,y=cl(-hw+2*hw*i/nx,-hd+2*hd*j/ny);V.append((x,y,hf(x,y)));cols.append(cf(x,y))
        I=lambda i,j:j*(nx+1)+i
        s.part(bot);G={}
        for j in range(ny):
            for i in range(nx):
                f=(I(i,j),I(i+1,j),I(i+1,j+1),I(i,j+1));
                if skip and (any if anyskip else all)(skip(V[k][0],V[k][1]) for k in f):continue
                mt=matf(np.mean([V[k][0] for k in f]),np.mean([V[k][1] for k in f])) if matf else 0
                G.setdefault(mt,[]).append(f)
        for mt,F in G.items():
            b0=s.A.n;s.A.add(V,F,C['green'],mt,True,vcol=cols)
            if dist:
                for q,v in enumerate(V):s.A.vd[b0+q]=dist(v[0],v[1])
        rim=[I(i,0) for i in range(nx+1)]+[I(nx,j) for j in range(1,ny+1)]+[I(i,ny) for i in range(nx-1,-1,-1)]+[I(0,j) for j in range(ny-1,0,-1)]
        n=len(rim);T=[V[k] for k in rim]
        def band(a,b,col):
            s.A.add(a+b,[(i,n+i,n+(i+1)%n,(i+1)%n)for i in range(n)],col,0,True)
        mid=[(p[0],p[1],min(p[2]-.5,-1.4)) for p in T];lo=[(p[0]*.985,p[1]*.985,bot) for p in T]
        band(T,mid,side[0]);band(mid,lo,side[1])
    def shore(s,coast,hw=50,hd=40,z=-.33,far=C['deep']):
        """lâmina d'água da costa até a borda, com a distância da praia guardada por vértice (espuma animada)"""
        D=[-1.6,-.6,0,.7,1.6,2.8,4.4,6.5,9,12,15.5,19,22.5,26,40];nx=80;V=[];cs=[];ds=[];mix=lambda a,b,t:tuple(a[i]+(b[i]-a[i])*max(0,min(1,t)) for i in range(3))
        for d in D:
            for i in range(nx+1):
                x=-hw+2*hw*i/nx;y=max(-hd,coast(x)-d);dd=coast(x)-y;x2,y2=s.clip(x,y);V.append((x2*1.004,y2*1.004,z));cs.append(mix(mix(C['shal'],C['sea'],dd/8),far,(dd-8)/13));ds.append(max(0,dd))
        F=[(j*(nx+1)+i,(j+1)*(nx+1)+i,(j+1)*(nx+1)+i+1,j*(nx+1)+i+1) for j in range(len(D)-1) for i in range(nx)]
        s.part(-6);b=s.A.n;s.A.add(V,F,C['sea'],WATER,True,vcol=cs)
        for q,d in enumerate(ds):s.A.vd[b+q]=d
        rim=[V[j*(nx+1)] for j in range(len(D))]+[V[(len(D)-1)*(nx+1)+i] for i in range(1,nx+1)]+[V[j*(nx+1)+nx] for j in range(len(D)-2,-1,-1)]
        n=len(rim);s.A.add([(p[0]*1.001,p[1]*1.001,z) for p in rim]+[(p[0]*1.001,p[1]*1.001,-2.6) for p in rim],[(i,n+i,n+i+1,i+1) for i in range(n-1)],C['sea'],0,True,vcol=[mix(c,(1,1,1),.12) for c in [C['sea']]*n]+[mix(C['deep'],(0,0,0),.1)]*n)
    def strip(s,P,w,col,dz=.12,mat=0,fine=False):
        """faixa que acompanha o terreno (rua, calçada)"""
        V=[];P=[np.array(p[:2],float) for p in P]
        for i,p in enumerate(P):
            d=P[min(i+1,len(P)-1)]-P[max(i-1,0)];d/=np.linalg.norm(d);nn=np.array([-d[1],d[0]])
            for q in (p-nn*w/2,p+nn*w/2):V.append((q[0],q[1],max(s.h(*q),s.h(*p))+dz))
        F=[(2*i,2*i+2,2*i+3,2*i+1) for i in range(len(P)-1)]
        s.m(fine).add(V,F,col,mat)
    # ---- vegetação e miudezas
    def tree(s,x,y,k=1,col=None):
        z=s.h(x,y);s.part(z);c=col or s.r.choice((C['green'],C['green2'],C['green3']))
        s.cyl(x,y,z-.1,.16*k,1.3*k,C['trunk'],0,5,.1*k,False,True);s.blob(x,y,z+2.1*k,1.25*k,c);s.blob(x+.6*k,y+.3*k,z+1.7*k,.85*k,c)
    def palm(s,x,y,k=1):
        z=s.h(x,y);s.part(z);H=4.6*k;b=s.r.uniform(-.5,.5)
        P=[(x+b*(t*t),y,z+H*t) for t in (0,.35,.7,1)];s.tube(P,.14*k,C['trunk'],0,5)
        for i in range(9):
            a=i*2*pi/9+s.r.random()*.4;V=[];L=2.1*k
            for t in (0,.35,.7,1):
                r=L*t;zz=z+H+.55*k*sin(t*2.2)-1.5*k*t*t;w=.34*k*(1-t*.85)
                V+=[(x+b+r*cos(a)-w*sin(a),y+r*sin(a)+w*cos(a),zz-.12*k),(x+b+r*cos(a)+w*sin(a),y+r*sin(a)-w*cos(a),zz-.12*k),(x+b+r*cos(a),y+r*sin(a),zz)]
            F=[]
            for q in range(3):
                o=q*3;F+=[(o+2,o,o+3,o+5),(o+1,o+2,o+5,o+4)]
            s.B.add(V,F,s.r.choice((C['green'],C['green2'])),LEAF)
    def lamp(s,x,y,H=3.2,pw=60,col=(1,.72,.38)):
        z=s.h(x,y);s.part(z);s.tube([(x,y,z),(x,y,z+H)],.07,C['dark'],0,4);s.box(x,y,z+H,.4,.4,.16,C['cream'],LAMP,fine=True);s.lights.append((x,y,z+H-.25,col,pw))
    def lt(s,x,y,z,pw=40,col=(1,.74,.42)): s.lights.append((x,y,z,col,pw))
    def windows(s,x,y,z,w,d,h,nf,nw,rot=0,ww=.62,wh=.55,sides=(0,1,2,3),lit=.35):
        c,q=cos(rot),sin(rot);fh=h/nf
        for sd in sides:
            L=w if sd%2==0 else d;D=d if sd%2==0 else w;k=max(1,round(nw*L/max(w,d)));cw=L/k;a=rot+sd*pi/2;ca,sa=cos(a),sin(a)
            for f in range(nf):
                for i in range(k):
                    u=-L/2+cw*(i+.5);v=-(D/2+.03);z0=z+fh*(f+.5)-fh*wh/2;z1=z0+fh*wh;W=cw*ww/2
                    P=[(u-W,z0),(u+W,z0),(u+W,z1),(u-W,z1)]
                    g=C['glass'] if s.r.random()>lit else C['glass2']
                    s.B.add([(x+p*ca-v*sa,y+p*sa+v*ca,zz) for p,zz in P],[(0,1,2,3)],g,GLASS)
    def tower(s,x,y,w,d,nf,col,rot=0,nw=4,fh=1.15):
        z=s.h(x,y);s.part(z-1);H=nf*fh;s.box(x,y,z-1,w,d,H+1,col,0,rot,top=C['conc'])
        for k in range(4):
            pass
        s.box(x,y,z+H,w*.45,d*.45,1,C['cream'],0,rot);s.windows(x,y,z+.3,w,d,H-.4,nf,nw,rot)
    def house(s,x,y,w,d,h,col,rot=0,gable=True):
        z=s.h(x,y);s.part(z-1);s.box(x,y,z-1,w,d,h+1,col,0,rot,top=C['conc2'])
        c,q=cos(rot),sin(rot)
        if gable:
            o=.22;rh=.32*d;L=[(-w/2-o,-d/2-o,z+h-.05),(w/2+o,-d/2-o,z+h-.05),(w/2+o,d/2+o,z+h-.05),(-w/2-o,d/2+o,z+h-.05),(-w/2-o,0,z+h+rh),(w/2+o,0,z+h+rh)]
            V=[(x+a*c-b*q,y+a*q+b*c,zz) for a,b,zz in L];s.A.add(V,[(0,1,5,4),(2,3,4,5)],s.r.choice((C['terra'],C['terra2'])),0);s.A.add(V,[(3,0,4),(1,2,5)],col,0)
        else: s.box(x+w*.2*c,y+w*.2*q,z+h,.7,.7,.6,C['blue'],0,rot,fine=True)
        s.windows(x,y,z+.2,w,d,h-.3,max(1,round(h/1.5)),2,rot,.4,.45)
    def car(s,col):
        s.box(0,0,.18,2.1,.95,.42,col,METAL,fine=True,bottom=True);s.box(-.1,0,.6,1.15,.82,.36,C['glass'],GLASS,fine=True,taper=.1)
        for a in (-.65,.65):
            for b in (-.45,.45):s.tube([(a,b-.08,.2),(a,b+.08,.2)],.2,C['dark'],0,8,caps=True)
    # ---- equipamentos industriais
    def tank(s,x,y,r,h,col=None,floating=False):
        z=s.h(x,y);s.part(z);col=col or C['white'];s.cyl(x,y,z,r,h,col,0,28,cap=False)
        if floating:s.cyl(x,y,z+h*.6,r*.97,.02,C['steel2'],0,28);s.ring(x,y,z+h-.15,r-.12,r+.02,.18,C['steel'],0,28)
        else:s.cyl(x,y,z+h,r,r*.12,col,0,28,r*.05)
        s.ring(x,y,z+h-.1,r,r+.18,.12,C['steel'],0,28);s.ring(x,y,z+h*.5,r,r+.08,.1,C['steel2'],0,28)
        a0=s.r.random()*6;P=[(x+(r+.28)*cos(a0+t*2.1),y+(r+.28)*sin(a0+t*2.1),z+h*t) for t in np.linspace(0,1,13)]
        for i in range(12):
            a=a0+2.1*(i+.5)/12;s.box(x+(r+.24)*cos(a),y+(r+.24)*sin(a),z+h*(i+.5)/12,.4,r*2.1/12,.08,C['dark'],0,a,fine=True)
        s.tube([(p[0],p[1],p[2]+.6) for p in P],.035,C['yel'],0,4)
    def column(s,x,y,h,r,col=None,plat=3):
        z=s.h(x,y);s.part(z);col=col or C['steel'];s.cyl(x,y,z,r*1.18,h*.1,C['conc'],0,16);s.cyl(x,y,z+h*.1,r,h*.9,col,METAL,16,cap=False,seg=3);s.dome(x,y,z+h,r,r*.7,col,METAL,16,3)
        for i in range(plat):
            zz=z+h*(.32+.62*i/max(1,plat-1)) if plat>1 else z+h*.9;s.ring(x,y,zz,r,r+.55,.1,C['dark'],0,14)
            s.tube([(x+(r+.5)*cos(a),y+(r+.5)*sin(a),zz+.55) for a in np.linspace(0,2*pi,13)],.035,C['yel'],0,4)
        s.tube([(x+r+.12,y,z+h*.1),(x+r+.12,y,z+h*.95)],.05,C['yel'],0,4)
        s.tube([(x,y,z+h+r*.6),(x,y,z+h+r*.6+.6),(x-r-.45,y,z+h+r*.6+.6),(x-r-.45,y,z+1.6)],.13,C['steel2'],METAL,6)
        if h>8:s.lt(x+r+.7,y,z+h*.62,22);s.lt(x-r-.7,y-.3,z+h*.95,16)
    def sphere(s,x,y,r):
        z=s.h(x,y);s.part(z);s.dome(x,y,z+r*1.35,r,r,C['white'],0,20,10,full=True)
        for i in range(8):
            a=i*pi/4;s.tube([(x+r*.96*cos(a),y+r*.96*sin(a),z),(x+r*.96*cos(a),y+r*.96*sin(a),z+r*1.35)],.12,C['steel2'],METAL,6)
        s.ring(x,y,z+r*1.3,r,r+.3,.08,C['dark'],0,20)
    def furnace(s,x,y,k=1,stack=9):
        z=s.h(x,y);s.part(z)
        for a in (-1,1):
            for b in (-1,1):s.box(x+a*1.5*k,y+b*1.1*k,z,.25,.25,1,C['dark'],fine=True)
        s.box(x,y,z+1,3.6*k,2.8*k,2.8*k,C['cream'],0);s.box(x,y,z+1+2.8*k,3.6*k,2.8*k,1.2*k,C['steel2'],METAL,taper=.95*k)
        for i in range(-1,2):s.box(x+i*1.1*k,y-1.42*k,z+1,.12,.1,2.8*k,C['dark'],fine=True)
        s.cyl(x,y,z+1+4*k,.5*k,stack,C['white'],0,14,.4*k,cap=False,seg=2);s.cyl(x,y,z+1+4*k+stack*.82,.46*k,stack*.09,C['red'],0,14,cap=False,fine=True)
        s.smoke.append((x,y,z+1+4*k+stack,.8));s.lt(x,y-2*k,z+1.2,40,(1,.5,.2))
    def exch(s,x,y,n=3,ang=0):
        z=s.h(x,y);s.part(z)
        for i in range(n):
            q=i*1.5;s.hcyl(x-q*sin(ang),y+q*cos(ang),z+1,.48,3,C['steel'],METAL,ang)
            for t in (-1,1):s.box(x-q*sin(ang)+t*cos(ang),y+q*cos(ang)+t*sin(ang),z,.3,.8,.7,C['conc'],0,ang,fine=True)
    def rack(s,x0,y0,x1,y1,H=2.6,w=2.2,n=5):
        L=hypot(x1-x0,y1-y0);dx,dy=(x1-x0)/L,(y1-y0)/L;nx,ny=-dy,dx;z=s.h((x0+x1)/2,(y0+y1)/2);k=int(L/3.2);s.part(z)
        for i in range(k+1):
            t=L*i/k;px,py=x0+dx*t,y0+dy*t
            for q in (-w/2,w/2):s.box(px+nx*q,py+ny*q,z,.2,.2,H,C['dark'],fine=True)
            s.box(px,py,z+H,.2,w+.2,.18,C['dark'],0,math.atan2(dy,dx),fine=True)
        cs=[C['steel'],C['steel2'],C['gold'],C['steel'],C['wine']]
        for i in range(n):
            q=-w/2+.25+(w-.5)*i/(n-1);s.tube([(x0+dx*t+nx*q,y0+dy*t+ny*q,z+H+.36) for t in (0,L)],.15 if i%2 else .2,cs[i%5],METAL,6)
    def cooling(s,x,y,n=5,rot=0):
        z=s.h(x,y);s.part(z);c,q=cos(rot),sin(rot);W=2.5*n
        s.box(x,y,z,W,3.4,2.7,C['sand'],0,rot);
        for i in range(8):
            s.box(x,y,z+.3+i*.28,W+.06,3.46,.07,C['wsand'],0,rot,fine=True)
        for i in range(n):
            u=-W/2+2.5*(i+.5);s.cyl(x+u*c,y+u*q,z+2.7,1.05,.8,C['white'],0,16,.95,cap=False);s.cyl(x+u*c,y+u*q,z+2.9,.95,.02,C['dark'],0,16,fine=True);s.smoke.append((x+u*c,y+u*q,z+3.6,1.3))
    def lattice(s,x,y,z,w0,w1,H,n,col,r=.06):
        for k in range(n):
            a,b=k/n,(k+1)/n;wa,wb=w0+(w1-w0)*a,w0+(w1-w0)*b;za,zb=z+H*a,z+H*b;Q=((-1,-1),(1,-1),(1,1),(-1,1))
            for i in range(4):
                p,q=Q[i],Q[(i+1)%4]
                s.tube([(x+p[0]*wa/2,y+p[1]*wa/2,za),(x+p[0]*wb/2,y+p[1]*wb/2,zb)],r,col,0,4)
                s.tube([(x+p[0]*wa/2,y+p[1]*wa/2,za),(x+q[0]*wb/2,y+q[1]*wb/2,zb)],r*.7,col,0,3);s.tube([(x+p[0]*wb/2,y+p[1]*wb/2,zb),(x+q[0]*wb/2,y+q[1]*wb/2,zb)],r*.7,col,0,3)
    def flare(s,x,y,H):
        z=s.h(x,y);s.part(z);s.lattice(x,y,z,1.8,.7,H,7,C['red']);s.tube([(x,y,z),(x,y,z+H+1.2)],.22,C['steel2'],METAL,8);s.flares.append((x,y,z+H+1.4));s.lt(x,y,z+H+2.2,420,(1,.45,.14))
    def frame(s,x,y,w,d,levels,lh=2.2,col=None):
        """estrutura metálica aberta com vasos"""
        z=s.h(x,y);s.part(z);col=col or C['steel2']
        for a in (-1,1):
            for b in (-1,0,1):s.box(x+a*w/2,y+b*d/2,z,.24,.24,levels*lh,C['dark'],fine=True)
        for l in range(1,levels+1):
            s.box(x,y,z+l*lh,w+.5,d+.5,.16,C['conc2'],0,bottom=True)
            for a,b,c_,e in ((-1,-1,1,-1),(1,-1,1,1),(1,1,-1,1),(-1,1,-1,-1)):
                s.tube([(x+a*(w/2+.2),y+b*(d/2+.2),z+l*lh+.65),(x+c_*(w/2+.2),y+e*(d/2+.2),z+l*lh+.65)],.035,C['yel'],0,4)
            if s.r.random()<.75 or l==1:s.hcyl(x,y+s.r.uniform(-.3,.3)*d/2,z+(l-1)*lh+1.0,.55,w*.6,col,METAL,0)
        s.lt(x,y-d/2-.6,z+levels*lh+.6,26)

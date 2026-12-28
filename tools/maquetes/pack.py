"""empacota as maquetes: atributos separados, diferença entre vizinhos, bytes por plano e gzip"""
import sys,pickle,json,struct,gzip,os,numpy as np
from PIL import Image
from kit import GLASS,WATER,LAMP,C
Q=256.
def enc(a):
    """a: (n,k) inteiros -> delta por coluna + planos de byte"""
    a=np.asarray(a);d=np.diff(a,axis=0,prepend=np.zeros((1,a.shape[1]),a.dtype)).astype(a.dtype);n=a.itemsize
    return np.ascontiguousarray(d.T).view(np.uint8).reshape(a.shape[1],a.shape[0],n).transpose(0,2,1).tobytes()
def light(l,top): return np.clip(np.sqrt(np.clip(l,0,None)/top)*255+.5,0,255).astype('u1')
TOP=(2.2,3.0)
def mesh(m,delay,seed=1):
    n=len(m['pos']);mat=m['mat'].copy()
    lit=(mat==GLASS)&(np.abs(m['col']-np.array(C['glass2'])).sum(1)<.02);mat[lit]=6
    pos=np.round(m['pos']*Q).astype('i2');z0=np.round(m['z0']*Q).astype('i2')
    nor=np.round(m['nor']*127).astype('i1');col=np.round(m['col']*255).astype('u1')
    w=np.where(mat==WATER,np.clip(m['d']*10,0,255),delay[m['part']] if delay is not None else 0).astype('u1')
    cols=[pos,z0[:,None],nor.view('u1'),w[:,None],col,(mat*8+m['reg'])[:,None].astype('u1')]
    if 'uv' in m: cols.append(np.round(np.clip(m['uv'],0,1)*65535).astype('u2'));tail='uv'
    else:
        a,b=light(m['dia'],TOP[0]),light(m['noite'],TOP[1])
        # luz por vértice arredondada: some no degradê e comprime melhor
        q=lambda v:(np.round(v[:,[0,2]]/11.)*11).clip(0,253).astype('u1')   # vermelho e azul; o verde sai dos dois no shader
        cols+=[q(a),q(b)];tail='l'
    raw=np.concatenate([c.astype('i4') for c in cols],1);key=np.ascontiguousarray(raw).view(np.dtype((np.void,raw.dtype.itemsize*raw.shape[1]))).ravel()
    tri=m['tri'];_,first,inv=np.unique(key,return_index=True,return_inverse=True)
    t=inv[tri];o=np.full(len(first),-1,'i8');order=[];k=0
    for v in t:
        if o[v]<0:o[v]=k;k+=1;order.append(first[v])
    idx=o[t].astype('i4');s=np.array(order)
    # triângulos degenerados
    T=idx.reshape(-1,3);T=T[(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])];idx=T.reshape(-1)
    P=[np.concatenate([pos,z0[:,None]],1)[s],np.concatenate([nor.view('u1'),w[:,None]],1)[s],np.concatenate([col,(mat*8+m['reg'])[:,None].astype('u1')],1)[s]]
    if tail=='uv':P.append(cols[-1][s])
    else:P+=[cols[-2][s],cols[-1][s]]
    hi=np.maximum.accumulate(np.concatenate([[-1],idx[:-1]]))+1   # índice relativo ao maior já visto
    P.append((hi-idx)[:,None].astype('i4'));return len(s),len(idx),tail,b''.join(enc(p) if i<len(P)-1 else np.ascontiguousarray(p.T).view('u1').reshape(-1,4).T.tobytes() for i,p in enumerate(P))
def scene(n,out):
    d=pickle.load(open(f'out/{n}.pkl','rb'));rng=np.random.RandomState(3);np_=max(d['A']['part'].max(),d['B']['part'].max())+1
    cx=np.zeros(np_);cy=np.zeros(np_);ct=np.zeros(np_)
    for m in(d['A'],d['B']):np.add.at(cx,m['part'],m['pos'][:,0]);np.add.at(cy,m['part'],m['pos'][:,1]);np.add.at(ct,m['part'],1)
    ct[ct==0]=1;cx/=ct;cy/=ct;dl=np.clip(.16+.6*np.hypot(cx/50,cy/42)/1.4+rng.rand(np_)*.22,0,1)
    big=np.zeros(np_,bool)
    m=d['A'];
    for p in np.unique(m['part']):
        q=m['pos'][m['part']==p]
        if np.ptp(q[:,0])>55 or (np.ptp(q[:,0])>14 and np.ptp(q[:,2])<1.2):big[p]=True
    dl[big]=np.where(ct[big]>9000,0,.08);dl[1:4]=0
    a=mesh(d['A'],dl*255);b=mesh(d['B'],dl*255);meta=d['meta'];rnd=lambda o:json.loads(json.dumps(o),parse_float=lambda s:round(float(s),2))
    box={}
    for r in(1,2,3):
        q=np.concatenate([m['pos'][m['reg']==r] for m in(d['A'],d['B'])]);box[r]=[q.min(0).tolist(),q.max(0).tolist()]
    box.update({k:v for k,v in meta['boxes'].items()})
    head=rnd(dict(q=Q,top=TOP,meshes=[dict(n=a[0],i=a[1],uv=1),dict(n=b[0],i=b[1])],cam=meta['cam'],pois=[dict(p=p['p'],d=p['d'],az=p['az'],el=p['el']) for p in meta['pois']],boxes=box,smoke=meta['smoke'],flares=meta['flares'],lamps=[[x,y,z,*c,p] for x,y,z,c,p in meta['lights']],paths=meta['paths'],dyn=meta['dyn']))
    write(f'{out}/{n}.maq',head,[a[3],b[3]])
    for k,t in(('dia',TOP[0]),('noite',TOP[1])):
        im=light(d['lm'][k],t);Image.fromarray(im[::-1]).resize((1024,1024),Image.LANCZOS).save(f'{out}/{n}-{k}.webp',quality=76,method=6)
    print(n,'verts',a[0],b[0],'tri',a[1]//3,b[1]//3,{f:os.path.getsize(f'{out}/{f}')//1024 for f in(f'{n}.maq',f'{n}-dia.webp',f'{n}-noite.webp')},'KB')
def write(f,head,blobs):
    h=json.dumps(head,separators=(',',':'),default=float).encode();h+=b' '*(-len(h)%4);open(f,'wb').write(gzip.compress(struct.pack('<I',len(h))+h+b''.join(blobs),9,mtime=0))
def movers(out):
    d=pickle.load(open('out/movers.pkl','rb'));ms=[];bl=[]
    for n,m in d.items():a=mesh(m,None);ms.append(dict(k=n,n=a[0],i=a[1]));bl.append(a[3])
    write(f'{out}/pecas.maq',dict(q=Q,top=TOP,meshes=ms),bl);print('peças',os.path.getsize(f'{out}/pecas.maq')//1024,'KB')
if __name__=='__main__':
    out=sys.argv[1];os.makedirs(out,exist_ok=True)
    for n in sys.argv[2:]: movers(out) if n=='pecas' else scene(n,out)

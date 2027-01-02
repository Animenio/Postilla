# Aggiunge a un MP4 solo video una traccia AAC stereo silenziosa, senza toccare i fotogrammi
import struct,sys,hashlib
U=lambda *v:struct.pack('>%dI'%len(v),*v); H=lambda *v:struct.pack('>%dH'%len(v),*v)
def box(t,*c): b=b''.join(c); return U(len(b)+8)+t.encode('latin1')+b
def figli(b,i,f):
    while i<f:
        n,t=struct.unpack('>I4s',b[i:i+8]); yield t.decode('latin1'),i,i+n; i+=n
def trova(b,via,i=0,f=None):
    f=len(b) if f is None else f
    for t,a,z in figli(b,i,f):
        if t==via[0]: return (a,z) if len(via)==1 else trova(b,via[1:],a+8,z)
    raise KeyError(via)
def leggi(b):
    s=['moov','trak','mdia','minf','stbl']; g=lambda n:b[slice(*trova(b,s+[n]))]
    z=g('stsz'); n=struct.unpack('>I',z[16:20])[0]; m=struct.unpack('>%dI'%n,z[20:20+4*n]); return n,m,g
def fai(e,u):
    b=open(e,'rb').read(); n,mis,g=leggi(b); assert struct.unpack('>3I',g('stsc')[12+4:12+16])[:2]==(1,n)
    off=struct.unpack('>I',g('stco')[16:20])[0]; T,P=30000,1000; dv=n*P
    F=[];o=off
    for m in mis: F.append(b[o:o+m]); o+=m
    q=bytes([0x21,0,0x49,0x90,2,0x19,0,0x23,0x80]); A=48000; na=-(-n*A//30//1024); da=na*1024
    mat=U(0x10000,0,0,0,0x10000,0,0,0,0x40000000)
    # un secondo di video, un secondo di audio
    pezzi=[];fa=0
    for i in range(0,n,30):
        k=min(30,n-i); fine=min(na,-(-(i+k)*A//30//1024)) if i+k<n else na; pezzi.append((F[i:i+k],fine-fa)); fa=fine
    def stsc(c):
        r=[];p=None
        for i,x in enumerate(c,1):
            if x!=p: r+= [i,x,1]; p=x
        return box('stsc',U(0,len(r)//3,*r))
    asc=bytes([0x11,0x90]); des=lambda t,c:bytes([t,len(c)])+c
    esds=box('esds',U(0),des(3,H(2)+b'\0'+des(4,bytes([0x40,0x15,0,0,0])+U(128000,128000)+des(5,asc))+des(6,b'\2')))
    mp4a=box('mp4a',bytes(6),H(1),bytes(8),H(2,16,0,0),U(A<<16),esds)
    dinf=box('dinf',box('dref',U(0,1),box('url ',U(1))))
    def moov(ov,oa):
        v=box('trak',b[slice(*trova(b,['moov','trak','tkhd']))],box('mdia',b[slice(*trova(b,['moov','trak','mdia','mdhd']))],b[slice(*trova(b,['moov','trak','mdia','hdlr']))],box('minf',box('vmhd',U(1),bytes(8)),dinf,box('stbl',g('stsd'),g('stts'),g('stss'),stsc([len(p[0]) for p in pezzi]),g('stsz'),box('stco',U(0,len(ov),*ov))))))
        a=box('trak',box('tkhd',U(3,0,0,2,0,min(dv,da*T//A),0,0),H(0,1,0x100,0),mat,U(0,0)),box('mdia',box('mdhd',U(0,0,0,A,da),H(0x55c4,0)),box('hdlr',U(0,0),b'soun',bytes(12),b'Postilla\0'),box('minf',box('smhd',U(0,0)),dinf,box('stbl',box('stsd',U(0,1),mp4a),box('stts',U(0,1,na,1024)),stsc([p[1] for p in pezzi]),box('stsz',U(0,len(q),na)),box('stco',U(0,len(oa),*oa))))))
        return box('moov',box('mvhd',U(0,0,0,T,dv,0x10000),H(0x100),bytes(10),mat,bytes(24),U(3)),v,a)
    ftyp=b[slice(*trova(b,['ftyp']))]; z=[0]*len(pezzi); x=len(ftyp)+len(moov(z,z))+8; ov=[];oa=[];d=[]
    for vv,k in pezzi: c=b''.join(vv); ov.append(x); x+=len(c); oa.append(x); x+=k*len(q); d+=[c,q*k]
    open(u,'wb').write(ftyp+moov(ov,oa)+box('mdat',*d))
    # riprova: gli stessi fotogrammi, byte per byte
    w=open(u,'rb').read(); r=b''; i=0
    for (vv,k),o in zip(pezzi,ov): m=sum(map(len,vv)); r+=w[o:o+m]
    assert r==b''.join(F) and len(r)==sum(mis); print(u,n/30,'s video,',round(da/A,2),'s audio, fotogrammi identici')
for a in sys.argv[3:]: fai(sys.argv[1]+'/'+a+'.mp4',sys.argv[2]+'/'+a+'.mp4')

# new.apk = new pieces + entries that the installed (old) file already has
import sys,struct,hashlib,zipfile
ver,new,*olds,out=sys.argv[1:];N=open(new,'rb').read()
key=lambda i:f"{i.filename} {i.compress_type} {i.CRC} {i.compress_size}"
has=set.intersection(*[{key(i) for i in zipfile.ZipFile(o).infolist()} for o in olds])
ops=[];lit=bytearray();at=0
def new_piece(a,b):
    if b>a:lit.extend(N[a:b]);ops.append(('',b-a))
for i in sorted(zipfile.ZipFile(new).infolist(),key=lambda i:i.header_offset):
    if i.compress_size<400 or key(i) not in has:continue
    nl,el=struct.unpack('<HH',N[i.header_offset+26:i.header_offset+30]);s=i.header_offset+30+nl+el
    new_piece(at,s);ops.append((key(i),i.compress_size));at=s+i.compress_size
new_piece(at,len(N))
with open(out+'/plan.bin','wb') as f:
    f.write(struct.pack('>iq',int(ver),len(N))+hashlib.sha256(N).digest()+struct.pack('>i',len(ops)))
    for n,l in ops:b=n.encode();f.write(struct.pack('>H',len(b))+b+struct.pack('>q',l))
open(out+'/new.bin','wb').write(lit);print('RESULT pieces',len(ops),'new bytes',len(lit),'of',len(N),hashlib.sha256(N).hexdigest())

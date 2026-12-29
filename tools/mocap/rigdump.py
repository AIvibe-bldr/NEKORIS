# 住人の骨格（基準姿勢の関節の位置）を読む
import json,struct,os,numpy as np
b=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../play/assets/characters/residents.glb'),'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bn=b[20+n+8:]
par={c:i for i,x in enumerate(j['nodes']) for c in x.get('children',[])}
def acc(i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); k={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    return np.frombuffer(bn,np.float32 if a['componentType']==5126 else np.uint16,a['count']*k,o).reshape(a['count'],k)
def wp(i):
    p=np.zeros(3)
    while i is not None: p=p+np.array(j['nodes'][i].get('translation',[0,0,0])); i=par.get(i)
    return p
rig=[{},{}]
for i,x in enumerate(j['nodes']):
    m=x.get('name','')
    if m.startswith('mixamorig'):
        k=int(m[-1]); rig[k][m[9:-2]]=wp(i); r=x.get('rotation')
        if r and abs(r[3])<.9999: print('rot',m,r)
if __name__=='__main__':
    for a in rig[0]: print(a.ljust(18),rig[0][a].round(3),rig[1][a].round(3))
    for a in j['animations']:
        t=acc(a['samplers'][0]['input']); print(a['name'],'dur',t[-1],'frames',len(t),{c['target']['path'] for c in a['channels']},[j['nodes'][c['target']['node']]['name'] for c in a['channels'] if c['target']['path']=='translation'])

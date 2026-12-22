import json,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFont
F=ImageFont.truetype('arial.ttf',26);O='C:/Users/rem34/Projects/anno117-designer/docs/images/'
PET=('Puits','Tour de guet','Latrine','Vigiles','Custod','Medici')
def des(D,S,M,R,aq,box,Z):
    g=D['grid'];w=g['w'];u=np.array(g['usable'],bool).reshape(-1,w);wa=np.array(g['water'],bool).reshape(-1,w);rv=np.array(g.get('rivers') or [0]*(w*w),bool).reshape(-1,w)
    x0,y0,x1,y1=box;a=np.full((w,w,3),(214,208,196),'uint8');a[u]=(238,235,224);a[wa]=(196,212,224);a[rv]=(170,200,224);im=Image.fromarray(a[y0:y1,x0:x1]).resize(((x1-x0)*Z,(y1-y0)*Z),0);d=ImageDraw.Draw(im)
    r=lambda x,y,w,h,c,o=(30,30,30):d.rectangle([(x-x0)*Z,(y-y0)*Z,(x-x0+w)*Z-1,(y-y0+h)*Z-1],fill=c,outline=o)
    for x,y in R:r(x,y,1,1,(150,140,120),None)
    for x,y in aq:r(x,y,1,1,(60,190,200),None)
    for x,y in M:r(x,y,3,3,(70,130,220))
    for n,x,y,w_,h in S:r(x,y,w_,h,(200,60,60) if n.startswith(PET) else (225,130,30))
    K=[b for b in D['b'] if b['n']=='Comptoir'][0];r(K['x'],K['y'],K['w'],K['h'],(110,110,110))
    return im
def paire(nom,f,titre,Z):
    D=json.load(open(f'ile_{nom}.json'));P=json.load(open(f));N={b['id']:b['n'] for b in D['b']}
    Sm=[(b['n'],b['x'],b['y'],b['w'],b['h']) for b in D['b'] if b['role']=='service'];Mm=[(b['x'],b['y']) for b in D['b'] if b['role']=='residence'];Rm=[(r['x'],r['y']) for r in D['roads']];Am=[(a['x'],a['y']) for a in D['aqueducts'] or []]
    Sp=[(N[s['id']],s['x'],s['y'],s['w'],s['h']) for s in P['S']];Mp=[tuple(m) for m in P['M']]
    allp=[(s['x']+a*s['w'],s['y']+a*s['h']) for s in P['S'] for a in (0,1)]+Rm+[tuple(r) for r in P['R']]+Mm+Mp;xs=[p[0] for p in allp];ys=[p[1] for p in allp];box=(max(min(xs)-5,0),max(min(ys)-5,0),max(xs)+9,max(ys)+9)
    a=des(D,Sm,Mm,Rm,Am,box,Z);b=des(D,Sp,Mp,P['R'],P['aq'],box,Z);c=Image.new('RGB',(a.width*2+20,a.height+40),'white');c.paste(a,(0,40));c.paste(b,(a.width+20,40));d=ImageDraw.Draw(c)
    d.text((6,6),f'{titre}, moteur actuel : {len(Mm)} maisons, {len(Sm)} services',fill=0,font=F);d.text((a.width+26,6),f'nouveau : {len(Mp)} maisons, {len(Sp)} services',fill=0,font=F);c.save(O+f'prototype-ville-{nom}.png');print(nom,c.size)
if __name__=='__main__':
    paire('xl','ville_xl_2.json','Très grande',5);paire('med','ville_med_2.json','Moyenne',7);paire('pet','ville_pet_2.json','Petite',8);paire('celt','ville_celt_2.json','Albion',5)

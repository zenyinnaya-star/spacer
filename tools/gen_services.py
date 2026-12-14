"""Writes public/assets/scenes/services.json: the example electrical and data layer for Level C.
Run once, then edit the JSON by hand if you like. All watts and breaker sizes are EXAMPLE numbers, not an electrician's design."""
import json,re,os
src=open('public/js/lab.js').read().split('var MAZE=[')[1].split('];')[0]
M=[r.strip().strip(',').strip('"') for r in src.strip().split('\n')]
W,H,C=24,16,0.5
def wall(x,y): return not(0<=x<W and 0<=y<H) or M[y][x]=='#'
cx=lambda c:round((c+.5)*C,3)
fit=[];lines=[]
def F(**k): fit.append(k); return k['id']
def L(i,system,a,b,path,circuits=None):
    d={'id':i,'system':system,'from':a,'to':b,'path':path}
    if circuits: d['circuits']=circuits
    lines.append(d)
CEIL=2.4
F(id='P1',kind='panel',system='electrical',at=[0.52,1.4,cx(8)],cell=[1,8],label='Main panel')
F(id='J0',kind='junction',system='electrical',at=[0.55,CEIL,cx(8)])
L('W0','electrical','P1','J0',[[0.52,1.4,cx(8)],[0.55,CEIL,cx(8)]],['C1','C2','C3','C4'])
F(id='T0',kind='junction',system='electrical',at=[0.55,CEIL,cx(4)])
L('W1','electrical','J0','T0',[[0.55,CEIL,cx(8)],[0.55,CEIL,cx(4)]],['C1','C2','C3','C4'])
cols=[2,6,10,14,18,21]; prev='T0'; prevx=0.55
junc={}
for c in cols:
    j='JC%d'%c; F(id=j,kind='junction',system='electrical',at=[cx(c),CEIL,cx(4)]); junc[c]=j
    L('WT%d'%c,'electrical',prev,j,[[prevx,CEIL,cx(4)],[cx(c),CEIL,cx(4)]],['C1','C2','C3','C4'] if c<=10 else ['C2','C3','C4'])
    prev=j;prevx=cx(c)
for c in cols:
    j=junc[c]; circ='C1' if c<=10 else 'C2'
    for rows in ([r for r in [4,1] ],[r for r in [8,12,14]]):
        last=j; lastz=cx(4)
        for r in rows:
            if wall(c,r): continue
            i='LT_%d_%d'%(c,r)
            F(id=i,kind='light',system='electrical',at=[cx(c),CEIL-0.1,cx(r)],watts=60,circuit=circ)
            L('WL_%d_%d'%(c,r),'electrical',last,i,[[cx(c),CEIL,lastz],[cx(c),CEIL,cx(r)],[cx(c),CEIL-0.1,cx(r)]],[circ])
            last=i;lastz=cx(r)
def nearest_j(x,z):
    return min(junc.values(),key=lambda j:(next(f for f in fit if f['id']==j)['at'][0]-x)**2+(next(f for f in fit if f['id']==j)['at'][2]-z)**2)
def feed(i,kind,pos,cell,circ,watts,label,system='electrical'):
    F(id=i,kind=kind,system=system,at=pos,cell=cell,watts=watts,circuit=circ,label=label)
    j=nearest_j(pos[0],pos[2]); jp=next(f for f in fit if f['id']==j)['at']
    L('WF_'+i,system,j,i,[jp,[pos[0],CEIL,pos[2]],[pos[0],CEIL,pos[2]],pos],[circ])
outs=[((1,2),'w'),((1,6),'w'),((1,12),'w'),((22,2),'e'),((22,8),'e'),((22,12),'e'),((9,1),'n'),((9,14),'s')]
for n,((c,r),side) in enumerate(outs,1):
    x,z=cx(c),cx(r)
    if side=='w': x=0.52
    if side=='e': x=11.48
    if side=='n': z=0.52
    if side=='s': z=7.48
    feed('OUT%d'%n,'outlet',[x,0.4,z],[c,r],'C3',180,'Outlet %d'%n)
for n,(c,r) in enumerate([(1,3),(1,4)],1):
    feed('CHG%d'%n,'charger',[0.52,0.3,cx(r)],[c,r],'C4',150,'Charger R%d'%n)
F(id='RACK',kind='rack',system='data',at=[0.52,1.0,cx(7)],cell=[1,7],watts=60,circuit='C3',label='Network rack')
F(id='AP1',kind='access-point',system='data',at=[cx(6),2.3,cx(3)],watts=0,label='Access point west')
F(id='AP2',kind='access-point',system='data',at=[cx(18),2.3,cx(3)],watts=0,label='Access point east')
L('D1','data','RACK','AP1',[[0.52,1.0,cx(7)],[0.52,2.3,cx(7)],[0.52,2.3,cx(3)],[cx(6),2.3,cx(3)]])
L('D2','data','AP1','AP2',[[cx(6),2.3,cx(3)],[cx(18),2.3,cx(3)]])
doc={'format':'spacer-services','version':1,
 'note':'Example electrical and data layer for the Level C warehouse. Watts, breaker sizes and positions are EXAMPLE values to show the idea, not an electrician\'s design. Metres, y up, x east, z south.',
 'cell':C,
 'circuits':{'C1':{'panel':'P1','label':'Lights, west half','breaker_a':20,'volts':120},
  'C2':{'panel':'P1','label':'Lights, east half','breaker_a':20,'volts':120},
  'C3':{'panel':'P1','label':'Outlets and network rack','breaker_a':20,'volts':120},
  'C4':{'panel':'P1','label':'Car chargers','breaker_a':20,'volts':120}},
 'fittings':fit,'lines':lines}
json.dump(doc,open('public/assets/scenes/services.json','w'),indent=1)
print(len(fit),'fittings',len(lines),'lines')

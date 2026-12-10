/* Spacer Lab: browser-only simulation (no server needed), so it also runs on static hosting. */
(function(){
'use strict';
var MAZE=[
"########################",
"#p.....#...............#",
"#......#...ss...ss.....#",
"#..b...#...ss...ss.....#",
"#......................#",
"####.####.......########",
"#....dd#.......#.......#",
"#....c.#..b....#.......#",
"#..............#...bb..#",
"#p.....#.......#.......#",
"#......#########.......#",
"#......................#",
"#..ss..........ss......#",
"#..ss..........ss..b...#",
"#......................#",
"########################"];
var W=24,H=16,CS=0.5,N=W*H,MAXR=7,NR=48,ASSUMED=2.5;
var truth=new Uint8Array(N),trueH=new Float32Array(N),totalFree=0;
function countFree(){totalFree=0;for(var i=0;i<N;i++)if(!truth[i])totalFree++}
for(var y=0;y<H;y++)for(var x=0;x<W;x++){var c=MAZE[y][x],i=y*W+x;
  if(c==='#'){truth[i]=1;trueH[i]=2.5}else if(c==='b'){truth[i]=2;trueH[i]=0.8}else if(c==='s'){truth[i]=3;trueH[i]=1.6}else if(c==='d'){truth[i]=4;trueH[i]=0.76}else if(c==='c'){truth[i]=5;trueH[i]=0.9}else if(c==='p'){truth[i]=6;trueH[i]=1.0}}
countFree();
function gauss(){var u=Math.random()||1e-9,v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(6.2831853*v)}
function blocked(cx,cy){return cx<0||cy<0||cx>=W||cy>=H||truth[cy*W+cx]!==0}

/* ---------- state ---------- */
var S,noise=0.2,speed=2,droneOn=true,src='sdk',view='3d',heatOn=false;
function newRobot(id,x,y,color){return{id:id,color:color,x:x,y:y,heading:0,alive:true,path:[],target:null,dist:0,status:'exploring',rays:new Float32Array(NR),hits:new Uint8Array(NR),trail:[],trailT:0}}
function reset(){
  route=null;autoPlanned=false;if(typeof clearRouteDraw==='function'&&routeLines)clearRouteDraw();
  S={t:0,running:true,done:false,L:new Float32Array(N),hm:new Float32Array(N),meas:new Uint8Array(N),heat:new Float32Array(N),
    robots:[newRobot('R1',1.5,4.5,'--r1'),newRobot('R2',22.5,14.5,'--r2')],scanT:0,planT:0,
    drone:{x:0.5,y:1.5,alt:3.4,wp:[],status:'idle'},dirty:true,teleT:0};
  var ys=[1.5,3.5,5.5,7.5,9.5,11.5,13.5],flip=false;
  ys.forEach(function(yy){var a=flip?23.5:0.5,b=flip?0.5:23.5;S.drone.wp.push([a,yy],[b,yy]);flip=!flip});
  S.drone.x=0.5;S.drone.y=1.5;S.drone.status='sweeping';
  S.robots.forEach(function(r){scan(r)});
  setRun(true);updKill();
}
function isOcc(i){return S.L[i]>0.9}
function isFree(i){return S.L[i]<-0.5}
function isUnk(i){return S.L[i]>=-0.5&&S.L[i]<=0.9}

/* ---------- virtual LiDAR ---------- */
function scan(r){
  var L=S.L;
  for(var k=0;k<NR;k++){
    var a=k/NR*6.2831853,ca=Math.cos(a),sa=Math.sin(a),range=MAXR,hit=false,t;
    for(t=0.15;t<MAXR;t+=0.12){if(blocked(Math.floor(r.x+ca*t),Math.floor(r.y+sa*t))){range=t;hit=true;break}}
    var rr=range,rh=hit;
    if(noise>0){
      var q=Math.random();
      if(q<noise*0.08){rh=false;rr=MAXR}
      else if(q<noise*0.12){rr=0.8+Math.random()*(MAXR-1.2);rh=true}
      else rr=Math.max(0.2,range+gauss()*noise*0.3);
    }
    for(t=0.2;t<rr-0.4;t+=0.5){var cx=Math.floor(r.x+ca*t),cy=Math.floor(r.y+sa*t);
      if(cx>=0&&cy>=0&&cx<W&&cy<H){var j=cy*W+cx;L[j]=Math.max(-4,L[j]-0.5)}}
    if(rh&&rr<MAXR){var hx=Math.floor(r.x+ca*rr),hy=Math.floor(r.y+sa*rr);
      if(hx>=0&&hy>=0&&hx<W&&hy<H){var h=hy*W+hx;L[h]=Math.min(4,L[h]+1.1)}}
    r.rays[k]=rr;r.hits[k]=rh?1:0;
  }
  S.dirty=true;
}

/* ---------- frontier exploration ---------- */
function isFrontier(i){
  if(!isFree(i))return false;var x=i%W,y=(i/W)|0;
  return (x>0&&isUnk(i-1))||(x<W-1&&isUnk(i+1))||(y>0&&isUnk(i-W))||(y<H-1&&isUnk(i+W));
}
function plan(r){
  var sx=Math.floor(r.x),sy=Math.floor(r.y),s=sy*W+sx;
  var dist=new Int16Array(N).fill(-1),prev=new Int16Array(N).fill(-1),q=[s];dist[s]=0;
  var other=[];S.robots.forEach(function(o){if(o!==r&&o.alive&&o.target)other.push(o.target)});
  var best=-1,bc=1e9;
  for(var h=0;h<q.length;h++){
    var c=q[h],cx=c%W,cy=(c/W)|0,d=dist[c];
    if(c!==s&&isFrontier(c)){
      var pen=0;other.forEach(function(t){var m=Math.abs(t[0]-cx)+Math.abs(t[1]-cy);if(m<6)pen+=(6-m)*3});
      var cost=d+pen;if(cost<bc){bc=cost;best=c}
    }
    var nb=[cx>0?c-1:-1,cx<W-1?c+1:-1,cy>0?c-W:-1,cy<H-1?c+W:-1];
    for(var n=0;n<4;n++){var j=nb[n];if(j<0||dist[j]>=0||!isFree(j))continue;dist[j]=d+1;prev[j]=c;q.push(j)}
  }
  if(best<0){r.path=[];r.target=null;r.status=S.robots.some(function(o){return o!==r&&o.alive&&o.target})?'waiting':'done';return}
  var p=[],c2=best;while(c2!==s&&c2>=0){p.push([c2%W,(c2/W)|0]);c2=prev[c2]}
  p.reverse();r.path=p;r.target=[best%W,(best/W)|0];r.status='exploring';
}
function move(r,dt){
  if(!r.alive||!r.path.length)return;
  var wp=r.path[0];if(truth[wp[1]*W+wp[0]]){r.path=[];return}
  var wx=wp[0]+0.5,wy=wp[1]+0.5,dx=wx-r.x,dy=wy-r.y,d=Math.hypot(dx,dy),st=2.6*dt;
  r.heading=Math.atan2(dy,dx);
  if(d<=st){r.x=wx;r.y=wy;r.path.shift();r.dist+=d*CS}
  else{r.x+=dx/d*st;r.y+=dy/d*st;r.dist+=st*CS}
  S.heat[Math.floor(r.y)*W+Math.floor(r.x)]+=dt;
  r.trailT+=dt;if(r.trailT>0.5){r.trailT=0;if(r.trail.length<900)r.trail.push([+(r.x*CS).toFixed(2),+(r.y*CS).toFixed(2)])}
}
function sigma(){return src==='sdk'?0.03:0.22}
function stepDrone(dt){
  var d=S.drone;if(!droneOn||!d.wp.length){if(!d.wp.length&&d.status==='sweeping')d.status='complete';return}
  var w=d.wp[0],dx=w[0]-d.x,dy=w[1]-d.y,l=Math.hypot(dx,dy),st=4.2*dt;
  if(l<=st){d.x=w[0];d.y=w[1];d.wp.shift()}else{d.x+=dx/l*st;d.y+=dy/l*st}
  var rad=src==='sdk'?1.1:0.8;
  for(var yy=Math.floor(d.y-rad);yy<=Math.floor(d.y+rad);yy++)for(var xx=Math.floor(d.x-rad);xx<=Math.floor(d.x+rad);xx++){
    if(xx<0||yy<0||xx>=W||yy>=H)continue;var i=yy*W+xx;
    if(Math.hypot(xx+0.5-d.x,yy+0.5-d.y)<=rad){S.hm[i]=Math.max(0,trueH[i]+gauss()*sigma()*(trueH[i]>0?1:0));S.meas[i]=1;S.dirty=true}
  }
}
function simStep(dt){
  if(S.done)return;S.t+=dt;
  S.robots.forEach(function(r){move(r,dt)});
  stepDrone(dt);
  S.scanT+=dt;if(S.scanT>=0.1){S.scanT=0;S.robots.forEach(function(r){if(r.alive)scan(r)})}
  S.planT+=dt;
  S.robots.forEach(function(r){if(!r.alive)return;
    if(!r.path.length||S.planT>=1||(r.target&&!isFrontier(r.target[1]*W+r.target[0])&&r.path.length<2))plan(r)});
  if(S.planT>=1)S.planT=0;
  var anyActive=S.robots.some(function(r){return r.alive&&r.status!=='done'});
  var droneBusy=droneOn&&S.drone.wp.length>0;
  if(!anyActive&&!droneBusy){S.done=true}
}

/* ---------- stats ---------- */
function stats(){
  var seen=0,occ=0,m=0,mt=0;
  for(var i=0;i<N;i++){if(!truth[i]&&isFree(i))seen++;if(truth[i]){mt++;if(S.meas[i])m++}}
  var tp=0,fp=0,fn=0,he=0,hn=0;
  for(var j=0;j<N;j++){var t=truth[j]!==0,o=isOcc(j);
    if(t&&o)tp++;else if(!t&&o)fp++;else if(t&&!o)fn++;
    if(t&&o&&S.meas[j]){he+=Math.abs(S.hm[j]-trueH[j]);hn++}}
  var pr=tp+fp?tp/(tp+fp):0,rc=tp+fn?tp/(tp+fn):0,f1=pr+rc?2*pr*rc/(pr+rc):0;
  return{cov:seen/totalFree,hmeas:mt?m/mt:0,tp:tp,fp:fp,fn:fn,prec:pr,rec:rc,f1:f1,hErr:hn?he/hn:null};
}
var runLog=[];
function drawRunLog(){
  var n=runLog.length,avg=function(k){var a=runLog.filter(function(r){return r[k]!=null});return a.length?a.reduce(function(x,r){return x+r[k]},0)/a.length:0};
  var t='Run  noise  wall match  false walls  height err  time\n';
  runLog.slice(-8).forEach(function(r){t+=String(r.n).padEnd(5)+r.noise.toFixed(2).padEnd(7)+(Math.round(r.f1*100)+'%').padEnd(12)+String(r.fp).padEnd(13)+(r.hErr==null?'-':Math.round(r.hErr*100)+' cm').padEnd(12)+Math.round(r.time)+' s\n'});
  t+='\n'+n+' run'+(n>1?'s':'')+' logged. Average wall match '+Math.round(avg('f1')*100)+'%, height error '+Math.round(avg('hErr')*100)+' cm.\nScored against the simulator floor plan only. Not a real-world result.';
  el('runLog').textContent=t}
function logCSV(){return 'run,noise,wall_match,precision,recall,false_walls,height_err_m,time_s,coverage\n'+runLog.map(function(r){return [r.n,r.noise,r.f1.toFixed(3),r.prec.toFixed(3),r.rec.toFixed(3),r.fp,r.hErr==null?'':r.hErr.toFixed(3),r.time.toFixed(1),r.cov.toFixed(3)].join(',')}).join('\n')}
function exportMap(){
  var st=stats(),grid=[],hs=[];
  for(var y=0;y<H;y++){var row='',hr=[];for(var x=0;x<W;x++){var i=y*W+x;row+=isOcc(i)?'#':(isFree(i)?'.':'?');hr.push(isOcc(i)&&S.meas[i]?+Math.max(0.05,S.hm[i]).toFixed(2):null)}grid.push(row);hs.push(hr)}
  var paths={};S.robots.forEach(function(r){paths[r.id]=r.trail});
  return{version:1,cell_size:CS,width:W,height:H,assumed_height:ASSUMED,grid:grid,heights:hs,paths:paths,stops:stops,depot:depot,objects:objectList(),rooms:ROOMS.map(function(r){return{name:r[0],x:r[1],y:r[2]}}),routes:routeExport(),savings:savingsExport(),
    stats:{coverage:+st.cov.toFixed(3),wall_match:+st.f1.toFixed(3),false_walls:st.fp,missed_walls:st.fn,height_error_m:st.hErr==null?null:+st.hErr.toFixed(3),scored_against:'simulator floor plan',time_s:+S.t.toFixed(1),drone_source:src}};
}

/* ---------- three.js scene ---------- */
var cv=document.getElementById('gl'),stage=cv.parentElement;
var renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true});
renderer.xr.enabled=false;renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
var scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(45,1,0.05,100),rig=new THREE.Group();rig.add(camera);scene.add(rig);
scene.add(new THREE.AmbientLight(0xffffff,0.62));
var sun=new THREE.DirectionalLight(0xffffff,0.75);sun.position.set(-4,10,3);scene.add(sun);
var CX=W*CS/2,CZ=H*CS/2;
var lamp=new THREE.PointLight(0xffffff,0.0,9,1.6);camera.add(lamp);
var ceil=new THREE.Mesh(new THREE.PlaneGeometry(W*CS,H*CS),new THREE.MeshBasicMaterial({color:0xe8eff8,side:THREE.DoubleSide}));
ceil.rotation.x=Math.PI/2;ceil.position.set(CX,2.6,CZ);ceil.visible=false;scene.add(ceil);
var cvTex=document.createElement('canvas');cvTex.width=W*8;cvTex.height=H*8;var tctx=cvTex.getContext('2d');
var tex=new THREE.CanvasTexture(cvTex);tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.LinearFilter;tex.generateMipmaps=false;
var floor=new THREE.Mesh(new THREE.PlaneGeometry(W*CS,H*CS),new THREE.MeshBasicMaterial({map:tex}));
floor.rotation.x=-Math.PI/2;floor.position.set(CX,0,CZ);scene.add(floor);
var boxGeo=new THREE.BoxGeometry(1,1,1);boxGeo.translate(0,0.5,0);
var walls=new THREE.InstancedMesh(boxGeo,new THREE.MeshLambertMaterial({color:0xffffff}),N);
walls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);walls.setColorAt(0,new THREE.Color(1,1,1));walls.count=0;walls.frustumCulled=false;scene.add(walls);
/* ---------- Blender prop models (labels come from the simulation; a real classifier would set them) ---------- */
var PT={2:'crate',3:'shelf',4:'desk',5:'chair',6:'plant'},protos={},propObjs={},propsReady=false;
if(THREE.GLTFLoader){new THREE.GLTFLoader().load('assets/models/props.glb',function(g){
  g.scene.children.forEach(function(c){protos[c.name]=c});propsReady=true;S&&(S.dirty=true)},undefined,function(){propsReady=false})}
function syncProps(){
  if(!propsReady)return;
  for(var i=0;i<N;i++){var t=PT[truth[i]],cur=propObjs[i];
    if(!t){if(cur){scene.remove(cur);delete propObjs[i]}continue}
    if(cur&&cur.userData.t===t)continue;
    if(cur)scene.remove(cur);
    var o=protos[t].clone(true),x=i%W,y=(i/W)|0;
    o.position.set((x+0.5)*CS,0,(y+0.5)*CS);o.rotation.y=(t==='chair'||t==='desk')?0:((x*7+y*13)%4)*Math.PI/2;
    o.userData.t=t;o.visible=false;scene.add(o);propObjs[i]=o}
}
function propShown(i){return propsReady&&!!propObjs[i]&&view!=='flat'&&isOcc(i)}
function objectList(){var a=[];for(var i=0;i<N;i++)if(PT[truth[i]])a.push({type:PT[truth[i]],x:+((i%W+0.5)*CS).toFixed(2),y:+(((i/W)|0)+0.5)*CS,label_source:'simulated'});return a}
var curH=new Float32Array(N),occList=[],dummy=new THREE.Object3D();

function robotMesh(){var g=new THREE.Group(),m=new THREE.MeshLambertMaterial({color:0xffffff});
  var b=new THREE.Mesh(new THREE.BoxGeometry(0.3,0.12,0.22),m);b.position.y=0.1;g.add(b);
  var n=new THREE.Mesh(new THREE.ConeGeometry(0.07,0.14,8),m);n.rotation.z=-Math.PI/2;n.position.set(0.2,0.1,0);g.add(n);
  var l=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,0.07,12),m);l.position.y=0.2;g.add(l);return g}
var rMesh=[robotMesh(),robotMesh()];rMesh.forEach(function(m){scene.add(m)});
var dMesh=new THREE.Group(),dMat=new THREE.MeshLambertMaterial({color:0xffffff});
dMesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.28,0.07,0.28),dMat));
[[1,1],[1,-1],[-1,1],[-1,-1]].forEach(function(p){var r=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.015,16),dMat);r.position.set(p[0]*0.2,0.04,p[1]*0.2);dMesh.add(r)});
scene.add(dMesh);
var dBeam=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(0,-1,0)]),new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.6}));dMesh.add(dBeam);
var rayGeo=new THREE.BufferGeometry();rayGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(2*NR*2*3),3));
var rayMat=new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.35});
var rays=new THREE.LineSegments(rayGeo,rayMat);rays.frustumCulled=false;scene.add(rays);
var pathLines=[0,1].map(function(){var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(300*3),3));
  var l=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff}));l.frustumCulled=false;scene.add(l);return l});
var rings=[0,1].map(function(){var m=new THREE.Mesh(new THREE.RingGeometry(0.12,0.17,20),new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}));
  m.rotation.x=-Math.PI/2;m.position.y=0.03;scene.add(m);return m});

/* theme tokens -> three colors */
var T={};
function css(n){return getComputedStyle(document.documentElement).getPropertyValue(n).trim()}
function hex2rgb(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(function(c){return c+c}).join('');return[parseInt(h.substr(0,2),16),parseInt(h.substr(2,2),16),parseInt(h.substr(4,2),16)]}
function mix(a,b,t){return[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]}
function rgbs(c){return'rgb('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+')'}
function readTheme(){
  ['--stage','--free','--unk','--heat','--r1','--r2','--drone','--wallLow','--wallHigh','--wallFlat','--assumed','--ink'].forEach(function(k){T[k]=hex2rgb(css(k))});
  var s=T['--stage'];renderer.setClearColor(new THREE.Color(s[0]/255,s[1]/255,s[2]/255),1);
  function col(m,k){var c=T[k];m.color.setRGB(c[0]/255,c[1]/255,c[2]/255)}
  col(rMesh[0].children[0].material,'--r1');rMesh[0].children.forEach(function(c){c.material=rMesh[0].children[0].material});
  col(rMesh[1].children[0].material,'--r2');rMesh[1].children.forEach(function(c){c.material=rMesh[1].children[0].material});
  col(dMat,'--drone');col(dBeam.material,'--drone');col(rayMat,'--ink');
  col(routeLines[0].material,'--r1');col(routeLines[1].material,'--r2');col(pathLines[0].material,'--r1');col(pathLines[1].material,'--r2');col(rings[0].material,'--r1');col(rings[1].material,'--r2');
  var f=T['--free'];scene.fog=null;S&&(S.dirty=true);
}
function wallColor(i,mode){
  if(mode!=='3d'&&mode!=='tour')return T['--wallFlat'];
  if(!S.meas[i])return T['--assumed'];
  return mix(T['--wallLow'],T['--wallHigh'],Math.min(1,S.hm[i]/2.5));
}
function targetH(i,mode){
  var x=i%W,y=(i/W)|0,edge=(x===0||y===0||x===W-1||y===H-1);
  if(mode==='flat')return 0.04;
  if(mode==='iso')return edge?0.5:1.0;
  if(propShown(i))return 0.02;
  var h=S.meas[i]?Math.max(0.05,S.hm[i]):ASSUMED;
  return (edge&&mode==='3d')?Math.min(h,0.6):h;
}
var tmpC=new THREE.Color();
function refresh(){
  var maxHeat=1;if(heatOn)for(var i=0;i<N;i++)if(S.heat[i]>maxHeat)maxHeat=S.heat[i];
  tctx.fillStyle=rgbs(mix(T['--unk'],T['--ink'],0.12));tctx.fillRect(0,0,cvTex.width,cvTex.height);
  syncProps();occList.length=0;
  for(var y=0;y<H;y++)for(var x=0;x<W;x++){var i=y*W+x,c;
    if(isOcc(i)){occList.push(i);c=T['--wallFlat']}
    else if(isFree(i)){c=T['--free'];if(heatOn)c=mix(c,T['--heat'],Math.min(1,S.heat[i]/maxHeat)*0.9)}
    else c=T['--unk'];
    tctx.fillStyle=rgbs(c);tctx.fillRect(x*8+0.5,y*8+0.5,7,7)}
  tex.needsUpdate=true;
  walls.count=occList.length;
  if(!walls.instanceColor){walls.setColorAt(0,tmpC.setRGB(1,1,1))}
  for(var k=0;k<occList.length;k++){var j=occList[k],w=wallColor(j,view);walls.setColorAt(k,tmpC.setRGB(w[0]/255,w[1]/255,w[2]/255))}
  if(walls.instanceColor)walls.instanceColor.needsUpdate=true;
  drawRooms();S.dirty=false;
}
function updWalls(dt){
  var k=Math.min(1,dt*8);
  for(var pi in propObjs)propObjs[pi].visible=propShown(+pi);
  for(var n=0;n<occList.length;n++){var i=occList[n],tg=targetH(i,view);curH[i]+=(tg-curH[i])*k;
    var x=i%W,y=(i/W)|0;dummy.position.set((x+0.5)*CS,0,(y+0.5)*CS);dummy.scale.set(view==='tour'?CS:CS*0.97,Math.max(0.02,curH[i]),view==='tour'?CS:CS*0.97);dummy.updateMatrix();walls.setMatrixAt(n,dummy.matrix)}
  walls.instanceMatrix.needsUpdate=true;
}

/* ---------- camera: orbit + first-person tour ---------- */
var orb={th:0.45,ph:0.85,d:14},orbT={th:0.45,ph:0.85,d:14};
var presets={flat:{th:0,ph:0.001,d:12.5},iso:{th:0.785,ph:0.95,d:14},'3d':{th:0.45,ph:0.85,d:14}};
var xr=null,me={x:2.0,z:2.2,yaw:0.0,h:1.55},keys={};
function setView(v){
  view=v;S.dirty=true;
  document.querySelectorAll('.views button').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.v===v?'true':'false')});
  if(presets[v])Object.assign(orbT,presets[v]);
  document.getElementById('pad').classList.toggle('on',v==='tour');
  var tour=v==='tour';lamp.intensity=tour?0.75:0;ceil.visible=tour;
  scene.fog=tour?new THREE.Fog(new THREE.Color(T['--stage'][0]/255,T['--stage'][1]/255,T['--stage'][2]/255),3,13):null;
  [roomGroup,stopGroup].forEach(function(g){g.children.forEach(function(s){s.material.depthTest=tour})});
  document.getElementById('hint').textContent=v==='tour'?'W/S move, A/D step, ←/→ or Q/E look. Drag to look. Pick a room to be walked there.':(v==='flat'?'Top-down map. Pick 2.5D or 3D to tilt.':'Drag to orbit, scroll to zoom.');
  cv.style.cursor=v==='flat'?'default':'grab';
  if(v==='tour'&&!me.started){me.started=true;me.x=1.25;me.z=2.25;me.yaw=0}
}
function wallAt(px,pz){
  var rad=0.18;
  for(var a=-1;a<=1;a+=2)for(var b=-1;b<=1;b+=2){if(blocked(Math.floor((px+a*rad)/CS),Math.floor((pz+b*rad)/CS)))return true}
  return false;
}
var autoWalk=null,vtmp=new THREE.Vector3();
function stepAuto(dt){
  if(!autoWalk)return false;
  var tgt=autoWalk[0];if(!tgt){autoWalk=null;return false}
  var dx=tgt[0]-me.x,dz=tgt[1]-me.z,d=Math.hypot(dx,dz),want=Math.atan2(dz,dx);
  var da=Math.atan2(Math.sin(want-me.yaw),Math.cos(want-me.yaw));me.yaw+=da*Math.min(1,dt*6);
  var st=1.8*dt;if(d<=st){me.x=tgt[0];me.z=tgt[1];autoWalk.shift();if(!autoWalk.length){autoWalk=null;el('roomOut').textContent+='\nArrived.'}}
  else{me.x+=dx/d*st;me.z+=dz/d*st}
  return true}
function stepXR(dt){
  var s=xr&&xr.inputSources;if(!s)return;
  for(var i=0;i<s.length;i++){var gp=s[i].gamepad;if(!gp||gp.axes.length<4)continue;
    if(s[i].handedness==='left'){var ax=gp.axes[2],az=gp.axes[3];
      if(Math.abs(ax)>0.15||Math.abs(az)>0.15){camera.getWorldDirection(vtmp);var hy=Math.atan2(vtmp.z,vtmp.x),sp=2.0*dt,f=-az,r=ax;
        var dx=(Math.cos(hy)*f-Math.sin(hy)*r)*sp,dz=(Math.sin(hy)*f+Math.cos(hy)*r)*sp;
        if(!wallAt(me.x+dx,me.z))me.x+=dx;if(!wallAt(me.x,me.z+dz))me.z+=dz}}
    else if(s[i].handedness==='right'){var tx=gp.axes[2];if(Math.abs(tx)>0.7&&!me.snap){me.yaw+=(tx>0?1:-1)*0.52;me.snap=true}else if(Math.abs(tx)<0.3)me.snap=false}}
}
function stepTour(dt){
  if(xr){stepXR(dt);return}
  if(keys.fwd||keys.back||keys.left||keys.right||keys.lookL||keys.lookR)autoWalk=null;
  if(stepAuto(dt))return;
  var fw=(keys.fwd?1:0)-(keys.back?1:0),st=(keys.right?1:0)-(keys.left?1:0),tn=(keys.lookR?1:0)-(keys.lookL?1:0);
  me.yaw+=tn*1.9*dt;
  var sp=2.2*dt,fx=Math.cos(me.yaw),fz=Math.sin(me.yaw),rx=-fz,rz=fx;
  var dx=(fx*fw+rx*st)*sp,dz=(fz*fw+rz*st)*sp;
  if(!wallAt(me.x+dx,me.z))me.x+=dx;
  if(!wallAt(me.x,me.z+dz))me.z+=dz;
}
function placeCamera(dt){
  if(view==='tour'){
    stepTour(dt);
    if(xr){rig.position.set(me.x,0,me.z);rig.rotation.y=-me.yaw-Math.PI/2}
    else{camera.position.set(me.x,me.h,me.z);camera.lookAt(me.x+Math.cos(me.yaw)*2,me.h-0.05,me.z+Math.sin(me.yaw)*2);camera.fov=70}
  }else{
    var k=Math.min(1,dt*6);orb.th+=(orbT.th-orb.th)*k;orb.ph+=(orbT.ph-orb.ph)*k;orb.d+=(orbT.d-orb.d)*k;
    camera.position.set(CX+orb.d*Math.sin(orb.ph)*Math.sin(orb.th),orb.d*Math.cos(orb.ph),CZ+orb.d*Math.sin(orb.ph)*Math.cos(orb.th));
    camera.lookAt(CX,0,CZ);camera.fov=45;
  }
  camera.updateProjectionMatrix();
}
var drag=null;
var moved=0;
cv.addEventListener('pointerdown',function(e){moved=0;drag={x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-drag.x,dy=e.clientY-drag.y;moved+=Math.abs(dx)+Math.abs(dy);drag={x:e.clientX,y:e.clientY};
  if(view==='tour'){me.yaw+=dx*0.006}
  else if(view!=='flat'){orbT.th-=dx*0.007;orbT.ph=Math.max(0.2,Math.min(1.45,orbT.ph-dy*0.006))}});
cv.addEventListener('pointerup',function(){drag=null});
cv.addEventListener('wheel',function(e){if(view==='tour')return;e.preventDefault();orbT.d=Math.max(5,Math.min(22,orbT.d*(1+e.deltaY*0.001)))},{passive:false});
var KM={w:'fwd',arrowup:'fwd',s:'back',arrowdown:'back',a:'left',d:'right',q:'lookL',arrowleft:'lookL',e:'lookR',arrowright:'lookR'};
window.addEventListener('keydown',function(e){if(view!=='tour')return;var t=e.target.tagName;if(t==='INPUT'||t==='SELECT'||t==='TEXTAREA')return;var k=KM[e.key.toLowerCase()];if(k){keys[k]=true;e.preventDefault()}});
window.addEventListener('keyup',function(e){var k=KM[e.key.toLowerCase()];if(k)keys[k]=false});
document.querySelectorAll('#pad button').forEach(function(b){
  var k=b.dataset.k;
  b.addEventListener('pointerdown',function(e){keys[k]=true;b.classList.add('down');b.setPointerCapture(e.pointerId);e.preventDefault()});
  function up(){keys[k]=false;b.classList.remove('down')}
  b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('lostpointercapture',up);
});
function resize(){if(xr)return;var w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
new ResizeObserver(resize).observe(stage);

/* ---------- per-frame update ---------- */
function sync(){
  S.robots.forEach(function(r,n){var m=rMesh[n];m.position.set(r.x*CS,0,r.y*CS);m.rotation.y=-r.heading;m.visible=true;
    m.children.forEach(function(c){c.material.opacity=1;c.material.transparent=false});
    if(!r.alive){m.children[0].material.color.setRGB(0.5,0.5,0.5)}
    var pl=pathLines[n],pa=pl.geometry.attributes.position.array,len=0;
    if(r.alive){pa[0]=r.x*CS;pa[1]=0.05;pa[2]=r.y*CS;len=1;for(var p=0;p<r.path.length&&len<299;p++){pa[len*3]=(r.path[p][0]+0.5)*CS;pa[len*3+1]=0.05;pa[len*3+2]=(r.path[p][1]+0.5)*CS;len++}}
    pl.geometry.setDrawRange(0,len);pl.geometry.attributes.position.needsUpdate=true;
    rings[n].visible=!!(r.alive&&r.target);if(r.target)rings[n].position.set((r.target[0]+0.5)*CS,0.03,(r.target[1]+0.5)*CS);
  });
  dMesh.visible=droneOn;var d=S.drone;dMesh.position.set(d.x*CS,d.alt,d.y*CS);dBeam.scale.y=d.alt;
  var pos=rayGeo.attributes.position.array,o=0;
  S.robots.forEach(function(r){for(var k=0;k<NR;k++){
    if(!r.alive){pos[o++]=0;pos[o++]=0;pos[o++]=0;pos[o++]=0;pos[o++]=0;pos[o++]=0;continue}
    var a=k/NR*6.2831853,rr=r.rays[k];
    pos[o++]=r.x*CS;pos[o++]=0.2;pos[o++]=r.y*CS;pos[o++]=(r.x+Math.cos(a)*rr)*CS;pos[o++]=0.2;pos[o++]=(r.y+Math.sin(a)*rr)*CS}});
  rayGeo.attributes.position.needsUpdate=true;
  rays.visible=view!=='tour';
  rMesh.concat([dMesh]).forEach(function(m,n){if(view==='tour'){m.visible=true}});
}


/* ---------- delivery routes ---------- */
var stops=[[3,2],[20,2],[19,7],[5,13],[20,12]],depot=[1,4],route=null,clickMode='none',autoPlanned=false,SPD=1.3;
var routeLines=[0,1].map(function(){var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(500*3),3));
  var l=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff}));l.frustumCulled=false;g.setDrawRange(0,0);scene.add(l);return l});
var stopGroup=new THREE.Group();scene.add(stopGroup);
function letter(i){return String.fromCharCode(64+i)}
function stopSprite(ch){var c=document.createElement('canvas');c.width=c.height=64;var x=c.getContext('2d');
  x.fillStyle='#1d78d6';x.beginPath();x.arc(32,32,28,0,6.3);x.fill();x.fillStyle='#fff';x.font='700 34px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(ch,32,34);
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false}));sp.scale.set(0.42,0.42,1);sp.renderOrder=5;sp.material.depthTest=(view==='tour');return sp}
function drawStops(){
  while(stopGroup.children.length){var o=stopGroup.children.pop();if(o.material){if(o.material.map)o.material.map.dispose();o.material.dispose()}}
  var d=stopSprite('⌂');d.position.set((depot[0]+0.5)*CS,0.5,(depot[1]+0.5)*CS);stopGroup.add(d);
  stops.forEach(function(st,i){var sp=stopSprite(letter(i+1));sp.position.set((st[0]+0.5)*CS,0.5,(st[1]+0.5)*CS);stopGroup.add(sp)});
}
function bfsFrom(s){var dist=new Int16Array(N).fill(-1),prev=new Int16Array(N).fill(-1),q=[s];dist[s]=0;
  for(var h=0;h<q.length;h++){var c=q[h],cx=c%W,cy=(c/W)|0,nb=[cx>0?c-1:-1,cx<W-1?c+1:-1,cy>0?c-W:-1,cy<H-1?c+W:-1];
    for(var n=0;n<4;n++){var j=nb[n];if(j<0||dist[j]>=0||!isFree(j))continue;dist[j]=dist[c]+1;prev[j]=c;q.push(j)}}
  return{dist:dist,prev:prev}}
function bestTour(d,idx){
  if(!idx.length)return{len:0,ord:[]};
  var best=1e9,bo=null;
  (function perm(a,rest){
    if(!rest.length){var l=d[0][a[0]];for(var i=1;i<a.length;i++)l+=d[a[i-1]][a[i]];l+=d[a[a.length-1]][0];if(l<best){best=l;bo=a.slice()}return}
    for(var i=0;i<rest.length;i++){var r=rest.slice(),x=r.splice(i,1)[0];perm(a.concat([x]),r)}})([],idx);
  return{len:best,ord:bo}}
function pathBetween(B,nodes,a,b){
  var s=nodes[a][1]*W+nodes[a][0],c=nodes[b][1]*W+nodes[b][0],out=[];
  while(c!==s&&c>=0){out.push([c%W,(c/W)|0]);c=B[a].prev[c]}
  out.push([s%W,(s/W)|0]);out.reverse();return out}
function clearRouteDraw(){routeLines.forEach(function(l){l.geometry.setDrawRange(0,0)})}
function planRoutes(){
  var out=el('routeOut'),dc=depot[1]*W+depot[0];
  if(!stops.length){route=null;clearRouteDraw();out.textContent='Add at least one stop.';return}
  if(!isFree(dc)){route=null;clearRouteDraw();out.textContent='The depot is not mapped yet.';return}
  var nodes=[depot].concat(stops),B=nodes.map(function(n){return bfsFrom(n[1]*W+n[0])});
  var d=nodes.map(function(n,i){return nodes.map(function(m,j){var v=B[i].dist[m[1]*W+m[0]];return v<0?1e5:v})});
  var ok=[],bad=[];for(var i=1;i<nodes.length;i++){if(d[0][i]<1e5)ok.push(i);else bad.push(i)}
  if(!ok.length){route=null;clearRouteDraw();out.textContent='No stop is reachable on the mapped floor yet.';return}
  var one=bestTour(d,ok),bestSplit=null;
  for(var m=0;m<(1<<ok.length);m++){
    var A=[],Bq=[];ok.forEach(function(n,k){(m&(1<<k)?A:Bq).push(n)});
    var ta=bestTour(d,A),tb=bestTour(d,Bq),mk=Math.max(ta.len,tb.len),tot=ta.len+tb.len;
    if(!bestSplit||mk<bestSplit.mk-1e-9||(Math.abs(mk-bestSplit.mk)<1e-9&&tot<bestSplit.tot)){bestSplit={mk:mk,tot:tot,a:ta,b:tb}}
  }
  var r1=bestSplit.a.len>=bestSplit.b.len?bestSplit.a:bestSplit.b,r2=r1===bestSplit.a?bestSplit.b:bestSplit.a;
  function mt(l){return l*CS}
  function pts(ord){var seq=[0].concat(ord,[0]),pp=[];for(var i=1;i<seq.length;i++){var seg=pathBetween(B,nodes,seq[i-1],seq[i]);pp=pp.concat(i>1?seg.slice(1):seg)}return pp}
  var p1=pts(r1.ord),p2=pts(r2.ord);
  route={bad:bad,single:{m:mt(one.len),t:mt(one.len)/SPD,order:one.ord.map(letter3)},
    r1:{m:mt(r1.len),t:mt(r1.len)/SPD,order:r1.ord.map(letter3),path:p1.map(function(c){return[+((c[0]+0.5)*CS).toFixed(2),+((c[1]+0.5)*CS).toFixed(2)]})},
    r2:{m:mt(r2.len),t:mt(r2.len)/SPD,order:r2.ord.map(letter3),path:p2.map(function(c){return[+((c[0]+0.5)*CS).toFixed(2),+((c[1]+0.5)*CS).toFixed(2)]})}};
  route.finish2=Math.max(route.r1.t,route.r2.t);route.saving=1-route.finish2/route.single.t;route.total2=route.r1.m+route.r2.m;
  [p1,p2].forEach(function(pp,n){var pa=routeLines[n].geometry.attributes.position.array,len=Math.min(pp.length,500);
    for(var i=0;i<len;i++){pa[i*3]=(pp[i][0]+0.5)*CS;pa[i*3+1]=0.07;pa[i*3+2]=(pp[i][1]+0.5)*CS}
    routeLines[n].geometry.setDrawRange(0,len);routeLines[n].geometry.attributes.position.needsUpdate=true});
  function letter3(n){return letter(n)}
  out.textContent='1 robot : '+route.single.m.toFixed(1)+' m, '+route.single.t.toFixed(0)+' s  ['+route.single.order.join(' ')+']\n'+
    'R1      : '+route.r1.m.toFixed(1)+' m, '+route.r1.t.toFixed(0)+' s  ['+route.r1.order.join(' ')+']\n'+
    'R2      : '+route.r2.m.toFixed(1)+' m, '+route.r2.t.toFixed(0)+' s  ['+route.r2.order.join(' ')+']\n'+
    'Finish  : '+route.finish2.toFixed(0)+' s vs '+route.single.t.toFixed(0)+' s  = '+Math.round(route.saving*100)+'% faster\n'+
    'Distance: '+route.total2.toFixed(1)+' m total with 2 robots'+(bad.length?'\nUnreachable: '+bad.map(letter3).join(' '):'');
}
function nv(id){var v=parseFloat(el(id).value);return isFinite(v)&&v>=0?v:0}
function money(x){var a=Math.abs(x);return(x<0?'-':'')+'$'+(a>=1e6?(a/1e6).toFixed(2)+'M':a>=1e4?Math.round(a/1e3)+'k':Math.round(a).toLocaleString('en-US'))}
function savings(){
  var cov=stats().cov,mapped=cov*totalFree*CS*CS,rate=(S.t>5&&mapped>0)?mapped/(S.t/60):0;   // m² per minute, two cars
  var area=nv('cArea'),sites=nv('cSites'),remap=nv('cRemap'),man=Math.max(1,nv('cManual')),wage=nv('cWage'),runs=nv('cRuns'),runMin=nv('cRunMin'),cost=nv('cCost');
  var surveys=sites*remap,manualH=surveys*area/man,robotH=rate>0?surveys*area/(rate*60):0,superH=robotH*0.1;
  var mapSave=rate>0?Math.max(0,manualH-superH)*wage:0;
  var pct=route?route.saving:0,runH=sites*runs*365*runMin/60*pct,runSave=runH*wage;
  var total=mapSave+runSave,sys=sites*cost,pay=total>0?sys/total*12:null;
  return{rate:rate,manualH:manualH,robotH:robotH,mapSave:mapSave,runH:runH,runSave:runSave,total:total,sys:sys,pay:pay,pct:pct,surveys:surveys}}
function savingsExport(){var v=savings();return{per_year:Math.round(v.total),mapping_per_year:Math.round(v.mapSave),delivery_per_year:Math.round(v.runSave),system_cost:Math.round(v.sys),payback_months:v.pay==null?null:+v.pay.toFixed(1),
  assumptions:{area_m2:nv('cArea'),sites:nv('cSites'),remaps_per_year:nv('cRemap'),manual_m2_per_hour:nv('cManual'),labour_per_hour:nv('cWage'),runs_per_day:nv('cRuns'),minutes_per_run:nv('cRunMin'),cost_per_site:nv('cCost')},sim_map_rate_m2_per_min:+v.rate.toFixed(1)}}
function ui2(){
  var v=savings();el('vYear').textContent=money(v.total);el('vPay').textContent=v.pay==null?'-':(v.pay<1?'<1 mo':v.pay.toFixed(1)+' mo');
  el('vOut').textContent='Mapping : '+Math.round(v.manualH).toLocaleString('en-US')+' h by hand -> '+Math.round(v.robotH).toLocaleString('en-US')+' h robot ('+money(v.mapSave)+')\n'+
   'Delivery: '+Math.round(v.runH).toLocaleString('en-US')+' robot-h saved, 2 robots vs 1, at '+Math.round(v.pct*100)+'% faster ('+money(v.runSave)+')\n'+
   'System  : '+money(v.sys)+' one-off for '+nv('cSites')+' sites\n'+'Sim maps '+v.rate.toFixed(0)+' m² per minute with 2 cars';}
function editCell(cx,cy){
  if(cx<=0||cy<=0||cx>=W-1||cy>=H-1)return;
  var i=cy*W+cx,busy=S.robots.some(function(r){return r.alive&&Math.floor(r.x)===cx&&Math.floor(r.y)===cy})||(cx===depot[0]&&cy===depot[1])||stops.some(function(s){return s[0]===cx&&s[1]===cy});
  if(busy||truth[i]===1)return;
  if(truth[i]===0){truth[i]=3;trueH[i]=1.6}else{truth[i]=0;trueH[i]=0}
  S.L[i]=0;S.meas[i]=0;S.hm[i]=0;countFree();
  S.done=false;S.logged=false;autoPlanned=false;route=null;clearRouteDraw();S.planT=1;
  S.robots.forEach(function(r){if(r.alive&&r.status==='done')r.status='exploring'});
  if(droneOn)S.drone.wp.push([cx+0.5,cy+0.5]);
  el('run').disabled=false;setRun(true);S.dirty=true;
  el('routeOut').textContent='Layout changed. The cars are re-scanning the change, then routes re-plan.'}
var ROOMS=[['Entrance',1,4],['Storage',3,2],['Office',3,7],['Aisle B',13,2],['Cold room',19,7],['Loading bay',20,12],['Exit',22,4]];
var guide=new THREE.Line(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(500*3),3)),new THREE.LineBasicMaterial({color:0xffffff}));guide.frustumCulled=false;guide.geometry.setDrawRange(0,0);scene.add(guide);
var roomGroup=new THREE.Group();scene.add(roomGroup);
function labelSprite(t){var c=document.createElement('canvas');c.width=256;c.height=64;var x=c.getContext('2d');x.fillStyle='rgba(255,255,255,.92)';x.fillRect(0,8,256,48);x.fillStyle='#0e1a2b';x.font='600 28px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(t,128,33);
  var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false}));sp.scale.set(1.0,0.25,1);sp.renderOrder=6;sp.material.depthTest=(view==='tour');return sp}
function drawRooms(){while(roomGroup.children.length){var o=roomGroup.children.pop();o.material.map.dispose();o.material.dispose()}
  ROOMS.forEach(function(r){if(!isFree(r[2]*W+r[1]))return;var s=labelSprite(r[0]);s.position.set((r[1]+0.5)*CS,1.25,(r[2]+0.5)*CS);roomGroup.add(s)})}
function roomPath(name){
  var rm=ROOMS.filter(function(r){return r[0].toLowerCase()===name.trim().toLowerCase()})[0];
  if(!rm)return{err:'No room called "'+name+'". Try: '+ROOMS.map(function(r){return r[0]}).join(', ')+'.'};
  var from=view==='tour'||me.started?[Math.floor(me.x/CS),Math.floor(me.z/CS)]:depot;
  if(isFree(from[1]*W+from[0])===false)from=depot;
  var B=bfsFrom(from[1]*W+from[0]),t=rm[2]*W+rm[1];
  if(!isFree(t)||B.dist[t]<0)return{err:rm[0]+' is not mapped yet, or no mapped route reaches it.'};
  var out=[],c=t;while(c>=0&&c!==from[1]*W+from[0]){out.push([c%W,(c/W)|0]);c=B.prev[c]}out.push(from);out.reverse();
  return{room:rm,cells:out,m:B.dist[t]*CS}}
function goRoom(walk){
  var out=el('roomOut'),p=roomPath(el('roomIn').value);
  if(p.err){out.textContent=p.err;guide.geometry.setDrawRange(0,0);return}
  var pa=guide.geometry.attributes.position.array,len=Math.min(500,p.cells.length);
  for(var i=0;i<len;i++){pa[i*3]=(p.cells[i][0]+0.5)*CS;pa[i*3+1]=0.09;pa[i*3+2]=(p.cells[i][1]+0.5)*CS}
  guide.geometry.setDrawRange(0,len);guide.geometry.attributes.position.needsUpdate=true;
  out.textContent=p.room[0]+': '+p.m.toFixed(1)+' m, about '+Math.round(p.m/1.4)+' s on foot.';
  if(walk){setView('tour');autoWalk=p.cells.map(function(c){return[(c[0]+0.5)*CS,(c[1]+0.5)*CS]}).filter(function(q,i){return i>0||Math.hypot(q[0]-me.x,q[1]-me.z)>0.6});out.textContent+=' Walking there.'}}
function routeExport(){return route?{single:route.single,r1:route.r1,r2:route.r2,finish_time_s:+route.finish2.toFixed(1),time_saved:+route.saving.toFixed(3),speed_mps:SPD,unreachable:route.bad.map(letter)}:null}
cv.addEventListener('click',function(ev){
  if(clickMode==='none'||view==='tour'||moved>5)return;
  var rect=cv.getBoundingClientRect(),mx=((ev.clientX-rect.left)/rect.width)*2-1,my=-((ev.clientY-rect.top)/rect.height)*2+1;
  var rc=new THREE.Raycaster();rc.setFromCamera({x:mx,y:my},camera);var hit=rc.intersectObject(floor)[0];if(!hit)return;
  var cx=Math.floor(hit.point.x/CS),cy=Math.floor(hit.point.z/CS);
  if(cx<0||cy<0||cx>=W||cy>=H)return;
  if(clickMode==='edit'){editCell(cx,cy);return}
  if(truth[cy*W+cx])return;
  var k=-1;stops.forEach(function(s,i){if(s[0]===cx&&s[1]===cy)k=i});
  if(k>=0)stops.splice(k,1);else if(stops.length<6)stops.push([cx,cy]);
  drawStops();planRoutes();
});

/* ---------- UI ---------- */
var el=function(id){return document.getElementById(id)};
function fmtT(t){var s=Math.floor(t);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function pill(t,c){return'<span class="pill '+c+'">'+t+'</span>'}
function ui(){
  ui2();var st=stats();
  el('sCov').textContent=Math.round(st.cov*100)+'%';el('sCovBar').style.width=(st.cov*100)+'%';
  el('sTime').textContent=fmtT(S.t);
  el('sDist').textContent=(S.robots[0].dist+S.robots[1].dist).toFixed(1)+' m';
  el('sH').textContent=Math.round(st.hmeas*100)+'%';
  el('sF1').textContent=S.t>1?Math.round(st.f1*100)+'%':'-';
  el('sFP').textContent=st.fp;
  el('sHE').textContent=st.hErr==null?'-':Math.round(st.hErr*100)+' cm';
  if(S.done&&!S.logged){S.logged=true;runLog.push({n:runLog.length+1,noise:noise,f1:st.f1,prec:st.prec,rec:st.rec,fp:st.fp,hErr:st.hErr,time:S.t,cov:st.cov});drawRunLog()}
  var h='';S.robots.forEach(function(r){
    var s=!r.alive?pill('failed','bad'):(r.status==='done'?pill('done','ok'):pill(r.status,''));
    h+='<div class="bot"><i style="background:var('+r.color+')"></i><span>'+r.id+' · car · '+r.dist.toFixed(1)+' m</span>'+s+'</div>'});
  var d=S.drone,ds=!droneOn?pill('off',''):(d.wp.length?pill('sweeping',''):pill('complete','ok'));
  h+='<div class="bot"><i style="background:var(--drone)"></i><span>D1 · drone · '+(src==='sdk'?'SDK':'video estimate')+'</span>'+ds+'</div>';
  el('bots').innerHTML=h;
  if(S.done&&!autoPlanned){autoPlanned=true;planRoutes()}
  if(S.done&&el('run').textContent==='Pause'){el('run').textContent='Done';el('run').disabled=true}
}
function teleText(){
  var r=S.robots[0],d=S.drone;
  return '{"type":"telemetry","robot_id":"R1","robot_type":"ground",\n "pose":{"x":'+(r.x*CS).toFixed(2)+',"y":'+(r.y*CS).toFixed(2)+',"theta":'+r.heading.toFixed(2)+'},\n "status":"'+r.status+'","lidar":[48 ranges, m]}\n'+
  '{"type":"telemetry","robot_id":"D1","robot_type":"aerial",\n "pose":{"x":'+(d.x*CS).toFixed(2)+',"y":'+(d.y*CS).toFixed(2)+',"z":'+d.alt.toFixed(1)+'},\n "height_below":'+(trueH[Math.max(0,Math.min(N-1,Math.floor(d.y)*W+Math.floor(d.x)))]).toFixed(2)+',"confidence":'+(src==='sdk'?'0.95':'0.55')+',\n "source":"'+(src==='sdk'?'sdk':'video-estimate')+'"}';
}
function setRun(on){S.running=on;if(!S.done){el('run').textContent=on?'Pause':'Resume';el('run').disabled=false}}
function updKill(){var b=el('kill');b.disabled=!S.robots[1].alive;b.textContent=S.robots[1].alive?'Kill R2':'R2 failed'}
el('plan').onclick=planRoutes;el('roomGo').onclick=function(){goRoom(false)};el('roomWalk').onclick=function(){goRoom(true)};el('roomIn').addEventListener('keydown',function(e){if(e.key==='Enter')goRoom(true)});el('clearStops').onclick=function(){stops=[];route=null;clearRouteDraw();drawStops();el('routeOut').textContent='Click the map to add stops.'};
el('clickMode').onchange=function(){clickMode=this.value};
el('run').onclick=function(){if(!S.done)setRun(!S.running)};
el('bReset2').onclick=function(){el('reset').click()};
el('reset').onclick=function(){reset();readTheme();prerun();S.dirty=true;el('run').disabled=false};
el('kill').onclick=function(){var r=S.robots[1];r.alive=false;r.path=[];r.target=null;r.status='failed';updKill();S.planT=1;S.dirty=true};
el('speed').onchange=function(){speed=+this.value};
el('noise').oninput=function(){noise=+this.value;el('noiseV').textContent=noise.toFixed(2)};
el('droneOn').onchange=function(){droneOn=this.checked;S.dirty=true};
el('src').onchange=function(){src=this.value;S.dirty=true};
el('heat').onchange=function(){heatOn=this.checked;S.dirty=true};
document.querySelectorAll('.views button').forEach(function(b){b.onclick=function(){setView(b.dataset.v)}});
el('copy').onclick=function(){
  var txt=JSON.stringify(exportMap());el('json').value=txt;
  var msg=el('copyMsg');
  function fallback(){el('json').closest('details').open=true;el('json').select();msg.textContent='Select and copy from the box.'}
  try{navigator.clipboard.writeText(txt).then(function(){msg.textContent='Copied. Save it as map.json.'},fallback)}catch(e){fallback()}
};

el('copyLog').onclick=function(){
  var txt=logCSV(),b=el('copyLog');
  function fallback(){el('json').value=txt;el('json').closest('details').open=true;el('json').select();b.textContent='Copy from the export box'}
  try{navigator.clipboard.writeText(txt).then(function(){b.textContent='Copied'},fallback)}catch(e){fallback()}
};
var vrBtn=el('vrBtn');
if(navigator.xr&&navigator.xr.isSessionSupported){navigator.xr.isSessionSupported('immersive-vr').then(function(ok){vrBtn.hidden=!ok;if(!ok)el('vrNote').hidden=false}).catch(function(){el('vrNote').hidden=false})}else el('vrNote').hidden=false;
vrBtn.onclick=function(){
  if(xr){xr.end();return}
  setView('tour');renderer.xr.enabled=true;
  navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']}).then(function(sess){
    xr=sess;renderer.xr.setReferenceSpaceType('local-floor');renderer.xr.setSession(sess);vrBtn.textContent='Exit VR';
    sess.addEventListener('end',function(){xr=null;renderer.xr.enabled=false;rig.position.set(0,0,0);rig.rotation.set(0,0,0);vrBtn.textContent='Enter VR';resize()})
  }).catch(function(e){renderer.xr.enabled=false;el('vrNote').hidden=false;el('vrNote').textContent='Could not start VR: '+e.message})};
function prerun(){for(var i=0;i<260;i++)simStep(0.05)}
reset();readTheme();drawStops();prerun();resize();setView('3d');
if(window.__spacersTest)window.__spacers={S:function(){return S},simStep:simStep,exportMap:exportMap,setView:setView,refresh:refresh};
var last=performance.now(),acc=0,uiT=0,refT=0;
function frame(now){
  var dt=Math.min(0.1,(now-last)/1000);last=now;
  if(S.running&&!S.done){acc+=dt*speed;while(acc>=0.05){simStep(0.05);acc-=0.05}}
  refT+=dt;if(S.dirty&&refT>0.15){refT=0;refresh()}
  updWalls(dt);sync();placeCamera(dt);
  uiT+=dt;if(uiT>0.25){uiT=0;ui();el('tele').textContent=teleText()}
  renderer.render(scene,camera);}
refresh();ui();el('tele').textContent=teleText();renderer.setAnimationLoop(frame);
})();

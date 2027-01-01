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
var exposed=new Uint8Array(N);
function countFree(){totalFree=0;for(var i=0;i<N;i++)if(!truth[i])totalFree++;
  /* only wall cells that touch open floor can be seen by a sensor; solid interiors are not scored */
  for(var j=0;j<N;j++){var x=j%W,y=(j/W)|0;exposed[j]=truth[j]&&((x>0&&!truth[j-1])||(x<W-1&&!truth[j+1])||(y>0&&!truth[j-W])||(y<H-1&&!truth[j+W]))?1:0}}
function applyLayout(rows){truth.fill(0);trueH.fill(0);
for(var y=0;y<H;y++)for(var x=0;x<W;x++){var c=rows[y][x],i=y*W+x;
  if(c==='#'){truth[i]=1;trueH[i]=2.5}else if(c==='b'){truth[i]=2;trueH[i]=0.8}else if(c==='s'){truth[i]=3;trueH[i]=1.6}else if(c==='d'){truth[i]=4;trueH[i]=0.76}else if(c==='c'){truth[i]=5;trueH[i]=0.9}else if(c==='p'){truth[i]=6;trueH[i]=1.0}}
countFree()}
applyLayout(MAZE);
function gauss(){var u=Math.random()||1e-9,v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(6.2831853*v)}
function blocked(cx,cy){return cx<0||cy<0||cx>=W||cy>=H||truth[cy*W+cx]!==0}

/* ---------- state ---------- */
var S,noise=0.2,speed=2,droneOn=true,src='sdk',view='3d',heatOn=false;
function newRobot(id,x,y,color){return{id:id,color:color,x:x,y:y,heading:0,alive:true,path:[],target:null,dist:0,status:'exploring',rays:new Float32Array(NR),hits:new Uint8Array(NR),trail:[],trailT:0}}
function reset(){
  editLog=[];redoLog=[];route=null;autoPlanned=false;if(typeof clearRouteDraw==='function'&&routeLines)clearRouteDraw();
  S={t:0,running:true,done:false,L:new Float32Array(N),hm:new Float32Array(N),meas:new Uint8Array(N),heat:new Float32Array(N),
    robots:[newRobot('R1',1.5,4.5,'--r1'),newRobot('R2',22.5,14.5,'--r2')],scanT:0,planT:0,
    drone:{x:0.5,y:1.5,alt:3.4,wp:[],status:'idle'},dirty:true,teleT:0};
  var ys=[1.5,3.5,5.5,7.5,9.5,11.5,13.5],flip=false;
  ys.forEach(function(yy){var a=flip?23.5:0.5,b=flip?0.5:23.5;S.drone.wp.push([a,yy],[b,yy]);flip=!flip});
  S.drone.x=0.5;S.drone.y=1.5;S.drone.status='sweeping';
  S.robots.forEach(function(r){scan(r)});
  setRun(true);updKill();if(typeof el==='function')updUndo();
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
var strat='nearest',customFn=null,stratErr='';
function chooseFrontier(r,cands){
  if(!cands.length)return -1;
  var k=0,i;
  if(strat==='farthest'){for(i=1;i<cands.length;i++)if(cands[i].dist>cands[k].dist)k=i}
  else if(strat==='random'){k=Math.floor(Math.random()*cands.length)}
  else if(strat==='custom'&&customFn){
    try{var fr=cands.map(function(f){return{x:f.x,y:f.y,dist:f.dist,penalty:f.penalty}});
      var v=customFn(fr,{id:r.id,x:Math.floor(r.x),y:Math.floor(r.y)});
      if(typeof v!=='number'||!isFinite(v)||v<0||v>=cands.length||Math.floor(v)!==v)throw new Error('pick() must return a whole number from 0 to '+(cands.length-1)+', got '+v);
      k=v;stratErr=''}
    catch(e){stratErr=String(e.message||e);for(i=1;i<cands.length;i++)if(cands[i].dist+cands[i].penalty<cands[k].dist+cands[k].penalty)k=i}}
  else{for(i=1;i<cands.length;i++)if(cands[i].dist+cands[i].penalty<cands[k].dist+cands[k].penalty)k=i}
  return cands[k].c;
}
function plan(r){
  var sx=Math.floor(r.x),sy=Math.floor(r.y),s=sy*W+sx;
  var dist=new Int16Array(N).fill(-1),prev=new Int16Array(N).fill(-1),q=[s];dist[s]=0;
  var other=[];S.robots.forEach(function(o){if(o!==r&&o.alive&&o.target)other.push(o.target)});
  var best=-1,cands=[];
  for(var h=0;h<q.length;h++){
    var c=q[h],cx=c%W,cy=(c/W)|0,d=dist[c];
    if(c!==s&&isFrontier(c)){
      var pen=0;other.forEach(function(t){var m=Math.abs(t[0]-cx)+Math.abs(t[1]-cy);if(m<6)pen+=(6-m)*3});
      cands.push({c:c,x:cx,y:cy,dist:d,penalty:pen});
    }
    var nb=[cx>0?c-1:-1,cx<W-1?c+1:-1,cy>0?c-W:-1,cy<H-1?c+W:-1];
    for(var n=0;n<4;n++){var j=nb[n];if(j<0||dist[j]>=0||!isFree(j))continue;dist[j]=d+1;prev[j]=c;q.push(j)}
  }
  best=chooseFrontier(r,cands);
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
  for(var i=0;i<N;i++){if(!truth[i]&&isFree(i))seen++;if(exposed[i]){mt++;if(S.meas[i])m++}}
  var tp=0,fp=0,fn=0,he=0,hn=0;
  for(var j=0;j<N;j++){if(truth[j]&&!exposed[j])continue;var t=truth[j]!==0,o=isOcc(j);
    if(t&&o)tp++;else if(!t&&o)fp++;else if(t&&!o)fn++;
    if(t&&o&&S.meas[j]){he+=Math.abs(S.hm[j]-trueH[j]);hn++}}
  var pr=tp+fp?tp/(tp+fp):0,rc=tp+fn?tp/(tp+fn):0,f1=pr+rc?2*pr*rc/(pr+rc):0;
  return{cov:seen/totalFree,hmeas:mt?m/mt:0,tp:tp,fp:fp,fn:fn,prec:pr,rec:rc,f1:f1,hErr:hn?he/hn:null};
}
var runLog=[];
function drawRunLog(){
  var n=runLog.length,avg=function(k){var a=runLog.filter(function(r){return r[k]!=null});return a.length?a.reduce(function(x,r){return x+r[k]},0)/a.length:0};
  var t='Run  lvl  how        noise  walls  false  time\n';
  runLog.slice(-8).forEach(function(r){t+=String(r.n).padEnd(5)+r.level.padEnd(5)+r.strat.padEnd(11)+r.noise.toFixed(2).padEnd(7)+(Math.round(r.f1*100)+'%').padEnd(7)+String(r.fp).padEnd(7)+Math.round(r.time)+' s\n'});
  t+='\n'+n+' run'+(n>1?'s':'')+' logged. Average wall match '+Math.round(avg('f1')*100)+'%, height error '+Math.round(avg('hErr')*100)+' cm.\nScored against the simulator floor plan only. Not a real-world result.';
  el('runLog').textContent=t}
function logCSV(){return 'run,level,strategy,noise,wall_match,precision,recall,false_walls,height_err_m,time_s,coverage\n'+runLog.map(function(r){return [r.n,r.level,r.strat,r.noise,r.f1.toFixed(3),r.prec.toFixed(3),r.rec.toFixed(3),r.fp,r.hErr==null?'':r.hErr.toFixed(3),r.time.toFixed(1),r.cov.toFixed(3)].join(',')}).join('\n')}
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
/* ---------- prop models (labels come from the simulation; a real classifier would set them) ---------- */
var PT={2:'crate',3:'shelf',4:'desk',5:'chair',6:'plant'},protos={},propObjs={},propsReady=false;
/* The props are a JSON scene (assets/scenes/props.json) built here in the browser: no modelling program to run or import.
   ?props=glb loads the old Blender file instead, and it is also the fallback if the JSON cannot be read. */
function propsFromGlb(){if(THREE.GLTFLoader){new THREE.GLTFLoader().load('assets/models/props.glb',function(g){
  g.scene.children.forEach(function(c){protos[c.name]=c});propsReady=true;S&&(S.dirty=true)},undefined,function(){propsReady=false})}}
if(/[?&]props=glb/.test(location.search)||!window.SceneJson||!window.fetch)propsFromGlb();
else fetch('assets/scenes/props.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(doc){
  var made=SceneJson.buildPrefabs(THREE,doc);Object.keys(made).forEach(function(k){protos[k]=made[k]});propsReady=true;S&&(S.dirty=true)}).catch(propsFromGlb);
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

/* ---------- Blender models (public/models, built by tools/blender). Everything shown is simulated. ---------- */
var ORIGINAL=truth.slice(),layoutOK=true;   /* the warehouse model matches level C as shipped */
var WH={},whCount=0,carParts=[null,null],droneParts=null,modelFails=[];
function whOn(){return whCount===4&&layoutOK&&(view==='3d'||view==='tour')}
function checkLayout(){layoutOK=level==='C';for(var i=0;layoutOK&&i<N;i++)if(truth[i]!==ORIGINAL[i])layoutOK=false;
  if(!layoutOK&&me&&(me.x<0.5||me.x>11.5)){me.x=1.25;me.z=2.25}}   /* never strand a visitor on a door apron */
function modelFail(name){modelFails.push(name);var n=document.getElementById('modelNote');n.hidden=false;
  n.textContent='Could not load '+modelFails.join(', ')+'. Showing the simple look for '+(modelFails.length>1?'those':'that')+'.'}
/* Which model file goes where is written in assets/scenes/vehicles.json (the detailed GLBs stay as they are).
   If that file cannot be read, the same names and the drone's 0.1 m drop are built in below. */
var sceneDocP=(window.SceneJson&&window.fetch)?fetch('assets/scenes/vehicles.json').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
  if(SceneJson.validate(d).length)throw 0;return d}).catch(function(){return null}):Promise.resolve(null);
function loadModel(name,done){
  if(!THREE.GLTFLoader){modelFail(name);return}
  sceneDocP.then(function(doc){
    var spec=(doc&&SceneJson.modelSpec(doc,name))||{file:'models/'+name+'.glb',at:[0,name==='drone'?-0.1:0,0],turn:0,scale:1};
    new THREE.GLTFLoader().load(spec.file,function(g){done(window.SceneJson?SceneJson.applySpec(g.scene,spec):g.scene)},undefined,function(){modelFail(name)})})}
/* the renderer works in screen colours, so baked pictures pass through and vertex colours are converted once */
function toScreen(v){return v<=0.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-0.055}
['floor','walls','props','upper'].forEach(function(part){loadModel('warehouse_'+part,function(root){
  root.traverse(function(o){if(!o.isMesh)return;var map=o.material.map;
    if(map){map.encoding=THREE.LinearEncoding;map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy())}
    o.material=new THREE.MeshBasicMaterial({map:map,side:THREE.DoubleSide,fog:false});o.matrixAutoUpdate=false;o.updateMatrix()});
  root.visible=false;scene.add(root);WH[part]=root;whCount++;S.dirty=true})});
function vehicle(root){
  var paint=new THREE.MeshLambertMaterial({vertexColors:true}),glow=new THREE.MeshBasicMaterial({vertexColors:true}),p={root:root,mats:[paint,glow],wheels:[],spin:[]};
  root.traverse(function(o){
    if(/^Wheel_/.test(o.name))p.wheels.push(o);
    if(/^(LidarHead|Rotor_)/.test(o.name))p.spin.push(o);
    if(!o.isMesh)return;
    var src=o.geometry.attributes.color,col=new Float32Array(src.count*3);
    for(var i=0;i<src.count;i++){col[i*3]=toScreen(src.getX(i));col[i*3+1]=toScreen(src.getY(i));col[i*3+2]=toScreen(src.getZ(i))}
    o.geometry.setAttribute('color',new THREE.BufferAttribute(col,3));
    o.material=o.material.name==='veh_glow'?glow:paint});
  return p}
function useModel(group,parts,keep){group.children.forEach(function(c){if(c!==keep)c.visible=false});group.add(parts.root)}
['car_r1','car_r2'].forEach(function(name,n){loadModel(name,function(root){carParts[n]=vehicle(root);useModel(rMesh[n],carParts[n])})});
loadModel('drone',function(root){droneParts=vehicle(root);useModel(dMesh,droneParts,dBeam)});

/* ---------- demo patrol: in the tour and in VR nothing sits still. For show only, never mapping data. ---------- */
var ghost=[null,null,null],idleT=[0,0],lastSim=[[0,0],[0,0]],shownAt=[[0,0],[0,0]],patrolTags=[];
function cellPath(from,to){
  if(from===to)return[];
  var prev=new Int16Array(N).fill(-2),q=[from];prev[from]=-1;
  for(var h=0;h<q.length&&prev[to]===-2;h++){var c=q[h],x=c%W,y=(c/W)|0;
    [x>0?c-1:-1,x<W-1?c+1:-1,y>0?c-W:-1,y<H-1?c+W:-1].forEach(function(j){if(j<0||prev[j]!==-2||truth[j])return;prev[j]=c;q.push(j)})}
  if(prev[to]===-2)return[];
  var out=[];for(var k=to;k!==from;k=prev[k])out.push([k%W+0.5,((k/W)|0)+0.5]);
  return out.reverse()}
function patrolStops(){return ROOMS.filter(function(r){return !truth[r[2]*W+r[1]]}).map(function(r){return r[2]*W+r[1]})}
function nearestOpen(x,y){var best=-1,bd=1e9;for(var i=0;i<N;i++){if(truth[i])continue;var d=Math.hypot(i%W+0.5-x,((i/W)|0)+0.5-y);if(d<bd){bd=d;best=i}}return best}
function newGhost(from,dir,skip){
  var c=nearestOpen(from.x,from.y),list=patrolStops(),best=0,bd=1e9;
  list.forEach(function(s,i){var d=Math.hypot(s%W-c%W,((s/W)|0)-((c/W)|0));if(d<bd){bd=d;best=i}});
  /* start from where the sim object is; the first path begins at its cell centre if it was between cells */
  var x=truth[Math.floor(from.y)*W+Math.floor(from.x)]?c%W+0.5:from.x,y=truth[Math.floor(from.y)*W+Math.floor(from.x)]?((c/W)|0)+0.5:from.y;
  return{x:x,y:y,heading:from.heading||0,dir:dir,wp:best+(skip||0),path:[],t:0,mx:x,my:y}}
function drive(g,dt,speed,target){
  g.t+=dt;if(g.t>=2){if(Math.hypot(g.x-g.mx,g.y-g.my)<0.05){g.path=[];g.wp+=g.dir}g.t=0;g.mx=g.x;g.my=g.y}   /* stuck for 2 s: next waypoint */
  if(!g.path.length){
    var list=patrolStops();if(!list.length)return;
    var here=Math.floor(g.y)*W+Math.floor(g.x),goal=target;
    if(goal==null){g.wp=((g.wp%list.length)+list.length)%list.length;if(list[g.wp]===here)g.wp=(g.wp+g.dir+list.length)%list.length;goal=list[g.wp]}
    g.path=cellPath(here,goal);if(!g.path.length){if(target==null)g.wp+=g.dir;return}
    g.path.unshift([here%W+0.5,((here/W)|0)+0.5])}
  var p=g.path[0],dx=p[0]-g.x,dy=p[1]-g.y,d=Math.hypot(dx,dy);
  var turn=d>0.01?Math.atan2(Math.sin(Math.atan2(dy,dx)-g.heading),Math.cos(Math.atan2(dy,dx)-g.heading)):0;
  g.heading+=Math.max(-7*dt,Math.min(7*dt,turn));
  var step=speed*dt*Math.max(0.3,Math.cos(turn));
  if(d<=step){g.x=p[0];g.y=p[1];g.path.shift()}else{g.x+=dx/d*step;g.y+=dy/d*step}}
function stepPatrol(dt){
  var tour=view==='tour',live=S.running&&!S.done;
  S.robots.forEach(function(r,n){
    idleT[n]=Math.hypot(r.x-lastSim[n][0],r.y-lastSim[n][1])>0.001?0:idleT[n]+dt;lastSim[n]=[r.x,r.y];
    if(tour&&r.alive&&(!live||idleT[n]>2)){if(!ghost[n])ghost[n]=newGhost(r,n?-1:1);drive(ghost[n],dt,1.5)}else ghost[n]=null});
  /* indoors the drone keeps to the corridors: it trails the sweep while a run is active, then loops */
  if(!tour){ghost[2]=null;return}
  var d=S.drone;if(!ghost[2])ghost[2]=newGhost(d,1,3);
  var g=ghost[2],sweeping=live&&droneOn&&d.wp.length>0;
  g.demo=!sweeping;
  drive(g,dt,sweeping?3.4:2.0,sweeping?nearestOpen(d.x,d.y):null)}
function patrolTag(i){
  if(!patrolTags[i]){var c=document.createElement('canvas');c.width=384;c.height=48;var x=c.getContext('2d');
    x.fillStyle='rgba(14,26,43,.85)';x.fillRect(0,0,384,48);x.fillStyle='#ffd76a';x.font='600 21px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('DEMO PATROL · not mapping data',192,25);
    var sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c)}));sp.scale.set(0.64,0.08,1);scene.add(sp);patrolTags[i]=sp}
  return patrolTags[i]}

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
  checkLayout();syncProps();occList.length=0;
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
/* Any layout that is not the shipped Blender warehouse (other maps, edited layouts, loaded plans) gets the same dressed
   look the upload preview makes: wall trim, door frames and ceiling lights. The floor stays the Lab's own, because it carries the map colours. */
var dressG=null,dressSig='',dressTried=false;
function syncDress(){
  if(!window.Dress||!window.Dxf||!window.SceneJson)return false;
  var sig=0,i;for(i=0;i<N;i++)if(truth[i]===1)sig=(sig*31+i+1)%1000000007;sig=sig+':'+W+'x'+H+':'+el('m3Wall').value;
  if(sig===dressSig)return !!dressG;
  dressSig=sig;if(dressG){scene.remove(dressG);dressG=null}
  try{var rows=[];for(var y=0;y<H;y++){var r='';for(var x=0;x<W;x++)r+=truth[y*W+x]===1?'#':'.';rows.push(r)}
    var res=Dress.dressedScene(Dxf.gridToSegments(rows,CS),{thickness:CS,height:2.5,props:false});
    if(!res||!res.doc||SceneJson.validate(res.doc).length)return false;
    res.doc.place=res.doc.place.filter(function(p){return p.prefab!=='floor'});
    var g=SceneJson.buildScene(THREE,res.doc);g.position.set(res.frame.x0-res.frame.m,0,H*CS-res.frame.y1-res.frame.m);
    if(window.Surfaces)Surfaces.apply(THREE,g,{walls:el('m3Wall').value,floor:'plain'});g.visible=false;scene.add(g);dressG=g;S.dirty=true}catch(e){dressG=null}
  return !!dressG}
function updWalls(dt){
  var k=Math.min(1,dt*8);
  var wh=whOn(),tour=view==='tour',dr=!wh&&view!=='flat'&&syncDress();
  if(dressG)dressG.visible=dr;
  for(var part in WH)WH[part].visible=wh&&(part!=='upper'||tour);
  walls.visible=!wh&&!dr;ceil.visible=tour&&!wh;if(wh)scene.fog=null;
  floor.visible=!wh||heatOn;floor.position.y=wh?0.012:0;floor.material.transparent=wh;floor.material.opacity=wh?0.55:1;
  for(var pi in propObjs)propObjs[pi].visible=!wh&&propShown(+pi);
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
  /* the entrance and exit doors stand open, so you can step through onto the apron */
  if(whOn()&&pz>1.7&&pz<2.32&&((px>-1.3&&px<0.7)||(px>11.3&&px<13.3)))return false;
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

/* ---------- Cars and drone in the tour: start them, hear them (all simulated) ---------- */
var AC=null,aOn=true,voices=[],sayT=0,carsT=0;
function audioInit(){if(AC||!(window.AudioContext||window.webkitAudioContext))return;
  try{AC=new (window.AudioContext||window.webkitAudioContext)();
    [['sawtooth',110],['sawtooth',124],['square',210]].forEach(function(v,i){
      var o=AC.createOscillator(),g=AC.createGain(),pn=AC.createStereoPanner?AC.createStereoPanner():null;
      o.type=v[0];o.frequency.value=v[1];g.gain.value=0;o.connect(g);if(pn){g.connect(pn);pn.connect(AC.destination)}else g.connect(AC.destination);o.start();
      voices.push({o:o,g:g,p:pn,base:v[1],lfo:i===2})})}catch(e){AC=null}}
var clip=window.Audio?new Audio('audio/mapping.mp3'):null;   /* the Quest browser has no speech, so a recorded line */
function beep(){if(!AC||!aOn)return;var o=AC.createOscillator(),g=AC.createGain();o.frequency.value=880;g.gain.value=0.15;o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+0.25)}
function sayMapping(){
  if(!clip){beep();return}
  try{clip.currentTime=0;var p=clip.play();if(p&&p.catch)p.catch(beep)}catch(e){beep()}}
function startCars(){
  audioInit();if(AC&&AC.state==='suspended')AC.resume();
  reset();readTheme();S.dirty=true;speed=Math.max(speed,2);el('run').disabled=false;setRun(true);
  var t='Cars and drone started. Mapping begins.';vrSay(t);var o=el('roomOut');if(o)o.textContent=t;sayT=performance.now()+2500}
function toggleSound(){aOn=!aOn;if(!aOn&&clip)clip.pause();vrSay('Sound '+(aOn?'on':'off'))}
function vrAudio(dt){
  if(!AC||view!=='tour')return;
  var cx=me.x,cz=me.z,yaw=me.yaw,src=[];
  if(xr){camera.getWorldPosition(vtmp);cx=vtmp.x;cz=vtmp.z;camera.getWorldDirection(vtmp);yaw=Math.atan2(vtmp.z,vtmp.x)}
  /* sound follows what moves on screen: patrolling cars and drone, or the sim ones while a run is on */
  S.robots.forEach(function(r,n){var g=ghost[n]||r;if(r.alive&&(ghost[n]||S.running))src.push([g.x*CS,g.y*CS,0,r.status])});
  var dg=ghost[2]||S.drone;if(droneOn&&(ghost[2]||(S.running&&S.drone.wp.length)))src.push([dg.x*CS,dg.y*CS,1,'drone']);
  var near=99;
  voices.forEach(function(v,i){var sc=src[i<2?i:2];if(!sc||!aOn){v.g.gain.setTargetAtTime(0,AC.currentTime,0.1);return}
    var dx=sc[0]-cx,dz=sc[1]-cz,d=Math.hypot(dx,dz),a=Math.atan2(dz,dx)-yaw,pan=Math.sin(a);
    if(i<2&&d<near)near=d;
    var vol=Math.min(0.12,0.22/(1+d*d*0.35));v.g.gain.setTargetAtTime(vol,AC.currentTime,0.1);
    if(v.p)v.p.pan.setTargetAtTime(-pan,AC.currentTime,0.1);
    v.o.frequency.setTargetAtTime(v.base+(sc[2]?20*Math.sin(performance.now()/90):8*Math.sin(performance.now()/300+i)),AC.currentTime,0.05)});
  if(aOn&&near<2.6&&performance.now()>sayT){sayMapping();sayT=performance.now()+7000}
}
document.addEventListener('keydown',function(e){if(/INPUT|SELECT|TEXTAREA/.test((e.target||{}).tagName||''))return;if(e.key==='c'||e.key==='C')startCars();if(e.key==='m'||e.key==='M')toggleSound()});
var xrHold=false,zoneIdx=-1,btnPrev={};
/* Zones: the play space in the headset is a fixed patch of floor, so "move" hops the whole rig to the next room */
function jumpZone(dir){var okRooms=ROOMS.filter(function(r){return isFree(r[2]*W+r[1])});if(!okRooms.length)return;
  zoneIdx=(zoneIdx+dir+okRooms.length*4)%okRooms.length;var r=okRooms[zoneIdx];
  me.x=(r[1]+0.5)*CS;me.z=(r[2]+0.5)*CS;me.yaw=0;
  var t='Zone '+(zoneIdx+1)+' of '+okRooms.length+': '+r[0];vrSay(t);var o=el('roomOut');if(o)o.textContent=t}
document.addEventListener('keydown',function(e){if(/INPUT|SELECT|TEXTAREA/.test((e.target||{}).tagName||''))return;if(e.key==='n'||e.key==='N')jumpZone(1);if(e.key==='p'||e.key==='P')jumpZone(-1)});
function stepXR(dt){
  var s=xr&&xr.inputSources;if(!s)return;
  /* hold the trigger or pinch to walk where you are looking (works with controllers and with hands) */
  if(xrHold){camera.getWorldDirection(vtmp);var hd=Math.hypot(vtmp.x,vtmp.z)||1,wx=vtmp.x/hd*1.6*dt,wz=vtmp.z/hd*1.6*dt;
    if(!wallAt(me.x+wx,me.z))me.x+=wx;if(!wallAt(me.x,me.z+wz))me.z+=wz}
  for(var j=0;j<s.length;j++){var g2=s[j].gamepad;if(!g2)continue;
    /* A/X (button 4) = next zone, B/Y (button 5) = previous zone, on either controller */
    for(var b=4;b<=5;b++){var k=j+':'+b,dn=!!(g2.buttons[b]&&g2.buttons[b].pressed);if(dn&&!btnPrev[k])jumpZone(b===4?1:-1);btnPrev[k]=dn}
    for(var b2=1;b2<=3;b2+=2){var k2=j+':'+b2,dn2=!!(g2.buttons[b2]&&g2.buttons[b2].pressed);if(dn2&&!btnPrev[k2]){if(b2===1)startCars();else toggleSound()}btnPrev[k2]=dn2}}
  var nPads=0;for(var q=0;q<s.length;q++)if(s[q].gamepad)nPads++;
  if(nPads===1){ /* one controller: stick forward/back walks, stick left/right turns in steps */
    for(var u=0;u<s.length;u++){var g1=s[u].gamepad;if(!g1)continue;
      var sx=g1.axes.length>=4?g1.axes[2]:g1.axes[0],sz=g1.axes.length>=4?g1.axes[3]:g1.axes[1];
      if(Math.abs(sz)>0.15){camera.getWorldDirection(vtmp);var h1=Math.atan2(vtmp.z,vtmp.x),sp1=2.0*dt*-sz,mx=Math.cos(h1)*sp1,mz=Math.sin(h1)*sp1;
        if(!wallAt(me.x+mx,me.z))me.x+=mx;if(!wallAt(me.x,me.z+mz))me.z+=mz}
      if(Math.abs(sx)>0.7&&!me.snap){me.yaw+=(sx>0?1:-1)*0.52;me.snap=true}else if(Math.abs(sx)<0.3)me.snap=false}
    return}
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
function sync(dt){
  var big=xr?1.6:(view==='flat'||view==='iso')?1.5:1,patrolling=false;
  S.robots.forEach(function(r,n){var m=rMesh[n],g=ghost[n]||r,car=carParts[n];m.position.set(g.x*CS,0,g.y*CS);m.rotation.y=-g.heading;m.visible=true;m.scale.setScalar(big);
    m.children.forEach(function(c){if(c.material){c.material.opacity=1;c.material.transparent=false}});
    if(!r.alive){m.children[0].material.color.setRGB(0.5,0.5,0.5)}
    var went=Math.hypot(g.x-shownAt[n][0],g.y-shownAt[n][1])*CS;shownAt[n]=[g.x,g.y];
    if(car){var shade=r.alive?1:0.4;car.mats.forEach(function(mt){mt.color.setRGB(shade,shade,shade)});
      if(went<0.5)car.wheels.forEach(function(w){w.rotation.z-=went/(0.058*big)});
      if(r.alive)car.spin.forEach(function(h){h.rotation.y+=dt*7})}
    var tag=patrolTag(n);tag.visible=!!ghost[n];if(ghost[n]){patrolling=true;tag.position.set(g.x*CS,0.5*big,g.y*CS)}
    var pl=pathLines[n],pa=pl.geometry.attributes.position.array,len=0;
    if(r.alive&&!ghost[n]){pa[0]=r.x*CS;pa[1]=0.05;pa[2]=r.y*CS;len=1;for(var p=0;p<r.path.length&&len<299;p++){pa[len*3]=(r.path[p][0]+0.5)*CS;pa[len*3+1]=0.05;pa[len*3+2]=(r.path[p][1]+0.5)*CS;len++}}
    pl.geometry.setDrawRange(0,len);pl.geometry.attributes.position.needsUpdate=true;
    rings[n].visible=!!(r.alive&&r.target&&!ghost[n]);if(r.target)rings[n].position.set((r.target[0]+0.5)*CS,0.03,(r.target[1]+0.5)*CS);
  });
  dMesh.visible=droneOn;var d=ghost[2]||S.drone,alt=view==='tour'?1.9+0.05*Math.sin(performance.now()/400):whOn()?1.9:S.drone.alt;
  dMesh.position.set(d.x*CS,alt,d.y*CS);dMesh.rotation.y=ghost[2]?-ghost[2].heading:0;var ds=view==='flat'||view==='iso'?1.4:1;dMesh.scale.setScalar(ds);dBeam.scale.y=alt/ds;
  if(droneParts)droneParts.spin.forEach(function(h,i){h.rotation.y+=dt*(i%2?-38:38)});
  var dTag=patrolTag(2);dTag.visible=droneOn&&!!(ghost[2]&&ghost[2].demo);if(dTag.visible)dTag.position.set(d.x*CS,alt+0.22,d.y*CS);
  document.getElementById('patrolNote').hidden=!(patrolling||dTag.visible);
  roomGroup.children.forEach(function(o){o.visible=view!=='tour'||Math.hypot(o.position.x-me.x,o.position.z-me.z)>1.8});   /* no giant label in your face */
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
var editLog=[],redoLog=[];
function cellBusy(cx,cy){return S.robots.some(function(r){return r.alive&&Math.floor(r.x)===cx&&Math.floor(r.y)===cy})||(cx===depot[0]&&cy===depot[1])||stops.some(function(s){return s[0]===cx&&s[1]===cy})}
function applyEdit(cx,cy,val){
  var i=cy*W+cx;
  truth[i]=val;trueH[i]=Layout.heightOf(val);
  S.L[i]=0;S.meas[i]=0;S.hm[i]=0;countFree();
  S.done=false;S.logged=false;autoPlanned=false;route=null;clearRouteDraw();S.planT=1;
  S.robots.forEach(function(r){if(r.alive&&r.status==='done')r.status='exploring'});
  if(droneOn)S.drone.wp.push([cx+0.5,cy+0.5]);
  el('run').disabled=false;setRun(true);S.dirty=true;updUndo()}
function editCell(cx,cy){
  if(cx<=0||cy<=0||cx>=W-1||cy>=H-1)return;
  var i=cy*W+cx,tool=+el('editTool').value;
  if(cellBusy(cx,cy)){el('routeOut').textContent='A car or a stop is on that cell, so it cannot change.';return}
  if(truth[i]===1&&tool!==1)return; /* walls only change with the wall tool, so a stray click cannot knock one down */
  var from=truth[i],to=Layout.nextValue(from,tool);
  editLog.push({cx:cx,cy:cy,from:from,to:to});redoLog=[];
  applyEdit(cx,cy,to);
  el('routeOut').textContent=(to===0?'Removed the '+Layout.nameOf(from):'Placed a '+Layout.nameOf(to))+'. The cars are re-scanning the change, then routes re-plan.'}
/* undo and redo of shelf edits: each step puts one cell back to what it was */
function stepEdit(undo){
  var from=undo?editLog:redoLog,to=undo?redoLog:editLog,e=from[from.length-1];
  if(!e)return;
  var val=undo?e.from:e.to;
  if(val!==0&&cellBusy(e.cx,e.cy)){el('routeOut').textContent='A car or a stop is on that cell now, so that change cannot go back yet.';return}
  from.pop();to.push(e);applyEdit(e.cx,e.cy,val);
  el('routeOut').textContent=(undo?'Undid':'Redid')+' a layout change. Routes re-plan.'}
function updUndo(){el('undoEdit').disabled=!editLog.length;el('redoEdit').disabled=!redoLog.length;el('undoEdit').textContent='Undo layout change'+(editLog.length?' ('+editLog.length+')':'')}
var ROOMS=[['Entrance',1,4],['Storage',3,2],['Office',3,7],['Aisle B',13,2],['Cold room',19,7],['Loading bay',20,12],['Exit',22,4]];
var LV_A=['########################'].concat(Array.apply(null,Array(14)).map(function(){return '#'+new Array(23).join('.')+'#'}),['########################']);
var LV_B=["########################","#.....#........#.......#","#.....#........#.......#","#..............#.......#","#.....#........#...b...#","#.....#........#.......#","###.####.#######.#######","#.....#........#.......#","#.....#........#.......#","#.....#..p.....#.......#","#"+new Array(23).join('.')+"#","#.....#........#.......#","#.....#........####.####","#.....#.......#........#","#.....#.......#......b.#","########################"];
var LEVELS={
  A:{name:'A Rectangle (easy)',map:LV_A,rooms:[['Entrance',1,4],['Middle',11,8],['Far corner',20,13],['Exit',22,4]],stops:[[3,2],[20,2],[19,7],[5,13],[20,12]]},
  B:{name:'B Rooms and corridors (medium)',map:LV_B,rooms:[['Entrance',1,4],['West room',3,2],['Middle room',10,2],['East room',19,3],['South room',19,13],['Exit',22,4]],stops:[[3,2],[20,2],[19,7],[5,13],[19,13]]},
  C:{name:'C Warehouse (hard)',map:MAZE,rooms:ROOMS.map(function(r){return r.slice()}),stops:[[3,2],[20,2],[19,7],[5,13],[20,12]]}
};
var level='C';
function loadLevel(k){
  var L=LEVELS[k];level=k;applyLayout(L.map);
  ROOMS.length=0;L.rooms.forEach(function(r){ROOMS.push(r.slice())});
  stops.length=0;L.stops.forEach(function(q){stops.push(q.slice())});
  var dl=el('rooms');dl.innerHTML='';ROOMS.forEach(function(r){var o=document.createElement('option');o.value=r[0];dl.appendChild(o)});
  el('roomIn').placeholder='Try '+ROOMS[ROOMS.length-1][0];
  el('reset').click();
}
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
  if(S.done&&!S.logged){S.logged=true;runLog.push({n:runLog.length+1,level:level,strat:strat,noise:noise,f1:st.f1,prec:st.prec,rec:st.rec,fp:st.fp,hErr:st.hErr,time:S.t,cov:st.cov});drawRunLog()}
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
el('layoutCopy').onclick=function(){var t=Layout.toRows(truth,W,H).join('\n');el('layoutText').value=t;el('layoutOut').textContent='This is the layout as it is now. Edit it and press Load, or copy it to keep it.';try{navigator.clipboard.writeText(t)}catch(e){}};
el('layoutLoad').onclick=function(){
  var r=Layout.fromText(el('layoutText').value,W,H),out=el('layoutOut');
  if(!r.ok){out.textContent=r.errors.join('\n');return}
  var spots=[[1,4],[22,14],depot];
  for(var k=0;k<spots.length;k++)if(r.truth[spots[k][1]*W+spots[k][0]]!==0){out.textContent='The start cells for the cars and the depot (column '+(spots[k][0]+1)+', row '+(spots[k][1]+1)+') must be floor.';return}
  applyLayout(Layout.toRows(r.truth,W,H));level='Custom';
  for(var j=stops.length-1;j>=0;j--)if(truth[stops[j][1]*W+stops[j][0]]!==0)stops.splice(j,1);
  drawStops();el('reset').click();out.textContent='Layout loaded. The cars start mapping it from scratch.'};
el('undoEdit').onclick=function(){stepEdit(true)};el('redoEdit').onclick=function(){stepEdit(false)};
document.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key==='z'&&clickMode==='edit'){e.preventDefault();stepEdit(true)}});
/* map check: same code as the server's /api/map/check, run on what the cars have mapped so far */
function mappedKnown(){var k=new Uint8Array(N);for(var i=0;i<N;i++)k[i]=isOcc(i)?2:isFree(i)?1:0;return k}
el('checkMap').onclick=function(){
  var r=MapCheck.checkMap({W:W,H:H,cell:CS,known:mappedKnown()});
  var t='Free space '+(r.free_cells*CS*CS).toFixed(1)+' m², '+r.reachable_pct+'% reachable from the main area.\n';
  t+=r.warnings.length?r.warnings.map(function(w){return '- '+w}).join('\n'):'No problems found.';
  if(r.pockets.length)t+='\nCut-off at: '+r.pockets.map(function(p){return '('+p.at.x.toFixed(1)+', '+p.at.y.toFixed(1)+') m'}).join('; ');
  el('checkOut').textContent=t};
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
el('toDesigner').onclick=function(){try{localStorage.setItem('spacer.designer.import',JSON.stringify(exportMap()));location.href='designer.html'}catch(e){alert('Could not hand the map over: '+e.message)}};
el('copy').onclick=function(){
  var txt=JSON.stringify(exportMap());el('json').value=txt;
  var msg=el('copyMsg');
  function fallback(){el('json').closest('details').open=true;el('json').select();msg.textContent='Select and copy from the box.'}
  try{navigator.clipboard.writeText(txt).then(function(){msg.textContent='Copied. Save it as map.json.'},fallback)}catch(e){fallback()}
};

var DEFAULT_PICK="// frontiers: [{x, y, dist, penalty}] (cells). robot: {id, x, y}.\n// Return the index of the frontier this robot should drive to.\nfunction pick(frontiers, robot) {\n  let best = 0;\n  frontiers.forEach((f, i) => {\n    if (f.dist + f.penalty < frontiers[best].dist + frontiers[best].penalty) best = i;\n  });\n  return best;\n}\n";
el('custom').value=DEFAULT_PICK;
function syncStratUI(){el('customBox').hidden=el('strat').value!=='custom'}
el('strat').onchange=syncStratUI;syncStratUI();
el('applyPractice').onclick=function(){
  var msg=el('practiceOut');strat=el('strat').value;customFn=null;stratErr='';
  if(strat==='custom'){try{customFn=new Function(el('custom').value+'\n;return typeof pick==="function"?pick:null')();if(!customFn)throw new Error('Define a function called pick.')}catch(e){msg.textContent='Your code did not load: '+e.message;strat='nearest';el('strat').value='nearest';syncStratUI();return}}
  var k=el('level').value;if(k!==level)loadLevel(k);else el('reset').click();
  msg.textContent='Started: level '+k+', '+(strat==='custom'?'your code':strat+' frontier')+'. The run is scored when it finishes.';
};
setInterval(function(){if(stratErr)el('practiceOut').textContent='Your pick() failed, so the cars used the nearest frontier instead: '+stratErr},1000);
/* ---------- import a floor plan picture ---------- */
var planSrc=null,planRows=null,planNote='';
function planFromCanvas(src){
  var cw=W*10,ch=H*10,c=document.createElement('canvas');c.width=cw;c.height=ch;var g=c.getContext('2d',{willReadFrequently:true});
  g.fillStyle='#fff';g.fillRect(0,0,cw,ch);
  var sw=src.width||src.naturalWidth,sh=src.height||src.naturalHeight,k=Math.min(cw/sw,ch/sh),dw=sw*k,dh=sh*k;
  g.drawImage(src,(cw-dw)/2,(ch-dh)/2,dw,dh);
  var d=g.getImageData(0,0,cw,ch).data,inv=el('planInvert').checked,thr=+el('planSens').value/100,rows=[];
  for(var y=0;y<H;y++){var r='';for(var x=0;x<W;x++){var dark=0;
    for(var yy=0;yy<10;yy++)for(var xx=0;xx<10;xx++){var o=((y*10+yy)*cw+x*10+xx)*4,lum=(d[o]*0.3+d[o+1]*0.59+d[o+2]*0.11);if(inv?lum>85:lum<170)dark++}
    r+=dark/100>thr?'#':'.'}rows.push(r.split(''))}
  var i;for(i=0;i<W;i++){rows[0][i]='#';rows[H-1][i]='#'}for(i=0;i<H;i++){rows[i][0]='#';rows[i][W-1]='#'}
  var S1=[1,4],S2=[22,14];
  [S1,S2].forEach(function(q){for(var dy=-1;dy<=1;dy++)for(var dx=-1;dx<=1;dx++){var X=q[0]+dx,Y=q[1]+dy;if(X>0&&Y>0&&X<W-1&&Y<H-1)rows[Y][X]='.'}});
  function flood(){var seen=new Uint8Array(N),qq=[S1[1]*W+S1[0]];seen[qq[0]]=1;
    for(var h=0;h<qq.length;h++){var c0=qq[h],cx=c0%W,cy=(c0/W)|0;[[1,0],[-1,0],[0,1],[0,-1]].forEach(function(dv){var nx=cx+dv[0],ny=cy+dv[1];if(nx<0||ny<0||nx>=W||ny>=H)return;var j=ny*W+nx;if(seen[j]||rows[ny][nx]!=='.')return;seen[j]=1;qq.push(j)})}
    return seen}
  var seen=flood(),carved=0;
  if(!seen[S2[1]*W+S2[0]]){ /* carve the shortest straight-ish path from the cars' second start to the reachable area */
    var prev=new Int16Array(N).fill(-2),q2=[S2[1]*W+S2[0]];prev[q2[0]]=-1;var hit=-1;
    for(var h2=0;h2<q2.length&&hit<0;h2++){var c1=q2[h2],x1=c1%W,y1=(c1/W)|0;if(seen[c1]){hit=c1;break}
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(dv){var nx=x1+dv[0],ny=y1+dv[1];if(nx<1||ny<1||nx>=W-1||ny>=H-1)return;var j=ny*W+nx;if(prev[j]!==-2)return;prev[j]=c1;q2.push(j)})}
    for(var cur=hit;cur>=0;cur=prev[cur]){var cx2=cur%W,cy2=(cur/W)|0;if(rows[cy2][cx2]==='#'){rows[cy2][cx2]='.';carved++}}
    seen=flood()}
  var open=0,sealed=0;for(var y2=0;y2<H;y2++)for(var x2=0;x2<W;x2++){if(rows[y2][x2]==='.'){if(seen[y2*W+x2])open++;else{rows[y2][x2]='#';sealed++}}}
  return{rows:rows.map(function(r){return r.join('')}),open:open,sealed:sealed,carved:carved}
}
function planStops(rows){
  var free=[];for(var y=1;y<H-1;y++)for(var x=1;x<W-1;x++)if(rows[y][x]==='.'&&rows[y-1][x]==='.'&&rows[y+1][x]==='.'&&rows[y][x-1]==='.'&&rows[y][x+1]==='.')free.push([x,y]);
  if(free.length<6)free=[];for(var y3=1;y3<H-1;y3++)for(var x3=1;x3<W-1&&!free.length;x3++)if(rows[y3][x3]==='.')free.push([x3,y3]);
  var picks=[free.reduce(function(b,q){return Math.hypot(q[0]-1,q[1]-4)>Math.hypot(b[0]-1,b[1]-4)?q:b},free[0])];
  while(picks.length<5&&picks.length<free.length){var best=null,bd=-1;free.forEach(function(q){var m=1e9;picks.forEach(function(p0){m=Math.min(m,Math.hypot(q[0]-p0[0],q[1]-p0[1]))});if(m>bd){bd=m;best=q}});picks.push(best)}
  return picks}
function drawPlanPreview(rows){var c=el('planPrev'),g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);var k=c.width/W;
  for(var y=0;y<H;y++)for(var x=0;x<W;x++){g.fillStyle=rows[y][x]==='#'?'#2a3d5e':'#eef3f9';g.fillRect(x*k,y*k,k-0.5,k-0.5)}}
function renderPlan(){
  if(!planSrc){return}
  var r=planFromCanvas(planSrc),tot=(W-2)*(H-2);planRows=r.rows;drawPlanPreview(r.rows);
  var pct=Math.round(r.open/tot*100),msg=planNote+pct+'% of the plan is open floor.';
  if(r.carved)msg+=' A short gap was opened so both cars can start in the same space.';
  if(r.sealed)msg+=' '+r.sealed+' cells in closed-off rooms were filled in.'+(r.sealed>tot*0.2?' That is a lot: rooms with no door gap in the drawing cannot be entered. Add door gaps in the CAD file.':'');
  if(pct<15){msg+=' Very little open floor: try the contrast option or a lower sensitivity.';el('planUse').disabled=true}
  else if(pct>90){msg+=' Almost no walls were found: try a higher sensitivity.';el('planUse').disabled=false}
  else el('planUse').disabled=false;
  el('planOut').textContent=msg;autoModel()}
function sampleCanvas(){var c=document.createElement('canvas');c.width=960;c.height=640;var g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,960,640);g.strokeStyle='#000';g.lineWidth=14;g.lineJoin='miter';
  g.strokeRect(20,20,920,600);
  function ln(a,b,c2,d){g.beginPath();g.moveTo(a,b);g.lineTo(c2,d);g.stroke()}
  ln(300,20,300,250);ln(300,340,300,620);ln(300,300,620,300);ln(620,20,620,200);ln(620,290,620,620);ln(620,450,940,450);ln(20,330,200,330);
  return c}
el('planFile').onchange=function(){var f=this.files[0];if(!f)return;planNote='';planKind='image';var im=new Image();im.onload=function(){planSrc=im;renderPlan();URL.revokeObjectURL(im.src)};im.onerror=function(){el('planOut').textContent='That file could not be read as a picture.'};im.src=URL.createObjectURL(f)};
el('planSample').onclick=function(){planNote='';planKind='image';planSrc=sampleCanvas();renderPlan()};
el('planInvert').onchange=renderPlan;el('planSens').oninput=renderPlan;
el('planUse').onclick=function(){
  if(!planRows)return;
  var rooms=[['Entrance',1,4]],stps=planStops(planRows);
  if(stps.length)rooms.push(['Far point',stps[0][0],stps[0][1]]);
  LEVELS.D={name:'D Your floor plan',map:planRows,rooms:rooms,stops:stps};
  var sel=el('level');if(!sel.querySelector('option[value="D"]')){var o=document.createElement('option');o.value='D';o.textContent='D Your floor plan';sel.appendChild(o)}
  sel.value='D';el('applyPractice').click();
  el('planOut').textContent+=' Loaded as map D. The cars now explore it from scratch.'};

/* ---------- DXF import and export ---------- */
var propsDocForDress=null;if(window.fetch)fetch('assets/scenes/props.json').then(function(r){return r.ok?r.json():null}).then(function(d){propsDocForDress=d}).catch(function(){});
var planKind='image',lastDxf=null,m3={r:null,cam:null,scene:null,yaw:0.6,pitch:0.7,dist:10,tgt:null,obj:'',name:'model'};
function m3Draw(){if(!m3.r)return;
  var c=m3.cam,t=m3.tgt;c.position.set(t.x+m3.dist*Math.cos(m3.pitch)*Math.sin(m3.yaw),t.y+m3.dist*Math.sin(m3.pitch),t.z+m3.dist*Math.cos(m3.pitch)*Math.cos(m3.yaw));c.lookAt(t);m3.r.render(m3.scene,c)}
function m3Show(segs,thick,label,fname){
  var out=el('m3Out'),dress=el('m3Dress').checked,withProps=dress&&el('m3Props').checked&&!!propsDocForDress,
    res=dress?Dress.dressedScene(segs,{thickness:thick,props:withProps,propsDoc:propsDocForDress}):SceneJson.sceneFromSegments(segs,{thickness:thick});
  if(!res.doc){out.textContent='There are no wall lines to model.';return}
  var errs=SceneJson.validate(res.doc);if(errs.length){out.textContent='Could not build it: '+errs[0];return}
  var cvs=el('m3');cvs.hidden=false;
  if(!m3.r){m3.r=new THREE.WebGLRenderer({canvas:cvs,antialias:true});m3.cam=new THREE.PerspectiveCamera(40,cvs.width/cvs.height,0.1,500);
    var drag=null;cvs.addEventListener('pointerdown',function(e){drag={x:e.clientX,y:e.clientY};cvs.setPointerCapture(e.pointerId)});
    cvs.addEventListener('pointerup',function(){drag=null});
    cvs.addEventListener('pointermove',function(e){if(!drag)return;m3.yaw-=(e.clientX-drag.x)*0.01;m3.pitch=Math.max(0.1,Math.min(1.5,m3.pitch+(e.clientY-drag.y)*0.01));drag={x:e.clientX,y:e.clientY};m3Draw()});
    cvs.addEventListener('wheel',function(e){e.preventDefault();m3.dist=Math.max(1,Math.min(300,m3.dist*(e.deltaY>0?1.1:0.9)));m3Draw()},{passive:false})}
  if(m3.scene){m3.scene.traverse(function(o){if(o.geometry)o.geometry.dispose()})}
  m3.scene=new THREE.Scene();m3.r.setClearColor(0xf2f4f8,1);
  m3.scene.add(new THREE.HemisphereLight(0xffffff,0x8892a6,0.85));var sun=new THREE.DirectionalLight(0xffffff,0.7);sun.position.set(-4,10,6);m3.scene.add(sun);
  var mg=SceneJson.buildScene(THREE,res.doc);m3.scene.add(mg);
  if(dress&&window.Surfaces){Surfaces.apply(THREE,mg,{walls:el('m3Wall').value,floor:el('m3Floor').value});
    m3.r.shadowMap.enabled=false;if(el('m3Shadow').checked)Surfaces.lights(THREE,m3.scene,m3.r,mg,{x0:0,z0:0,x1:res.size[0],z1:res.size[1]})}
  m3.tgt=new THREE.Vector3(res.size[0]/2,0.8,res.size[1]/2);m3.yaw=0.5;m3.pitch=0.75;m3.dist=Math.max(res.size[0],res.size[1])*1.5+2;m3.obj=SceneJson.toObj(res.doc);m3.name=fname;
  el('m3Obj').disabled=false;m3Draw();
  var st=res.stats,extra=st?' Floor about '+Math.round(st.floorM2)+' m2'+(st.closed?'':' (the outline has a gap, so the floor is a plain slab)')+', '+st.doors+' door frame'+(st.doors===1?'':'s')+', '+st.lights+' lights'+(st.shelves||st.crates?', and '+st.shelves+' example shelves and '+st.crates+' example crates that are not from your drawing.':'.'):'';
  out.textContent=label+': '+res.count+' walls, '+res.size[0].toFixed(1)+' x '+res.size[1].toFixed(1)+' m'+(res.skipped?' ('+res.skipped+' lines too short or beyond the 20,000 limit were left out)':'')+'.'+extra+' Drag to turn, scroll to zoom.'}
function autoModel(){
  try{if(planKind==='dxf'&&lastDxf){m3Show(lastDxf.segments,0.12,'DXF',el('dxfFile').files[0]&&el('dxfFile').files[0].name.replace(/\.dxf$/i,'')||'drawing');return}
    if(planRows)m3Show(Dxf.gridToSegments(planRows,CS),CS,'Picture','floor-plan')}catch(e){el('m3Out').textContent='Could not build the 3D model: '+e.message}}
el('m3Dress').onchange=el('m3Props').onchange=el('m3Wall').onchange=el('m3Floor').onchange=el('m3Shadow').onchange=function(){if(el('m3').hidden===false)autoModel()};
el('m3Dxf').onclick=function(){if(lastDxf)m3Show(lastDxf.segments,0.12,'DXF',el('dxfFile').files[0]&&el('dxfFile').files[0].name.replace(/\.dxf$/i,'')||'drawing')};
el('m3Map').onclick=function(){var rows=[];for(var y=0;y<H;y++){var r='';for(var x=0;x<W;x++)r+=truth[y*W+x]===1?'#':'.';rows.push(r)}m3Show(Dxf.gridToSegments(rows,CS),CS,'Current map','spacer-map')};
el('m3Obj').onclick=function(){if(!m3.obj)return;var b=new Blob([m3.obj],{type:'text/plain'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=m3.name+'.obj';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)};
function dxfCanvas(r){
  var cw=960,ch=640,c=document.createElement('canvas');c.width=cw;c.height=ch;var g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,cw,ch);g.strokeStyle='#000';g.lineWidth=16;g.lineCap='butt';
  var b=r.bounds,w=Math.max(b.w,1e-6),h=Math.max(b.h,1e-6),k=Math.min(cw/w,ch/h),ox=(cw-w*k)/2,oy=(ch-h*k)/2;
  r.segments.forEach(function(s){g.beginPath();g.moveTo((s[0]-b.x0)*k+ox,ch-((s[1]-b.y0)*k+oy));g.lineTo((s[2]-b.x0)*k+ox,ch-((s[3]-b.y0)*k+oy));g.stroke()});
  return c}
el('dxfFile').onchange=function(){var f=this.files[0];if(!f)return;
  var rd=new FileReader();
  rd.onerror=function(){el('planOut').textContent='That file could not be read.'};
  rd.onload=function(){
    try{
      var r=Dxf.parseDxf(String(rd.result));lastDxf=r;planKind='dxf';el('m3Dxf').disabled=false;
      if(r.bounds.w<0.5&&r.bounds.h<0.5)throw new Error('The drawing is smaller than 0.5 m. Check the units.');
      el('planInvert').checked=false;
      planNote='DXF: '+r.segments.length+' wall lines, '+r.bounds.w.toFixed(1)+' x '+r.bounds.h.toFixed(1)+' m ('+r.units+(r.unitsAssumed?', assumed':'')+'). '
        +(r.wallLayers.length?'Used the wall layers only. ':'')+(r.skipped?r.skipped+' curves, doors or text were skipped. ':'')
        +'Scaled to fit the '+(W*CS)+' x '+(H*CS)+' m simulator map. ';
      planSrc=dxfCanvas(r);renderPlan();
    }catch(e){planSrc=null;planRows=null;planNote='';el('planUse').disabled=true;el('planOut').textContent='DXF not loaded. '+e.message}
  };
  rd.readAsText(f)};
function exportDxf(){var rows=[];for(var y=0;y<H;y++){var r='';for(var x=0;x<W;x++)r+=truth[y*W+x]===1?'#':'.';rows.push(r)}
  return Dxf.toDxf(Dxf.gridToSegments(rows,CS),'A-WALL')}
window.__exportDxf=exportDxf;
el('dxfDown').onclick=function(){var t=exportDxf(),b=new Blob([t],{type:'application/dxf'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='spacers-walls.dxf';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000);el('dxfMsg').textContent='Saved. Walls only: shelves, desks and crates are left out.'};

/* ---------- phone walk card: address and live status ---------- */
(function(){var u=el('phoneUrl'),o=el('phoneLive'),qc=el('phoneQr');if(!u||!o)return;
  function drawQr(text){if(!qc||typeof qrcode==='undefined')return;var q=qrcode(0,'M');q.addData(text);q.make();var n=q.getModuleCount(),g=qc.getContext('2d'),pad=4,k=Math.floor(qc.width/(n+pad*2));
    var off=Math.floor((qc.width-k*n)/2);g.fillStyle='#fff';g.fillRect(0,0,qc.width,qc.height);g.fillStyle='#000';
    for(var r=0;r<n;r++)for(var c=0;c<n;c++)if(q.isDark(r,c))g.fillRect(off+c*k,off+r*k,k,k)}
  window.__drawQr=drawQr;
  var local=/^(localhost|127\.|\[::1\])/.test(location.hostname);
  function show(url,note){u.textContent=url+(note||'');drawQr(url)}
  var base=location.origin;
  if(!local)show(base+'/phone.html',location.protocol==='https:'?'':'  (needs https: run npm run start:https)');
  else fetch('/api/addresses').then(function(r){return r.json()}).then(function(a){
    if(a.ips&&a.ips.length)show(a.protocol+'://'+a.ips[0]+':'+a.port+'/phone.html',(a.protocol==='https'?'':'  (needs https: run npm run start:https)')+(a.ips.length>1?'  (other addresses: '+a.ips.slice(1).join(', ')+')':''));
    else u.textContent='No network address found. Connect the laptop to Wi-Fi.'}).catch(function(){u.textContent=base+'/phone.html'});
  function poll(){fetch('/api/phone/path').then(function(r){return r.json()}).then(function(p){
    o.textContent=p.connected?'Phone connected ('+(p.mode==='simulated'?'simulated walk':'phone sensors')+'): '+p.steps+' steps, '+p.distance_m.toFixed(1)+' m.':(p.points?'Phone idle. Last walk: '+p.steps+' steps, '+p.distance_m.toFixed(1)+' m.':'No phone connected yet.')}).catch(function(){})}
  poll();setInterval(poll,2500)})();
/* ---------- guided path per visitor type (start.html links here as lab.html#for=NAME) ---------- */
function spot(id){var e=el(id);if(!e)return;var c=e.closest('.card')||e;if(c.classList.contains('fold')){c.classList.add('open');var hh=c.querySelector('h2');if(hh)hh.setAttribute('aria-expanded','true')}if(c.dataset&&c.dataset.adv){var ab=el('advOn');if(ab&&!ab.checked){ab.checked=true;ab.dispatchEvent(new Event('change'))}}c.hidden=false;c.scrollIntoView({behavior:'smooth',block:'center'});c.classList.add('spot');setTimeout(function(){c.classList.remove('spot')},2200)}
function showStage(){var st=document.querySelector('.stagecard');if(st)st.scrollIntoView({behavior:'smooth',block:'start'})}
var GUIDES={
 architect:{t:'For architects and designers',i:'Start from a drawing, then walk through it.',steps:[
  ['Load your plan','Upload a floor plan picture or a DXF drawing, or try the sample.',function(){spot('planSample')}],
  ['Let the cars map it','Press Use as map D. The cars explore the plan from scratch.',function(){spot('planUse')}],
  ['Walk through it','Switch to the tour and look around at eye level.',function(){showStage();setView('tour')}],
  ['Move a wall','Set the click mode to change the layout, pick wall, then click the map to add or remove a wall.',function(){el('clickMode').value='edit';el('clickMode').dispatchEvent(new Event('change'));spot('clickMode')}]],
  no:'Plans are turned into a 50 cm grid, so this is a layout sketch, not a drawing-grade model.'},
 business:{t:'For business and warehouse owners',i:'See how a map turns into routes and savings.',steps:[
  ['Watch a floor get mapped','Two cars and a drone map the warehouse. Switch views to see it.',function(){showStage();setView('3d')}],
  ['Plan deliveries','Press Plan routes to compare one robot against two.',function(){spot('plan')}],
  ['Test a layout change','Click mode edit lets you move a shelf and see routes re-plan.',function(){el('clickMode').value='edit';spot('clickMode')}],
  ['Check the savings','Enter your own floor area, sites and wages. The defaults are placeholders.',function(){spot('vYear')}]],
  no:'Savings use placeholder inputs until you enter your own numbers.'},
 student:{t:'For students and teachers',i:'Learn how robots explore, on maps from easy to hard.',steps:[
  ['Start on the easy map','Map A is an empty room. Press Start run.',function(){el('level').value='A';spot('level')}],
  ['Change how the cars choose','Try farthest or random and compare the time.',function(){spot('strat')}],
  ['Read the score','The scoreboard compares the map with the true plan.',function(){spot('sF1')}],
  ['Move to a harder map','Map C is the warehouse. Compare the run log.',function(){spot('runLog')}]],
  no:'It teaches mapping and navigation. It does not teach robot hardware or vision.'},
 developer:{t:'For developers and data engineers',i:'See the data format and plug your own source in.',steps:[
  ['Read the message','Every car and drone sends this standard telemetry message.',function(){spot('tele')}],
  ['Change the noise','Raise the noise and watch the accuracy score and run log change.',function(){spot('noise')}],
  ['Export the map','Copy the map as JSON, with heights, stops, routes and objects.',function(){spot('copy')}],
  ['Send your own data','POST drone readings to /api/drone/telemetry on the Node server. See the README.',function(){spot('copy')}]],
  no:'The drone and server endpoints work. The toy-drone video adapter is experimental.'},
 robotics:{t:'For robotics teams',i:'Test your exploration logic before touching a real robot.',steps:[
  ['Pick a map','Start with A, then B, then C.',function(){spot('level')}],
  ['Write your own pick()','Choose My own code and decide which frontier each car goes to.',function(){var s=el('strat');s.value='custom';s.dispatchEvent(new Event('change'));spot('strat')}],
  ['Run it and read the score','Wall match, false walls and time are logged for each run.',function(){spot('applyPractice')}],
  ['Compare runs','Copy the run log as CSV and compare strategies.',function(){spot('runLog')}]],
  no:'It tests navigation logic only. It does not simulate wheels, motors or vision.'},
 personal:{t:'Just exploring',i:'Watch it work, then take a walk inside.',steps:[
  ['Watch the map build','The cars and drone are simulated. Nothing here is a real measurement.',function(){showStage();setView('3d')}],
  ['Take the tour','Move with the arrow keys or the on-screen pad.',function(){showStage();setView('tour')}],
  ['Find a room','Type a room name and let it walk you there.',function(){spot('roomIn')}],
  ['Walk with your phone','Open the phone page on your phone, tap Start walking and watch your path appear here and on the dashboard.',function(){spot('phoneUrl')}],
  ['Put on a headset','Open the VR panel and walk inside the building on a Meta Quest 2.',function(){spot('vrBtn')}]],
  no:'Everything is simulated until real robots are connected. Phone walk tracks your path only, it does not see walls. Phone walk and VR have only had short tests on a real phone and a Meta Quest 2, so treat their accuracy as unproven.'}
};
(function(){
  var m=/for=([a-z]+)/.exec(location.hash),G=m&&GUIDES[m[1]];if(!G)return;
  el('guide').hidden=false;el('guideTitle').textContent=G.t;el('guideIntro').textContent=G.i;el('guideNot').textContent='Not yet: '+G.no;
  var ol=el('guideSteps');G.steps.forEach(function(st){var li=document.createElement('li'),d=document.createElement('div');
    d.innerHTML='<b></b><span></span>';d.firstChild.textContent=st[0];d.lastChild.textContent=st[1];
    var b=document.createElement('button');b.className='b';b.type='button';b.textContent='Show me';b.onclick=st[2];li.appendChild(d);li.appendChild(b);ol.appendChild(li)});
  el('guideHide').onclick=function(){el('guide').hidden=true};
  var SHOW={architect:['Guide','Simulation','Mission','Import a floor plan','Find a room','Export'],
    business:['Guide','Simulation','Mission','Delivery routes','Savings estimate','Scoreboard','Find a room','Export'],
    student:['Guide','Simulation','Mission','Practice','Scoreboard'],
    developer:['Guide','Simulation','Mission','Sensors','Scoreboard','Telemetry','Export'],
    robotics:['Guide','Simulation','Mission','Practice','Sensors','Robots','Scoreboard'],
    personal:['Guide','Simulation','Mission','Find a room','Phone walk','VR']}[m[1]];
  var secs=[].slice.call(document.querySelectorAll('.lab-side > section.card')),all=false;
  function keyOf(sec){var h=sec.querySelector('h2');return h?h.textContent.trim():''}
  function applyShow(){secs.forEach(function(sec){var k=keyOf(sec),keep=all||sec.id==='guide'||SHOW.some(function(n){return k.toLowerCase().indexOf(n.toLowerCase())===0});sec.hidden=!keep});
    el('guideAll').textContent=all?'Show only my panels':'Show all panels'}
  el('guideAll').onclick=function(){all=!all;applyShow()};applyShow();
  /* progressive disclosure: guide and mission open, everything else one click away */
  var OPEN=['Guide','Mission'].concat({architect:['Import a floor plan'],business:['Delivery routes'],student:['Practice'],developer:['Telemetry'],robotics:['Practice'],personal:['Phone walk']}[m[1]]||[]);
  secs.forEach(function(sec){var h=sec.querySelector('h2');if(!h||sec.id==='guide')return;
    sec.classList.add('fold');h.tabIndex=0;h.setAttribute('role','button');
    var k=keyOf(sec);if(OPEN.indexOf(k)>-1)sec.classList.add('open');h.setAttribute('aria-expanded',sec.classList.contains('open'));
    function tg(){var o=sec.classList.toggle('open');h.setAttribute('aria-expanded',o)}
    h.onclick=tg;h.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();tg()}}});
  var DV={personal:'3d',architect:'3d',business:'3d',student:'flat',robotics:'flat',developer:'3d'}[m[1]];window.GUIDE_VIEW=DV;
})();

/* First visit: one sample is already loaded, so offer one click to walk it, one to move something, one to ask, and a way to say what they need. */
(function(){var w=el('welcome');if(!w)return;var KEY='spacer.lab.welcome';
  function seen(){try{return localStorage.getItem(KEY)==='hide'}catch(e){return false}}
  w.hidden=seen()||/for=/.test(location.hash);
  el('wHide').onclick=function(){w.hidden=true;try{localStorage.setItem(KEY,'hide')}catch(e){}};
  el('wTour').onclick=function(){var b=document.querySelector('.views button[data-v="tour"]');if(b)b.click();cv.scrollIntoView({block:'center'})};
  el('wMove').onclick=function(){var m=el('clickMode');m.value='edit';m.dispatchEvent(new Event('change'));var d=m.closest('details');if(d)d.open=true;m.scrollIntoView({block:'center'});el('hint').textContent='Click a free spot on the map to put a shelf there, or click a shelf to take it off. Ctrl+Z undoes.'};
  el('wAsk').onclick=function(){var i=el('cmdIn');i.scrollIntoView({block:'center'});i.focus();i.value='add a shelf at 5,3'}})();
/* Simple or advanced: with no "for me" guide chosen, show only the basics, and let the rest be one tick away. */
(function(){
  if(/for=([a-z]+)/.test(location.hash)&&window.GUIDE_VIEW){var r0=el('advRow');if(r0)r0.hidden=true;return}
  var BASIC=['Start here','Ask Spacer','Simulation','Mission','Import a floor plan','Find a room','Export'],secs=[].slice.call(document.querySelectorAll('.lab-side > section.card')),box=el('advOn');
  function keyOf(sec){var h=sec.querySelector('h2');return h?h.textContent.trim():''}
  secs.forEach(function(sec){var h=sec.querySelector('h2');if(!h||sec.id==='guide')return;var k=keyOf(sec);
    if(BASIC.indexOf(k)<0){sec.dataset.adv='1';sec.classList.add('fold');h.tabIndex=0;h.setAttribute('role','button');h.setAttribute('aria-expanded','false');
      var tg=function(){var o=sec.classList.toggle('open');h.setAttribute('aria-expanded',o)};h.onclick=tg;h.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();tg()}}}});
  function apply(){var on=box.checked;secs.forEach(function(sec){if(sec.dataset.adv)sec.hidden=!on});try{localStorage.setItem('spacer.lab.adv',on?'1':'0')}catch(e){}}
  try{box.checked=localStorage.getItem('spacer.lab.adv')==='1'}catch(e){}
  box.onchange=apply;apply();
  var oldSpot=window.__spotAdv;
})();
el('copyLog').onclick=function(){
  var txt=logCSV(),b=el('copyLog');
  function fallback(){el('json').value=txt;el('json').closest('details').open=true;el('json').select();b.textContent='Copy from the export box'}
  try{navigator.clipboard.writeText(txt).then(function(){b.textContent='Copied'},fallback)}catch(e){fallback()}
};
var vrBtn=el('vrBtn');
if(navigator.xr&&navigator.xr.isSessionSupported){navigator.xr.isSessionSupported('immersive-vr').then(function(ok){vrBtn.hidden=!ok;if(!ok)el('vrNote').hidden=false}).catch(function(){el('vrNote').hidden=false})}else el('vrNote').hidden=false;
function vrSay(t){var n=el('vrNote');n.hidden=false;n.textContent=t}
vrBtn.onclick=function(){audioInit();if(AC&&AC.state==='suspended')AC.resume();
  if(xr){xr.end();return}
  vrSay('Asking the headset to start VR...');
  setView('tour');renderer.xr.enabled=true;
  navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']}).then(function(sess){
    xr=sess;renderer.xr.setReferenceSpaceType('local-floor');var t0=Date.now();Promise.resolve(renderer.xr.setSession(sess)).then(function(){vrSay('VR started. With one controller: stick forward/back walks, stick sideways turns. With two: left stick walks, right turns. Hold the trigger or pinch to walk where you look. A or X jumps to the next zone, B or Y to the previous. Squeeze the side grip to start the cars and drone. Press the stick in to mute (the A/X button hops zones). Inputs found: '+(sess.inputSources?sess.inputSources.length:0))}).catch(function(e){vrSay('VR started but drawing failed: '+e.message)});vrBtn.textContent='Exit VR';
    sess.addEventListener('selectstart',function(){xrHold=true});sess.addEventListener('selectend',function(){xrHold=false});
    sess.addEventListener('inputsourceschange',function(){var n=[];for(var q=0;q<sess.inputSources.length;q++){var is=sess.inputSources[q];n.push((is.hand?'hand':'controller')+' '+is.handedness+(is.gamepad?' (stick '+is.gamepad.axes.length+' axes)':''))}vrSay('VR started. Inputs: '+(n.join(', ')||'none')+'. With one controller: stick forward/back walks, stick sideways turns. With two: left stick walks, right turns. Hold the trigger or pinch to walk where you look. A or X jumps to the next zone, B or Y to the previous. Squeeze the side grip to start the cars and drone. Press the stick in to mute (the A/X button hops zones).')});
    sess.addEventListener('end',function(){xrHold=false;vrSay('VR ended after '+Math.round((Date.now()-t0)/1000)+' s.');xr=null;renderer.xr.enabled=false;rig.position.set(0,0,0);rig.rotation.set(0,0,0);vrBtn.textContent='Enter VR';resize()})
  }).catch(function(e){renderer.xr.enabled=false;vrSay('Could not start VR: '+e.message)})};
function prerun(){for(var i=0;i<260;i++)simStep(0.05)}
reset();readTheme();drawStops();prerun();resize();setView(window.GUIDE_VIEW||'3d');

/* ---------- taken from Hearth: wiring layer and x-ray, doors that open, counts and cost, typed commands, plain words ---------- */
var extras={wire:false,data:false,xray:false},svcDoc=null,svcGroup=null,catDoc=null,doorProto=null,doorObjs=[],doorSig='',xrayDone=null;
function getJSON(u){return fetch(u).then(function(r){if(!r.ok)throw 0;return r.json()})}
function svcSync(){if(!svcGroup)return;svcGroup.visible=level==='C'&&(extras.wire||extras.data);svcGroup.children.forEach(function(m){m.visible=m.name==='electrical'?extras.wire:extras.data});S.dirty=true}
if(window.Services&&window.fetch)getJSON('assets/scenes/services.json').then(function(d){if(Services.validate(d).length)throw 0;svcDoc=d;svcGroup=Services.build(THREE,d);svcGroup.visible=false;scene.add(svcGroup);svcSync()}).catch(function(){el('wireOut').textContent='The wiring file could not be loaded.'});
if(window.Counts&&window.fetch)getJSON('assets/catalogue.json').then(function(d){catDoc=d}).catch(function(){el('countOut').textContent='The price list (assets/catalogue.json) could not be loaded, so nothing can be priced.'});
if(window.SceneJson&&window.fetch)getJSON('assets/scenes/doors.json').then(function(d){doorProto=SceneJson.buildPrefabs(THREE,d).door;doorSig=''}).catch(function(){});
function setXray(on){extras.xray=on;el('xrayOn').checked=on;xrayDone=null;S.dirty=true}
function applyXray(){
  var on=extras.xray,mats=[walls.material];if(WH.walls)WH.walls.traverse(function(o){if(o.isMesh)mats.push(o.material)});
  mats.forEach(function(m){m.transparent=on;m.opacity=on?0.22:1;m.depthWrite=!on;m.needsUpdate=true});xrayDone=on+':'+(WH.walls?1:0)}
function wallSig(){var h=level;for(var i=0;i<N;i++)if(truth[i]===1)h+=i+',';return h}
function buildDoors(){
  doorObjs.forEach(function(d){scene.remove(d.g)});doorObjs=[];
  if(!doorProto||!window.Counts)return;
  Counts.doorways({W:W,H:H,cells:truth}).forEach(function(d){
    var g=new THREE.Group(),cx=(d.cx+0.5)*CS,cz=(d.cy+0.5)*CS;g.add(doorProto.clone());
    if(d.axis==='x'){g.position.set(cx-CS/2+0.02,0,cz);g.userData.base=0}else{g.position.set(cx,0,cz-CS/2+0.02);g.userData.base=-Math.PI/2}
    g.rotation.y=g.userData.base;g.userData.open=0;scene.add(g);doorObjs.push({g:g,cx:cx,cz:cz})})}
function extrasFrame(dt){
  var key=extras.xray+':'+(WH.walls?1:0);if(xrayDone!==key)applyXray();
  if(extras.xray){ceil.visible=false;if(WH.upper)WH.upper.visible=false}
  if(svcGroup&&svcGroup.visible!==(level==='C'&&(extras.wire||extras.data)))svcSync();
  var sg=doorProto?wallSig():'';if(sg!==doorSig){doorSig=sg;buildDoors()}
  var who=[];rMesh.forEach(function(m){if(m.visible)who.push([m.position.x,m.position.z])});if(view==='tour')who.push([me.x,me.z]);
  doorObjs.forEach(function(d){
    var near=who.some(function(p){return Math.hypot(p[0]-d.cx,p[1]-d.cz)<0.85});
    d.g.userData.open+=((near?1:0)-d.g.userData.open)*Math.min(1,dt*6);
    d.g.rotation.y=d.g.userData.base+d.g.userData.open*1.75;d.g.visible=view!=='flat'})}
el('wireOn').onchange=function(){extras.wire=this.checked;svcSync()};
el('dataOn').onchange=function(){extras.data=this.checked;svcSync()};
el('xrayOn').onchange=function(){setXray(this.checked)};
el('checkWiring').onclick=function(){
  var out=el('wireOut');
  if(level!=='C'){out.textContent='The example wiring is drawn for map C only.';return}
  if(!svcDoc){out.textContent='The wiring file is not loaded yet.';return}
  var r=Services.check(svcDoc,{W:W,H:H,cells:truth}),t=Services.tally(svcDoc),lines=[];
  lines.push(r.problems.length?r.problems.length+' problem'+(r.problems.length>1?'s':'')+':':'No problems found.');
  r.problems.forEach(function(p){lines.push(' - '+p)});
  Object.keys(r.loads).forEach(function(k){var l=r.loads[k];lines.push(k+' '+svcDoc.circuits[k].label+': '+l.watts+' W of '+l.limit+' W ('+l.pct+'%)')});
  lines.push('Cable: '+t.metres.electrical.toFixed(0)+' m electrical, '+t.metres.data.toFixed(0)+' m network.');
  out.textContent=lines.join('\n')};
function countsNow(){var c=Counts.count({W:W,H:H,cell:CS,cells:truth});return{c:c,p:Counts.priced(c,svcDoc&&level==='C'?Services.tally(svcDoc):null,catDoc,el('cCont').value===''?null:nv('cCont'))}}
el('countBtn').onclick=function(){
  if(!catDoc){el('countOut').textContent='The price list is not loaded.';return}
  var n=countsNow(),c=n.c;
  el('countOut').textContent='Floor '+c.floor_m2.toFixed(1)+' m², wall '+c.wall_m.toFixed(1)+' m, aisles '+c.aisle_m.toFixed(1)+' m, doorways '+c.door+'\n'+Counts.text(n.p)+(level==='C'?'':'\n(The wiring is not counted: the example wiring is for map C only.)')};
el('countCsv').onclick=function(){if(!catDoc)return;var t=Counts.csv(countsNow().p);navigator.clipboard&&navigator.clipboard.writeText(t).then(function(){el('countOut').textContent='Copied as CSV.'},function(){el('countOut').textContent=t})};
el('areaUse').onclick=function(){var a=Math.round(Counts.count({W:W,H:H,cell:CS,cells:truth}).floor_m2);el('cArea').value=a;el('countOut').textContent='The savings estimate now uses '+a+' m², this map\'s floor area.'};
function runCommand(cmd){
  if(/Shelf$/.test(cmd.type)){
    var r=Commands.apply({W:W,H:H,cells:truth},cmd,cellBusy);
    if(!r.ok)return r.error;
    r.changes.forEach(function(ch){editLog.push({cx:ch.cx,cy:ch.cy,from:ch.from,to:ch.to});applyEdit(ch.cx,ch.cy,ch.to)});redoLog=[];updUndo();
    el('routeOut').textContent='Layout changed. The cars are re-scanning the change, then routes re-plan.';
    return(cmd.type==='addShelf'?'Added a shelf.':cmd.type==='removeShelf'?'Removed the shelf.':'Moved the shelf (two undo steps).')}
  if(cmd.type==='showLayer'){var id=cmd.layer==='data'?'dataOn':'wireOn';el(id).checked=cmd.on;extras[cmd.layer==='data'?'data':'wire']=cmd.on;svcSync();return(cmd.on?'Showing':'Hiding')+' the '+(cmd.layer==='data'?'network cables':'wiring')+(level==='C'?'.':'. The example wiring is only drawn on map C.')}
  if(cmd.type==='xray'){setXray(cmd.on);return'X-ray '+(cmd.on?'on.':'off.')}
  if(cmd.type==='goTo'||cmd.type==='routeTo'){el('roomIn').value=cmd.room;goRoom(cmd.type==='goTo');return el('roomOut').textContent}
  return'Not a command I know.'}
var aiOn=false,aiWhy='';
if(window.fetch)getJSON('api/command/status').then(function(d){aiOn=!!d.ai;aiWhy=d.why||'';
  if(aiOn)el('cmdNote').textContent='Understands a short list of phrases, such as the ones below. Anything else goes to a model running on this computer (no online service, no key), which can only ask for these same commands.'}).catch(function(){});
function aiContext(){var sh=[];for(var i=0;i<N;i++)if(truth[i]===3)sh.push([i%W,(i/W)|0]);
  return{W:W,H:H,cell:CS,rooms:ROOMS.map(function(r){return{name:r[0],cx:r[1],cy:r[2]}}),shelves:sh}}

/* Connect an AI with the person's own key. The key lives in this tab (sessionStorage) unless they tick "remember"; it is only ever sent to the provider's address. */
var AIK='spacer.ai.key',AIS='spacer.ai.cfg';
function aiStore(){return el('aiKeep').checked?localStorage:sessionStorage}
function aiSettings(){return{provider:el('aiProv').value,model:el('aiModel').value.trim(),base:el('aiBase').value.trim(),key:el('aiKey').value.trim()}}
function aiSave(){try{var c={provider:el('aiProv').value,model:el('aiModel').value,base:el('aiBase').value,keep:el('aiKeep').checked};localStorage.setItem(AIS,JSON.stringify(c));
  sessionStorage.removeItem(AIK);localStorage.removeItem(AIK);if(el('aiKey').value)aiStore().setItem(AIK,el('aiKey').value)}catch(e){}}
function aiShow(){var p=el('aiProv').value;el('aiFields').hidden=!p;if(p&&window.AskAI&&!el('aiBase').value)el('aiBase').value=AskAI.DEFAULTS[p];
  el('aiBase').placeholder=p&&window.AskAI?AskAI.DEFAULTS[p]:'';
  var ok=p&&el('aiModel').value.trim()&&(el('aiKey').value.trim()||/^http:/.test(el('aiBase').value));el('aiState').textContent=!p?'':ok?'Ready. Sentences the phrase list does not know go to your AI.':'Add the model name and your key to turn it on.'}
(function(){try{var c=JSON.parse(localStorage.getItem(AIS)||'null');if(c){el('aiProv').value=c.provider||'';el('aiModel').value=c.model||'';el('aiBase').value=c.base||'';el('aiKeep').checked=!!c.keep}
  el('aiKey').value=sessionStorage.getItem(AIK)||(c&&c.keep?localStorage.getItem(AIK):'')||''}catch(e){}aiShow()})();
el('aiProv').onchange=function(){var p=el('aiProv').value;el('aiBase').value=p&&window.AskAI?AskAI.DEFAULTS[p]:'';aiShow();aiSave()};
['aiModel','aiBase','aiKey'].forEach(function(id){el(id).addEventListener('input',function(){aiShow();aiSave()})});
el('aiKeep').onchange=aiSave;
el('aiForget').onclick=function(){el('aiKey').value='';try{sessionStorage.removeItem(AIK);localStorage.removeItem(AIK)}catch(e){}el('aiKeep').checked=false;aiSave();aiShow();el('aiState').textContent='Key forgotten.'};
function doCommandText(){
  var t=el('cmdIn').value,r=Commands.parse(t,{rooms:ROOMS.map(function(x){return x[0]}),cell:CS}),out=el('cmdOut');
  if(!r.error){out.textContent=r.commands.map(runCommand).join('\n');el('cmdIn').value='';return}
  if((!aiOn&&!aiSettings().provider)||!t.trim()){out.textContent=r.error+'\nTry: '+r.examples.slice(0,4).join(' · ')+(aiWhy&&t.trim()?'\n(Free-form sentences are off: '+aiWhy+')':'');return}
  var ai=aiSettings();
  if(ai.provider&&window.AskAI){out.textContent='Asking your AI...';
    AskAI.ask({provider:ai.provider,model:ai.model,baseUrl:ai.base,key:ai.key,text:t,ctx:aiContext()}).then(function(d){
      if(d.commands&&d.commands.length){out.textContent=(d.say?d.say+'\n':'')+d.commands.map(runCommand).join('\n');el('cmdIn').value=''}
      else out.textContent=d.error||'The AI had nothing to suggest.'});return}
  out.textContent='Asking the model on this computer...';
  fetch('api/command',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:t,context:aiContext()})})
    .then(function(x){return x.json()}).then(function(d){
      if(d.commands&&d.commands.length){out.textContent=(d.say?d.say+'\n':'')+d.commands.map(runCommand).join('\n');el('cmdIn').value=''}
      else out.textContent=d.error||'The model had nothing to suggest.'})
    .catch(function(){out.textContent='Could not reach the server for the model. The phrase list still works.'})}
el('cmdRun').onclick=doCommandText;el('cmdIn').addEventListener('keydown',function(e){if(e.key==='Enter')doCommandText()});
el('plainOn').onchange=function(){Words.apply(this.checked)};Words.apply(true);
if(window.__spacersTest)window.__spacers={S:function(){return S},simStep:simStep,exportMap:exportMap,setView:setView,refresh:refresh,me:me,
  scene3d:function(){return{warehouse:whOn(),parts:whCount,cars:carParts.filter(Boolean).length,drone:!!droneParts,failed:modelFails.slice(),
    dressed:!!(dressG&&dressG.visible),triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,ghost:ghost.map(function(g){return g&&{x:g.x,y:g.y,open:!truth[Math.floor(g.y)*W+Math.floor(g.x)]}})}}};
if(window.__spacers){window.__spacers.m3=function(){return{ready:!!m3.r,obj:m3.obj,out:el('m3Out').textContent}};window.__spacers.edit={cell:editCell,val:function(x,y){return truth[y*W+x]},h:function(x,y){return trueH[y*W+x]},undo:stepEdit,count:function(){return editLog.length},level:function(){return level}};window.__spacers.doors=function(){return doorObjs.map(function(d){return{x:+d.cx.toFixed(2),z:+d.cz.toFixed(2),open:+d.g.userData.open.toFixed(2),visible:d.g.visible}})};
  window.__spacers.xray=function(){var b=[];if(WH.walls)WH.walls.traverse(function(o){if(o.isMesh)b.push(o.material.opacity)});return{walls:walls.material.opacity,baked:b,ceil:ceil.visible}};
  window.__spacers.wiring=function(){return svcGroup?{visible:svcGroup.visible,layers:svcGroup.children.map(function(m){return m.name+':'+m.visible})}:null}}
var last=performance.now(),acc=0,uiT=0,refT=0;
function frame(now){
  var dt=Math.min(0.1,(now-last)/1000);last=now;
  if(S.running&&!S.done){acc+=dt*speed;while(acc>=0.05){simStep(0.05);acc-=0.05}}
  refT+=dt;if(S.dirty&&refT>0.15){refT=0;refresh()}
  stepPatrol(dt);updWalls(dt);extrasFrame(dt);sync(dt);placeCamera(dt);vrAudio(dt);
  uiT+=dt;if(uiT>0.25){uiT=0;ui();el('tele').textContent=teleText()}
  renderer.render(scene,camera);}
window.LabAI={context:aiContext,run:runCommand};
refresh();ui();el('tele').textContent=teleText();renderer.setAnimationLoop(frame);
})();

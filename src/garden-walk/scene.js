// Horse garden prototype: a side-on cut-paper diorama in three.js.
// Draft. Example plantings only; not wired to member data yet.
import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export function startGardenWalk(root) {
const $ = (id) => root.querySelector('#' + id);
const offs = [];
const on = (type, fn, opts) => { window.addEventListener(type, fn, opts); offs.push(() => window.removeEventListener(type, fn, opts)); };
let raf = 0;

const C={paper:0xF3EDE2,sand:0xEADFCB,ink:0x1B1F3A,ultra:0x2340B0,terra:0xC8553D,ochre:0xE0A43A,olive:0x6B7A3A,card:0xFBF7EF};
const D={
 sun:'M96.2 50.0 Q96.2 50.0 94.4 59.9 Q92.6 69.8 85.4 78.4 Q78.1 87.0 69.7 92.9 Q61.3 98.8 50.1 96.9 Q38.9 95.0 29.4 90.7 Q19.9 86.4 14.3 78.0 Q8.7 69.7 6.3 59.8 Q3.9 50.0 4.3 39.1 Q4.8 28.3 11.8 21.2 Q18.8 14.1 29.2 8.2 Q39.6 2.4 50.3 1.6 Q61.0 0.9 71.3 7.8 Q81.5 14.6 87.7 21.7 Q93.9 28.7 95.1 39.3 Z',
 frond:'M50 200 C48 170 30 160 22 140 C34 142 40 136 44 128 C28 120 18 104 16 86 C30 92 40 88 46 80 C34 68 30 52 34 36 C42 46 48 46 52 40 C50 26 54 12 60 0 C64 14 66 28 62 42 C70 44 76 40 82 30 C86 48 80 62 68 72 C76 80 86 82 96 78 C92 96 80 108 64 114 C70 122 80 126 92 128 C84 146 70 154 56 156 C56 170 54 186 54 200 Z',
 leaf:'M40 160 C30 120 6 96 10 56 C14 26 30 8 44 0 C50 24 66 40 70 72 C74 108 58 136 40 160 Z',
 horse:'M12.5 49 C12 35 23 19 35.8 17.9 C37.1 15.4 39.1 13.4 40.9 12.4 C41.2 14.9 40.8 17 40 18.9 L43.1 22.4 Q43.7 23.1 43.9 24.3 Q44.1 25.5 45.1 26.8 L50.5 34.4 C52.7 37.5 50.5 41.1 47.8 40.5 Q46.4 40.2 45.6 38.8 Q45.2 38.1 44.4 37.6 C42.2 36.2 40.7 35.4 39 35.1 Q36.4 34.7 34.5 32.2 C29.8 36.5 28.3 42.3 31.1 47.7 L12.5 49 Z',
 spark:'M50 0 L57 34 L86 14 L66 43 L100 50 L66 57 L86 86 L57 66 L50 100 L43 66 L14 86 L34 57 L0 50 L34 43 L14 14 L43 34 Z'
};
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
const loader=new SVGLoader();
// Each shape gets three hand-cut variants: same outline, points nudged. Cycling them is the "boil".
const geo={};
for(const [k,d] of Object.entries(D)){
  const shape=SVGLoader.createShapes(loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0])[0];
  const pts=shape.getPoints(k==='spark'?1:6);
  const box=new THREE.Box2().setFromPoints(pts);const w=box.max.x-box.min.x,h=box.max.y-box.min.y,s=1/Math.max(w,h);
  geo[k]=[0,1,2].map(v=>{
    const p=pts.map((q,i)=>new THREE.Vector2(((q.x-box.min.x-w/2)+(v?Math.sin(i*1.7+v*3)*w*.012:0))*s,((box.max.y-q.y)+(v?Math.cos(i*2.3+v*5)*h*.012:0))*s));
    return new THREE.ShapeGeometry(new THREE.Shape(p));
  });
}
const renderer=new THREE.WebGLRenderer({canvas:$('stage'),antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene=new THREE.Scene();scene.background=new THREE.Color(C.paper);
const camera=new THREE.PerspectiveCamera(55,1,.1,400);
const mats={};const mat=(c,o=1)=>mats[c+'/'+o]??=new THREE.MeshBasicMaterial({color:c,transparent:o<1,opacity:o,side:THREE.DoubleSide,depthWrite:o===1});
const boilers=[];
// A cut piece: flat colour plus a hard offset ink shadow just behind it. No light, no gradient.
function cut(kind,color,{x=0,y=0,z=0,size=1,turn=0,sx=1,shadow=true,parent=scene}={}){
  const g=new THREE.Group();g.position.set(x,y,z);g.rotation.z=turn;g.scale.set(size*sx,size,1);
  const m=new THREE.Mesh(geo[kind][0],mat(color));g.add(m);
  if(shadow){const s=new THREE.Mesh(geo[kind][0],mat(C.ink,.16));s.position.set(.035,-.035,-.01);g.add(s);g.userData.sh=s}
  g.userData={...g.userData,kind,m,phase:Math.floor(rnd()*3),base:turn};parent.add(g);boilers.push(g);return g;
}
// Ground: flat sand and a paper path running left to right.
const floor=new THREE.Mesh(new THREE.PlaneGeometry(400,200),mat(C.sand));floor.rotation.x=-Math.PI/2;floor.position.set(40,0,-60);scene.add(floor);
const path=new THREE.Mesh(new THREE.PlaneGeometry(140,1.8),mat(C.paper));path.rotation.x=-Math.PI/2;path.position.set(40,.002,.2);scene.add(path);
// Sky pieces ride with the camera at a slower rate, so they read as very far away.
const sky=new THREE.Group();scene.add(sky);
cut('sun',C.ochre,{x:6,y:16,z:-120,size:18,shadow:false,parent:sky});
for(let i=-4;i<=6;i++)cut('sun',C.ultra,{x:i*26,y:-12,z:-110,size:28,sx:1.4,turn:rnd()*.3-.15,shadow:false,parent:sky});
// Hill ranks, far to near.
[[C.terra,-55,12,-6.8],[C.olive,-32,8,-4.6]].forEach(([c,z,sz,y])=>{for(let x=-40;x<120;x+=sz*1.1)cut('sun',c,{x:x+rnd()*4,y,z:z+rnd()*3,size:sz,sx:1.3,turn:rnd()*.3-.15,shadow:false})});
// Example plantings. Shapes follow the seed icons on the site.
const blooms={
 health:[['frond',C.terra,0,0,2.4,0]],
 nourishment:[['leaf',C.olive,-.35,0,2,-.3],['leaf',C.olive,.35,0,2.2,.25]],
 relationships:[['leaf',C.terra,-.3,0,2,-.4],['leaf',C.olive,.3,0,2,.4]],
 livelihood:[['leaf',C.ultra,0,0,2.3,-.1],['sun',C.ochre,.55,2.1,.8,0]],
 happiness:[['leaf',C.olive,0,0,1.6,0],['sun',C.ochre,0,1.9,1.3,0]],
 partnership:[['leaf',C.olive,0,0,1.5,0],['sun',C.ultra,-.4,1.8,1,0],['sun',C.terra,.4,1.8,1,0]]
};
const names={health:'Health',nourishment:'Nourishment',relationships:'Relationships',livelihood:'Livelihood',happiness:'Happiness',partnership:'Partnership'};
const seeds=[['health','Help set up a free chair yoga class'],['nourishment','Fast for Hunger new moon meditation'],['livelihood','Help digitize media archives'],['relationships','Sit with a neighbor after surgery'],['happiness','Paint the community fridge'],['partnership','Keep the repair table open'],['nourishment','Cook for the Sunday shelter meal']];
// Example photos: a flat snapshot per planting. Members replace these with their own.
const hex=n=>'#'+n.toString(16).padStart(6,'0');
function makePhoto(f,i){const c=document.createElement('canvas');c.width=480;c.height=360;const x=c.getContext('2d');
  const bg=[C.sand,C.paper][i%2],tone=blooms[f][0][1];x.fillStyle=hex(bg);x.fillRect(0,0,480,360);
  x.fillStyle=hex(C.ochre);x.beginPath();x.arc(380,80,46,0,7);x.fill();x.fillStyle=hex(C.olive);x.fillRect(0,250,480,110);
  [[110,C.ultra],[200,tone],[290,C.terra]].forEach(([px,c2],k)=>{x.fillStyle=hex(c2);x.beginPath();x.arc(px,150+k%2*14,26,0,7);x.fill();x.beginPath();x.roundRect(px-38,182+k%2*14,76,110,[38,38,4,4]);x.fill()});
  x.fillStyle=hex(C.card);x.fillRect(150,236,180,22);return c}
const extras={health:[['leaf',C.olive],['sun',C.ochre],['frond',C.terra]],nourishment:[['leaf',C.olive],['sun',C.ochre],['leaf',C.ultra]],relationships:[['leaf',C.terra],['leaf',C.olive],['sun',C.ochre]],livelihood:[['leaf',C.ultra],['sun',C.ochre],['frond',C.olive]],happiness:[['sun',C.ochre],['leaf',C.terra],['leaf',C.olive]],partnership:[['sun',C.terra],['sun',C.ultra],['leaf',C.olive]]};
const plants=seeds.map(([f,t],i)=>{
  const x=7+i*9,z=-1.7;const g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(1.25);scene.add(g);
  blooms[f].forEach(([k,c,px,py,s,r])=>cut(k,c,{x:px,y:py,z:0,size:s,turn:r,parent:g}));
  // lantern: flat ochre disc with a flat halo, our "warm glow" without real light
  cut('sun',C.ochre,{x:-.9,y:2.7,z:-.1,size:.75,shadow:false,parent:g}).userData.m.material=mat(C.ochre,.28);
  cut('sun',C.ochre,{x:-.9,y:2.7,z:0,size:.38,parent:g});
  const photo=makePhoto(f,i),tex=new THREE.CanvasTexture(photo);tex.colorSpace=THREE.SRGBColorSpace;
  const frame=new THREE.Group();frame.position.set(1.35,.7,.2);frame.rotation.z=-.06;frame.scale.setScalar(.6);g.add(frame);
  const sh=new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.18),mat(C.ink,.16));sh.position.set(.05,-.05,-.02);frame.add(sh);
  frame.add(new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.18),mat(0xffffff)));
  const pic=new THREE.Mesh(new THREE.PlaneGeometry(1.36,1.02),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));pic.position.z=.01;frame.add(pic);
  return {g,f,t,x,z,i,pic,url:photo.toDataURL('image/png'),own:false};
});
const END=plants.at(-1).x+8;
// Beds behind the path, thicker further back.
for(let x=-12;x<END+12;x+=.45){const z=-2.6-rnd()**1.5*14;
  if(z>-4.5&&plants.some(p=>Math.abs(p.x-x)<2.4))continue;
  const k=rnd()<.25?'frond':'leaf',c=[C.olive,C.olive,C.olive,C.ultra,C.terra][Math.floor(rnd()*5)];
  cut(k,c,{x,y:0,z,size:.45+rnd()*.8+(-z)*.04,turn:(rnd()-.5)*.6});}
// Low leaves along the near edge of the path, and big pieces sliding past in front.
for(let x=-8;x<END+8;x+=.9)cut('leaf',[C.olive,C.ultra,C.terra][Math.floor(rnd()*3)],{x:x+rnd()*.5,y:0,z:1.4+rnd()*.6,size:.35+rnd()*.35,turn:(rnd()-.5)*.7});
for(let x=-4;x<END+8;x+=5+rnd()*4)cut(rnd()<.5?'frond':'leaf',[C.terra,C.olive,C.olive][Math.floor(rnd()*3)],{x,y:-.7,z:3.4+rnd()*1.2,size:1.4+rnd()*.7,turn:(rnd()-.5)*.5});
// The horse: a paper puppet in a few cut pieces, like a stop-motion figure.
const horse=new THREE.Group();horse.position.set(0,0,.25);horse.scale.setScalar(.85);scene.add(horse);
const rig=new THREE.Group();horse.add(rig);
const legs=[[-.55,-.06],[-.3,.06],[.35,-.06],[.6,.06]].map(([x,t])=>{const l=cut('leaf',C.ultra,{x,y:0,z:-.02,size:1,sx:.26,turn:t,parent:rig});l.userData.base=t;l.userData.boil=false;return l});
cut('leaf',C.ultra,{x:-.85,y:1.22,z:.01,size:1.75,sx:1.15,turn:-Math.PI/2+.06,parent:rig});
cut('horse',C.ultra,{x:.95,y:1.1,z:.02,size:1.75,parent:rig});
cut('frond',C.ultra,{x:-.9,y:.75,z:-.03,size:1,sx:.4,turn:.5,parent:rig});
cut('sun',C.terra,{x:.05,y:1.62,z:.04,size:.42,sx:1.5,parent:rig});
// The one spark: hidden until a member rejoices.
const spark=cut('spark',C.ink,{size:.7,shadow:false});spark.visible=false;
// Walking: the horse moves in held steps toward its target.
let hx=-1,tx=-1,dir=1,cx=1,cy=2.4,cz2=8,camLift=2.4,camBack=8,camLead=2.2;
const clampX=v=>Math.max(-2,Math.min(END,v));
const walk=d=>{if(open)return;tx=clampX(tx+d)};
on('wheel',e=>{walk((e.deltaY+e.deltaX)*.015);e.preventDefault()},{passive:false});
on('keydown',e=>{if(open)return;if(e.key==='ArrowRight'||e.key==='d')walk(2);if(e.key==='ArrowLeft'||e.key==='a')walk(-2)});
const standAt=p=>p.x-2.3;
$('fwd').onclick=()=>{const n=plants.find(p=>standAt(p)>tx+.5);walk((n?standAt(n):END)-tx)};
$('back').onclick=()=>{const n=[...plants].reverse().find(p=>standAt(p)<tx-.5);walk((n?standAt(n):-1)-tx)};
let drag=null;const cv=renderer.domElement;
cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,t:tx};cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',e=>{if(!drag||open)return;tx=clampX(drag.t-(e.clientX-drag.x)*.03)});
cv.addEventListener('pointerup',()=>drag=null);cv.addEventListener('pointercancel',()=>drag=null);
// Caption for the nearest planting ahead.
const cap=$('cap'),capF=$('capField'),capT=$('capTitle');let near=null,sparkT=0;
let store={};try{store=JSON.parse(localStorage.getItem('ph-garden-rejoice')||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem('ph-garden-rejoice',JSON.stringify(store))}catch(e){}};
const growing=[];
function unfurl(p,k,instant){const list=extras[p.f],[kind,color]=list[k%list.length];
  const a=k*2.1+p.i,piece=cut(kind,color,{x:Math.sin(a)*.6,y:1.5+(k%3)*.35,z:.05+k*.01,size:.55+((k*37)%10)/30,turn:Math.sin(a)*.5,parent:p.g});
  if(!instant&&!reduce){piece.userData.grow=0;piece.scale.setScalar(.001);piece.userData.full=.55+((k*37)%10)/30;growing.push(piece)}}
plants.forEach(p=>{for(let k=0;k<Math.min(4,store[p.i]?.pieces||0);k++)unfurl(p,k,true)});
let open=null,still=false,holding=false,held=0;const drops=[];const HOLD=18;
function step(n){['st1','st2','st3'].forEach((id,k)=>$(id).hidden=k!==n-1);const f=$('sheet').querySelector('#st'+n+' button, #st'+n+' input');f&&f.focus()}
$('water').onclick=()=>{if(!near)return;open=near;$('shPhoto').src=open.url;$('shPhotoNote').hidden=open.own;
  $('gave').value=store[open.i]?.gave||'';$('opened').value=store[open.i]?.opened||'';
  $('sheet').hidden=false;step(1);still=true;held=0;
  tx=standAt(open);$('bar').hidden=true};
$('file').onchange=e=>{const file=e.target.files[0];if(!file||!open)return;const r=new FileReader();r.onload=()=>{const img=new Image();img.onload=()=>{
  const c=document.createElement('canvas');c.width=480;c.height=360;const x=c.getContext('2d'),s2=Math.max(480/img.width,360/img.height);
  x.drawImage(img,(480-img.width*s2)/2,(360-img.height*s2)/2,img.width*s2,img.height*s2);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;open.pic.material.map=t;open.pic.material.needsUpdate=true;
  open.url=c.toDataURL('image/jpeg',.85);open.own=true;$('shPhoto').src=open.url;$('shPhotoNote').hidden=true};img.src=r.result};r.readAsDataURL(file)};
$('see').onclick=()=>{still=false;step(2)};
function finish(){holding=false;held=0;$('hold').querySelector('i').style.width='0';
  const rec=store[open.i]||={pieces:0};rec.gave=$('gave').value.trim();rec.opened=$('opened').value.trim();
  if(rec.pieces<4){unfurl(open,rec.pieces,false);rec.pieces++}save();
  open.g.getWorldPosition(spark.position);spark.position.y+=4;spark.position.z+=.4;spark.visible=true;sparkT=0;
  $('said').textContent=rec.gave&&rec.opened?`You gave ${rec.gave}, and ${rec.opened} opened. Let that feel good.`:'Let that feel good. It came from what you gave.';step(3)}
const startHold=e=>{e.preventDefault();if(reduce){finish();return}holding=true};const stopHold=()=>{holding=false};
$('hold').addEventListener('pointerdown',startHold);['pointerup','pointerleave','pointercancel'].forEach(t=>$('hold').addEventListener(t,stopHold));
$('hold').addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat)startHold(e)});$('hold').addEventListener('keyup',stopHold);
$('hold').addEventListener('contextmenu',e=>e.preventDefault());
const closeSheet=()=>{$('sheet').hidden=true;open=null;still=false;holding=false;spark.visible=false;near=undefined;$('bar').hidden=false};
$('done').onclick=closeSheet;$('again').onclick=()=>{spark.visible=false;step(1);still=true};
on('keydown',e=>{if(e.key==='Escape'&&open)closeSheet()});
// Size from the canvas itself, not the window: inside an app frame the window size can be stale.
let lastW=0,lastH=0;
function resize(){const w=cv.clientWidth||innerWidth,h=cv.clientHeight||innerHeight;if(w===lastW&&h===lastH)return;lastW=w;lastH=h;const tall=w<h;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=tall?62:42;camera.updateProjectionMatrix();camLift=tall?3:2.5;camBack=tall?9.5:9;camLead=tall?1.4:2.6}
on('resize',resize);const ro=new ResizeObserver(resize);ro.observe(cv);resize();
// Held frames: everything advances at 12 fps, like stop motion.
const FPS=12;let last=0,tick=0;
function frame(t){raf=requestAnimationFrame(frame);if(t-last<1000/FPS)return;last=t;tick++;resize();
  const d=tx-hx,moving=Math.abs(d)>.01;if(moving){dir=Math.sign(d);hx+=reduce?d:Math.sign(d)*Math.min(Math.abs(d),.3)}
  horse.position.x=hx;horse.scale.x=.85*dir;
  const stepPose=moving&&!reduce?((tick>>1)%2?1:-1):0;legs.forEach((l,k)=>l.rotation.z=l.userData.base+stepPose*(k%2?.22:-.22));rig.position.y=moving&&!reduce?((tick>>1)%2)*.05:0;
  const zoom=open?.75:1,fx=open?open.x-.6:hx+camLead*dir;
  cx+=(fx-cx)*(reduce?1:.3);cz2+=(camBack*zoom-cz2)*(reduce?1:.3);cy+=((open?1.9:camLift)-cy)*(reduce?1:.3);
  camera.position.set(cx,cy,cz2);camera.lookAt(cx,open?1.6:1.35,-2);sky.position.x=cx*.85;
  if(!reduce&&!still&&tick%3===0)for(const g of boilers){const v=(g.userData.phase+tick/3)%3|0;g.userData.m.geometry=geo[g.userData.kind][v];if(g.userData.sh)g.userData.sh.geometry=geo[g.userData.kind][v];if(g.userData.boil!==false)g.rotation.z=g.userData.base+(rnd()-.5)*.012}
  if(sparkT>0){sparkT--;if(!sparkT)spark.visible=false}
  if(holding&&open){held++;$('hold').querySelector('i').style.width=Math.min(100,held/HOLD*100)+'%';
    const d=cut('leaf',C.ultra,{size:.22,turn:Math.PI,shadow:false});open.g.getWorldPosition(d.position);d.position.x+=(rnd()-.5)*1.2;d.position.y+=3.6;d.position.z+=.3;drops.push(d);
    if(held>=HOLD)finish()}
  for(let k=drops.length-1;k>=0;k--){const d=drops[k];d.position.y-=.32;if(d.position.y<1.1){scene.remove(d);boilers.splice(boilers.indexOf(d),1);drops.splice(k,1)}}
  for(let k=growing.length-1;k>=0;k--){const g=growing[k];g.userData.grow++;const sc=g.userData.full*Math.min(1,g.userData.grow/5);g.scale.set(sc,sc,1);if(g.userData.grow>=5)growing.splice(k,1)}
  if(spark.visible&&!reduce){spark.rotation.z+=.35;const s=.7+((tick%4)<2?.12:0);spark.scale.set(s,s,1)}
  const n=plants.find(p=>Math.abs(p.x-(hx+2.3))<2.2)||null;
  if(!open&&n!==near){near=n;
    if(n){capF.textContent=names[n.f];capT.textContent=n.t;const r=store[n.i];$('capSaid').hidden=!(r&&r.gave);if(r&&r.gave)$('capSaid').textContent=`You gave ${r.gave}, and ${r.opened} opened.`;cap.hidden=false;$('water').hidden=false;root.classList.add('has-plant')}else{cap.hidden=true;$('water').hidden=true;root.classList.remove('has-plant')}}
  renderer.render(scene,camera);
}
raf=requestAnimationFrame(frame);

return () => { cancelAnimationFrame(raf); offs.forEach((off) => off()); ro.disconnect(); renderer.dispose(); };
}

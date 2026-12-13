"use strict";
const $=id=>document.getElementById(id);
const canvas=$("table"), ctx=canvas.getContext("2d");
const W=1000,H=580,R=11.5;
const bounds={left:71,right:929,top:65,bottom:515};
const {left:L,right:X,top:T,bottom:B}=bounds;
const pockets=[[L,T],[(L+X)/2,T],[X,T],[X,B],[(L+X)/2,B],[L,B]];
const colors=["#f9ca45","#387ec8","#d24e4e","#9053ac","#ef8b45","#309763","#922c46","#202930","#e5c644","#3778bb","#d24e4e","#8951ad","#e98b44","#3c9b67","#963b52"];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const rad=a=>a*Math.PI/180;
const copy=x=>JSON.parse(JSON.stringify(x));
const distance=(x,y,a,b)=>Math.hypot(x-a,y-b);
function b(id,x,y,color){return {id,x,y,vx:0,vy:0,spin:0,active:true,color:color||(id===0?"#f8f8f0":colors[(id-1)%colors.length])}}
const layouts={
 open:{angle:-13,power:65,balls:[b(0,245,385),b(1,532,319),b(2,667,148),b(3,789,370),b(4,345,145),b(5,835,235),b(8,595,424)]},
 straight:{angle:0,power:55,balls:[b(0,255,290),b(1,600,290)]},
 bank:{angle:-38,power:76,balls:[b(0,275,390),b(1,713,193),b(8,790,446)]},
 break:{angle:0,power:95,balls:[b(0,260,290)]}
};
let id=1; for(let col=0;col<5;col++)for(let row=0;row<=col;row++){layouts.break.balls.push(b(id++,655+col*(R*1.76+1.2),290+(row-col/2)*(2*R+1.2)))}
let state={balls:copy(layouts.open.balls),angle:-13, power:65,spin:0,bounces:3,friction:.85,restitution:.78,collision:.96,show:true,mode:"aim",preset:"open"};
let predicted=null, currentSim=null, backup=null, animationId=null,lastTime=0,accum=0,drag=null,dirty=true,shotCounter=0;
let history=[];try{const parsed=JSON.parse(localStorage.getItem("cuelab-history")||"[]");if(Array.isArray(parsed))history=parsed.slice(-200)}catch(e){}
shotCounter=history.reduce((m,s)=>Math.max(m,Number(s.id)||0),0);
function engine(balls,settings){
 const input=copy(balls).map(ball=>({...ball,vx:0,vy:0,spin:0}));
 const cue=input.find(ball=>ball.id===0&&ball.active);
 if(cue){const speed=180+settings.power*15;cue.vx=speed*Math.cos(rad(settings.angle));cue.vy=speed*Math.sin(rad(settings.angle));cue.spin=settings.spin/100;}
 const paths=new Map(input.map(ball=>[ball.id,[[ball.x,ball.y]]]));
 return {balls:input,settings:{...settings},paths,first:null,railHits:0,hitMap:new Map(),pocketed:[],events:[],distance:0,time:0,ticks:0,moving:!!cue};
}
function record(sim,ball,force=false){
 const a=sim.paths.get(ball.id);if(!a)return;
 const q=a[a.length-1];if(force||distance(q[0],q[1],ball.x,ball.y)>6)a.push([ball.x,ball.y]);
}
function step(sim,dt){
 const cfg=sim.settings,balls=sim.balls,damp=Math.exp(-cfg.friction*dt);
 sim.ticks++;sim.time+=dt;let moving=false;
 for(const ball of balls){
  if(!ball.active)continue;
  const oldX=ball.x,oldY=ball.y;
  ball.x+=ball.vx*dt;ball.y+=ball.vy*dt;
  if(ball.id===0)sim.distance+=distance(oldX,oldY,ball.x,ball.y);
  ball.vx*=damp;ball.vy*=damp;ball.spin*=Math.exp(-.6*dt);
  let pocketIndex=-1;
  for(let i=0;i<pockets.length;i++){const p=pockets[i];if(distance(ball.x,ball.y,p[0],p[1])<22){pocketIndex=i;break}}
  if(pocketIndex>=0){record(sim,ball,true);ball.active=false;ball.vx=ball.vy=0;sim.pocketed.push(ball.id);sim.events.push({type:"pocket",id:ball.id,x:ball.x,y:ball.y,pocket:pocketIndex});continue}
  let rail=false;
  if(ball.x<L+R){ball.x=L+R;if(ball.vx<0){ball.vx=-ball.vx*cfg.restitution;ball.vy+=Math.abs(ball.vx)*ball.spin*.23;rail=true}}
  else if(ball.x>X-R){ball.x=X-R;if(ball.vx>0){ball.vx=-ball.vx*cfg.restitution;ball.vy-=Math.abs(ball.vx)*ball.spin*.23;rail=true}}
  if(ball.y<T+R){ball.y=T+R;if(ball.vy<0){ball.vy=-ball.vy*cfg.restitution;ball.vx-=Math.abs(ball.vy)*ball.spin*.23;rail=true}}
  else if(ball.y>B-R){ball.y=B-R;if(ball.vy>0){ball.vy=-ball.vy*cfg.restitution;ball.vx+=Math.abs(ball.vy)*ball.spin*.23;rail=true}}
  if(rail){record(sim,ball,true);sim.railHits++;sim.hitMap.set(ball.id,(sim.hitMap.get(ball.id)||0)+1);sim.events.push({type:"rail",id:ball.id,x:ball.x,y:ball.y,pathIndex:sim.paths.get(ball.id).length-1});ball.spin*=.73}
 }
 for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++){
  const a=balls[i],b=balls[j];if(!a.active||!b.active)continue;
  let dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);
  if(dist>=2*R)continue;
  if(dist<1e-6){dx=1;dy=0;dist=1}
  const nx=dx/dist,ny=dy/dist,overlap=(2*R-dist)*.5+.005;
  a.x-=nx*overlap;a.y-=ny*overlap;b.x+=nx*overlap;b.y+=ny*overlap;
  const vn=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
  if(vn>=0)continue;
  const impulse=-(1+cfg.collision)*vn/2;
  a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;
  record(sim,a,true);record(sim,b,true);
  const hit={type:"collision",id:a.id,other:b.id,x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  sim.events.push(hit);
  if(sim.first===null&&(a.id===0||b.id===0))sim.first=a.id===0?b.id:a.id;
 }
 for(const ball of balls){
  if(!ball.active)continue;
  const speed=Math.hypot(ball.vx,ball.vy);
  if(speed<7){ball.vx=ball.vy=0}else moving=true;
  record(sim,ball);
 }
 sim.moving=moving&&sim.time<16;
}
function runPrediction(){const sim=engine(state.balls,state);let iterations=0;while(sim.moving&&iterations++<1920)step(sim,1/120);for(const ball of sim.balls)record(sim,ball,true);return sim}
function updatePrediction(){dirty=false;predicted=runPrediction();updateMetrics();draw()}
function schedulePrediction(){if(dirty)return;dirty=true;requestAnimationFrame(()=>{if(!currentSim&&dirty)updatePrediction()})}
function updateMetrics(){
 if(!predicted)return;const p=predicted;
 $("contactMetric").textContent=p.first===null?"None":"Ball "+p.first;
 $("distanceMetric").textContent=Math.round(p.distance)+" px";
 $("railMetric").textContent=p.railHits;
 $("pocketMetric").textContent=p.pocketed.length;
}
function drawRoundRect(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}
const cloth=document.createElement("canvas");cloth.width=cloth.height=96;const cc=cloth.getContext("2d");let seed=417;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};cc.fillStyle="#1e6a51";cc.fillRect(0,0,96,96);for(let k=0;k<6500;k++){const r=rand();cc.fillStyle=r>.5?"rgba(255,255,255,.055)":"rgba(0,0,0,.055)";cc.fillRect(rand()*96,rand()*96,1,1)}
const tableCache=document.createElement("canvas");tableCache.width=W;tableCache.height=H;let tableReady=false;
function drawTable(){if(tableReady){ctx.clearRect(0,0,W,H);ctx.drawImage(tableCache,0,0);return}paintTable();tableCache.getContext("2d").drawImage(canvas,0,0);tableReady=true}
function paintTable(){
 ctx.clearRect(0,0,W,H);ctx.save();ctx.shadowBlur=14;ctx.shadowColor="#000b";ctx.shadowOffsetY=6;drawRoundRect(18,14,964,552,25);const wood=ctx.createLinearGradient(0,14,0,566);wood.addColorStop(0,"#9c7855");wood.addColorStop(.065,"#654932");wood.addColorStop(.49,"#4b3223");wood.addColorStop(.93,"#61452f");wood.addColorStop(1,"#321f18");ctx.fillStyle=wood;ctx.fill();ctx.restore();
 drawRoundRect(25,22,950,536,20);ctx.strokeStyle="#bd96676a";ctx.lineWidth=2;ctx.stroke();
 for(let i=0;i<10;i++){drawRoundRect(29+i*.58,26+i*.6,942-i*1.16,528-i*1.2,17);ctx.strokeStyle=i%2?"#00000012":"#e3b98714";ctx.lineWidth=.7;ctx.stroke()}
 drawRoundRect(45,41,910,498,15);ctx.fillStyle="#0c3429";ctx.fill();ctx.strokeStyle="#1a4737";ctx.lineWidth=2;ctx.stroke();
 ctx.fillStyle=ctx.createPattern(cloth,"repeat");ctx.fillRect(L,T,X-L,B-T);
 const light=ctx.createRadialGradient(420,230,50,500,290,540);light.addColorStop(0,"#89f4b216");light.addColorStop(.9,"#092d2735");ctx.fillStyle=light;ctx.fillRect(L,T,X-L,B-T);
 const rails=[[[L+25,48],[475,48],[485,T],[L+22,T]],[[525,48],[X-25,48],[X-22,T],[515,T]],[[L+25,532],[475,532],[485,B],[L+22,B]],[[525,532],[X-25,532],[X-22,B],[515,B]],[[54,T+25],[L,T+22],[L,B-22],[54,B-25]],[[946,T+25],[X,T+22],[X,B-22],[946,B-25]]];
 for(const points of rails){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.fillStyle="#2c7558";ctx.fill();ctx.strokeStyle="#84bb884c";ctx.lineWidth=1.2;ctx.stroke()}
 for(const p of pockets){ctx.beginPath();ctx.arc(...p,26,0,Math.PI*2);ctx.fillStyle="#081619";ctx.fill();ctx.strokeStyle="#1e2c25";ctx.lineWidth=4;ctx.stroke();ctx.beginPath();ctx.arc(p[0],p[1],20,0,Math.PI*2);const shade=ctx.createRadialGradient(p[0],p[1],3,p[0],p[1],23);shade.addColorStop(0,"#020507");shade.addColorStop(1,"#0e1716");ctx.fillStyle=shade;ctx.fill()}
 ctx.fillStyle="#d6c29b";for(let i=1;i<8;i++){if(i===4)continue;let x=L+(X-L)*i/8;diamond(x,34);diamond(x,546)}
 for(let i=1;i<4;i++){let y=T+(B-T)*i/4;diamond(38,y);diamond(962,y)}
 ctx.strokeStyle="#cde9d81b";ctx.setLineDash([4,7]);ctx.beginPath();ctx.moveTo(L+(X-L)/4,T+5);ctx.lineTo(L+(X-L)/4,B-5);ctx.stroke();ctx.setLineDash([]);
 for(const x of [L+(X-L)/4,X-(X-L)/4]){ctx.beginPath();ctx.arc(x,290,2.5,0,Math.PI*2);ctx.fillStyle="#e0eee756";ctx.fill()}
}
function diamond(x,y){ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillRect(-3,-3,6,6);ctx.restore()}
function pathColor(id){return id===0?"#ffb09c":"#a8ffce"}
function drawPaths(sim){
 if(!sim||!state.show||state.mode==="arrange")return;
 ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
 for(const [id,pts] of sim.paths){if(pts.length<3)continue;let end=pts.length;const rails=sim.events.filter(e=>e.type==="rail"&&e.id===id);if(rails.length>state.bounces)end=rails[state.bounces].pathIndex+1;
  if(end<2)continue;ctx.beginPath();for(let i=0;i<end;i++){const p=pts[i];i?ctx.lineTo(...p):ctx.moveTo(...p)}
  ctx.strokeStyle="#07181370";ctx.lineWidth=4;ctx.setLineDash([]);ctx.stroke();ctx.strokeStyle=pathColor(id);ctx.lineWidth=2.15;ctx.setLineDash(id===0?[8,6]:[5,6]);ctx.stroke();ctx.setLineDash([]);
  const last=pts[end-1];ctx.beginPath();ctx.arc(last[0],last[1],3.7,0,Math.PI*2);ctx.fillStyle=pathColor(id);ctx.fill();
 }
 for(const event of sim.events.filter(e=>e.type==="collision").slice(0,12)){ctx.beginPath();ctx.arc(event.x,event.y,4,0,Math.PI*2);ctx.fillStyle="#ffe2a0";ctx.fill();ctx.strokeStyle="#ffe2a06b";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(event.x,event.y,8,0,Math.PI*2);ctx.stroke()}
 ctx.restore()
}
function drawBall(ball){
 if(!ball.active)return;ctx.save();ctx.translate(ball.x,ball.y);ctx.shadowColor="#061b16c9";ctx.shadowBlur=4;ctx.shadowOffsetY=2;ctx.beginPath();ctx.arc(0,0,R,0,Math.PI*2);ctx.fillStyle=ball.color;ctx.fill();ctx.shadowBlur=0;ctx.shadowOffsetY=0;
 if(ball.id>8){ctx.save();ctx.clip();ctx.fillStyle="#f0f0e5";ctx.fillRect(-R,-R,2*R,6);ctx.fillRect(-R,5,2*R,7);ctx.restore()}
 const shade=ctx.createRadialGradient(-4,-5,1,1,2,R+2);shade.addColorStop(0,"#ffffff72");shade.addColorStop(.35,"#ffffff0a");shade.addColorStop(.8,"#00000014");shade.addColorStop(1,"#00000086");ctx.beginPath();ctx.arc(0,0,R,0,Math.PI*2);ctx.fillStyle=shade;ctx.fill();ctx.lineWidth=.6;ctx.strokeStyle="#0004";ctx.stroke();
 if(ball.id!==0){ctx.beginPath();ctx.arc(1,0,5,0,Math.PI*2);ctx.fillStyle="#f7f4eb";ctx.fill();ctx.fillStyle="#1d252c";ctx.font="bold 7px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(ball.id),1,.2)}
 ctx.beginPath();ctx.arc(-3.7,-5,2.3,0,Math.PI*2);ctx.fillStyle="#fff7";ctx.fill();ctx.restore()
}
function drawCue(cue){
 if(!cue||currentSim||state.mode!=="aim")return;const a=rad(state.angle),dx=Math.cos(a),dy=Math.sin(a),gap=R+9+state.power*.12;
 ctx.save();ctx.translate(cue.x,cue.y);ctx.rotate(a);
 const g=ctx.createLinearGradient(0,-3,0,3);g.addColorStop(0,"#a88b62");g.addColorStop(.45,"#f1d498");g.addColorStop(1,"#725539");ctx.beginPath();ctx.moveTo(-gap,-1.6);ctx.lineTo(-gap-117,-3.2);ctx.lineTo(-gap-168,-4.1);ctx.lineTo(-gap-168,4.1);ctx.lineTo(-gap-117,3.2);ctx.lineTo(-gap,1.6);ctx.closePath();ctx.fillStyle=g;ctx.fill();ctx.strokeStyle="#3b2d24";ctx.lineWidth=.6;ctx.stroke();ctx.fillStyle="#d5ebec";ctx.fillRect(-gap-5,-1.8,5,3.6);ctx.fillStyle="#6799aa";ctx.fillRect(-gap-2,-1.8,2,3.6);ctx.fillStyle="#27343a";ctx.fillRect(-gap-168,-4.1,36,8.2);ctx.restore();
 ctx.beginPath();ctx.moveTo(cue.x+dx*(R+1),cue.y+dy*(R+1));ctx.lineTo(cue.x+dx*(R+21),cue.y+dy*(R+21));ctx.strokeStyle="#fff9";ctx.lineWidth=1.2;ctx.stroke()
}
function draw(){
 drawTable();if(!currentSim)drawPaths(predicted);
 const balls=currentSim?currentSim.balls:state.balls;const cue=balls.find(b=>b.id===0&&b.active);drawCue(cue);
 balls.forEach(drawBall);
 if(state.mode==="arrange"&&!currentSim){ctx.save();ctx.setLineDash([3,4]);ctx.strokeStyle="#baf5d69b";ctx.lineWidth=1.3;for(const ball of balls.filter(x=>x.active)){ctx.beginPath();ctx.arc(ball.x,ball.y,R+6,0,Math.PI*2);ctx.stroke()}ctx.restore()}
 $("ballCount").textContent=balls.filter(b=>b.active).length+" balls";
}
function sync(){
 for(const k of ["power","angle","spin","friction","restitution","collision"]){$(k).value=state[k]}
 $("powerVal").textContent=state.power+"%";
 $("angleVal").textContent=Number(state.angle.toFixed(1))+"°";$("spinVal").textContent=state.spin===0?"0":(state.spin>0?"+":"")+state.spin;
 $("spinMarker").style.left=(50+state.spin*.34)+"%";$("spinPad").setAttribute("aria-valuenow",state.spin);
 $("bounceVal").textContent=state.bounces;document.querySelectorAll("[data-bounce]").forEach(el=>el.classList.toggle("selected",+el.dataset.bounce===state.bounces));
 $("frictionVal").textContent=state.friction.toFixed(2);$("restitutionVal").textContent=state.restitution.toFixed(2);$("collisionVal").textContent=state.collision.toFixed(2);
 $("showGuide").checked=state.show;$("undoBtn").disabled=!backup||!!currentSim;$("shootBtn").disabled=!!currentSim||!state.balls.some(b=>b.id===0&&b.active);
 $("aimMode").classList.toggle("active",state.mode==="aim");$("editMode").classList.toggle("active",state.mode==="arrange");
 document.querySelectorAll("[data-preset]").forEach(el=>el.classList.toggle("active",el.dataset.preset===state.preset));
 $("canvasHint").textContent=currentSim?"Shot in motion…":state.mode==="arrange"?"Drag a ball to reposition it":"Move your cursor to aim · tap to aim on mobile";
 $("stateChip").textContent=currentSim?"Simulating":state.balls.some(b=>b.id===0&&b.active)?"Ready":"Cue scratched";
}
function preset(name){
 if(currentSim)return;const p=layouts[name];state={...state,balls:copy(p.balls),angle:p.angle,power:p.power,spin:0,preset:name,mode:"aim"};backup=null;sync();updatePrediction()
}
function setAngle(a){state.angle=Math.round(clamp(a,-180,180)*2)/2;sync();schedulePrediction()}
function pointerPoint(e,el=canvas){const r=el.getBoundingClientRect();return {x:(e.clientX-r.left)*el.width/r.width,y:(e.clientY-r.top)*el.height/r.height}}
function aim(e){
 const p=pointerPoint(e), cue=state.balls.find(b=>b.id===0&&b.active);
 if(!cue||distance(p.x,p.y,cue.x,cue.y)<R*1.5)return;
 setAngle(Math.atan2(p.y-cue.y,p.x-cue.x)*180/Math.PI)
}
canvas.addEventListener("pointerdown",e=>{if(currentSim)return;const p=pointerPoint(e);if(state.mode==="arrange"){const ball=state.balls.find(b=>b.active&&distance(p.x,p.y,b.x,b.y)<R+9);if(ball){drag=ball;backup=copy(state.balls);canvas.setPointerCapture(e.pointerId)}}else aim(e)});
canvas.addEventListener("pointermove",e=>{if(currentSim)return;if(state.mode==="arrange"){if(!drag)return;const p=pointerPoint(e);const next={x:clamp(p.x,L+R,X-R),y:clamp(p.y,T+R,B-R)};if(!state.balls.some(b=>b!==drag&&b.active&&distance(next.x,next.y,b.x,b.y)<2*R+.2)){Object.assign(drag,next);state.preset="custom";draw()}}else if(e.pointerType==="mouse"||e.buttons)aim(e)});
function endDrag(){if(drag){drag=null;sync();updatePrediction()}}canvas.addEventListener("pointerup",endDrag);canvas.addEventListener("pointercancel",endDrag);
function saveRun(sim){history.push({id:++shotCounter,power:sim.settings.power,angle:sim.settings.angle,spin:sim.settings.spin,distance:Math.round(sim.distance),rails:sim.railHits,pocketed:sim.pocketed.length,first:sim.first===null?"None":sim.first});history=history.slice(-200);try{localStorage.setItem("cuelab-history",JSON.stringify(history))}catch(e){}renderHistory()}
function frame(ts){
 if(!currentSim)return;
 if(!lastTime)lastTime=ts;accum+=Math.min(.35,(ts-lastTime)/1000);lastTime=ts;
 while(accum>=1/120&&currentSim.moving){step(currentSim,1/120);accum-=1/120}
 draw();if(currentSim.moving){animationId=requestAnimationFrame(frame);return}
 const finished=currentSim;state.balls=copy(finished.balls).map(ball=>({...ball,vx:0,vy:0,spin:0}));saveRun(finished);currentSim=null;lastTime=accum=0;sync();updatePrediction()
}
function shoot(){if(currentSim||!state.balls.some(b=>b.id===0&&b.active))return;backup=copy(state.balls);state.mode="aim";currentSim=engine(state.balls,state);lastTime=accum=0;sync();animationId=requestAnimationFrame(frame)}
function undo(){if(!backup||currentSim)return;state.balls=backup;backup=null;sync();updatePrediction()}
$("shootBtn").onclick=shoot;$("undoBtn").onclick=undo;$("resetBtn").onclick=()=>preset(layouts[state.preset]?state.preset:"open");
document.querySelectorAll("[data-preset]").forEach(el=>el.onclick=()=>preset(el.dataset.preset));
$("aimMode").onclick=()=>{if(!currentSim){state.mode="aim";sync();draw()}};$("editMode").onclick=()=>{if(!currentSim){state.mode="arrange";sync();draw()}};
for(const key of ["power","angle","spin","friction","restitution","collision"]){$(key).addEventListener("input",e=>{if(currentSim){e.target.value=state[key];return}state[key]=+e.target.value;sync();schedulePrediction()})}
document.querySelectorAll("[data-bounce]").forEach(el=>el.onclick=()=>{state.bounces=+el.dataset.bounce;sync();draw()});
$("showGuide").onchange=e=>{state.show=e.target.checked;draw()};
function setSpin(s){if(currentSim)return;state.spin=Math.round(clamp(s,-100,100));sync();schedulePrediction()}
$("centerSpin").onclick=()=>setSpin(0);const spinPad=$("spinPad");let spinDrag=false;
function spinPointer(e){const rect=spinPad.getBoundingClientRect();setSpin((e.clientX-rect.left-rect.width/2)/(rect.width*.34)*100)}
spinPad.onpointerdown=e=>{spinDrag=true;spinPad.setPointerCapture(e.pointerId);spinPointer(e)};spinPad.onpointermove=e=>{if(spinDrag)spinPointer(e)};spinPad.onpointerup=()=>spinDrag=false;spinPad.onpointercancel=()=>spinDrag=false;
spinPad.onkeydown=e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();setSpin(state.spin+(e.key==="ArrowLeft"?-5:5))}};
let page="simulation";
function historyReplace(p){window.history.replaceState(null,"","#"+p)}
function setPage(p){if(!["simulation","analysis","experiments"].includes(p))p="simulation";page=p;document.querySelectorAll(".page").forEach(el=>el.classList.toggle("hidden",el.id!==p));document.querySelectorAll(".tab").forEach(el=>el.classList.toggle("active",el.dataset.page===p));if(p==="experiments")renderHistory();if(p==="simulation")draw();if(location.hash!=="#"+p)historyReplace(p);window.scrollTo(0,0)}
document.querySelectorAll(".tab").forEach(el=>el.onclick=()=>setPage(el.dataset.page));window.addEventListener("hashchange",()=>setPage(location.hash.slice(1)));
document.addEventListener("keydown",e=>{if(page!=="simulation"||e.target.matches("input,button,textarea,select")||$("helpDialog").open)return;if(e.code==="Space"){e.preventDefault();shoot()}else if(!currentSim&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();setAngle(((state.angle+(e.key==="ArrowLeft"?-.5:.5)+180+360)%360)-180)}else if(e.key.toLowerCase()==="r")preset(layouts[state.preset]?state.preset:"open");else if(e.key.toLowerCase()==="u")undo()});
$("helpBtn").onclick=()=>$("helpDialog").showModal();$("closeHelp").onclick=$("helpDone").onclick=()=>$("helpDialog").close();
function renderHistory(){const body=$("historyBody");body.replaceChildren();$("historyEmpty").hidden=history.length!==0;for(const run of [...history].reverse()){const tr=document.createElement("tr");for(const value of [run.id,run.power+"%",run.angle+"°",run.spin,run.distance+" px",run.rails,run.pocketed,run.first==="None"?"None":"Ball "+run.first]){const td=document.createElement("td");td.textContent=value;tr.append(td)}body.append(tr)}}
function download(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
$("exportCSV").onclick=()=>download("cuelab-experiments.csv",["shot,power_percent,aim_degrees,spin,cue_distance_px,rail_hits,pocketed,first_contact",...history.map(s=>[s.id,s.power,s.angle,s.spin,s.distance,s.rails,s.pocketed,s.first].join(","))].join("\n"),"text/csv");
$("clearHistory").onclick=()=>{if(history.length&&confirm("Clear all recorded shots?")){history=[];try{localStorage.removeItem("cuelab-history")}catch(e){}renderHistory()}};
const imageCanvas=$("imageCanvas"),ic=imageCanvas.getContext("2d",{willReadFrequently:true});const source=document.createElement("canvas"),sc=source.getContext("2d",{willReadFrequently:true});
let points=[],detections=[],hasImage=false,selectedCue=-1;
const calNames=["Top-left inner corner","Top-right inner corner","Bottom-right inner corner","Bottom-left inner corner","Top-left pocket","Top-middle pocket","Top-right pocket","Bottom-right pocket","Bottom-middle pocket","Bottom-left pocket","First edge of ball","Opposite edge of same ball"];
function loadImage(img,w,h,autoPoints=null){
 const ratio=Math.min(1,1400/Math.max(w,h));source.width=Math.round(w*ratio);source.height=Math.round(h*ratio);sc.drawImage(img,0,0,source.width,source.height);imageCanvas.width=source.width;imageCanvas.height=source.height;
 points=autoPoints?autoPoints.map(p=>({x:p[0]*ratio,y:p[1]*ratio})):[];detections=[];selectedCue=-1;hasImage=true;$("imageEmpty").hidden=true;imageCanvas.hidden=false;updateCal()
}
$("imageFile").onchange=e=>{const file=e.target.files[0];if(!file)return;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{loadImage(img,img.naturalWidth,img.naturalHeight);URL.revokeObjectURL(url);e.target.value=""};img.onerror=()=>{URL.revokeObjectURL(url);alert("This image could not be read. Try a PNG or JPEG.")};img.src=url};
function sample(){if(currentSim){alert("Wait for the current shot to finish.");return}drawTable();layouts.open.balls.forEach(drawBall);loadImage(canvas,W,H,[[L,T],[X,T],[X,B],[L,B],...pockets,[245-R,385],[245+R,385]]);draw();detect()}
$("sampleBtn").onclick=$("emptySample").onclick=sample;
function drawCal(){
 if(!hasImage)return;
 ic.clearRect(0,0,imageCanvas.width,imageCanvas.height);ic.drawImage(source,0,0);
 const scale=Math.max(1,imageCanvas.width/1000);ic.save();ic.lineWidth=2.3*scale;
 if(points.length>1){ic.beginPath();points.slice(0,4).forEach((p,i)=>i?ic.lineTo(p.x,p.y):ic.moveTo(p.x,p.y));if(points.length>=4)ic.closePath();ic.setLineDash([8*scale,6*scale]);ic.strokeStyle="#f6d779";ic.stroke();ic.setLineDash([])}
 for(let i=0;i<points.length;i++){const p=points[i];ic.beginPath();ic.arc(p.x,p.y,5*scale,0,Math.PI*2);ic.fillStyle="#f6d779";ic.fill();ic.strokeStyle="#17232b";ic.stroke();ic.font="bold "+Math.round(12*scale)+"px system-ui";ic.fillStyle="#fff3c4";ic.strokeStyle="#09151d";ic.lineWidth=3;ic.strokeText(String(i+1),p.x+8*scale,p.y-8*scale);ic.fillText(String(i+1),p.x+8*scale,p.y-8*scale)}
 if(points.length===12){ic.beginPath();ic.moveTo(points[10].x,points[10].y);ic.lineTo(points[11].x,points[11].y);ic.strokeStyle="#ffe09c";ic.lineWidth=2;ic.stroke()}
 for(let i=0;i<detections.length;i++){const d=detections[i];if(d.excluded)continue;ic.beginPath();ic.arc(d.x,d.y,d.r+3,0,Math.PI*2);ic.strokeStyle=i===selectedCue?"#f6d779":"#9ef5c5";ic.lineWidth=2.2*scale;ic.stroke();ic.font="bold "+Math.round(12*scale)+"px system-ui";ic.fillStyle=i===selectedCue?"#f6d779":"#b9ffda";ic.fillText(i===selectedCue?"CUE":String(i+1),d.x+d.r+4,d.y-d.r-3)}
 ic.restore()
}
function updateCal(){
 const n=points.length;
 $("calStatus").textContent=!hasImage?"No image":n===12?"Calibrated":n+"/12 points";
 $("calHint").textContent=!hasImage?"Load an image to begin.":n===12?"Calibration complete. Run detection to find ball candidates.":"Click: "+calNames[n]+".";
 for(const [id,start,end] of [["stepCorners",0,4],["stepPockets",4,10],["stepRadius",10,12]]){const el=$(id);el.classList.toggle("active",hasImage&&n>=start&&n<end);el.classList.toggle("done",n>=end)}
 $("calUndo").disabled=!n;$("calReset").disabled=!hasImage;$("detectBtn").disabled=n!==12;$("exportCal").disabled=n!==12;$("importBtn").disabled=!detections.some((b,i)=>i===selectedCue&&!b.excluded);
 drawCal();renderDetections()
}
imageCanvas.addEventListener("click",e=>{if(!hasImage||points.length>=12)return;const p=pointerPoint(e,imageCanvas);points.push(p);detections=[];selectedCue=-1;updateCal()});
$("calUndo").onclick=()=>{points.pop();detections=[];selectedCue=-1;updateCal()};$("calReset").onclick=()=>{points=[];detections=[];selectedCue=-1;updateCal()};
$("sensitivity").oninput=e=>$("sensitivityVal").textContent=e.target.value;
function getCalibration(){let r=distance(points[10].x,points[10].y,points[11].x,points[11].y)/2;return {corners:points.slice(0,4),pockets:points.slice(4,10),radius:r,width:source.width,height:source.height}}
function inside(x,y,corners){let sign=0;for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];let cross=(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);if(Math.abs(cross)<.0001)continue;const s=Math.sign(cross);if(sign!==0&&s!==sign)return false;sign=s}return true}
function detect(){
 if(points.length!==12)return;
 const c=getCalibration(),r=c.radius,w=source.width,h=source.height;
 if(!Number.isFinite(r)||r<2||r>Math.min(w,h)/6){alert("The diameter is not plausible. Recalibrate the two ball edges.");return}
 const xs=c.corners.map(p=>p.x),ys=c.corners.map(p=>p.y),x0=clamp(Math.floor(Math.min(...xs)),0,w-1),x1=clamp(Math.ceil(Math.max(...xs)),0,w-1),y0=clamp(Math.floor(Math.min(...ys)),0,h-1),y1=clamp(Math.ceil(Math.max(...ys)),0,h-1);
 if(x1-x0<r*8||y1-y0<r*4){alert("Table corner calibration is too small. Click the four inner corners again.");return}
 const p=sc.getImageData(0,0,w,h).data,counts=new Map();
 for(let y=y0+3;y<y1-3;y+=4)for(let x=x0+3;x<x1-3;x+=4){if(!inside(x,y,c.corners))continue;const i=4*(y*w+x),key=(Math.round(p[i]/16)<<10)+(Math.round(p[i+1]/16)<<5)+Math.round(p[i+2]/16);let s=counts.get(key);if(s){s[0]++;s[1]+=p[i];s[2]+=p[i+1];s[3]+=p[i+2]}else counts.set(key,[1,p[i],p[i+1],p[i+2]])}
 let base=[1,30,104,82];for(const value of counts.values())if(value[0]>base[0])base=value;
 const bg=[base[1]/base[0],base[2]/base[0],base[3]/base[0]];
 const threshold=100-(+$("sensitivity").value)*.68,mask=new Uint8Array(w*h),expected=Math.PI*r*r;
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){if(!inside(x,y,c.corners))continue;const k=y*w+x,i=k*4;
  if(c.pockets.some(q=>distance(q.x,q.y,x,y)<r*1.8))continue;
  const rr=p[i],gg=p[i+1],bb=p[i+2];const diff=Math.hypot(rr-bg[0],gg-bg[1],bb-bg[2]);if(diff>threshold)mask[k]=1;
 }
 const stack=new Int32Array(w*h);let found=[];
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){let start=y*w+x;if(!mask[start])continue;
  let head=0,tail=1;stack[0]=start;mask[start]=0;let minX=x,maxX=x,minY=y,maxY=y,sx=0,sy=0,red=0,green=0,blue=0,per=0;
  while(head<tail){const k=stack[head++],xx=k%w,yy=(k/w)|0;sx+=xx;sy+=yy;minX=Math.min(minX,xx);maxX=Math.max(maxX,xx);minY=Math.min(minY,yy);maxY=Math.max(maxY,yy);red+=p[4*k];green+=p[4*k+1];blue+=p[4*k+2];
   if(xx>0&&mask[k-1]){mask[k-1]=0;stack[tail++]=k-1}if(xx<w-1&&mask[k+1]){mask[k+1]=0;stack[tail++]=k+1}if(yy>0&&mask[k-w]){mask[k-w]=0;stack[tail++]=k-w}if(yy<h-1&&mask[k+w]){mask[k+w]=0;stack[tail++]=k+w}
  }
  const area=tail,bw=maxX-minX+1,bh=maxY-minY+1,fill=area/(bw*bh),aspect=Math.min(bw,bh)/Math.max(bw,bh);
  if(area<expected*.33||area>expected*2.0||fill<.46||aspect<.65||bw>r*3.05||bh>r*3.05)continue;
  const cx=sx/area,cy=sy/area;if(found.some(d=>distance(cx,cy,d.x,d.y)<r*1.45))continue;
  const rgb=[red/area,green/area,blue/area].map(Math.round),light=(rgb[0]+rgb[1]+rgb[2])/3,chroma=Math.max(...rgb)-Math.min(...rgb),confidence=clamp((aspect*.43+Math.min(1,area/expected)*.28+Math.min(1,fill/.78)*.29),0,1);
  found.push({x:cx,y:cy,r:Math.max(bw,bh)/2,rgb,light,chroma,confidence,excluded:false});
 }
 found.sort((a,b)=>a.y-b.y||a.x-b.x);
 detections=found;let cueScore=-Infinity;selectedCue=-1;for(let i=0;i<found.length;i++){const d=found[i];const score=d.light-d.chroma*.85;if(d.light>135&&score>cueScore){selectedCue=i;cueScore=score}}
 $("calHint").textContent=found.length?found.length+" candidates found. Choose the cue ball and exclude false detections.":"No circles found. Try changing sensitivity or calibrating a clearer image.";
 drawCal();renderDetections();$("importBtn").disabled=selectedCue<0
}
$("detectBtn").onclick=detect;
function renderDetections(){
 const result=$("detectResults");result.replaceChildren();$("detectCount").textContent=detections.length?detections.filter(d=>!d.excluded).length+" included • "+detections.length+" detected":"No results yet";
 if(!detections.length){result.className="empty-result";result.textContent=hasImage&&points.length===12?"No candidates to display. Run detection or adjust the sensitivity.":"Calibrate the image and run detection to inspect ball positions.";return}
 result.className="detection-grid";detections.forEach((d,i)=>{const item=document.createElement("div");item.className="candidate";item.style.flexWrap="wrap";if(d.excluded)item.style.opacity=".5";const swatch=document.createElement("i");swatch.style.background="rgb("+d.rgb.join(",")+")";item.append(swatch);const body=document.createElement("div");body.textContent=i===selectedCue?"Cue ball":"Candidate "+(i+1);const small=document.createElement("small");small.textContent=Math.round(d.x)+", "+Math.round(d.y)+" px";body.append(small);item.append(body);const actions=document.createElement("div");actions.style.cssText="display:flex;gap:10px;width:100%;margin-top:4px";const cue=document.createElement("button");cue.className="text-btn";cue.textContent=i===selectedCue?"Selected":"Set cue";cue.disabled=d.excluded||i===selectedCue;cue.onclick=()=>{selectedCue=i;updateCal()};const exclude=document.createElement("button");exclude.className="text-btn";exclude.textContent=d.excluded?"Include":"Exclude";exclude.onclick=()=>{d.excluded=!d.excluded;if(d.excluded&&selectedCue===i)selectedCue=-1;updateCal()};actions.append(cue,exclude);item.append(actions);result.append(item)})
}
function inverseBilinear(point,c){
 const [a,b,d,e]=c;
 let u=.5,v=.5;
 for(let k=0;k<12;k++){const x=a.x*(1-u)*(1-v)+b.x*u*(1-v)+d.x*u*v+e.x*(1-u)*v;const y=a.y*(1-u)*(1-v)+b.y*u*(1-v)+d.y*u*v+e.y*(1-u)*v;
 const xu=(b.x-a.x)*(1-v)+(d.x-e.x)*v,yu=(b.y-a.y)*(1-v)+(d.y-e.y)*v,xv=(e.x-a.x)*(1-u)+(d.x-b.x)*u,yv=(e.y-a.y)*(1-u)+(d.y-b.y)*u,det=xu*yv-xv*yu;if(Math.abs(det)<1e-9)break;
 const ex=point.x-x,ey=point.y-y;u+=(ex*yv-ey*xv)/det;v+=(xu*ey-yu*ex)/det;
 }
 return [clamp(u,0,1),clamp(v,0,1)]
}
$("importBtn").onclick=()=>{if(selectedCue<0||currentSim)return;const c=getCalibration();const chosen=detections.filter(d=>!d.excluded),cue=detections[selectedCue];if(cue.excluded)return;let ballId=1;state.balls=chosen.map(d=>{const uv=inverseBilinear(d,c.corners);const x=clamp(L+uv[0]*(X-L),L+R,X-R),y=clamp(T+uv[1]*(B-T),T+R,B-R);return b(d===cue?0:ballId++,x,y,d===cue?"#f5f6ee":"rgb("+d.rgb.join(",")+")")});state.angle=-10;state.preset="imported";state.mode="aim";backup=null;sync();updatePrediction();setPage("simulation")};
$("exportCal").onclick=()=>{if(points.length===12)download("cuelab-calibration.json",JSON.stringify({...getCalibration(),detections:detections.map((d,i)=>({...d,cue:i===selectedCue}))},null,2),"application/json")};
sync();updatePrediction();setPage(location.hash.slice(1)||"simulation");renderHistory();

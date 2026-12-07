(() => {
  const map=document.querySelector('#world-lights');if(!map)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),label=document.querySelector('.city-light-label');
  const interactive=matchMedia('(hover:hover) and (pointer:fine)').matches;
  map.className='night-world';const base=document.createElement('div');base.className='night-base';map.append(base);const details=document.createElement('canvas');details.className='night-details';map.append(details);const context=details.getContext('2d');
  // Two cached photo layers: a permanent Moroccan constellation and a finite dawn.
  const home=document.createElement('div'),dawn=document.createElement('div');
  home.className='night-morocco';dawn.className='night-dawn';for(const layer of [home,dawn]){const photo=document.createElement('div');photo.className='night-dawn-photo';layer.append(photo);}map.insertBefore(home,details);map.insertBefore(dawn,details);
  let dawnStarted=performance.now(),dawnFrame=0,dawnLast=0,dawnComplete=reduced.matches;
  const duration=10500;
  const morocco=[[-9.5981,30.4278],[-7.5898,33.5731],[-6.8498,34.0209],[-8.0089,31.6295],[-5.0033,34.0181],[-5.8340,35.7595],[-1.9114,34.6814]];
  function dawnGeometry(){
    const x=left+(-9.5981+180)/360*mapWidth,y=top+(90-30.4278)/360*mapWidth;
    dawn.style.setProperty('--dawn-x',x+'px');dawn.style.setProperty('--dawn-y',y+'px');
    const spots=morocco.map(([lon,lat])=>{const px=left+(lon+180)/360*mapWidth,py=top+(90-lat)/360*mapWidth,r=Math.max(8,mapWidth*.008);return 'radial-gradient(circle '+r+'px at '+px+'px '+py+'px, #000 15%, #000b 45%, transparent 100%)';}).join(',');
    home.style.maskImage=spots;home.style.webkitMaskImage=spots;
    if(dawnComplete){dawn.style.maskImage='none';dawn.style.webkitMaskImage='none';}
  }
  function illuminate(now){dawnFrame=0;if(document.hidden||dawnComplete)return;
    if(now-dawnLast<33){dawnFrame=requestAnimationFrame(illuminate);return;}dawnLast=now;
    const progress=Math.min(1,(now-dawnStarted)/duration),ease=progress*progress*(3-2*progress);
    const x=left+(-9.5981+180)/360*mapWidth,y=top+(90-30.4278)/360*mapWidth;
    const reach=Math.max(Math.hypot(x,y),Math.hypot(width-x,y),Math.hypot(x,height-y),Math.hypot(width-x,height-y));
    const edge=35+ease*(reach+180),soft=Math.max(55,mapWidth*.09);
    const mask='radial-gradient(circle at '+x+'px '+y+'px, #000 0px, #000 '+Math.max(0,edge-soft)+'px, transparent '+edge+'px)';
    dawn.style.maskImage=mask;dawn.style.webkitMaskImage=mask;
    if(progress<1)dawnFrame=requestAnimationFrame(illuminate);else{dawnComplete=true;dawnGeometry();map.classList.add('dawn-complete');}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(dawnFrame)cancelAnimationFrame(dawnFrame);dawnFrame=0;}else if(!dawnComplete){dawnStarted=performance.now();dawnFrame=requestAnimationFrame(illuminate);}});
  reduced.addEventListener('change',()=>{if(reduced.matches){dawnComplete=true;cancelAnimationFrame(dawnFrame);dawnGeometry();}});
  let width=innerWidth,height=innerHeight,mapWidth,left,top,cities=[],buckets=new Map(),beam,texture,frame=0,last=0,enabled=false;
  let target={x:-500,y:-500},position={...target};const radius=240,cell=48;
  if(interactive){beam=document.createElement('div');texture=document.createElement('div');beam.className='night-beam';texture.className='night-beam-texture';beam.append(texture);map.append(beam);}
  function index(){drawAtlas();buckets=new Map();for(const c of cities){const [lon,lat]=c.coordinates,x=left+(lon+180)/360*mapWidth,y=top+(90-lat)/360*mapWidth;if(x<0||x>width||y<0||y>height)continue;const key=`${Math.floor(x/cell)},${Math.floor(y/cell)}`;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push({...c,x,y});}}
  function drawAtlas(){
    const ratio=Math.min(devicePixelRatio||1,1.5);details.width=Math.round(width*ratio);details.height=Math.round(height*ratio);context.setTransform(ratio,0,0,ratio,0,0);
    const project=(lon,lat)=>[left+(lon+180)/360*mapWidth,top+(90-lat)/360*mapWidth];
    context.lineWidth=.5;context.strokeStyle='rgba(135,171,225,.11)';context.setLineDash([2,7]);context.beginPath();
    for(let lon=-180;lon<=180;lon+=30){const [x]=project(lon,0);context.moveTo(x,top);context.lineTo(x,top+mapWidth/2);}
    for(let lat=-60;lat<=60;lat+=30){const [x,y]=project(-180,lat);context.moveTo(x,y);context.lineTo(x+mapWidth,y);}context.stroke();context.setLineDash([]);
    for(const city of cities){const [x,y]=project(...city.coordinates);if(x<0||x>width||y<0||y>height)continue;
      const major=city.rank<=2,r=major?.65:.35,halo=major?3.5:1.8;
      const glow=context.createRadialGradient(x,y,0,x,y,halo);glow.addColorStop(0,major?'rgba(186,217,255,.27)':'rgba(255,222,162,.12)');glow.addColorStop(1,'transparent');context.fillStyle=glow;context.fillRect(x-halo,y-halo,halo*2,halo*2);
      context.fillStyle=major?'rgba(218,235,255,.6)':'rgba(255,228,177,.36)';context.beginPath();context.arc(x,y,r,0,Math.PI*2);context.fill();
    }
    const [x,y]=project(-9.5981,30.4278);context.strokeStyle='rgba(150,190,255,.65)';context.lineWidth=.8;context.beginPath();context.arc(x,y,7,0,Math.PI*2);context.stroke();context.fillStyle='#c6deff';context.beginPath();context.arc(x,y,1.8,0,Math.PI*2);context.fill();context.font='10px "DM Sans",sans-serif';context.fillStyle='rgba(198,220,255,.8)';context.fillText('AGADIR · HOME',x+13,y+3);
  }
  function resize(){width=innerWidth;height=innerHeight;mapWidth=width<700?width*1.8:width*1.12;left=(width-mapWidth)/2;top=height*.48-mapWidth/4;for(const [key,value]of Object.entries({'width':mapWidth,'height':mapWidth/2,'left':left,'top':top}))map.style.setProperty(`--map-${key}`,`${value}px`);if(texture){texture.style.width=`${width}px`;texture.style.height=`${height}px`;}index();dawnGeometry();}
  function showLabel(){let nearest,limit=324;const bx=Math.floor(target.x/cell),by=Math.floor(target.y/cell);for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const c of buckets.get(`${bx+dx},${by+dy}`)||[]){const d=(c.x-target.x)**2+(c.y-target.y)**2;if(d<limit){limit=d;nearest=c;}}if(!nearest){label.style.opacity='0';return;}const [lon,lat]=nearest.coordinates;label.textContent=`${nearest.name} · ${Math.abs(lat).toFixed(2)}° ${lat>=0?'N':'S'} / ${Math.abs(lon).toFixed(2)}° ${lon>=0?'E':'W'}`;label.style.left=`${Math.min(width-260,Math.max(15,nearest.x+16))}px`;label.style.top=`${Math.max(15,nearest.y-25)}px`;label.style.opacity='1';}
  function render(now){frame=0;if(!enabled||document.hidden)return;if(now-last<30){frame=requestAnimationFrame(render);return;}last=now;const ease=reduced.matches?1:.32;position.x+=(target.x-position.x)*ease;position.y+=(target.y-position.y)*ease;beam.style.transform=`translate3d(${position.x-radius}px,${position.y-radius}px,0)`;texture.style.transform=`translate3d(${radius-position.x}px,${radius-position.y}px,0)`;showLabel();if(Math.hypot(target.x-position.x,target.y-position.y)>.35)frame=requestAnimationFrame(render);}
  function schedule(){if(!frame)frame=requestAnimationFrame(render);}
  function hide(){enabled=false;map.classList.remove('beam-on');label.style.opacity='0';if(frame)cancelAnimationFrame(frame);frame=0;}
  if(interactive){addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;if(e.target.closest?.('.arcade,.services,.contact,.visual-stage,dialog,.nav,.project-art')){hide();return;}target={x:e.clientX,y:e.clientY};if(!enabled){position={...target};enabled=true;map.classList.add('beam-on');}schedule();},{passive:true});document.addEventListener('pointerleave',hide);addEventListener('blur',hide);document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();});}
  const load=()=>fetch(new URL('assets/world-cities.json',document.querySelector('script[src*="world-lights-fast"]').src)).then(r=>r.json()).then(data=>{cities=data;index();}).catch(()=>{});if('requestIdleCallback'in window)requestIdleCallback(load,{timeout:2500});else setTimeout(load,1500);
  let resizeFrame=0;addEventListener('resize',()=>{if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;resize();if(enabled)schedule();});},{passive:true});resize();if(!dawnComplete)dawnFrame=requestAnimationFrame(illuminate);
})();

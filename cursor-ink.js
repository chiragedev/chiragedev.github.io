(() => {
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  // The cursor stays exactly under the pointer; only its halo gently follows.
  if(matchMedia('(hover:hover) and (pointer:fine)').matches){
    const bulb=document.createElement('div'),aura=document.createElement('div');
    bulb.className='bulb-cursor';aura.className='bulb-aura';bulb.setAttribute('aria-hidden','true');aura.setAttribute('aria-hidden','true');
    bulb.innerHTML='<svg viewBox="0 0 32 40" fill="none"><path d="M9 25c0-4-6-6-6-13a13 13 0 1 1 26 0c0 7-6 9-6 13Z" fill="#ffe4a8" fill-opacity=".16" stroke="#ffe6af" stroke-width="1.6"/><path d="m12 12 4 6 4-6m-4 6v9M10 29h12M11 33h10M13 37h6" stroke="#ffecc1" stroke-width="1.6" stroke-linecap="round"/></svg>';
    document.body.append(aura,bulb);
    let target={x:-500,y:-500},position={...target},frame=0,visible=false;
    function draw(){frame=0;const lerp=motion.matches?1:.18;position.x+=(target.x-position.x)*lerp;position.y+=(target.y-position.y)*lerp;aura.style.transform=`translate3d(${position.x}px,${position.y}px,0)`;if(visible&&Math.hypot(target.x-position.x,target.y-position.y)>.15)frame=requestAnimationFrame(draw);}
    addEventListener('pointermove',event=>{if(event.pointerType!=='mouse')return;const editing=event.target.closest('input,textarea,[contenteditable="true"],dialog');visible=!editing;document.documentElement.classList.toggle('bulb-active',visible);target={x:event.clientX,y:event.clientY};bulb.style.transform=`translate3d(${target.x}px,${target.y}px,0)`;bulb.classList.toggle('over-link',!!event.target.closest('a,button,[role="button"]'));if(!frame)frame=requestAnimationFrame(draw);},{passive:true});
    document.addEventListener('pointerleave',()=>{visible=false;document.documentElement.classList.remove('bulb-active');});
    addEventListener('blur',()=>{visible=false;document.documentElement.classList.remove('bulb-active');});
    addEventListener('pointerdown',()=>bulb.classList.add('bulb-pressed'),{passive:true});addEventListener('pointerup',()=>bulb.classList.remove('bulb-pressed'),{passive:true});
  }
  // Four brief passages, each written once. Original semantics remain available.
  if(motion.matches||!('IntersectionObserver' in window))return;
  const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
    if(!entry.isIntersecting)return;observer.unobserve(entry.target);const element=entry.target;
    const visual=document.createElement('span');visual.className='ai-ink';visual.setAttribute('aria-hidden','true');visual.innerHTML=element.innerHTML;const originalMarkup=element.innerHTML;
    const accessible=document.createElement('span');accessible.className='sr-only';accessible.textContent=element.textContent;
    const walker=document.createTreeWalker(visual,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    let index=0;nodes.forEach(node=>{const fragment=document.createDocumentFragment();Array.from(node.textContent).forEach(character=>{const span=document.createElement('span');span.className='ink-character';span.textContent=character;span.style.setProperty('--ink-delay',`${index++*12}ms`);fragment.append(span);});node.replaceWith(fragment);});
    element.replaceChildren(accessible,visual);
    const finish=()=>{element.classList.remove('ink-writing');visual.innerHTML=originalMarkup;};
    element.classList.add('ink-writing');setTimeout(finish,index*12+400);
    motion.addEventListener('change',()=>{if(motion.matches)finish();},{once:true});
  }),{threshold:.7});
  document.querySelectorAll('.intro-foot p,.security-heading>p:last-child,.experience-intro>p:last-child,.contact-bottom p').forEach(element=>observer.observe(element));
})();

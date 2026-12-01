(() => {
  const section=document.querySelector('#arcade');if(!section)return;let loaded=false;
  function load(){if(loaded)return;loaded=true;const css=document.createElement('link');css.rel='stylesheet';css.href='arcade.css';document.head.append(css);const script=document.createElement('script');script.src='arcade.js';script.onerror=()=>{loaded=false;section.dataset.gameLoad='retry';};document.head.append(script);}
  if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){load();observer.disconnect();}},{rootMargin:'300px'});observer.observe(section);}else load();
  section.addEventListener('pointerdown',load,{once:true,passive:true});section.addEventListener('focusin',load,{once:true});
})();

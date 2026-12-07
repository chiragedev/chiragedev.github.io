'use strict';
window.Demo = (()=>{
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const id=()=>crypto.randomUUID();
  const date=value=>new Date(value).toLocaleDateString('en',{month:'short',day:'numeric',year:'numeric'});
  let timer;
  function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,3500);}
  function storage(key,seed,validate){let state;let persistent=true;try{const raw=JSON.parse(localStorage.getItem(key));state=validate(raw)?raw:seed();}catch{state=seed();}
    function save(){try{localStorage.setItem(key,JSON.stringify(state));}catch{persistent=false;document.querySelector('#storage-warning').hidden=false;}return persistent;}
    save();return {get data(){return state;},save,reset(){state=seed();save();},export(name){const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}};
  }
  function dialog(title,content){const d=document.querySelector('#editor');d.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button class="close-button" type="button" aria-label="Close dialog">×</button></div><div class="dialog-body">${content}</div>`;d.querySelector('.close-button').addEventListener('click',()=>d.close());d.showModal();return d;}
  function confirmAction(title,message,action){const d=dialog(title,`<p class="subtitle">${esc(message)}</p><div class="dialog-foot"><button type="button" data-cancel>Cancel</button><button class="primary" type="button" data-confirm>Confirm</button></div>`);d.querySelector('[data-cancel]').onclick=()=>d.close();d.querySelector('[data-confirm]').onclick=()=>{d.close();action();};}
  function shell({brand,mark,theme,notice}){document.body.className=theme||'';document.body.innerHTML=`<a href="#main" class="skip">Skip to content</a><header class="topbar"><div><a class="brand" href=""><i>${mark}</i> ${esc(brand)}</a><span class="demo-tag">WORKING PROTOTYPE</span></div><a class="back" href="../#work">Back to portfolio</a></header><p class="notice">${esc(notice)} Changes save on this browser. No account required.</p><p class="storage-warning" id="storage-warning" hidden>Browser storage is unavailable or full. You can keep using this session, but changes may not survive a reload. Export a copy to keep them.</p><main class="shell" id="main" tabindex="-1"></main><dialog id="editor" aria-labelledby="dialog-title"></dialog><div class="toast" id="toast" role="status" hidden></div>`;}
  function tools(store,name,render){const container=document.querySelector('#demo-tools');container.innerHTML=`<p>Yours to explore. Changes stay on this device.</p><div class="actions"><button type="button" data-export>Export data</button><button class="ghost" type="button" data-reset>Reset demo</button></div>`;container.querySelector('[data-export]').onclick=()=>store.export(name);container.querySelector('[data-reset]').onclick=()=>confirmAction('Reset this prototype?','This replaces the data in this browser with the original sample. Export it first if you want to keep it.',()=>{store.reset();render();toast('Demo restored.');});}
  const validText=(x,max=1000)=>typeof x==='string'&&x.length<=max;
  return {esc,id,date,toast,storage,dialog,confirmAction,shell,tools,validText};
})();

'use strict';
(()=>{
 const {esc,toast,storage,shell,tools,confirmAction}=Demo;
 shell({brand:'geopark buddy',mark:'◇',theme:'geo',notice:'We do not have permission to share the museum’s original app or data. This independent prototype uses illustrative maps, exhibits, and visit times.'});
 const stops=[{id:'earth',name:'Earth history gallery',type:'Earth history',time:12,x:190,y:155,description:'Follow a simple timeline from rock formation to the landscapes we see today.',detail:'Use the layers in a rock as a starting point for questions about how a landscape changed. This demo stop illustrates an educational gallery experience.'},{id:'fossils',name:'Fossil discovery',type:'Fossils',time:15,x:510,y:155,description:'Look closely at traces of ancient life and the stories they preserve.',detail:'Fossils are evidence of past life, including remains and traces such as footprints. This sample stop invites a closer look before continuing your visit.'},{id:'landscape',name:'Landscape lab',type:'Landscapes',time:10,x:510,y:365,description:'Explore how water, wind and time reshape the ground beneath us.',detail:'Erosion moves material and changes landforms over time. Imagine comparing a landscape before and after a long period of weathering and erosion.'},{id:'field',name:'Field notes corner',type:'Landscapes',time:8,x:190,y:365,description:'Pause, collect your observations and connect the ideas from your visit.',detail:'A field notebook records what you see, where you saw it and the questions it raises. Add a note to your plan so you can return to those questions later.'}];
 const questions=[{q:'Which rock type commonly preserves fossils?',choices:['Sedimentary rock','Fresh volcanic lava','Any polished crystal'],answer:0,why:'Sediments can bury and preserve remains or traces of life.'},{q:'What can reshape a landscape over time?',choices:['Only people','Water, wind and erosion','The name on a map'],answer:1,why:'Natural processes such as weathering and erosion continually reshape landforms.'},{q:'What does a fossil provide?',choices:['An exact weather forecast','A modern travel route','Evidence of past life'],answer:2,why:'Fossils help us study organisms and environments from the past.'}];
 const ids=new Set(stops.map(s=>s.id));
 const seed=()=>({version:1,bookmarks:[],plan:[],visited:[],note:'',answers:[]});
 const validElapsed = value => Number.isInteger(value) && value >= 0 && value <= 86400;
 const validStart = value => value === null || (Number.isSafeInteger(value) && value >= 0 && value <= Date.now());
 const validGuide = guide => guide === undefined || (
   guide && validIds(guide.route) && guide.route.length > 0 &&
   Number.isInteger(guide.index) && guide.index >= 0 && guide.index <= guide.route.length &&
   guide.logs && typeof guide.logs === 'object' && Object.entries(guide.logs).every(([id, log]) =>
     guide.route.includes(id) && log && validElapsed(log.seconds) &&
     typeof log.note === 'string' && log.note.length <= 1000 && typeof log.finished === 'boolean') &&
   validStart(guide.started) && (guide.index < guide.route.length || guide.started === null)
 );
 const validIds=x=>Array.isArray(x)&&x.length<=stops.length&&new Set(x).size===x.length&&x.every(v=>ids.has(v));
 const store=storage('archive-geopark-v1',seed,s=>s?.version===1&&validIds(s.bookmarks)&&validIds(s.plan)&&validIds(s.visited)&&typeof s.note==='string'&&s.note.length<=3000&&Array.isArray(s.answers)&&s.answers.length<=3&&s.answers.every(a=>Number.isInteger(a)&&a>=0&&a<=2)&&validGuide(s.guide));
 const photo=s=>`../assets/geopark/${['earth','landscape'].includes(s.id)?'mountains':'forest'}.jpg`;let zoom=1;
 let view='explore',selected='earth',search='',category='All';const main=document.querySelector('#main');
 function save(message){store.save();render();if(message)toast(message);}
 let ticker;
 function render(){
   clearInterval(ticker);
   const compact = view !== 'explore';
   main.innerHTML = `<header class="geo-header${compact ? ' geo-header-compact' : ''}">
     <div class="geo-header-copy"><p class="eyebrow">SAMPLE EXHIBITION</p><h1>Geopark Buddy</h1>
       <p class="subtitle">Explore the exhibits, plan a route and record what you discover along the way.</p>
       ${compact ? '' : '<button type="button" class="geo-hero-action" id="hero-plan">Plan a visit</button>'}
     </div><div class="geo-header-image" aria-hidden="true"><span>LANDSCAPE STUDY / UNSPLASH</span></div></header>
     <nav class="tabs" aria-label="Visit tools">
       ${[['explore','Exhibition map'],['plan',`My visit (${store.data.plan.length})`],['guide','Visit guide'],['bookmarks',`Saved (${store.data.bookmarks.length})`],['quiz','Quiz']].map(([key,label])=>`<button type="button" data-view="${key}" aria-current="${view===key?'page':'false'}">${label}</button>`).join('')}
     </nav><div id="geo-view"></div><div class="footer-tools" id="demo-tools"></div>`;
   main.querySelectorAll('[data-view]').forEach(button => button.onclick = () => show(button.dataset.view));
   main.querySelector('#hero-plan')?.addEventListener('click', () => {
     main.querySelector('#route-budget').focus();
     main.querySelector('#route-title').scrollIntoView({block:'center'});
   });
   tools(store,'geopark-visit-plan',render);
   ({explore, plan, guide, bookmarks, quiz})[view]();
 }
 function show(next) {
   view = next;
   render();
   main.querySelector(`[data-view="${next}"]`).focus({preventScroll:true});
 }
 function guideElapsed(visit, log) {
   const running = visit.started === null ? 0 : Math.floor((Date.now() - visit.started) / 1000);
   return Math.min(86400, (log?.seconds ?? 0) + Math.max(0, running));
 }
 function duration(seconds) {
   return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
 }
 function newGuide() {
   if (!store.data.plan.length) return;
   store.data.guide = {route:[...store.data.plan], index:0, logs:{}, started:null};
   store.save();
   show('guide');
 }
 function guide() {
   const container = main.querySelector('#geo-view');
   const visit = store.data.guide;
   if (!visit) {
     container.innerHTML = `<section class="panel geo-guide-empty"><h2>Follow your itinerary</h2>
       <p>Use the visit guide to time each stop, write field notes and keep a printable record.</p>
       <button class="primary" id="guide-start">${store.data.plan.length ? 'Start guided visit' : 'Build an itinerary'}</button></section>`;
     container.querySelector('#guide-start').onclick = store.data.plan.length ? newGuide : () => show('plan');
     return;
   }
   const current = stops.find(stop => stop.id === visit.route[visit.index]);
   const planned = visit.route.map(id => stops.find(stop => stop.id === id));
   const completed = planned.filter(stop => visit.logs[stop.id]?.finished);
   const total = planned.reduce((sum, stop) => sum + (visit.logs[stop.id]?.seconds ?? 0), 0);
   const reset = () => confirmAction('Start a new guided visit?', 'This replaces the current guide and its stop notes. Your saved itinerary is kept.', newGuide);
   if (!current) {
     container.innerHTML = `<section class="panel geo-guide-summary"><p class="eyebrow">FIELD REPORT</p><h2>Visit complete</h2>
       <p>${completed.length} of ${planned.length} stops visited · ${duration(total)} logged</p>
       <div class="actions"><button class="primary" id="guide-print">Print field report</button>
       <button id="guide-restart"${store.data.plan.length ? '' : ' disabled'}>Start a new visit</button></div></section>
       <ol class="geo-guide-journal">${planned.map(stop => {
         const log = visit.logs[stop.id];
         return `<li class="panel"><h3>${stop.name}</h3><p>${log?.finished ? 'Visited' : 'Skipped'} · ${duration(log?.seconds ?? 0)}</p>${log?.note ? `<p class="geo-field-note">${esc(log.note)}</p>` : ''}</li>`;
       }).join('')}</ol>`;
     container.querySelector('#guide-print').onclick = () => window.print();
     container.querySelector('#guide-restart').onclick = reset;
     return;
   }
   const log = visit.logs[current.id] ??= {seconds:0, note:'', finished:false};
   container.innerHTML = `<div class="geo-guide-grid"><article class="panel geo-guide-current">
     <div class="geo-guide-cover" data-topic="${current.id}"><p class="eyebrow">STOP ${visit.index + 1} OF ${planned.length}</p>
       <h2>${current.name}</h2></div>
     <div class="geo-guide-body"><p>${current.detail}</p>
       <div class="geo-guide-clock"><div><span>Time at this stop</span><strong id="guide-time">${duration(guideElapsed(visit, log))}</strong></div>
       <div class="actions"><button type="button" id="guide-timer">${visit.started === null ? (log.seconds ? 'Resume timer' : 'Start timer') : 'Pause timer'}</button></div></div>
       <progress id="guide-progress" aria-label="Viewing time compared to estimate" max="${current.time * 60}" value="${guideElapsed(visit, log)}"></progress>
       <p class="help">Suggested viewing time: ${current.time} min</p>
       <label for="guide-note">Field notes</label><textarea id="guide-note" maxlength="1000" placeholder="What stood out?">${esc(log.note)}</textarea>
       <div class="actions geo-guide-actions"><button type="button" class="primary" id="guide-finish">Mark visited and continue</button>
         <button type="button" id="guide-skip">Skip stop</button></div></div></article>
     <aside class="panel geo-guide-order"><h2>Visit route</h2><ol>${planned.map((stop, index) => `<li${index===visit.index ? ' aria-current="step"' : ''}><strong>${stop.name}</strong><span>${index < visit.index ? (visit.logs[stop.id]?.finished ? 'Visited' : 'Skipped') : index === visit.index ? 'Current stop' : `${stop.time} min`}</span></li>`).join('')}</ol>
     <button type="button" id="guide-restart"${store.data.plan.length ? '' : ' disabled'}>Start a new visit</button></aside></div>`;
   const clock = container.querySelector('#guide-time');
   const progress = container.querySelector('#guide-progress');
   if (visit.started !== null) ticker = setInterval(() => {
     const seconds = guideElapsed(visit, log);
     clock.textContent = duration(seconds);
     progress.value = seconds;
   }, 1000);
   container.querySelector('#guide-note').oninput = event => {
     log.note = event.target.value;
     store.save();
   };
   container.querySelector('#guide-timer').onclick = () => {
     if (visit.started === null) visit.started = Date.now();
     else {
       log.seconds = guideElapsed(visit, log);
       visit.started = null;
     }
     store.save();
     render();
     main.querySelector('#guide-timer').focus({preventScroll:true});
   };
   const advance = finished => {
     log.seconds = guideElapsed(visit, log);
     log.finished = finished;
     if (finished && !store.data.visited.includes(current.id)) store.data.visited.push(current.id);
     visit.started = null;
     visit.index++;
     store.save();
     show('guide');
   };
   container.querySelector('#guide-finish').onclick = () => advance(true);
   container.querySelector('#guide-skip').onclick = () => advance(false);
   container.querySelector('#guide-restart').onclick = reset;
 }
 function map(){
   const active=stops.find(s=>s.id===selected), boxW=700/zoom, boxH=480/zoom;
   const boxX=Math.max(0,Math.min(700-boxW,active.x-boxW/2)), boxY=Math.max(0,Math.min(480-boxH,active.y-boxH/2));
   const plan=store.data.plan.map(id=>stops.find(s=>s.id===id));
   let y=420;
   const path=plan.length?'M350 420 '+plan.map(stop=>{
     const dy=239;
     const segment='L350 '+y+' L350 '+dy+' L'+stop.x+' '+dy+' L'+stop.x+' '+(stop.y-12)+' L'+stop.x+' '+dy;
     y=dy;
     return segment;
   }).join(' '):'';
   const rooms=stops.map((s,index)=>{
    const left=s.x-125,top=s.y-78, visited=store.data.visited.includes(s.id), step=plan.indexOf(s)+1;
    const short=['Earth history','Fossil discovery','Landscape lab','Field notes'][index];
    return `<g class="map-stop ${selected===s.id?'selected':''}" tabindex="0" role="button" aria-pressed="${selected===s.id}" aria-label="Explore ${s.name}" data-stop="${s.id}"><rect class="geo-room" x="${left}" y="${top}" width="250" height="116" rx="14"/><text class="geo-room-number" x="${left+19}" y="${top+26}">0${index+1} / EXHIBIT</text><text class="geo-room-name" x="${left+19}" y="${top+98}">${short}</text><circle class="geo-pin" cx="${s.x}" cy="${s.y-12}" r="18"/><text class="geo-pin-number" x="${s.x}" y="${s.y-7}" text-anchor="middle">${visited?'✓':step||index+1}</text></g>`;
   }).join('');
   return `<section class="panel map-panel" aria-labelledby="geo-map-title"><div class="geo-map-toolbar"><div><p class="eyebrow">FLOOR 01 / SAMPLE LAYOUT</p><h2 id="geo-map-title">Exhibition map</h2></div><div class="map-controls"><button id="map-out" aria-label="Zoom out"${zoom===1?' disabled':''}>−</button><span aria-label="Zoom level">${Math.round(zoom*100)}%</span><button id="map-in" aria-label="Zoom in"${zoom>=1.6?' disabled':''}>+</button></div></div><svg class="museum-map" viewBox="${boxX} ${boxY} ${boxW} ${boxH}" role="group" aria-label="Interactive schematic museum map"><rect class="geo-floor" x="40" y="54" width="620" height="374" rx="28"/><path d="M350 82V422M54 239H645" class="geo-corridor"/><path d="M350 108V382M136 239H564" class="geo-corridor-center"/><text x="350" y="453" text-anchor="middle" class="geo-entrance">↑  ENTRANCE</text>${rooms}${path?`<path class="map-route" pointer-events="none" d="${path}"/>`:''}</svg><div class="geo-stop-list" role="group" aria-label="Choose an exhibit">${stops.map((s,i)=>`<button type="button" data-stop="${s.id}" aria-pressed="${selected===s.id}"><span>0${i+1}</span>${s.name}</button>`).join('')}</div><div class="map-legend"><span>Illustrative plan · Not to scale</span><span>${plan.length?'Dashed line: your route':'Select an exhibit to view details'}</span></div></section>`;
 }
 function card(s,full=false){const saved=store.data.bookmarks.includes(s.id),planned=store.data.plan.includes(s.id);return `<article class="place-card">${full?`<img class="story-cover" src="${photo(s)}" alt="Illustrative landscape, not a photograph of the museum"><p class="photo-note">Landscape inspiration · illustrative photograph</p>`:''}<span class="eyebrow">${s.type} · ${s.time} MIN STOP</span><h3>${s.name}</h3><p>${s.description}</p>${full?`<p>${s.detail}</p>`:''}<div class="actions"><button class="primary" data-plan="${s.id}"${planned?' disabled':''}>${planned?'Added to visit':'Add to my visit'}</button><button data-bookmark="${s.id}" aria-pressed="${saved}">${saved?'Saved':'Save stop'}</button>${!full?`<button data-details="${s.id}">Explore</button>`:''}</div></article>`;}
 function bind(){for(const [control,delta] of [['map-in',.2],['map-out',-.2]]){const button=main.querySelector('#'+control);if(!button)continue;button.onclick=()=>{zoom=Math.max(1,Math.min(1.6,Math.round((zoom+delta)*10)/10));render();const target=main.querySelector('#'+control);(target.disabled?main.querySelector(delta>0?'#map-out':'#map-in'):target).focus({preventScroll:true});};}main.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>confirmAction('Use this suggested visit?','This replaces the order of your current plan. Notes and visited stops are kept.',()=>{store.data.plan=b.dataset.route==='quick'?['earth','landscape']:stops.map(s=>s.id);view='plan';save('Suggested visit added.');}));main.querySelectorAll('[data-plan]').forEach(b=>b.onclick=()=>{if(!store.data.plan.includes(b.dataset.plan))store.data.plan.push(b.dataset.plan);save('Added to your visit.');});main.querySelectorAll('[data-bookmark]').forEach(b=>b.onclick=()=>{const stopId=b.dataset.bookmark;store.data.bookmarks=store.data.bookmarks.includes(stopId)?store.data.bookmarks.filter(x=>x!==stopId):[...store.data.bookmarks,stopId];save('Saved stops updated.');});main.querySelectorAll('[data-details]').forEach(b=>b.onclick=()=>{selected=b.dataset.details;view='explore';render();main.querySelector('#selected-exhibit').focus();});main.querySelectorAll('[data-stop]').forEach(b=>{const select=()=>{selected=b.dataset.stop;const fromMap=b.tagName.toLowerCase()==='g',hadFocus=document.activeElement===b;render();if(hadFocus)main.querySelector(`${fromMap?'svg g':'.geo-stop-list button'}[data-stop="${selected}"]`)?.focus({preventScroll:true});};b.onclick=select;if(b.tagName.toLowerCase()==='g')b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};});}
 const budgets = [15, 25, 35, 45];
 const interests = ['Any topic', 'Earth history', 'Fossils', 'Landscapes'];
 let routeBudget = 25, routeInterest = 'Any topic';
 function suggestRoute() {
   const candidates = [];
   for (let bits = 1; bits < (1 << stops.length); bits++) {
     const route = stops.filter((_, index) => bits & (1 << index));
     const minutes = route.reduce((sum, stop) => sum + stop.time, 0);
     const matches = route.filter(stop => stop.type === routeInterest).length;
     if (minutes <= routeBudget && (routeInterest === 'Any topic' || matches)) {
       route.sort((a, b) => Number(b.type === routeInterest) - Number(a.type === routeInterest));
       candidates.push({route, minutes, matches});
     }
   }
   return candidates.sort((a, b) => b.matches - a.matches || b.minutes - a.minutes || b.route.length - a.route.length)[0];
 }
 function routeBuilder() {
   return `<section class="panel geo-route-builder" aria-labelledby="route-title"><p class="eyebrow">CUSTOM ITINERARY</p><h2 id="route-title">Find a route that fits.</h2><p class="subtitle">Choose a time budget and a topic. Times cover the sample stops only, not walking or waiting.</p><div class="toolbar"><label>Viewing time limit <select id="route-budget">${budgets.map(n => `<option value="${n}"${n===routeBudget?' selected':''}>${n} minutes</option>`).join('')}</select></label><label>Start with <select id="route-interest">${interests.map(t => `<option${t===routeInterest?' selected':''}>${t}</option>`).join('')}</select></label></div><p class="help" id="route-result" role="status"></p><div class="actions"><button type="button" class="primary" id="apply-smart-route">Use suggested route</button></div></section>`;
 }
 function bindRouteBuilder() {
   const result = main.querySelector('#route-result'), button = main.querySelector('#apply-smart-route');
   function preview() {
     const choice = suggestRoute();
     button.disabled = !choice;
     result.textContent = choice ? `${choice.route.length} ${choice.route.length === 1 ? 'stop' : 'stops'} · ${choice.minutes} minutes: ${choice.route.map(stop => stop.name).join(' → ')}.` : 'No stops fit this topic and budget. Try a longer visit.';
   }
   main.querySelector('#route-budget').onchange = e => { routeBudget = Number(e.target.value); preview(); };
   main.querySelector('#route-interest').onchange = e => { routeInterest = e.target.value; preview(); };
   button.onclick = () => {
     const choice = suggestRoute();
     if (!choice) return;
     function apply() {
       store.data.plan = choice.route.map(stop => stop.id);
       view = 'plan';
       save('Suggested visit added.');
       main.querySelector('#visit-heading').focus();
     }
     if (store.data.plan.length) confirmAction('Replace your itinerary?', 'This replaces the stops and their order. Your notes, saved stops and visit progress are kept.', apply);
     else apply();
   };
   preview();
 }
 function explore(){document.querySelector('#geo-view').innerHTML=`<div class="split geo-map-layout">${map()}<aside id="selected-exhibit" aria-label="Selected exhibit" tabindex="-1"><p class="eyebrow geo-aside-label">SELECTED EXHIBIT</p>${card(stops.find(s=>s.id===selected),true)}</aside></div><section class="geo-planning" aria-label="Plan a visit">${routeBuilder()}<div class="panel geo-presets"><p class="eyebrow">READY-MADE ROUTES</p><h2>Start with a preset</h2><p class="subtitle">Take two highlights or start with every exhibit. Rearrange either route in My visit.</p><div class="actions"><button type="button" data-route="quick">Highlights <span>22 min</span></button><button type="button" data-route="full">Full exhibition <span>45 min</span></button></div></div></section><div class="geo-section-label"><p class="eyebrow">THE COLLECTION</p><h2>Browse all exhibits</h2></div><div class="toolbar"><label class="sr-only" for="place-search">Search museum stops</label><input type="search" id="place-search" placeholder="Find a stop or topic…" value="${esc(search)}"><label class="sr-only" for="place-category">Topic</label><select id="place-category">${['All','Earth history','Fossils','Landscapes'].map(c=>`<option${category===c?' selected':''}>${c}</option>`).join('')}</select></div><div class="place-grid" id="place-results"></div>`;main.querySelector('#place-search').oninput=e=>{search=e.target.value;drawPlaces();};main.querySelector('#place-category').onchange=e=>{category=e.target.value;drawPlaces();};drawPlaces();bind();bindRouteBuilder();}
 function drawPlaces(){main.querySelector('#place-results').innerHTML=stops.filter(s=>(category==='All'||s.type===category)&&`${s.name} ${s.description}`.toLowerCase().includes(search.toLowerCase())).map(s=>card(s)).join('')||'<p class="empty">No stops match that search. Try a different topic.</p>';bind();}
 function bookmarks(){document.querySelector('#geo-view').innerHTML=`<h2>A few things worth coming back to.</h2><div class="place-grid">${stops.filter(s=>store.data.bookmarks.includes(s.id)).map(s=>card(s)).join('')||'<p class="empty">No saved stops yet. Choose Save stop on the map to collect your favorites.</p>'}</div>`;bind();}
 function plan(){const planned=store.data.plan.map(id=>stops.find(s=>s.id===id)),visited=planned.filter(s=>store.data.visited.includes(s.id)).length,minutes=planned.reduce((sum,s)=>sum+s.time,0);document.querySelector('#geo-view').innerHTML=`<div class="split geo-itinerary-layout"><section class="panel geo-itinerary"><p class="eyebrow">MY ITINERARY</p><h2 id="visit-heading" tabindex="-1">Your personal visit</h2>${planned.length&&visited===planned.length?'<div class="passport">· Discovery passport complete. Every stop, a new perspective.</div>':''}<p class="subtitle">${planned.length} stops · ${minutes} minutes of illustrative viewing time · ${visited} visited</p><progress class="geo-plan-progress" aria-label="Visit progress" max="${planned.length || 1}" value="${visited}"></progress><div class="actions geo-plan-actions"><button type="button" class="primary" id="open-visit-guide"${!planned.length&&!store.data.guide?' disabled':''}>${store.data.guide?'Open visit guide':'Start guided visit'}</button><button type="button" id="print-visit-plan"${!planned.length?' disabled':''}>Print itinerary</button>${!planned.length?'<button type="button" id="choose-stop">Find a stop</button>':''}</div>${planned.map((s,index)=>`<article class="itinerary-row ${store.data.visited.includes(s.id)?'visited':''}"><span class="step-number">${index+1}</span><div><h3>${s.name}</h3><small>${s.type} · ${s.time} min</small></div><div class="actions"><button data-visited="${s.id}" aria-pressed="${store.data.visited.includes(s.id)}">${store.data.visited.includes(s.id)?'Visited':'Mark visited'}</button><button data-up="${s.id}" aria-label="Move ${s.name} earlier"${index===0?' disabled':''}>↑</button><button data-down="${s.id}" aria-label="Move ${s.name} later"${index===planned.length-1?' disabled':''}>↓</button><button data-remove="${s.id}" aria-label="Remove ${s.name}">×</button></div></article>`).join('')||'<p class="empty">Your itinerary is a blank page. Add a stop from Explore the map to get started.</p>'}<label>My field notes<textarea id="visit-note" maxlength="3000" placeholder="An observation, a question, something to revisit…">${esc(store.data.note)}</textarea></label><button id="save-note">Save notes</button><p class="help">Notes save when you choose Save notes. Timings are demo estimates, not official opening hours or walking directions.</p></section><aside>${map()}<div class="note-box">Reorder your stops using the earlier / later controls. The schematic route follows your chosen order.</div></aside></div>`;main.querySelector('#open-visit-guide').onclick=()=>store.data.guide ? show('guide') : newGuide();main.querySelector('#print-visit-plan').onclick=()=>window.print();main.querySelector('#choose-stop')?.addEventListener('click',()=>show('explore'));document.querySelector('#save-note').onclick=()=>{store.data.note=document.querySelector('#visit-note').value;store.save();toast('Field notes saved.');};main.querySelectorAll('[data-visited]').forEach(b=>b.onclick=()=>{const s=b.dataset.visited;store.data.visited=store.data.visited.includes(s)?store.data.visited.filter(v=>v!==s):[...store.data.visited,s];save('Visit progress saved.');});main.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{store.data.plan=store.data.plan.filter(s=>s!==b.dataset.remove);save('Stop removed from your visit.');});for(const [attribute,delta]of [['up',-1],['down',1]])main.querySelectorAll(`[data-${attribute}]`).forEach(b=>b.onclick=()=>{const index=store.data.plan.indexOf(b.dataset[attribute]),next=index+delta;if(next<0||next>=store.data.plan.length)return;[store.data.plan[index],store.data.plan[next]]=[store.data.plan[next],store.data.plan[index]];save('Visit order updated.');});bind();}
 function quiz(){const answered=store.data.answers.length,score=store.data.answers.reduce((sum,answer,index)=>sum+(answer===questions[index].answer?1:0),0),viewEl=document.querySelector('#geo-view');if(answered===questions.length){viewEl.innerHTML=`<section class="intro-card"><p class="eyebrow">CURIOSITY LOOKS GOOD ON YOU</p><h2>${score} / ${questions.length} discoveries made.</h2><p>You’ve completed the challenge. Revisit the explanations below or try again.</p><button id="quiz-reset">Try the challenge again</button></section><div class="list">${questions.map((q,index)=>`<article class="place-card"><h3>${q.q}</h3><p>Your answer: ${esc(q.choices[store.data.answers[index]])}</p><p><strong>${store.data.answers[index]===q.answer?'Correct.':'A new discovery:'}</strong> ${q.why}</p></article>`).join('')}</div>`;document.querySelector('#quiz-reset').onclick=()=>{store.data.answers=[];save();};return;}const q=questions[answered];viewEl.innerHTML=`<section class="panel"><p class="eyebrow">DISCOVERY ${answered+1} OF ${questions.length}</p><h2>${q.q}</h2><div class="list">${q.choices.map((c,index)=>`<button data-answer="${index}">${esc(c)}</button>`).join('')}</div><p class="help">Your progress is saved after each answer.</p></section>`;main.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{const answer=Number(b.dataset.answer);store.data.answers.push(answer);store.save();viewEl.innerHTML=`<section class="panel"><p class="eyebrow">${answer===q.answer?'THAT’S RIGHT':'SOMETHING NEW TO DISCOVER'}</p><h2>${esc(q.choices[q.answer])}</h2><p class="subtitle">${q.why}</p><button class="primary" id="quiz-next">${store.data.answers.length===questions.length?'See my results':'Next discovery'}</button></section>`;document.querySelector('#quiz-next').onclick=quiz;});}
 render();
})();

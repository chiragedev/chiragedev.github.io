(() => {
  'use strict';
  const root = document.querySelector('#arcade');
  const choices = [...root.querySelectorAll('.game-choice')];
  let selected = 'knife', inView = false;
  const canvas = root.querySelector('#knife-canvas'), ctx = canvas.getContext('2d');
  const overlay = root.querySelector('.game-overlay');
  const title = root.querySelector('#knife-message');
  const description = root.querySelector('#knife-description');
  const start = root.querySelector('#knife-start');
  const knifeStatus = root.querySelector('#knife-status');
  let best = 0;
  try { best = Number(localStorage.getItem('chirage-knife-best')) || 0; } catch {}
  let level = 1, score = 0, hits = [], angle = 0, time = 0, projectile = null, state = 'ready', particles = [], levelHits = 0;
  let last = 0, frame = 0, paused = false, sound = false, audio;
  const TAU = Math.PI * 2;
  const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  function stats() {
    root.querySelector('#knife-level').textContent = level;
    root.querySelector('#knife-score').textContent = score;
    root.querySelector('#knife-best').textContent = best;
  }
  function tone(frequency, duration = .08) {
    if (!sound) return;
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); const oscillator = audio.createOscillator(), gain = audio.createGain(); oscillator.connect(gain); gain.connect(audio.destination); oscillator.type = 'sine'; oscillator.frequency.value = frequency; gain.gain.setValueAtTime(.035, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration); oscillator.start(); oscillator.stop(audio.currentTime + duration); } catch {}
  }
  function begin(next = false) {
    if (!next) { level = 1; score = 0; }
    else level++;
    levelHits = 0; angle = 0; hits = level > 1 ? [0, Math.PI] : []; projectile = null; particles = []; state = 'playing'; paused = false;
    root.querySelector('#knife-pause').textContent = 'Pause'; overlay.hidden = true;
    knifeStatus.textContent = 'Tap the arena or press Space to throw. Avoid the blades.';
    stats(); canvas.focus({ preventScroll: true }); schedule();
  }
  function end(won) {
    state = won ? 'won' : 'lost'; projectile = null; overlay.hidden = false;
    title.textContent = won ? 'Clean finish.' : 'Timing is everything.';
    description.textContent = won ? `Stage ${level} complete. Ready for a faster spin?` : `${score} clean hits. Take a breath and find your rhythm.`;
    start.textContent = won ? 'Next stage' : 'Try again';
    knifeStatus.textContent = won ? 'Stage complete!' : 'You hit another blade. Try again.';
    tone(won ? 740 : 130, .2);
  }
  function throwKnife() { if (state !== 'playing' || paused || projectile) return; projectile = { y: 395 }; tone(330, .04); schedule(); }
  function knife(x, y, rotation, scale = 1) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(rotation); ctx.scale(scale,scale);
    ctx.fillStyle = '#dce7ff'; ctx.beginPath(); ctx.moveTo(0,-28); ctx.lineTo(7,-9); ctx.lineTo(5,13); ctx.lineTo(-5,13); ctx.lineTo(-7,-9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8597c9'; ctx.fillRect(-7,12,14,4); ctx.fillStyle = '#536db3'; ctx.fillRect(-4,16,8,19); ctx.fillStyle = '#9bb4ff'; ctx.fillRect(-4,32,8,4); ctx.restore();
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) { canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr); }
    ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h); ctx.save(); ctx.translate(w/2,0); ctx.scale(Math.min(w/380,1.2),h/430);
    const cy = 159, radius = 79;
    ctx.strokeStyle = '#39497055'; ctx.lineWidth = 1;
    [103,118].forEach(r => {ctx.beginPath();ctx.arc(0,cy,r,0,TAU);ctx.stroke();});
    ctx.save();ctx.translate(0,cy);ctx.rotate(angle);
    const fill = ctx.createRadialGradient(-20,-25,0,0,0,radius);fill.addColorStop(0,'#657fc3');fill.addColorStop(1,'#2a3c70');
    ctx.fillStyle=fill;ctx.shadowColor='#6987ec40';ctx.shadowBlur=25;ctx.beginPath();ctx.arc(0,0,radius,0,TAU);ctx.fill();ctx.shadowBlur=0;
    ctx.strokeStyle='#91a8e24d';[radius-10,radius-22,radius-35].forEach(r=>{ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.stroke();});
    ctx.fillStyle='#c4d4ff';ctx.font='500 28px Space Grotesk, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('c.',0,0);
    hits.forEach(a=>knife(Math.cos(a)*(radius+17),Math.sin(a)*(radius+17),a-Math.PI/2,.78));ctx.restore();
    if (state==='playing') knife(0,projectile ? projectile.y : 388,0,.9);
    const needed = 5 + Math.min(level,8);
    for(let i=0;i<needed;i++){ctx.fillStyle=i<levelHits?'#a5baff':'#3e4b6d';ctx.beginPath();ctx.arc((i-(needed-1)/2)*14,318,3,0,TAU);ctx.fill();}
    particles.forEach(p=>{ctx.globalAlpha=p.life;ctx.fillStyle='#b9ceff';ctx.fillRect(p.x,p.y,3,3);});ctx.restore();ctx.globalAlpha=1;
  }
  function loop(now) {
    frame=0;const dt=Math.min((now-last)/1000||0,.035);last=now;
    if(state==='playing'&&!paused&&inView&&selected==='knife'&&!document.hidden){
      time+=dt; angle+=(1.03+level*.16+Math.sin(time*1.3)*.4)*(level>3&&Math.sin(time*.65)<-.6?-1:1)*dt;
      if(projectile){projectile.y-=1050*dt;if(projectile.y<=266){
        const local=Math.PI/2-angle;
        if(hits.some(a=>Math.abs(wrap(a-local))<.205))end(false);
        else {hits.push(local);projectile=null;score++;levelHits++;tone(510+levelHits*35);if(score>best){best=score;try{localStorage.setItem('chirage-knife-best',String(best));}catch{}}stats();for(let i=0;i<12;i++)particles.push({x:0,y:242,vx:(Math.random()-.5)*160,vy:(Math.random()-.7)*180,life:1});if(levelHits>=5+Math.min(level,8))end(true);}
      }}
      particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=140*dt;p.life-=dt*2;});particles=particles.filter(p=>p.life>0);
    }draw();if(state==='playing'&&!paused&&inView&&selected==='knife'&&!document.hidden)schedule();
  }
  function schedule(){if(!frame){last=performance.now();frame=requestAnimationFrame(loop);}}
  start.addEventListener('click',()=>begin(state==='won'));
  root.querySelector('#knife-throw').addEventListener('click',throwKnife);
  canvas.addEventListener('pointerdown',event=>{event.preventDefault();canvas.focus({preventScroll:true});throwKnife();});
  canvas.addEventListener('keydown',event=>{if(event.code==='Space'||event.code==='Enter'){event.preventDefault();throwKnife();}});
  root.querySelector('#knife-pause').addEventListener('click',event=>{if(state!=='playing')return;paused=!paused;event.target.textContent=paused?'Resume':'Pause';knifeStatus.textContent=paused?'Paused. Resume when you are ready.':'Find your rhythm.';schedule();});
  root.querySelector('#knife-sound').addEventListener('click',event=>{sound=!sound;event.target.textContent=sound?'Sound on':'Sound off';event.target.setAttribute('aria-pressed',String(sound));tone(440);});
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(inView)schedule();},{threshold:.15}).observe(canvas);
  let arcadeVisible=false;const frostEmbed=root.querySelector('#frost-panel iframe');
  const syncFrost=()=>{try{frostEmbed.contentWindow?.setNativeForeground?.(arcadeVisible && selected==='frost' && !document.hidden);}catch{}};
  frostEmbed.addEventListener('load',syncFrost);new IntersectionObserver(entries=>{arcadeVisible=entries[0].isIntersecting;syncFrost();},{threshold:.05}).observe(root);document.addEventListener('visibilitychange',syncFrost);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  addEventListener('resize',()=>{draw();}); stats();draw();
  // Every shuffle is a sequence of valid moves, so every board is solvable.
  const goal=[1,2,3,4,5,6,7,8,0];
  let board=goal.slice(), opening=board.slice(), history=[], moves=0, seconds=0, puzzleStarted=false, solved=false, dailyDate=null, assisted=false;
  const grid=root.querySelector('.puzzle-board'),puzzleStatus=root.querySelector('#puzzle-status');
  const tiles=Array.from({length:9},(_,i)=>{const b=document.createElement('button');b.className='puzzle-tile';b.addEventListener('click',()=>move(i));grid.append(b);return b;});
  const neighbors=blank=>[blank-3,blank+3,blank%3>0?blank-1:-1,blank%3<2?blank+1:-1].filter(n=>n>=0&&n<9);
  const difficulty = root.querySelector('#puzzle-difficulty');
  const undo = root.querySelector('#puzzle-undo');
  const recordKey = 'taquin.records.v1';
  let records = {};
  try {
    const saved = JSON.parse(localStorage.getItem(recordKey) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) records = saved;
  } catch { /* Personal records are optional. */ }
  const record = document.createElement('p');
  record.className = 'puzzle-record';
  const dailyButton = document.createElement('button');
  dailyButton.type = 'button';
  dailyButton.className = 'arcade-button secondary';
  dailyButton.textContent = 'Daily puzzle';
  dailyButton.addEventListener('click', () => shuffle(new Date().toISOString().slice(0, 10)));
  root.querySelector('#puzzle-shuffle').after(dailyButton);
  puzzleStatus.before(record);
  const persistenceNote = document.createElement('span');
  persistenceNote.className = 'puzzle-persistence-note';
  persistenceNote.textContent = 'Only personal bests are saved when browser storage is available. Reloading resets the current board.';
  root.querySelector('#puzzle-panel .game-credit').append(persistenceNote);
  root.querySelector('#puzzle-panel .game-top h3').textContent = 'Taquin';
  function recordMode() { return dailyDate ? 'daily' : difficulty.value; }
  function getRecord() {
    const value = records[recordMode()];
    return value && Number.isInteger(value.moves) && value.moves > 0 && Number.isInteger(value.seconds) &&
      value.seconds >= 0 && (!dailyDate || value.date === dailyDate) ? value : null;
  }
  function paintRecord() {
    const label = dailyDate ? 'Daily puzzle · ' + dailyDate + ' UTC' : 'Personal best · ' + difficulty.selectedOptions[0].text;
    const best = getRecord();
    record.textContent = best ? label + ' · ' + best.moves + ' moves / ' + best.seconds + 's' : label + ' · No unassisted solve yet';
    dailyButton.setAttribute('aria-pressed', String(Boolean(dailyDate)));
  }
  function saveRecord() {
    if (assisted) return ' Hints or undo used.';
    const best = getRecord();
    if (best && (best.moves < moves || (best.moves === moves && best.seconds <= seconds))) return '';
    records[recordMode()] = { moves, seconds, date: dailyDate };
    try { localStorage.setItem(recordKey, JSON.stringify(records)); } catch { return ' Session best.'; }
    return ' New personal best.';
  }
  function dailyRandom(date) {
    let state = Number(date.replaceAll('-', ''));
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }
  function paint(){paintRecord();tiles.forEach((tile,i)=>{tile.textContent=board[i]||'';tile.disabled=board[i]===0;tile.setAttribute('aria-label',board[i]?`Move tile ${board[i]}`:'Empty space');tile.classList.remove('hint-tile');});root.querySelector('#puzzle-moves').textContent=moves;root.querySelector('#puzzle-time').textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;grid.classList.toggle('is-solved',solved);undo.disabled=history.length===0;}
  function resetBoard(note) {
    board=opening.slice(); history=[]; moves=seconds=0; puzzleStarted=solved=assisted=false;
    puzzleStatus.textContent=note; paint();
  }
  function shuffle(date = null){
    dailyDate = date;
    if (dailyDate) difficulty.value = 'standard';
    const random = dailyDate ? dailyRandom(dailyDate) : Math.random;
    const length={practice:8,standard:26,challenge:56}[difficulty.value]??26;
    let preferred;
    for(let attempt=0;attempt<9;attempt++){
      let previous=-1;
      const candidate=goal.slice();
      for(let i=0;i<length;i++){
        const blank=candidate.indexOf(0),options=neighbors(blank).filter(n=>n!==previous),next=options[Math.floor(random()*options.length)];
        [candidate[blank],candidate[next]]=[candidate[next],candidate[blank]];
        previous=blank;
      }
      if(!preferred || heuristic(candidate)>heuristic(preferred)) preferred=candidate;
      if(difficulty.value==='practice' && heuristic(preferred)>0) break;
    }
    opening=heuristic(preferred)>0?preferred:[1,2,3,4,5,6,7,0,8];
    const label = dailyDate ? 'Daily' : difficulty.options[difficulty.selectedIndex].text;
    resetBoard(label+' board. Arrange 1–8 in order by moving a tile beside the empty space.');
  }
  function move(index){if(solved)return;const blank=board.indexOf(0);if(!neighbors(blank).includes(index)){puzzleStatus.textContent='Choose a tile next to the empty space.';return;}history.push(board.slice());[board[index],board[blank]]=[board[blank],board[index]];moves++;puzzleStarted=true;solved=board.every((v,i)=>v===goal[i]);puzzleStatus.textContent=solved?`Puzzle solved in ${moves} moves and ${seconds} seconds.${saveRecord()}`:'Tile moved.';paint();tiles[blank].focus({preventScroll:true});}
  undo.addEventListener('click',()=>{
    if(!history.length) return;
    board=history.pop(); moves--; solved=false; assisted=true; puzzleStatus.textContent='Last move undone.'; paint();
    if(undo.disabled) root.querySelector('#puzzle-hint').focus({preventScroll:true});
  });
  difficulty.addEventListener('change',()=>shuffle());
  root.querySelector('#puzzle-restart').addEventListener('click',()=>resetBoard('Opening board restored.'));
  grid.addEventListener('keydown',event=>{const blank=board.indexOf(0),delta={ArrowUp:-3,ArrowDown:3,ArrowLeft:-1,ArrowRight:1}[event.key];if(delta===undefined)return;event.preventDefault();const target=blank+delta;if(neighbors(blank).includes(target))move(target);});
  setInterval(()=>{if(puzzleStarted&&!solved&&selected==='puzzle'&&arcadeVisible&&!document.hidden){seconds++;root.querySelector('#puzzle-time').textContent=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;}},1000);
  root.querySelector('#puzzle-shuffle').addEventListener('click',()=>shuffle());
  function heuristic(b){return b.reduce((sum,v,i)=>v?sum+Math.abs(Math.floor(i/3)-Math.floor((v-1)/3))+Math.abs(i%3-(v-1)%3):sum,0);}
  function hint(){if(solved)return;const heap=[],seen=new Map();const push=n=>{heap.push(n);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p].f<=n.f)break;heap[i]=heap[p];i=p;}heap[i]=n;};const pop=()=>{const top=heap[0],end=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let c=i*2+1;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=end.f)break;heap[i]=heap[c];i=c;}heap[i]=end;}return top;};push({b:board.slice(),g:0,f:heuristic(board),first:null});let count=0;while(heap.length&&count++<60000){const n=pop(),key=n.b.join('');if(seen.has(key)&&seen.get(key)<=n.g)continue;seen.set(key,n.g);if(heuristic(n.b)===0){assisted=true;tiles[n.first].classList.add('hint-tile');puzzleStatus.textContent=`Try moving tile ${board[n.first]}.`;return;}const blank=n.b.indexOf(0);for(const next of neighbors(blank)){const b=n.b.slice();[b[blank],b[next]]=[b[next],b[blank]];push({b,g:n.g+1,f:n.g+1+heuristic(b),first:n.first??next});}}puzzleStatus.textContent='Try working on the top row first. A fresh board is one shuffle away.';}
  root.querySelector('#puzzle-hint').addEventListener('click',hint);
  choices.forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.game;choices.forEach(choice=>choice.setAttribute('aria-pressed',String(choice===button)));root.querySelector('#knife-panel').hidden=selected!=='knife';root.querySelector('#puzzle-panel').hidden=selected!=='puzzle';const frost=root.querySelector('#frost-panel');frost.hidden=selected!=='frost';const embed=frost.querySelector('iframe');if(selected==='frost'&&!embed.getAttribute('src'))embed.src=embed.dataset.src;try{embed.contentWindow?.setNativeForeground?.(arcadeVisible && selected==='frost' && !document.hidden);}catch{}if(selected==='knife')schedule();}));
  shuffle();
})();

'use strict';
const $ = id => document.getElementById(id);
const controls = Object.fromEntries(['story','story-title','script','format','pace','caption-style','caption-position','palette','cue-size','seek','play'].map(id => [id,$(id)]));
const formats = {vertical: [1080, 1920], square: [1080, 1080], landscape: [1920, 1080]};
const stories = {
  bakery: ['The bakery shift', [
    'My first shift at the bakery started at four in the morning.',
    'I mislabeled a batch of sourdough. The baker spotted it and showed me how to keep a simple dough log.',
    'Three weeks later, I was the one teaching a new starter. It turned out the important thing was what we did after the mistake.'
  ]],
  design: ['The stubborn prototype', [
    'We spent a week redesigning the checkout button because nobody could find it.',
    'Then someone watched three shoppers. They found the button. They just did not trust the delivery estimate.',
    'We moved the delivery date next to the price. That small change fixed the problem the bigger redesign never touched.'
  ]],
  commute: ['The quiet commute', [
    'For a month, I took the same train without using my phone.',
    'I started noticing a mural, the station announcer changing shifts, and someone watering a plant by the platform.',
    'The route did not change. It was the first time I gave it my attention.'
  ]]
};
const draftKey = 'archive.story-studio.draft.v1';
const draftFields = ['story', 'story-title', 'script', 'format', 'pace', 'caption-style', 'caption-position', 'palette', 'cue-size'];
const settings = draftFields.slice(3);
const renderLimit = 90;
const renderMime = globalThis.MediaRecorder && typeof HTMLCanvasElement.prototype.captureStream === 'function'
  ? ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type))
  : null;
const cueButtons = [...document.querySelectorAll('[data-export]')];
let scenes = [], cues = [], duration = 0, position = 0, playing = false, frameRequest = 0, lastTime = 0;
let lastScene = -2, lastCue = -2;
let recorder = null, renderFrame = 0, cancelRecording = false, saveTimer = 0;
function draft() {
  return Object.fromEntries(draftFields.map(name => [name, controls[name].value]));
}
function applyDraft(values) {
  for (const name of draftFields) {
    const field = controls[name];
    const value = values?.[name];
    if (typeof value !== 'string') continue;
    if (field.options && !Array.from(field.options).some(option => option.value === value)) continue;
    field.value = field.maxLength > 0 ? value.slice(0, field.maxLength) : value;
  }
}
function saveDraft() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(draftKey, JSON.stringify(draft()));
    $('draft-status').textContent = 'Draft saved on this device';
  } catch {
    $('draft-status').textContent = 'Local storage unavailable. Save a project JSON to keep this draft.';
  }
}
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveDraft, 350);
}
function restoreDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey));
    if (!saved || typeof saved.script !== 'string' || typeof saved['story-title'] !== 'string') return false;
    applyDraft(saved);
    update(true);
    saveDraft();
    return true;
  } catch { return false; }
}
async function importProject(file) {
  if (!file || file.size > 1000000) {
    $('draft-status').textContent = 'Choose a project JSON smaller than 1 MB.';
    return;
  }
  try {
    const project = JSON.parse(await file.text());
    const config = project?.composition;
    const format = Object.keys(formats).find(name =>
      formats[name][0] === config?.width && formats[name][1] === config?.height);
    if (project?.version !== 1 || typeof project.title !== 'string' ||
        typeof project.source?.script !== 'string' || !format) throw new Error('Invalid project');
    if (controls.script.value.trim() && !window.confirm('Open this project and replace the current draft?')) return;
    applyDraft({
      story:'custom', 'story-title':project.title, script:project.source.script, format,
      pace:String(config.estimatedWpm), 'caption-style':config.captionStyle,
      'caption-position':config.captionPosition, palette:config.background, 'cue-size':String(config.wordsPerCue)
    });
    update(true);
    saveDraft();
    $('draft-status').textContent = 'Project opened and saved locally';
  } catch {
    $('draft-status').textContent = 'Could not open this project. Use a Story Studio JSON export.';
  }
}
const words = text => text.trim().split(/\s+/u).filter(Boolean);
const clock = seconds => {
  const total = Math.floor(seconds + 0.00001);
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2,'0');
};
function timestamp(seconds, separator){
  const ms = Math.round(seconds * 1000);
  return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(v => String(v).padStart(2,'0')).join(':') + separator + String(ms % 1000).padStart(3,'0');
}
function safeCaption(text) {
  // Caption formats both support character references in cue text.
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function loadStory() {
  const entry = stories[controls.story.value];
  controls['story-title'].value = entry ? entry[0] : '';
  controls.script.value = entry ? entry[1].join('\n') : '';
  update(true);
}
function stop(){
  playing = false;
  cancelAnimationFrame(frameRequest);
  controls.play.textContent = 'Play';
}
function update(reset = false){
  stop();
  scenes = []; cues = []; duration = 0;
  const pace = Number(controls.pace.value), cueSize = Number(controls['cue-size'].value);
  controls.script.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).forEach((text, index) => {
    const tokens = words(text), first = duration;
    for (let i = 0; i < tokens.length; i += cueSize) {
      const phrase = tokens.slice(i,i + cueSize);
      const punctuation = /[.!?…。！？]["'’”)]?$/.test(phrase.at(-1));
      const length = Math.max(.7, phrase.length * 60 / pace) + (punctuation ? .22 : 0);
      const end = Math.round((duration + length) * 1000) / 1000;
      cues.push({start:duration, end, text:phrase.join(' '), scene:index + 1});
      duration = end;
    }
    scenes.push({start:first, end:duration, text, number:index + 1});
  });
  const count = words(controls.script.value).length;
  $('word-count').textContent = count + (count === 1 ? ' word' : ' words');
  $('scene-count').textContent = scenes.length + (scenes.length === 1 ? ' scene' : ' scenes');
  $('empty').hidden = scenes.length > 0;
  const format = controls.format.value;
  const frame = $('frame');
  frame.dataset.format = format;
  frame.dataset.style = controls['caption-style'].value;
  frame.dataset.position = controls['caption-position'].value;
  frame.dataset.palette = controls.palette.value;
  $('frame-title').textContent = controls['story-title'].value.trim() || 'Untitled story';
  $('dimensions').textContent = formats[format].join(' × ');
  $('spec-frame').textContent = formats[format].join(' × ');
  $('spec-length').textContent = duration.toFixed(1) + ' s';
  $('spec-cues').textContent = cues.length.toString();
  controls.seek.max = String(duration || 1);
  controls.seek.disabled = controls.play.disabled = duration === 0;
  cueButtons.forEach(button => { button.disabled = !cues.length && button.dataset.export !== 'json'; });
  updateRenderButton();
  $('export-status').textContent = '';
  renderScenes();
  lastScene = lastCue = -2;
  seek(reset ? 0 : position);
}
function renderScenes(){
  const list = $('scenes');
  list.replaceChildren(...scenes.map(scene => {
    const li = document.createElement('li'), button = document.createElement('button'), label = document.createElement('b'), summary = document.createElement('span');
    button.className = 'scene';
    button.type = 'button';
    label.textContent = 'SCENE ' + String(scene.number).padStart(2,'0') + ' · ' + (scene.end - scene.start).toFixed(1) + ' s';
    summary.textContent = scene.text.length > 116 ? scene.text.slice(0, 115) + '…' : scene.text;
    button.append(label,summary);
    button.addEventListener('click', () => { stop(); seek(scene.start); });
    li.append(button);
    return li;
  }));
}
function seek(value, syncRange = true){
  position = Math.max(0,Math.min(duration,value));
  if (syncRange) controls.seek.value = String(position);
  const time = clock(position) + ' / ' + clock(duration);
  if ($('time').textContent !== time) $('time').textContent = time;
  const sceneIndex = scenes.findIndex(s => position < s.end);
  const cueIndex = cues.findIndex(c => position < c.end);
  const displayedScene = sceneIndex === -1 ? scenes.length - 1 : sceneIndex;
  const displayedCue = cueIndex === -1 ? cues.length - 1 : cueIndex;
  if (displayedCue !== lastCue) {
    $('caption').textContent = cues[displayedCue]?.text || '';
    lastCue = displayedCue;
  }
  if (displayedScene !== lastScene) {
    $('frame-index').textContent = scenes.length ? 'SCENE ' + String(displayedScene + 1).padStart(2,'0') : '';
    $('scenes').querySelectorAll('.scene').forEach((el,i) => {
      if(i === displayedScene) el.setAttribute('aria-current','true');
      else el.removeAttribute('aria-current');
    });
    lastScene = displayedScene;
  }
}
function tick(now){
  if(!playing) return;
  if(lastTime) seek(position + (now - lastTime) / 1000);
  lastTime = now;
  if (position >= duration) { stop(); return; }
  frameRequest = requestAnimationFrame(tick);
}
function download(type){
  if(!cues.length && type !== 'json') return;
  let payload, mime;
  if (type === 'json'){
    const [width,height] = formats[controls.format.value];
    payload = JSON.stringify({
      version:1, title: controls['story-title'].value.trim() || 'Untitled story',
      source:{kind:'local-text', script:controls.script.value},
      composition:{width,height,background:controls.palette.value,estimatedWpm:Number(controls.pace.value),captionStyle:controls['caption-style'].value,captionPosition:controls['caption-position'].value,wordsPerCue:Number(controls['cue-size'].value)},
      duration, timing:'estimated, not audio-aligned', scenes, cues
    },null,2) + '\n';
    mime = 'application/json';
  } else {
    const vtt = type === 'vtt';
    const separator = vtt ? '.' : ',';
    payload = (vtt ? 'WEBVTT\n\n' : '') + cues.map((c,i) => (vtt ? '' : (i + 1) + '\n') +
      timestamp(c.start,separator) + ' --> ' + timestamp(c.end,separator) + '\n' + safeCaption(c.text)).join('\n\n') + '\n';
    mime = vtt ? 'text/vtt' : 'application/x-subrip';
  }
  const filename = 'story-studio.' + type;
  downloadBlob(new Blob([payload], {type:mime + ';charset=utf-8'}), filename);
  $('export-status').textContent = 'Download requested: ' + filename;
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
controls.story.addEventListener('change', () => {
  if (controls.story.value === 'custom') { saveDraft(); return; }
  const previous = draft();
  if (controls.script.value.trim() && !window.confirm('Load this sample and replace the current script?')) {
    controls.story.value = Object.entries(stories).find(([, sample]) => sample[0] === previous['story-title'] &&
      sample[1].join('\n') === previous.script)?.[0] ?? 'custom';
    return;
  }
  loadStory();
  saveDraft();
});
['story-title','script'].forEach(id => controls[id].addEventListener('input', () => {
  controls.story.value = 'custom';
  update();
  saveSoon();
}));
settings.forEach(id => controls[id].addEventListener('change', () => { update(); saveDraft(); }));
controls.seek.addEventListener('input', () => { stop(); seek(Number(controls.seek.value),false); });
controls.play.addEventListener('click', () => {
  if(playing) { stop(); return; }
  if(!duration) return;
  if(position >= duration) seek(0);
  playing = true;
  lastTime = 0;
  controls.play.textContent = 'Pause';
  frameRequest = requestAnimationFrame(tick);
});
cueButtons.forEach(btn => btn.addEventListener('click', () => download(btn.dataset.export)));
$('new-project').addEventListener('click', () => {
  if ((controls.script.value.trim() || controls['story-title'].value.trim()) &&
      !window.confirm('Replace the current draft with a blank project?')) return;
  controls.story.value = 'custom';
  loadStory();
  saveDraft();
});
$('import-project').addEventListener('click', () => $('project-file').click());
$('project-file').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (file) importProject(file);
});
globalThis.addEventListener('pagehide', () => { if (saveTimer) saveDraft(); });

function updateRenderButton() {
  $('render-video').disabled = !renderMime || duration === 0 || duration > renderLimit || !!recorder;
  $('render-hint').textContent = !renderMime ? 'WebM capture is unavailable in this browser. Project JSON and subtitles still export.' :
    duration > renderLimit ? 'Shorten the script or increase the pace to render a video up to 90 seconds.' :
    'Silent WebM · up to 90 seconds · rendered in real time. Keep this tab visible.';
}

const palettes = {
  violet: ['#17102c', '#6b46ba'],
  ocean: ['#091f34', '#1e678d'],
  ember: ['#301722', '#963d36']
};
function wrapText(ctx, text, width) {
  const lines = [];
  let line = '';
  for (const word of words(text)) {
    const parts = Array.from(word);
    if (ctx.measureText(word).width > width) {
      if (line) { lines.push(line); line = ''; }
      for (const character of parts) {
        if (ctx.measureText(line + character).width > width && line) { lines.push(line); line = ''; }
        line += character;
      }
      continue;
    }
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
function paintVideo(ctx, width, height, project, cue, timestampSeconds, total) {
  const [base, tint] = palettes[project.palette];
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width * .77, height * .3, 0, width * .77, height * .3, Math.max(width, height) * .75);
  glow.addColorStop(0, tint);
  glow.addColorStop(1, base);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#ffffff17';
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(width, height) / 12);
  ctx.beginPath();
  for (let x = step; x < width; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
  for (let y = step; y < height; y += step) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
  ctx.stroke();
  ctx.fillStyle = '#ffffff38';
  ctx.fillRect(width * .08, height * .09, width * .84, 3);
  ctx.fillStyle = '#daccff';
  ctx.fillRect(width * .08, height * .09, width * .84 * Math.min(1, timestampSeconds / total), 3);

  const unit = Math.min(width, height);
  const titleSize = Math.round(unit * .083);
  ctx.font = '700 ' + titleSize + 'px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#fff';
  const title = project['story-title'].trim() || 'Untitled story';
  wrapText(ctx, title, width * .84).forEach((line, index) =>
    ctx.fillText(line, width * .08, height * .15 + index * titleSize * 1.08));

  const size = Math.round(unit * .056);
  ctx.font = '750 ' + size + 'px system-ui, sans-serif';
  const lines = wrapText(ctx, cue.text, width * .74);
  const lineHeight = size * 1.18;
  const boxHeight = lines.length * lineHeight + size;
  const y = height * (project['caption-position'] === 'middle' ? .64 : .84) - boxHeight;
  const style = project['caption-style'];
  if (style !== 'clean') {
    ctx.fillStyle = style === 'accent' ? '#d8c7ff' : '#0c101bed';
    ctx.fillRect(width * .08, y, width * .84, boxHeight);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = style === 'accent' ? '#211735' : '#fff';
  if (style === 'clean') { ctx.shadowColor = '#000'; ctx.shadowBlur = size * .19; }
  lines.forEach((line, index) => ctx.fillText(line, width / 2, y + size * .5 + index * lineHeight));
  ctx.shadowBlur = 0;
}

function renderVideo() {
  if ($('render-video').disabled) return;
  const project = draft();
  const snapshot = cues.slice();
  const total = duration;
  const [width, height] = formats[project.format].map(length => Math.round(length * 2 / 3));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const progress = $('render-progress');
  const status = $('render-status');
  const chunks = [];
  let stream;
  let settled = false;
  cancelRecording = false;
  function finish(message) {
    if (settled) return;
    settled = true;
    cancelAnimationFrame(renderFrame);
    stream?.getTracks().forEach(track => track.stop());
    recorder = null;
    $('cancel-render').hidden = progress.hidden = true;
    status.textContent = message;
    updateRenderButton();
  }
  try {
    paintVideo(ctx, width, height, project, snapshot[0], 0, total);
    stream = canvas.captureStream(24);
    recorder = new MediaRecorder(stream, { mimeType:renderMime, videoBitsPerSecond:3500000 });
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => finish('The browser could not complete this video render.');
    recorder.onstop = () => {
      if (settled) return;
      const blob = new Blob(chunks, { type:renderMime });
      if (cancelRecording) { finish('Render canceled.'); return; }
      if (!blob.size) { finish('The browser produced no video data.'); return; }
      downloadBlob(blob, 'story-studio.webm');
      finish('Rendered ' + width + ' × ' + height + ' WebM. Download requested.');
    };
    recorder.start(400);
    updateRenderButton();
    progress.value = 0;
    $('cancel-render').hidden = progress.hidden = false;
    status.textContent = 'Rendering a snapshot of this project…';
    const start = performance.now();
    let cueIndex = 0;
    function renderNext(now) {
      if (!recorder || settled) return;
      const elapsed = (now - start) / 1000;
      if (elapsed >= total) { recorder.stop(); return; }
      while (cueIndex + 1 < snapshot.length && elapsed >= snapshot[cueIndex].end) cueIndex++;
      paintVideo(ctx, width, height, project, snapshot[cueIndex], elapsed, total);
      progress.value = elapsed / total;
      renderFrame = requestAnimationFrame(renderNext);
    }
    renderFrame = requestAnimationFrame(renderNext);
  } catch {
    finish('This browser could not start the video render.');
  }
}
$('render-video').addEventListener('click', renderVideo);
$('cancel-render').addEventListener('click', () => {
  if (recorder?.state !== 'recording') return;
  cancelRecording = true;
  cancelAnimationFrame(renderFrame);
  recorder.stop();
});
if (!restoreDraft()) loadStory();

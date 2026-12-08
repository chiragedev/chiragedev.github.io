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
const cueButtons = [...document.querySelectorAll('[data-export]')];
let scenes = [], cues = [], duration = 0, position = 0, playing = false, frameRequest = 0, lastTime = 0;
let lastScene = -2, lastCue = -2;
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
  cueButtons.forEach(button => { button.disabled = !cues.length; });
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
  if(!cues.length) return;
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
  const url = URL.createObjectURL(new Blob([payload], {type:mime + ';charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('export-status').textContent = 'Download requested: ' + filename;
}
controls.story.addEventListener('change',loadStory);
['story-title','script'].forEach(id => controls[id].addEventListener('input', () => { controls.story.value = 'custom'; update(); }));
['format','pace','caption-style','caption-position','palette','cue-size'].forEach(id => controls[id].addEventListener('change', () => update()));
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
loadStory();

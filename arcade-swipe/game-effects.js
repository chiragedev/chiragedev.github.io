'use strict';

const GameEffects = (() => {
  const settingsKey = 'arcade:settings:v1';
  const particles = Array.from({ length: 256 }, () => ({ at: -10 }));
  const pops = Array.from({ length: 16 }, () => ({ at: -10 }));
  const scaleNotes = [0, 2, 4, 7, 9];
  let popCursor = 0;
  let budget = particles.length;
  let frameCount = 0;
  let lateFrames = 0;
  let noiseBuffer;
  const events = {
    hit: { strength: 8, wave: 'sine', noise: .035, cutoff: 1700, shake: 1.2, vibration: 9, pitch: 420, end: 560, duration: .065 },
    perfect: { strength: 16, wave: 'triangle', noise: .07, cutoff: 3800, shake: 2, vibration: 15, pitch: 610, end: 970, duration: .14 },
    combo: { strength: 24, wave: 'triangle', noise: .085, cutoff: 5500, shake: 3, vibration: [10, 20, 12], pitch: 520, end: 1180, duration: .19 },
    fail: { strength: 14, wave: 'sine', noise: .14, cutoff: 850, shake: 4.5, vibration: [24, 16, 10], pitch: 179, end: 66, duration: .17 },
  };
  let cursor = 0;
  let audio;
  let audioFocus = true;
  let lastSound = -Infinity;
  let lastBeat = -Infinity;
  let lastVibration = -Infinity;
  let shakeAt = -10;
  let shakeDur = 0;
  let shakeMag = 0;
  const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function loadSettings() {
    const defaults = { sound: true, haptics: true, reduceMotion: false };
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem(settingsKey) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          sound: raw.sound !== false,
          haptics: raw.haptics !== false,
          reduceMotion: Boolean(raw.reduceMotion),
        };
      }
    } catch {}
    return defaults;
  }

  let settings = loadSettings();

  function isReducedMotion() {
    return Boolean(settings.reduceMotion || reduced?.matches);
  }

  function syncMotionClass() {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('reduce-motion', Boolean(settings.reduceMotion));
    }
  }
  syncMotionClass();

  function getSettings() {
    return { ...settings, reduceMotionActive: isReducedMotion() };
  }

  function setSettings(patch) {
    if (!patch || typeof patch !== 'object') return getSettings();
    settings = {
      sound: patch.sound === undefined ? settings.sound : Boolean(patch.sound),
      haptics: patch.haptics === undefined ? settings.haptics : Boolean(patch.haptics),
      reduceMotion: patch.reduceMotion === undefined ? settings.reduceMotion : Boolean(patch.reduceMotion),
    };
    try {
      globalThis.localStorage?.setItem(settingsKey, JSON.stringify(settings));
    } catch {}
    syncMotionClass();
    if (!settings.sound && audio?.state === 'running') audio.suspend().catch(() => {});
    if (typeof document !== 'undefined' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('arcade-settings', { detail: getSettings() }));
    }
    return getSettings();
  }

  function unlock() {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!settings.sound || !AudioCtx || !audioFocus) return;
    try {
      audio ??= new AudioCtx();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      globalThis.ArcadeNative?.onAudioUnlock?.();
    } catch {
      // Visual and haptic feedback continue when audio is unavailable.
    }
  }

  function setAudioFocus(hasFocus) {
    audioFocus = Boolean(hasFocus);
    if (!audio) return;
    if (audioFocus && settings.sound) {
      if (audio.state === 'suspended' && typeof document !== 'undefined' && !document.hidden) {
        audio.resume().catch(() => {});
      }
    } else if (audio.state === 'running') {
      audio.suspend().catch(() => {});
    }
  }

  function burst(event, now) {
    if (!noiseBuffer) {
      noiseBuffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * .2), audio.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      // A fixed noise waveform keeps audio synthesis independent of the game RNG.
      let sequence = 0x5b8d;
      for (let i = 0; i < data.length; i++) {
        sequence = (sequence >>> 1) ^ (-(sequence & 1) & 0xb400);
        data[i] = sequence / 32768 - 1;
      }
    }
    const noise = audio.createBufferSource();
    noise.buffer = noiseBuffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    if (typeof filter.frequency?.setValueAtTime === 'function') {
      filter.frequency.setValueAtTime(event.cutoff, now);
    } else if (filter.frequency) {
      filter.frequency.value = event.cutoff;
    }
    const gain = audio.createGain();
    const length = Math.min(.10, event.duration * .75);
    gain.gain.setValueAtTime(event.noise, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + length);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    noise.start(now);
    noise.stop(now + length + .005);
  }

  function play(pitch, endPitch, duration, volume, event, isBeat = false) {
    if (!settings.sound || !audioFocus || audio?.state !== 'running') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = audio.currentTime;
    const previous = isBeat ? lastBeat : lastSound;
    if (now >= previous && now - previous < .026) return;
    if (isBeat) lastBeat = now;
    else lastSound = now;
    try {
      const startFreq = Math.max(20, Number.isFinite(pitch) ? pitch : 440);
      const endFreq = Math.max(20, Number.isFinite(endPitch) ? endPitch : startFreq);
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      if (event) {
        oscillator.type = event.wave;
        burst(event, now);
      }
      oscillator.frequency.setValueAtTime(startFreq, now);
      if (endFreq !== startFreq) {
        oscillator.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
      }
      gain.gain.setValueAtTime(.001, now);
      gain.gain.linearRampToValueAtTime(volume, now + .009);
      gain.gain.exponentialRampToValueAtTime(.001, now + duration);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(now);
      oscillator.stop(now + duration + .01);
    } catch {
      // Visual and haptic feedback continue if audio node creation fails.
    }
  }

  function beat(number) {
    const pitch = number % 4 === 0 ? 660 : 440;
    play(pitch, pitch, .11, .13, null, true);
  }

  function comboPitch(combo) {
    const step = Math.min(12, Math.max(0, Math.floor(combo || 1) - 1));
    return 2 ** (Math.floor(step / 5) + scaleNotes[step % 5] / 12);
  }

  function emit(type, x, y, pitch, time, color = '#ffffff', combo = 1) {
    const event = events[type] ?? events.hit;
    const validPitch = Number.isFinite(pitch) && pitch > 0;
    const ratio = validPitch ? (pitch < 4 ? pitch : pitch / event.pitch) : 1;
    const ladder = type === 'fail' ? 1 : comboPitch(combo);
    play(
      Math.max(40, Math.min(6000, event.pitch * ratio * ladder)),
      Math.max(40, Math.min(8000, event.end * ratio * ladder)),
      event.duration,
      .1,
      event
    );
    if (settings.haptics && globalThis.navigator?.vibrate) {
      const now = typeof performance === 'object' && typeof performance.now === 'function' ? performance.now() : Date.now();
      if (now - lastVibration > 40) {
        lastVibration = now;
        navigator.vibrate(event.vibration);
      }
    }
    if (isReducedMotion()) return;
    if (Number.isFinite(time)) {
      shakeAt = time;
      shakeDur = type === 'fail' ? .16 : .10;
      shakeMag = event.shake;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const tint = type === 'fail' ? '#ff5b61' : (typeof color === 'string' && color ? color : '#ffffff');
    for (let i = 0; i < Math.ceil(event.strength * budget / particles.length); i++) {
      const particle = particles[cursor];
      cursor = (cursor + 1) % budget;
      const angle = cursor * 2.399963;
      const speed = 40 + cursor % 13 * 8;
      particle.at = time;
      particle.x = x;
      particle.y = y;
      particle.dx = Math.cos(angle) * speed;
      particle.dy = Math.sin(angle) * speed;
      particle.size = 2 + cursor % 4;
      particle.color = tint;
    }
  }

  const zeroShake = Object.freeze({ x: 0, y: 0 });
  const shakeOut = { x: 0, y: 0 };

  function shake(time) {
    if (isReducedMotion() || !Number.isFinite(time) || shakeDur <= 0) return zeroShake;
    const age = time - shakeAt;
    if (age < 0 || age >= shakeDur) return zeroShake;
    const decay = 1 - age / shakeDur;
    const amp = shakeMag * decay * decay;
    shakeOut.x = Math.sin(age * 165) * amp;
    shakeOut.y = Math.cos(age * 131) * amp * .7;
    return shakeOut;
  }

  function pop(text, x, y, color = '#ffffff', time) {
    if (text == null || text === '' || ![x, y, time].every(Number.isFinite)) return;
    Object.assign(pops[popCursor], {
      text: String(text),
      x,
      y,
      color: typeof color === 'string' && color ? color : '#ffffff',
      at: time,
    });
    popCursor = (popCursor + 1) % pops.length;
  }

  function trim() {
    const previous = budget;
    budget = Math.max(32, Math.floor(budget / 2));
    cursor %= budget;
    for (let i = budget; i < previous; i++) particles[i].at = -10;
  }

  function sampleFrame(ms) {
    if (!Number.isFinite(ms) || ms <= 0 || ms > 150) return;
    frameCount++;
    if (ms > 25) lateFrames++;
    if (frameCount >= 60) {
      if (lateFrames >= 12) trim();
      frameCount = lateFrames = 0;
    }
  }

  function draw(ctx, time) {
    if (!ctx || !Number.isFinite(time)) return;
    let faded = false;
    const count = isReducedMotion() ? 0 : budget;
    for (let i = 0; i < count; i++) {
      const particle = particles[i];
      const age = time - particle.at;
      if (age < 0 || age >= .42) continue;
      faded = true;
      const opacity = 1 - age / .42;
      ctx.globalAlpha = opacity;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x + age * particle.dx, particle.y + age * particle.dy + 38 * age * age,
        particle.size * opacity, particle.size * opacity);
    }
    if (faded) ctx.globalAlpha = 1;
    const still = isReducedMotion();
    let saved = false;
    for (const item of pops) {
      const age = time - item.at;
      if (age < 0 || age >= .55) continue;
      if (!saved) {
        saved = true;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 20px "Arcade Counter",system-ui';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0d1020';
      }
      ctx.globalAlpha = still ? 1 : Math.min(1, (.55 - age) * 6);
      const y = item.y - (still ? 0 : age * 44);
      ctx.strokeText(item.text, item.x, y);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, y);
    }
    if (saved) ctx.restore();
  }

  function reset() {
    shakeAt = -10;
    shakeDur = 0;
    shakeMag = 0;
    cursor = popCursor = 0;
    frameCount = lateFrames = 0;
    for (const item of pops) item.at = -10;
    for (const particle of particles) particle.at = -10;
  }

  return {
    trim, sampleFrame, pop, comboPitch, get particleBudget() { return budget; },
    unlock, setAudioFocus, beat, emit, draw, shake, reset,
    getSettings, setSettings, isReducedMotion,
  };
})();

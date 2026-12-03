/* UI — exact Figma SVG, native-sized hit areas, no visible labels or panels. */
'use strict';
(() => {
  const altar = document.getElementById('altar');
  const artwork = document.getElementById('artwork');
  const image = document.getElementById('mandala');
  const holder = document.getElementById('hotspots');
  const canvas = document.getElementById('resonance');
  const ctx = canvas.getContext('2d');
  const announcement = document.getElementById('announcement');
  const engine = new AudioEngine();
  const sequence = new Sequencer(engine);
  const mapping = createHotspotMap();
  const nodes = new Map(), eyes = [], ripples = [];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const state = { scale: 1, busy: false, filter: .52, pointerY: .5,
    reverb: true, delay: true, delayMode: 0, previous: performance.now(), diagnosticsAt: 0, pointer: null };

  // Large controls first: small foreground details remain keyboard/click targets.
  for (const item of [...mapping].sort((a, b) => b.r - a.r)) {
    const node = document.createElement('div');
    node.className = 'hotspot';
    node.id = 'control-' + item.id;
    node.dataset.action = item.action;
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', item.label);
    node.tabIndex = 0;
    Object.assign(node.style, { left: item.x + 'px', top: item.y + 'px', width: item.r * 2 + 'px', height: item.r * 2 + 'px' });
    if (item.eye) {
      const surface = document.createElement('span');
      surface.className = 'eye-surface';
      surface.style.backgroundPosition = `${-(item.x - item.r)}px ${-(item.y - item.r)}px`;
      node.append(surface);
      eyes.push({ item, surface });
    }
    node.addEventListener('keydown', event => {
      if (event.code === 'Enter') { event.preventDefault(); act(item); }
    });
    holder.append(node);
    nodes.set(item.id, node);
  }

  function resize() {
    const w = altar.clientWidth, h = altar.clientHeight;
    state.scale = Math.min(w / TANTRA.width, h / TANTRA.height);
    const left = (w - TANTRA.width * state.scale) / 2;
    const top = (h - TANTRA.height * state.scale) / 2;
    artwork.style.left = left + 'px';
    artwork.style.top = top + 'px';
    artwork.style.transform = `scale(${state.scale})`;
    const bottom = top + TANTRA.height * state.scale;
    altar.style.background = `linear-gradient(180deg,#f40018 ${top}px,#ff5300 ${top + (bottom - top) * .52}px,#ffed00 ${bottom}px)`;
    const resolution = Math.min(2, Math.max(1, devicePixelRatio * state.scale));
    canvas.width = Math.round(TANTRA.width * resolution);
    canvas.height = Math.round(TANTRA.height * resolution);
    ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
  }
  function notify(message) { announcement.textContent = message; }
  function updateFilter() { engine.target.filter = clamp(state.filter + (.5 - state.pointerY) * .18, 0, 1); }
  function enabled(item) {
    if (item.action === 'step') return sequence.steps[item.value];
    if (item.action === 'transport') return sequence.playing;
    if (item.action === 'earth' || item.action === 'cosmos') return Boolean(engine.target[item.action]);
    if (item.action === 'reverb' || item.action === 'delay') return state[item.action];
    return true;
  }
  function sync() {
    Object.assign(altar.dataset, {
      playing: String(sequence.playing), pattern: sequence.steps.map(Number).join(''),
      notes: sequence.notes.join(','), revision: String(sequence.revision), bpm: String(sequence.bpm),
      pitch: String(engine.target.pitch), reverb: String(state.reverb), delay: String(state.delay),
      earth: String(engine.target.earth), cosmos: String(engine.target.cosmos), muted: String(engine.muted)
    });
    for (const item of mapping) {
      if (['step', 'transport', 'earth', 'cosmos', 'reverb', 'delay'].includes(item.action)) nodes.get(item.id).setAttribute('aria-pressed', String(enabled(item)));
    }
  }
  function ripple(item) {
    if (!Number.isFinite(item.x)) return;
    if (ripples.length > 12) ripples.shift();
    ripples.push({ x: item.x, y: item.y, r: Math.min(item.r || 12, 38), age: 0 });
  }

  async function act(item) {
    if (state.busy) return;
    state.busy = true;
    try {
      await engine.init();
      const v = item.value;
      if (item.action === 'transport') {
        sequence.playing ? sequence.stop() : sequence.start();
        notify(sequence.playing ? 'Композиция запущена' : 'Композиция остановлена');
      } else {
        // M may mute while stopped without accidentally starting the piece.
        if (!sequence.playing && item.action !== 'mute') sequence.start();
        switch (item.action) {
          case 'step': sequence.toggleStep(v); notify(`Шаг ${v + 1} ${sequence.steps[v] ? 'включён' : 'выключен'}`); break;
          case 'random': sequence.randomize(); engine.target.brightness = .2 + Math.random() * .45; notify('Новый пентатонический паттерн'); break;
          case 'reverb': state.reverb = !state.reverb; engine.target.reverb = state.reverb ? .33 : 0; break;
          case 'delay': state.delay = !state.delay; engine.target.delay = state.delay ? .25 : 0; break;
          case 'earth': engine.target.earth = 1 - engine.target.earth; break;
          case 'cosmos': engine.target.cosmos = 1 - engine.target.cosmos; break;
          case 'pitch': engine.target.pitch = clamp(engine.target.pitch + v, -12, 12); break;
          case 'key': engine.target.pitch = scaleNote(v); break;
          case 'tempo': sequence.setTempo(sequence.bpm + v); break;
          case 'filter': state.filter = clamp(state.filter + v, 0, 1); updateFilter(); break;
          case 'filter-set': state.filter = v; updateFilter(); break;
          case 'volume': engine.target.volume = .18 + v * .56; break;
          case 'pan': engine.target.pan = v; break;
          case 'chakra': state.filter = .2 + (v % 6) / 7; updateFilter(); engine.target.brightness = .2 + (v % 4) / 7; engine.note('cosmos', v % 5, engine.context.currentTime, .6); break;
          case 'harmony': sequence.notes = sequence.notes.map(n => (n + 2) % 10); sequence.revision++; break;
          case 'octave': engine.target.octave = engine.target.octave ? 0 : -12; break;
          case 'brightness': engine.target.brightness = engine.target.brightness > .5 ? .25 : .72; break;
          case 'delay-time': state.delayMode = (state.delayMode + 1) % 3; engine.setDelayTime(60 / sequence.bpm * [.5, .75, 1.5][state.delayMode]); break;
          case 'pluck': engine.note('cosmos', v, engine.context.currentTime, .85, .8); break;
          case 'bass-pluck': engine.note('earth', v, engine.context.currentTime, 1.3, .75); break;
          case 'mute': engine.muted = !engine.muted; notify(engine.muted ? 'Звук выключен' : 'Звук включён'); break;
        }
      }
      altar.dataset.lastAction = item.action;
      ripple(item);
      sync();
    } catch (error) {
      altar.dataset.audioError = error.message;
      notify('Не удалось запустить звук. Повтори нажатие или открой сайт в другом браузере.');
    } finally { state.busy = false; }
  }

  function point(event) {
    const rect = artwork.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / state.scale, y: (event.clientY - rect.top) / state.scale };
  }
  altar.addEventListener('pointerdown', e => { state.pointer = { x: e.clientX, y: e.clientY }; });
  altar.addEventListener('pointermove', e => {
    const p = point(e);
    engine.target.pan = clamp((p.x / TANTRA.width - .5) * 2, -1, 1);
    state.pointerY = clamp(p.y / TANTRA.height, 0, 1);
    updateFilter();
  });
  altar.addEventListener('click', e => {
    if (state.pointer && Math.hypot(e.clientX - state.pointer.x, e.clientY - state.pointer.y) > 12) return;
    const p = point(e);
    if (p.x < 0 || p.x > TANTRA.width || p.y < 0 || p.y > TANTRA.height) return;
    const item = mapping.filter(h => Math.hypot(p.x - h.x, p.y - h.y) <= h.r).sort((a, b) => a.r - b.r)[0];
    if (item) { act(item); return; }
    if (p.x < 40 || p.x > TANTRA.width - 40) { act({ action: 'pitch', value: p.x < 40 ? -1 : 1, ...p }); return; }
    // Decorative rings also play notes: nothing that looks playable is inert.
    act({ action: 'pluck', value: clamp(Math.floor(p.x / TANTRA.width * 10), 0, 9), ...p });
  });
  altar.addEventListener('wheel', e => { e.preventDefault(); state.filter = clamp(state.filter - e.deltaY * .0005, 0, 1); updateFilter(); }, { passive: false });

  /* KEYBOARD — physical key codes work with either Russian or English layout. */
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const actions = { Space: { action: 'transport' }, ArrowUp: { action: 'filter', value: .09 }, ArrowDown: { action: 'filter', value: -.09 }, KeyR: { action: 'random' }, KeyM: { action: 'mute' } };
    const action = actions[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat && !e.code.startsWith('Arrow')) return;
    act(action);
  });

  function draw(dt, beat, metrics) {
    ctx.clearRect(0, 0, TANTRA.width, TANTRA.height);
    // Resting, enabled steps are already present in the unchanged Figma asset.
    // Only state changes and the travelling playhead are drawn over them.
    for (let i = 0; i < 16; i++) {
      const p = stepPosition(i);
      if (!sequence.steps[i]) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#64bfc1'; ctx.fill();
        ctx.strokeStyle = '#00caff'; ctx.lineWidth = 2; ctx.stroke();
      }
      if (sequence.playing && i === beat.step && sequence.steps[i]) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
        ctx.shadowColor = '#fffde4'; ctx.shadowBlur = 12;
        ctx.fillStyle = '#fffde4'; ctx.fill(); ctx.shadowBlur = 0;
      }
    }
    if (sequence.playing && beat.step >= 0) {
      const a = -Math.PI / 2 + (beat.step + beat.progress) / 16 * Math.PI * 2;
      ctx.beginPath(); ctx.arc(832 + 137 * Math.cos(a), 594 + 137 * Math.sin(a), 3, 0, Math.PI * 2);
      ctx.fillStyle = '#fffde4'; ctx.fill();
    }
    for (const { item, surface } of eyes) {
      const pulse = !reduced.matches && sequence.playing && item.r > 15 ? metrics.bass * .018 : 0;
      surface.style.transform = pulse ? `scale(${1 + pulse})` : '';
      surface.style.filter = enabled(item) ? '' : 'brightness(.38)';
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i]; r.age += dt;
      if (r.age > .6) { ripples.splice(i, 1); continue; }
      if (reduced.matches) continue;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r + r.age * 24, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,253,228,${(1 - r.age / .6) * .5})`; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  function frame(now) {
    const dt = clamp((now - state.previous) / 1000, 0, .08); state.previous = now;
    const metrics = engine.tick(dt), beat = sequence.update();
    draw(dt, beat, metrics);
    if (now - state.diagnosticsAt > 250) {
      state.diagnosticsAt = now;
      Object.assign(altar.dataset, {
        audioState: engine.context?.state || 'uninitialized', rms: metrics.rms.toFixed(5), peak: metrics.peak.toFixed(5),
        bass: metrics.bass.toFixed(4), step: String(beat.step), voices: String(engine.voices.size),
        filter: engine.smooth.filter.toFixed(4), panEarth: engine.earthPan?.pan.value.toFixed(3) || '-0.380',
        panCosmos: engine.cosmosPan?.pan.value.toFixed(3) || '0.380', cycleDuration: String(sequence.composition.duration),
        cycle: String(beat.cycle + 1), cycleSeconds: beat.seconds.toFixed(3), totalSeconds: sequence.elapsed().toFixed(3),
        section: beat.section, notesScheduled: String(sequence.notesScheduled)
      });
    }
    requestAnimationFrame(frame);
  }
  /* INIT — AudioContext is created only after a real user gesture. */
  image.addEventListener('load', resize);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { state.previous = performance.now(); });
  window.addEventListener('pagehide', () => sequence.stop());
  resize(); sync(); requestAnimationFrame(frame);
})();

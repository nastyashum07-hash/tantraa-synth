/* AUDIO ENGINE — two independent instruments, shared room, no network audio.
   Earth: sine + triangle → lowpass → saturation → left panner.
   Cosmos: FM → bandpass → parallel dry / feedback delay → right panner.
   Both: bus → compressor → parallel dry / convolution room → safety limiter
   → master gain → analyser → speakers.
   Pointer automation is lerped in tick(); note envelopes use audio-clock ramps. */
'use strict';
class AudioEngine {
  constructor() {
    this.context = null;
    this.initializing = null;
    this.playing = false;
    this.voices = new Set();
    this.target = { volume: .65, filter: .52, pan: 0, earth: 1, cosmos: 1, reverb: .33, delay: .25, pitch: 0, octave: 0, brightness: .38 };
    this.smooth = { ...this.target, volume: 0 };
    this.form = { earth: .46, cosmos: .46, filter: .32, brightness: .14, space: 1.12 };
    this.formSmooth = { ...this.form };
    this.metrics = { rms: 0, bass: 0, peak: 0 };
    this.muted = false;
  }

  async init() {
    if (this.context) {
      if (this.context.state !== 'running') await this.context.resume();
      return;
    }
    if (this.initializing) return this.initializing;
    this.initializing = this.createGraph();
    try { await this.initializing; } finally { this.initializing = null; }
  }

  async createGraph() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Web Audio API is unavailable.');
    const c = new Context({ latencyHint: 'interactive' });
    this.context = c;

    this.earthInput = c.createGain();
    this.earthFilter = c.createBiquadFilter();
    this.earthFilter.type = 'lowpass';
    this.earthFilter.frequency.value = 600;
    this.earthFilter.Q.value = .62;
    this.saturation = c.createWaveShaper();
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++) {
      const x = i / (curve.length - 1) * 2 - 1;
      curve[i] = Math.tanh(x * 1.65) / Math.tanh(1.65);
    }
    this.saturation.curve = curve;
    this.saturation.oversample = '2x';
    this.earthPan = c.createStereoPanner();
    this.earthPan.pan.value = -.38;
    this.earthInput.connect(this.earthFilter).connect(this.saturation).connect(this.earthPan);

    this.cosmosInput = c.createGain();
    this.cosmosFilter = c.createBiquadFilter();
    this.cosmosFilter.type = 'bandpass';
    this.cosmosFilter.frequency.value = 1900;
    this.cosmosFilter.Q.value = .35;
    this.delayNode = c.createDelay(2.5);
    this.delayNode.delayTime.value = 60 / TANTRA.bpm * .75;
    this.delayFeedback = c.createGain();
    this.delayFeedback.gain.value = .32;
    this.delayTone = c.createBiquadFilter();
    this.delayTone.type = 'lowpass';
    this.delayTone.frequency.value = 2700;
    this.delayWet = c.createGain();
    this.delayWet.gain.value = this.target.delay;
    this.cosmosPan = c.createStereoPanner();
    this.cosmosPan.pan.value = .38;
    this.cosmosInput.connect(this.cosmosFilter);
    this.cosmosFilter.connect(this.cosmosPan);
    this.cosmosFilter.connect(this.delayNode);
    this.delayNode.connect(this.delayTone).connect(this.delayFeedback).connect(this.delayNode);
    this.delayNode.connect(this.delayWet).connect(this.cosmosPan);

    this.compressor = c.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = .018;
    this.compressor.release.value = .4;
    this.earthPan.connect(this.compressor);
    this.cosmosPan.connect(this.compressor);
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.createImpulse(4.8);
    this.reverbWet = c.createGain();
    this.reverbWet.gain.value = this.target.reverb;
    this.dry = c.createGain();
    this.dry.gain.value = .82;
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -5;
    this.limiter.knee.value = 0;
    this.limiter.ratio.value = 20;
    this.limiter.attack.value = .003;
    this.limiter.release.value = .12;
    this.compressor.connect(this.dry).connect(this.limiter);
    this.compressor.connect(this.reverb).connect(this.reverbWet).connect(this.limiter);
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.analyser = c.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = .72;
    this.limiter.connect(this.master).connect(this.analyser).connect(c.destination);
    this.wave = new Float32Array(this.analyser.fftSize);
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.diagnostics = { earth: ['sine/triangle','lowpass','waveshaper','stereo-left'], cosmos: ['FM','bandpass','delay','stereo-right'], master: ['compressor','convolver','limiter','analyser'] };
    await c.resume();
  }

  createImpulse(seconds) {
    const c = this.context;
    const buffer = c.createBuffer(2, Math.floor(c.sampleRate * seconds), c.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        low = .68 * low + .32 * (Math.random() * 2 - 1);
        data[i] = low * Math.pow(1 - i / data.length, 2.7) * Math.min(i / (c.sampleRate * .026), 1);
      }
    }
    return buffer;
  }

  note(voice, degree, time, duration, velocity = .8, options = {}) {
    if (!this.context || this.voices.size > 48) return;
    const c = this.context;
    const t = Math.max(c.currentTime + .002, time);
    const isEarth = voice === 'earth';
    const midi = TANTRA.root + scaleNote(degree) + (isEarth ? -12 : 12);
    const frequency = midiToHz(midi + this.target.pitch + (isEarth ? this.target.octave : 0));
    const envelope = c.createGain();
    const carrier = c.createOscillator();
    const overtone = c.createOscillator();
    const auxiliary = c.createGain();
    const detune = options.detune ?? (Math.random() - .5) * (isEarth ? 2 : 6);
    const record = { voice, carrier, overtone, auxiliary, envelope, midi, frequency, start: t, end: t + duration + 2 };
    const peak = (isEarth ? .22 : .155) * velocity;
    const profiles = {
      drone: { attack: 1.1, release: 3.2, sustain: .84 },
      pulse: { attack: .075, release: .8, sustain: .42 },
      pad: { attack: 1.3, release: 3.8, sustain: .78 },
      breath: { attack: .55, release: 3.3, sustain: .70 },
      lead: { attack: .10, release: 2.1, sustain: .57 },
      bell: { attack: .014, release: 1.8, sustain: .24 },
    };
    const profile = profiles[options.style] || { attack: isEarth ? .095 : .036, release: isEarth ? .9 : 1.8, sustain: .5 };
    const { attack, release, sustain } = profile;
    duration = Math.max(duration, attack + .025);
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(frequency, t);
    carrier.detune.value = detune;
    if (isEarth) {
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(frequency, t);
      overtone.detune.value = -detune;
      auxiliary.gain.value = .24;
      overtone.connect(auxiliary).connect(envelope);
      envelope.connect(this.earthInput);
    } else {
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(frequency * 2, t);
      const brightness = clamp(this.target.brightness + this.form.brightness - .38, .04, .9);
      const index = options.style === 'pad' ? .12 : options.style === 'bell' ? .5 + brightness * .6 : .16 + brightness * .48;
      auxiliary.gain.setValueAtTime(frequency * index, t);
      auxiliary.gain.exponentialRampToValueAtTime(frequency * .06, t + Math.max(duration, .1));
      overtone.connect(auxiliary).connect(carrier.frequency);
      envelope.connect(this.cosmosInput);
    }
    carrier.connect(envelope);
    envelope.gain.setValueAtTime(.0001, t);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.001, peak), t + attack);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.001, peak * sustain), t + duration);
    envelope.gain.exponentialRampToValueAtTime(.0001, t + duration + release);
    carrier.start(t);
    overtone.start(t);
    record.end = t + duration + release + .04;
    carrier.stop(record.end);
    overtone.stop(record.end);
    this.voices.add(record);
    carrier.onended = () => {
      [carrier, overtone, auxiliary, envelope].forEach(node => node.disconnect());
      this.voices.delete(record);
    };
  }

  // Called only by an explicit user Stop. Never called when the piece loops.
  releaseNotes() {
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const note of this.voices) {
      if (note.start > now) {
        note.envelope.gain.cancelScheduledValues(now);
        note.envelope.gain.setValueAtTime(0, now);
        try { note.carrier.stop(now); note.overtone.stop(now); } catch (_) { /* already ended */ }
      } else {
        const gain = note.envelope.gain;
        if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
        else { const level = gain.value; gain.cancelScheduledValues(now); gain.setValueAtTime(level, now); }
        gain.setTargetAtTime(.0001, now, .065);
        try { note.carrier.stop(now + .34); note.overtone.stop(now + .34); } catch (_) { /* already ended */ }
      }
    }
  }

  setDelayTime(seconds) {
    if (this.context) this.delayNode.delayTime.setTargetAtTime(clamp(seconds, .12, 2), this.context.currentTime, .3);
  }

  setForm(controls) {
    for (const key of Object.keys(this.form)) this.form[key] = controls[key];
  }

  tick(dt) {
    if (!this.context) return this.metrics;
    const t = this.context.currentTime;
    const blend = 1 - Math.exp(-clamp(dt, 0, .08) / .22);
    for (const key of Object.keys(this.target)) {
      const destination = key === 'volume' && (!this.playing || this.muted) ? 0 : this.target[key];
      this.smooth[key] = lerp(this.smooth[key], destination, blend);
    }
    const s = this.smooth;
    const formBlend = 1 - Math.exp(-clamp(dt, 0, .08) / 1.2);
    for (const key of Object.keys(this.form)) this.formSmooth[key] = lerp(this.formSmooth[key], this.form[key], formBlend);
    const f = this.formSmooth;
    const filter = clamp(s.filter + f.filter - .52, 0, 1);
    const automate = (param, value) => param.setTargetAtTime(value, t, .025);
    automate(this.master.gain, s.volume);
    automate(this.earthInput.gain, s.earth * .8 * f.earth);
    automate(this.cosmosInput.gain, s.cosmos * f.cosmos);
    automate(this.earthFilter.frequency, 160 * Math.pow(22, filter));
    automate(this.cosmosFilter.frequency, 450 * Math.pow(11, filter));
    automate(this.earthPan.pan, clamp(-.38 + s.pan * .26, -.80, -.12));
    automate(this.cosmosPan.pan, clamp(.38 + s.pan * .26, .12, .80));
    automate(this.reverbWet.gain, s.reverb * f.space);
    automate(this.delayWet.gain, s.delay);
    for (const note of this.voices) {
      if (note.start > t || note.end < t) continue;
      const f = midiToHz(note.midi + s.pitch + (note.voice === 'earth' ? s.octave : 0));
      if (Math.abs(f - note.frequency) > .025) {
        automate(note.carrier.frequency, f);
        automate(note.overtone.frequency, f * (note.voice === 'earth' ? 1 : 2));
        note.frequency = f;
      }
    }
    this.analyser.getFloatTimeDomainData(this.wave);
    this.analyser.getByteFrequencyData(this.spectrum);
    let sum = 0, peak = 0, bass = 0;
    for (const sample of this.wave) { sum += sample * sample; peak = Math.max(peak, Math.abs(sample)); }
    const low = Math.max(1, Math.floor(35 * this.analyser.fftSize / this.context.sampleRate));
    const high = Math.max(low + 1, Math.ceil(190 * this.analyser.fftSize / this.context.sampleRate));
    for (let i = low; i <= high; i++) bass += this.spectrum[i] / 255;
    this.metrics.rms = Math.sqrt(sum / this.wave.length);
    this.metrics.bass = lerp(this.metrics.bass, clamp((bass / (high - low + 1) - .23) * 2.2, 0, 1), .22);
    this.metrics.peak = peak;
    return this.metrics;
  }

  async dispose() {
    this.playing = false;
    if (this.context) await this.context.close();
    this.voices.clear();
    this.context = null;
  }
}

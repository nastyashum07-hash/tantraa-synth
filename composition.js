/* COMPOSITION — one authored, endlessly repeating 240-second piece.
   D minor pentatonic. At 72 BPM: 36 two-bar phrases, 576 eighth-note steps.
   0:00–0:40  a quiet tonic and fragments of the theme;
   0:40–1:40  the complete theme, a bass pulse, answering arpeggios;
   1:40–2:40  a harmonic journey and a rising register;
   2:40–3:20  the fullest arrangement;
   3:20–4:00  the original theme returns and settles on D.
   The ending is a return, not silence: the last sustained D crosses the seam.
   No transport, audio node, delay or reverb is reset at a cycle boundary. */
'use strict';
class Composition {
  constructor() {
    this.duration = TANTRA.cycleSeconds;
    this.sections = [
      { at: 0, name: 'intro' },
      { at: 40, name: 'theme' },
      { at: 100, name: 'development' },
      { at: 160, name: 'climax' },
      { at: 200, name: 'return' },
    ];
    // The first and last control frames match exactly; smoothstep makes the
    // slope at the join zero too. Live mouse/keyboard controls are added later.
    this.frames = [
      [0,   .46, .46, .32, .14, 1.12],
      [20,  .50, .53, .36, .18, 1.10],
      [40,  .62, .66, .43, .24, 1.04],
      [80,  .74, .77, .51, .34, 1.00],
      [100, .68, .74, .48, .30, 1.06],
      [130, .81, .85, .58, .43, 1.02],
      [160, .91, .94, .66, .54, .96],
      [180, .96, 1.0, .71, .61, .96],
      [200, .82, .84, .59, .39, 1.02],
      [220, .59, .60, .41, .22, 1.10],
      [232, .48, .48, .33, .15, 1.12],
      [240, .46, .46, .32, .14, 1.12],
    ];
    this.chords = [[0, 1, 3], [1, 3, 4], [4, 5, 7], [2, 3, 5]];
  }

  position(elapsed) {
    const positive = Math.max(0, elapsed);
    const cycle = Math.floor(positive / this.duration);
    const seconds = positive - cycle * this.duration;
    let section = this.sections[0].name;
    for (const entry of this.sections) if (seconds >= entry.at) section = entry.name;
    return { cycle, seconds, section, progress: seconds / this.duration };
  }

  controls(elapsed) {
    const p = this.position(elapsed);
    let index = 0;
    while (index < this.frames.length - 2 && p.seconds >= this.frames[index + 1][0]) index++;
    const a = this.frames[index], b = this.frames[index + 1];
    const linear = clamp((p.seconds - a[0]) / (b[0] - a[0]), 0, 1);
    const ease = linear * linear * (3 - 2 * linear);
    const result = { ...p };
    ['earth', 'cosmos', 'filter', 'brightness', 'space'].forEach((key, i) => { result[key] = lerp(a[i + 1], b[i + 1], ease); });
    return result;
  }

  eventsAt(elapsed, step, phrase, stepSeconds, notes) {
    const { seconds: t, section } = this.position(elapsed);
    const events = [];
    const add = (voice, degree, duration, velocity, style = 'lead', offset = 0) => {
      events.push({ voice, degree, duration, velocity, style, offset });
    };
    const phraseSeconds = stepSeconds * 16;
    let chordIndex = 0;
    if (section === 'theme') chordIndex = [0, 0, 1, 0][phrase % 4];
    if (section === 'development') chordIndex = [1, 2, 3, 0][Math.floor((t - 100) / (TANTRA.cycleSeconds / 36)) % 4];
    if (section === 'climax') chordIndex = [0, 1, 3, 0][phrase % 4];
    const chord = this.chords[chordIndex];
    const root = chord[0] % 5;

    // A long Earth note bridges every two-bar phrase, including 3:59 → 0:00.
    // It belongs to the same voice and gate as the bass, never a third instrument.
    if (step === 0) {
      add('earth', root, Math.min(8.6, phraseSeconds * 1.02), .42, 'drone');
      if (section !== 'intro' || t >= 26) {
        const padLevel = section === 'climax' ? .28 : section === 'return' ? .17 : .20;
        const tones = section === 'climax' ? chord : [chord[0], chord[2]];
        tones.forEach((degree, i) => add('cosmos', degree - 5, Math.min(8.4, phraseSeconds * .88), padLevel, 'pad', i * .07));
      }
    }

    // Main subject: D–A–G–F–D, with an answering F–G–A–C–A–D phrase.
    let leadSteps = [0, 4, 6, 8, 12, 14];
    if (section === 'intro') leadSteps = t < 13 ? [0] : t < 26 ? [0, 8] : [0, 4, 8, 12];
    if (section === 'return') leadSteps = t >= 232 ? [0] : t >= 220 ? [0, 8, 12] : [0, 4, 8, 12, 14];
    if (leadSteps.includes(step)) {
      let degree = notes[step];
      if (section === 'theme' && phrase % 4 === 3) degree = [1, 2, 3, 4, 3, 0][leadSteps.indexOf(step)] + (notes[step] - TANTRA.melody[step]);
      if (section === 'development') degree += Math.floor((t - 100) / 20) % 2 ? 5 : 0;
      if (section === 'climax') degree += 5;
      if (t >= 232 || (section === 'intro' && t < 13)) degree = 0;
      const next = leadSteps.find(s => s > step) ?? 16;
      const longTone = (t >= 232 || (section === 'intro' && t < 13));
      const duration = longTone ? phraseSeconds * .98 : Math.max(.24, (next - step) * stepSeconds * .83);
      const accent = step === 0 ? 1 : .89;
      const level = section === 'climax' ? .82 : section === 'return' ? .56 : .67;
      add('cosmos', degree, duration, level * accent, longTone ? 'breath' : 'lead');
    }

    // Pulse and interleaved replies enter and leave progressively.
    const pulse = t >= 36 && t < 220;
    if (pulse && [4, 8, 12].includes(step)) add('earth', step === 8 ? root : root + 3, stepSeconds * 1.35, section === 'climax' ? .60 : .43, 'pulse');
    const reply = section === 'theme' ? [2, 10] : section === 'development' ? [2, 5, 10, 13] : section === 'climax' ? [2, 3, 5, 7, 10, 11, 13, 15] : section === 'return' && t < 213 ? [2, 10] : [];
    if (reply.includes(step)) {
      const arpeggio = chord[(Math.floor(step / 2) + phrase) % chord.length];
      add('cosmos', arpeggio, stepSeconds * .62, section === 'climax' ? .29 : .24, 'bell', .012);
    }
    if (section === 'climax' && step === 8 && phrase % 2 === 0) add('cosmos', 8, stepSeconds * 2, .15, 'bell', .04);
    return events;
  }
}

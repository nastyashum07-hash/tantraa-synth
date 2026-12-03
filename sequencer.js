/* SEQUENCER — the audio clock owns both the 16-step wheel and the 240s form.
   At the loop seam only score counters wrap. Existing notes and effect tails
   continue in the same graph; the output never stops or fades to zero.
   Tempo edits change the local pulse, not the four-minute composition length. */
'use strict';
class Sequencer {
  constructor(engine) {
    this.engine = engine;
    this.composition = new Composition();
    this.steps = TANTRA.pattern.map(Boolean);
    this.notes = [...TANTRA.melody];
    this.bpm = TANTRA.bpm;
    this.swing = .055;
    this.playing = false;
    this.nextStep = 0;
    this.nextTime = 0;
    this.timer = null;
    this.events = [];
    this.currentStep = -1;
    this.currentAt = 0;
    this.revision = 0;
    this.onStep = null;
    this.startedAt = 0;
    this.stoppedElapsed = 0;
    this.scheduledCycle = 0;
    this.phrase = 0;
    this.notesScheduled = 0;
  }

  start() {
    if (this.playing || !this.engine.context) return;
    this.playing = this.engine.playing = true;
    this.nextStep = 0;
    this.phrase = 0;
    this.scheduledCycle = 0;
    this.currentStep = -1;
    this.events.length = 0;
    this.notesScheduled = 0;
    this.stoppedElapsed = 0;
    this.startedAt = this.nextTime = this.engine.context.currentTime + .08;
    this.engine.setForm(this.composition.controls(0));
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stop() {
    if (this.playing) this.stoppedElapsed = this.elapsed();
    this.playing = this.engine.playing = false;
    clearInterval(this.timer);
    this.timer = null;
    this.events.length = 0;
    this.engine.releaseNotes();
  }

  elapsed() {
    return this.playing ? Math.max(0, this.engine.context.currentTime - this.startedAt) : this.stoppedElapsed;
  }

  duration(step) { return 60 / this.bpm / 2 * (1 + (step % 2 === 0 ? this.swing : -this.swing)); }

  schedule() {
    if (!this.playing) return;
    const now = this.engine.context.currentTime;
    const cycleLength = this.composition.duration;
    this.engine.setForm(this.composition.controls(this.elapsed()));
    // Resume at the current position after browser throttling, without a burst.
    if (this.nextTime < now - .15) {
      this.nextTime = now + .025;
      const p = this.composition.position(this.nextTime - this.startedAt);
      this.scheduledCycle = p.cycle;
      const approximateStep = Math.floor(p.seconds / (60 / this.bpm / 2));
      this.nextStep = approximateStep % 16;
      this.phrase = Math.floor(approximateStep / 16);
      this.events.length = 0;
    }
    while (this.nextTime < now + .12) {
      let boundary = this.startedAt + (this.scheduledCycle + 1) * cycleLength;
      if (this.nextTime >= boundary - .000001) {
        this.nextTime = boundary;
        this.scheduledCycle++;
        this.nextStep = 0;
        this.phrase = 0;
        boundary += cycleLength;
      }
      const step = this.nextStep;
      const length = Math.min(this.duration(step), boundary - this.nextTime);
      const elapsed = this.nextTime - this.startedAt;
      const position = this.composition.position(elapsed + .0000001);
      if (this.steps[step]) {
        const score = this.composition.eventsAt(position.seconds, step, this.phrase, 60 / this.bpm / 2, this.notes);
        score.forEach((event, index) => {
          // Repeating, subtle humanization preserves the authored phrase.
          const seed = Math.sin((this.phrase * 16 + step + index * 7 + this.revision * 13) * 12.9898) * 43758.5453;
          const human = seed - Math.floor(seed);
          const velocity = event.velocity * (.90 + human * .20);
          this.engine.note(event.voice, event.degree, this.nextTime + event.offset, event.duration, velocity, { style: event.style, detune: (human - .5) * (event.voice === 'earth' ? 1.5 : 4) });
          this.notesScheduled++;
        });
      }
      this.events.push({ step, at: this.nextTime, duration: length, cycle: position.cycle });
      this.nextTime += length;
      this.nextStep = (step + 1) % 16;
      if (this.nextStep === 0) this.phrase++;
    }
  }

  update() {
    const position = this.composition.position(this.elapsed());
    if (!this.playing) return { step: this.currentStep, progress: 0, ...position };
    const now = this.engine.context.currentTime;
    while (this.events.length && this.events[0].at <= now) {
      const event = this.events.shift();
      this.currentStep = event.step;
      this.currentAt = event.at;
      this.currentDuration = event.duration;
      if (this.onStep) this.onStep(event.step);
    }
    return { ...position, step: this.currentStep, progress: clamp((now - this.currentAt) / (this.currentDuration || 1), 0, 1) };
  }

  toggleStep(index) {
    this.steps[index] = !this.steps[index];
    this.revision++;
  }

  randomize() {
    const cell = [0, Math.floor(Math.random() * 5), 2 + Math.floor(Math.random() * 3), Math.floor(Math.random() * 5)];
    this.notes = Array.from({length: 16}, (_, i) => cell[i % 4] + (i >= 8 && Math.random() < .3 ? 5 : 0));
    this.notes[15] = 0;
    this.steps = Array.from({length: 16}, (_, i) => i % 4 === 0 || Math.random() > .45);
    this.revision++;
    // Live edits retain the position and the four-minute development.
  }

  setTempo(bpm) {
    this.bpm = clamp(bpm, 42, 100);
    this.engine.setDelayTime(60 / this.bpm * .75);
  }
}

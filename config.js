/* CONFIG — musical constants and the exact coordinates from the Figma screen. */
'use strict';
const TANTRA = Object.freeze({ width: 1672, height: 941, bpm: 72, cycleSeconds: 240,
  steps: 16, root: 50, pentatonic: [0, 3, 5, 7, 10],
  pattern: Array(16).fill(1), melody: [0, 1, 3, 2, 3, 4, 2, 3, 1, 2, 0, 1, 0, 2, 1, 0],
  orbit: { x: 832, y: 594, radius: 125 }
});
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const lerp = (a, b, t) => a + (b - a) * t;
const midiToHz = n => 440 * 2 ** ((n - 69) / 12);
const scaleNote = n => TANTRA.pentatonic[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5);
function stepPosition(i) {
  const a = -Math.PI / 2 + i * Math.PI / 8;
  return { x: TANTRA.orbit.x + 125 * Math.cos(a), y: TANTRA.orbit.y + 125 * Math.sin(a) };
}
function createHotspotMap() {
  const list = [];
  const add = (id, x, y, r, action, value, label, eye = false) => list.push({ id, x, y, r, action, value, label, eye });
  add('earth', 252, 460, 137, 'earth', null, 'Земля — бас', true);
  add('cosmos', 1412, 460, 137, 'cosmos', null, 'Космос — высокий голос', true);
  add('crown', 832, 95, 30, 'reverb', null, 'Ревербератор', true);
  add('fx-reverb', 727, 286, 36, 'reverb', null, 'Ревербератор', true);
  add('fx-delay', 936, 286, 36, 'delay', null, 'Эхо', true);
  add('octave-earth', 726, 411, 31, 'octave', null, 'Октава баса', true);
  add('octave-cosmos', 936, 411, 31, 'brightness', null, 'Яркость высокого голоса', true);
  add('lower-earth', 595, 630, 31, 'random', null, 'Новый паттерн', true);
  add('lower-cosmos', 1068, 630, 31, 'random', null, 'Новый паттерн', true);
  for (let i = 0; i < 17; i++) add('crown-' + i, 548 + i * 36.2, 41, 11, i < 16 ? 'step' : 'random', i, i < 16 ? 'Шаг ' + (i + 1) : 'Новый паттерн', true);
  add('transport', 832, 480, 50, 'transport', null, 'Запуск или остановка');
  add('shiva', 832, 263, 41, 'random', null, 'Шива — новый паттерн');
  for (let i = 0; i < 5; i++) add('inner-' + i, 832 + (i - 2) * 47, 576, i === 2 ? 25 : 15, i % 2 ? 'delay' : 'reverb', null, i % 2 ? 'Эхо' : 'Ревербератор', true);
  add('echo-time', 832, 628, 14, 'delay-time', null, 'Длительность эха');
  for (let i = 0; i < 14; i++) add('flower-' + i, 587 + i * 37.6, 343, 15, 'pluck', i % 10, 'Нота ' + (i + 1));
  for (let i = 0; i < 7; i++) add('key-' + i, 673 + i * 53.5, 852, 25, 'key', i - 3, 'Тональность ' + (i + 1));
  add('octave', 832, 745, 36, 'octave', null, 'Октава баса');
  add('harmony', 832, 352, 61, 'harmony', null, 'Гармония');
  for (let side of [-1, 1]) {
    add('tempo-' + side, 832 + side * 183, 784, 52, 'tempo', side * 4, side < 0 ? 'Медленнее' : 'Быстрее');
    add('orb-' + side, 832 + side * 148, 134, 47, 'filter', side * -.18, side < 0 ? 'Открыть фильтр' : 'Закрыть фильтр');
    add('voice-' + side, 832 + side * 240, 460, 36, side < 0 ? 'earth' : 'cosmos', null, side < 0 ? 'Бас' : 'Высокий голос');
    add('pitch-' + side, 832 + side * 178, 459, 25, 'pitch', side, side < 0 ? 'Ниже' : 'Выше');
    for (let i = 0; i < 6; i++) add('chakra-' + side + '-' + i, 832 + side * (22 + 46 * Math.sin((i + 1) / 7 * Math.PI)) + .5, 140.5 + i * 29, 12.5, 'chakra', i, 'Резонанс ' + (i + 1));
    for (let i = 0; i < 8; i++) {
      add('light-outer-' + side + '-' + i, 832 + side * 256, 76 + i * 34, 12.5, side < 0 ? 'volume' : 'filter-set', 1 - i / 9, side < 0 ? 'Громкость' : 'Фильтр');
      add('light-inner-' + side + '-' + i, 832 + side * 221, 90 + i * 29, 9.5, side < 0 ? 'volume' : 'filter-set', 1 - i / 9, side < 0 ? 'Громкость' : 'Фильтр');
    }
    for (let i = 0; i < 5; i++) add('pan-' + side + '-' + i, 832 + side * 295 + .5, 429.5 + i * 15, 5.5, 'pan', (i - 2) / 2, 'Панорама');
  }
  for (let i = 0; i < 13; i++) if (i < 5 || i > 7) add('low-note-' + i, 675 + i * 26, 745, 10, 'bass-pluck', i % 5, 'Басовая нота');
  for (let i = 0; i < 16; i++) { const p = stepPosition(i); add('step-' + i, p.x, p.y, 9, 'step', i, 'Шаг секвенсора ' + (i + 1)); }
  return list;
}

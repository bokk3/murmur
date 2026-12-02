// Generative ambient soundtrack, written in Strudel (https://strudel.cc).
//
// Every species has a mood: a mode, a slow chord cycle, a drone, a sparse
// melody that picks random scale degrees, and an air texture (wind for the
// sky, a deep rumble for the sea). No drums. The code below is the same
// mini-notation you would type into the strudel.cc REPL, so each mood can
// be opened there and played with.
//
// Strudel is loaded only when the music is switched on (it is ~650 kB and
// browsers only allow audio after a click anyway).

const STRUDEL_URL = 'https://unpkg.com/@strudel/web@1.3.0/dist/index.js';

// chords: one per cycle, written as stacked notes. bass: one per cycle.
// mel: scale for the melody. lead: how the melody sounds. air: texture.
const MOODS = {
  starlings: { name: 'Dusk over the lake', cps: 0.16, bright: 1100,
    chords: ['d3,a3,c4,e4,f4', 'bb2,f3,a3,d4', 'f3,c4,e4,a4', 'c3,g3,d4,e4'], bass: 'd2 bb1 f2 c2',
    mel: 'D4:dorian', density: 0.35, lead: 'glass', air: 'wind' },
  gulls: { name: 'Bright water', cps: 0.2, bright: 2200,
    chords: ['c3,g3,d4,e4', 'f3,c4,e4,a4', 'a2,e3,b3,c4', 'g2,d3,a3,b3'], bass: 'c2 f2 a1 g1',
    mel: 'C5:lydian', density: 0.4, lead: 'pluck', air: 'breeze' },
  geese: { name: 'Golden fields', cps: 0.15, bright: 1500,
    chords: ['g2,d3,a3,b3', 'c3,g3,d4,e4', 'e3,b3,d4,g4', 'd3,a3,c4,e4'], bass: 'g1 c2 e2 d2',
    mel: 'G4:mixolydian', density: 0.3, lead: 'glass', air: 'wind' },
  finches: { name: 'Morning meadow', cps: 0.22, bright: 2600,
    chords: ['a2,e3,c#4,f#4', 'd3,a3,c#4,e4', 'f#2,c#3,e3,a3', 'e3,b3,d4,f#4'], bass: 'a1 d2 f#1 e2',
    mel: 'A5:major:pentatonic', density: 0.5, lead: 'pluck', air: 'breeze' },
  jackdaws: { name: 'After the harvest', cps: 0.17, bright: 1700,
    chords: ['f3,c4,e4,a4', 'd3,a3,c4,f4', 'bb2,f3,a3,d4', 'c3,g3,bb3,e4'], bass: 'f1 d2 bb1 c2',
    mel: 'F4:lydian', density: 0.4, lead: 'pluck', air: 'wind' },
  roost: { name: 'Nightfall in the trees', cps: 0.13, bright: 900,
    chords: ['e3,b3,d4,g4', 'c3,g3,b3,e4', 'a2,e3,g3,c4', 'b2,f#3,a3,d4'], bass: 'e1 c2 a1 b1',
    mel: 'E4:aeolian', density: 0.28, lead: 'glass', air: 'wind' },
  sardines: { name: 'Open blue', cps: 0.12, bright: 800,
    chords: ['b2,f#3,a3,c#4,e4', 'g2,d3,f#3,a3', 'e2,b2,d3,f#3,a3', 'f#2,c#3,e3,a3'], bass: 'b0 g1 e1 f#1',
    mel: 'B4:dorian', density: 0.3, lead: 'bell', air: 'deep' },
  barracuda: { name: 'The slow circle', cps: 0.1, bright: 700,
    chords: ['f#2,c#3,e3,a3', 'd2,a2,c#3,f#3', 'b1,f#2,a2,d3', 'c#2,g#2,b2,e3'], bass: 'f#1 d1 b0 c#1',
    mel: 'F#4:aeolian', density: 0.22, lead: 'bell', air: 'deep' },
  anthias: { name: 'Coral light', cps: 0.16, bright: 1600,
    chords: ['e3,b3,d#4,g#4', 'a2,e3,g#3,c#4', 'c#3,g#3,b3,e4', 'b2,f#3,a#3,d#4'], bass: 'e1 a1 c#2 b1',
    mel: 'E5:lydian', density: 0.45, lead: 'bell', air: 'shallow' },
  mackerel: { name: 'Cold current', cps: 0.14, bright: 1000,
    chords: ['c3,g3,bb3,d4,eb4', 'ab2,eb3,g3,c4', 'f2,c3,eb3,ab3', 'g2,d3,f3,bb3'], bass: 'c1 ab0 f1 g1',
    mel: 'C4:dorian', density: 0.35, lead: 'glass', air: 'deep' },
};

const LEADS = {
  // soft sine-ish glass tones with a long echo
  glass: `.s("triangle").attack(.08).decay(1.5).sustain(.2).release(4)
    .delay(.55).delaytime(.75).delayfeedback(.55)`,
  // short plucked notes, like light on water
  pluck: `.s("sine").fm(1.5).fmh(2).attack(.01).decay(.6).sustain(0).release(1.5)
    .delay(.45).delaytime(.5).delayfeedback(.45)`,
  // FM bells that hang in the water
  bell: `.s("sine").fm(3).fmh(3.5).fmdecay(1.2).attack(.01).decay(2).sustain(0).release(5)
    .delay(.6).delaytime(1.1).delayfeedback(.6)`,
};

const AIRS = {
  wind: `s("pink").lpf(sine.range(300, 1100).slow(23)).hpf(150)
    .attack(6).release(6).gain(perlin.range(.05, .14).slow(7)).pan(sine.slow(17))`,
  breeze: `s("pink").lpf(sine.range(700, 2200).slow(19)).hpf(400)
    .attack(5).release(5).gain(perlin.range(.03, .09).slow(5)).pan(sine.slow(11))`,
  deep: `s("brown").lpf(sine.range(120, 380).slow(29))
    .attack(6).release(8).gain(perlin.range(.12, .22).slow(9))`,
  shallow: `s("pink").lpf(sine.range(400, 900).slow(13)).hpf(200)
    .attack(4).release(6).gain(perlin.range(.04, .1).slow(4)).pan(sine.slow(7))`,
};

export function moodCode(key, title) {
  const m = MOODS[key] || MOODS.starlings;
  const chords = m.chords.map((c) => `[${c}]`).join(' ');
  return `// Murmur · ${title} · "${m.name}"
// generative ambient, no drums: https://birds.truyens.pro/#${key}
setcps(${m.cps})

stack(
  // pad: one slow chord per cycle, swelling in and out
  note("<${chords}>")
    .s("supersaw").unison(3).spread(.6).detune(.12)
    .lpf(sine.range(${Math.round(m.bright * 0.35)}, ${m.bright}).slow(16)).lpq(1)
    .attack(3).decay(2).sustain(.7).release(6)
    .gain(.13).room(.9).roomsize(9),

  // drone underneath
  note("<${m.bass}>").s("sine").attack(4).release(8).gain(.32),

  // melody: random degrees of the scale, mostly silence
  n(irand(10).segment(8)).scale("${m.mel}")
    .degradeBy(${(1 - m.density).toFixed(2)})${LEADS[m.lead]}
    .room(.8).roomsize(6).pan(rand).gain(.22),

  // a high shimmer, now and then
  n(irand(6).add(7).segment(2)).scale("${m.mel}")
    .degradeBy(.85).s("sine").attack(1.5).release(5)
    .room(.95).roomsize(10).gain(.08),

  // air
  ${AIRS[m.air]}
)`;
}

// strudel.cc reads the code from the URL hash: base64 of the UTF-8 text.
export function strudelLink(code) {
  const bytes = new TextEncoder().encode(code);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'https://strudel.cc/#' + encodeURIComponent(btoa(bin));
}

export class Music {
  constructor() {
    this.on = false;
    this.ready = null;
    this.current = '';
    this.onState = null;
  }

  load() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = STRUDEL_URL;
      s.crossOrigin = 'anonymous';
      s.onload = async () => {
        try {
          // initStrudel() would wait for the *next* click to start audio; the
          // click that loaded us has already happened, so start it right away
          // (this also loads the AudioWorklets the supersaw pads need).
          const init = window.initStrudel();
          await (window.strudel?.initAudio || window.initAudio)?.();
          await init;
          resolve();
        } catch (e) { reject(e); }
      };
      s.onerror = () => reject(new Error('Could not load Strudel'));
      document.head.appendChild(s);
    });
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  // Call from a click: browsers only start audio after a user gesture.
  async toggle(code) {
    if (this.on) return this.stop();
    this.on = true;
    clearTimeout(this.hushTimer);
    this.onState?.('loading');
    try {
      await this.load();
      if (!this.on) return;
      this.current = '';
      await this.play(code);
      this.onState?.('playing');
    } catch (e) {
      console.error(e);
      this.on = false;
      this.onState?.('error');
    }
  }

  // Strudel's master gain, used to fade in and out: pads and reverb tails
  // would otherwise ring on for ten seconds after stopping.
  master() {
    try { return window.strudel.getSuperdoughAudioController().output.destinationGain.gain; } catch { return null; }
  }
  fade(to, seconds) {
    const g = this.master();
    if (!g) return;
    const t = window.strudel.getAudioContext().currentTime;
    if (this.level === undefined) this.level = g.value || 1;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(to * this.level, t, seconds / 3);
  }

  async play(code) {
    if (!this.on || !window.evaluate || code === this.current) return;
    if (!this.current) this.fade(1, 2.5);
    this.current = code;
    await window.evaluate(code);
  }

  stop() {
    this.on = false;
    this.current = '';
    this.fade(0, 1.5);
    clearTimeout(this.hushTimer);
    this.hushTimer = setTimeout(() => { if (!this.on) window.hush?.(); }, 1600);
    this.onState?.('off');
  }
}

export const moodName = (key) => (MOODS[key] || MOODS.starlings).name;

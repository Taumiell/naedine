import { arrangeSky } from './sky-arranger.js?v=16';
import { GenerativeMusic } from './music-engine.js?v=16';

const Tone = window.Tone;
export const VOICES = { pulse: 'Ритм', bass: 'Бас', pad: 'Аккордовый фон', lead: 'Мелодия', accent: 'Акценты', neon: 'Неоновый голос' };
const defaults = () => ({ enabled: true, level: 0, cutoff: 1, reverb: 0, delay: 0, attack: 1, release: 1 });

export class InteractiveMusic extends GenerativeMusic {
  constructor() {
    super();
    this.overrides = Object.fromEntries(Object.keys(VOICES).map(id => [id, defaults()]));
    this.sky = { density: .5, brightness: .5 };
    this.skyWasMoved = false;
    this.skyChangeEvent = null;
    this.stars = [];
    this.starGeneration = 0;
    this.starBus = this.keep(new Tone.Gain(1));
    this.starLevel = this.keep(new Tone.Volume(-8));
    this.starReverb = this.keep(new Tone.Reverb({ decay: 3, wet: .28 }));
    this.starDelay = this.keep(new Tone.PingPongDelay({ delayTime: '8n.', feedback: .2, wet: .18 }));
    this.starBus.chain(this.starDelay, this.starReverb, this.starLevel, this.master);
    this.starKeys = this.keep(new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: .02, decay: .4, sustain: .12, release: 1.1 } }).connect(this.starBus));
    this.starBell = this.keep(new Tone.PolySynth(Tone.FMSynth, { harmonicity: 3, modulationIndex: 2, envelope: { attack: .003, decay: .8, sustain: 0, release: 1.4 } }).connect(this.starBus));
    this.starDrum = this.keep(new Tone.MembraneSynth({ pitchDecay: .03, octaves: 2, envelope: { attack: .001, decay: .12, sustain: 0, release: .08 } }).connect(this.starBus));
    this.staySynth = this.keep(new Tone.Synth({ oscillator: { type: 'sine' }, envelope: { attack: .04, decay: .6, sustain: .1, release: 1 } }).connect(this.starBus));
    this.envelopes = Object.fromEntries(['bass', 'pad', 'lead', 'accent', 'neon'].map(id => [id, { attack: this[id].get().envelope.attack, release: this[id].get().envelope.release }]));
    this.starTick = null;
  }

  async start(phaseId, stays = 0) {
    await super.start(phaseId, stays);
    if (this.starTick === null) this.starTick = this.transport.scheduleRepeat(time => this.playStars(time), '16n');
  }

  applyVariation(variation, time, immediate) {
    this.cancelSkyChange();
    this.baseVariation = variation;
    super.applyVariation(this.modifiedVariation(variation), time, immediate);
    this.applyEnvelopes();
  }

  modifiedVariation(base) {
    if (!this.overrides) return base;
    const mix = { ...base.mix }, cutoff = { ...base.cutoff }, effects = { ...base.effects };
    for (const id of Object.keys(VOICES)) {
      const o = this.overrides[id];
      mix[id] = o.enabled ? base.mix[id] + o.level : -90;
      cutoff[id] = Math.min(18000, Math.max(100, base.cutoff[id] * o.cutoff));
      for (const effect of ['Reverb', 'Delay']) {
        const key = id + effect;
        if (key in effects) effects[key] = Math.min(.85, Math.max(0, effects[key] + o[effect.toLowerCase()]));
      }
    }
    const phrase = this.skyWasMoved ? arrangeSky(base, this.sky, (note, semitones) => Tone.Frequency(note).transpose(semitones).toNote()) : base.phrase;
    return { ...base, mix, cutoff, effects, phrase };
  }

  refresh() {
    if (this.baseVariation && this.started) {
      super.applyVariation(this.modifiedVariation(this.baseVariation), Tone.now(), false);
      this.applyEnvelopes();
    }
  }

  applyEnvelopes() {
    if (!this.envelopes) return;
    for (const [id, initial] of Object.entries(this.envelopes)) {
      const o = this.overrides[id];
      this[id].set({ envelope: { attack: initial.attack * o.attack, release: initial.release * o.release } });
    }
    if (this.overrides) this.snare.set({ envelope: { decay: .16 * this.overrides.pulse.release } });
  }

  setVoice(id, key, value) { this.overrides[id][key] = value; this.refresh(); }
  resetVoice(id) { this.overrides[id] = defaults(); this.refresh(); }
  cancelSkyChange() {
    if (this.skyChangeEvent != null) this.transport.clear(this.skyChangeEvent);
    this.skyChangeEvent = null;
    this.pendingSky = null;
  }

  resetSky() {
    this.cancelSkyChange();
    this.sky = { density: .5, brightness: .5 };
    this.skyWasMoved = false;
  }

  setSky(x, y) {
    this.pendingSky = { density: Math.max(0, Math.min(1, x)), brightness: Math.max(0, Math.min(1, 1 - y)) };
    if (!this.started || this.skyChangeEvent != null) return;
    const ticks = this.transport.getTicksAtTime(Tone.now());
    const barTicks = this.transport.PPQ * 4;
    const boundary = (Math.floor(ticks / barTicks) + 1) * barTicks;
    this.skyChangeEvent = this.transport.scheduleOnce(() => {
      const next = this.pendingSky;
      this.skyChangeEvent = null;
      this.pendingSky = null;
      if (!next) return;
      this.sky = next;
      this.skyWasMoved = true;
      this.writePhrase(this.modifiedVariation(this.baseVariation).phrase);
      this.onSkyApplied?.(next);
    }, `${boundary}i`);
  }
  setStars(stars) { this.stars = stars.map(s => ({ ...s })); }

  playStars(time) {
    if (!this.started || !this.baseVariation) return;
    const step = Math.floor(this.transport.getTicksAtTime(time) / (this.transport.PPQ / 4) + .001) % 16;
    const notes = [...new Set(this.baseVariation.profile.motifs.flat())].sort((a,b) => Tone.Frequency(a).toMidi() - Tone.Frequency(b).toMidi());
    const generation = this.starGeneration;
    let drumOffset = 0;
    for (const star of this.stars) {
      if (Math.min(15, Math.floor(star.x * 16)) !== step) continue;
      const pitch = notes[Math.min(notes.length - 1, Math.floor((1 - star.y) * notes.length))];
      if (star.instrument === 'drum') this.starDrum.triggerAttackRelease(55 + (1 - star.y) * 180, '16n', time + drumOffset++ * .002, .45);
      else (star.instrument === 'bell' ? this.starBell : this.starKeys).triggerAttackRelease(pitch, '8n', time, .4);
      Tone.Draw.schedule(() => { if (generation === this.starGeneration) this.onStarPulse?.(star.id); }, time);
    }
  }

  clearStars() {
    this.stars = [];
    this.starGeneration += 1;
    this.starKeys.releaseAll();
    this.starBell.releaseAll();
    this.starBus.gain.cancelAndHoldAtTime(Tone.now());
    this.starBus.gain.rampTo(0, .2);
    const generation = this.starGeneration;
    window.clearTimeout(this.restoreStarBus);
    this.restoreStarBus = window.setTimeout(() => { if (generation === this.starGeneration) this.starBus.gain.rampTo(1, .2); }, 250);
  }

  playStay(count) {
    const root = this.baseVariation?.profile.progressions[0][0][0] ?? 'C3';
    const note = Tone.Frequency(root).transpose(12 - (count - 1) * 12).toNote();
    this.staySynth.triggerAttackRelease(note, 0.5, undefined, .55);
  }

  dispose() {
    this.cancelSkyChange();
    clearTimeout(this.restoreStarBus);
    this.transport.clear(this.starTick);
    super.dispose();
  }
}

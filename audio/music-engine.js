import { PHASE_AUDIO } from "./phase-profiles.js?v=9";

const Tone = window.Tone;
const STEPS_PER_BAR = 16;
const PHRASE_BARS = 4;
const PHRASE_STEPS = STEPS_PER_BAR * PHRASE_BARS;
const MASTER_LEVEL = 0.62;

function randomBetween([min, max]) {
  return min + Math.random() * (max - min);
}

function choose(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function chance(probability) {
  return Math.random() < probability;
}

function blankPhrase() {
  return Array(PHRASE_STEPS).fill(null);
}

function noteAtOctave(note, octave) {
  const pitch = note.replace(/-?\d+$/, "");
  return `${pitch}${octave}`;
}

function buildPhrase(profile, stays) {
  const rhythm = blankPhrase();
  const bass = blankPhrase();
  const harmony = blankPhrase();
  const lead = blankPhrase();
  const accent = blankPhrase();
  const neon = blankPhrase();
  const progression = choose(profile.progressions);
  const restlessness = Math.min(stays, 3);

  for (let bar = 0; bar < PHRASE_BARS; bar += 1) {
    const offset = bar * STEPS_PER_BAR;
    const chord = progression[bar];
    const kickSteps = choose(profile.kickPatterns);
    const snareSteps = choose(profile.snarePatterns);
    const hatSteps = choose(profile.hatPatterns);
    const bassSteps = choose(profile.bassPatterns);
    const leadSteps = choose(profile.leadRhythms);
    const accentSteps = choose(profile.accentRhythms);
    const motif = choose(profile.motifs);
    const neonSteps = profile.neonRhythms ? choose(profile.neonRhythms) : [];
    const neonMotif = profile.neonMotifs ? choose(profile.neonMotifs) : motif;

    if (bar % profile.chordEveryBars === 0) {
      const chordVariant = [...chord];
      if (chance(0.24)) {
        chordVariant[0] = Tone.Frequency(chordVariant[0]).transpose(12).toNote();
      } else if (chance(0.24)) {
        const topNote = chordVariant.length - 1;
        chordVariant[topNote] = Tone.Frequency(chordVariant[topNote]).transpose(-12).toNote();
      }
      harmony[offset] = {
        notes: chordVariant,
        duration: profile.padDuration,
        velocity: randomBetween(profile.padVelocity),
      };
    }

    for (let step = 0; step < STEPS_PER_BAR; step += 1) {
      const local = {
        kick: kickSteps.includes(step) ? randomBetween([0.52, 0.72]) : 0,
        snare: snareSteps.includes(step) ? randomBetween([profile.snareLevel * 0.75, profile.snareLevel]) : 0,
        hat: hatSteps.includes(step) ? randomBetween([profile.hatLevel * 0.72, profile.hatLevel]) : 0,
      };
      const ghostChance = 0.025 + restlessness * 0.035;
      if (!local.hat && step % 2 === 1 && chance(ghostChance)) local.hat = randomBetween([0.035, 0.075]);
      if (local.kick || local.snare || local.hat) rhythm[offset + step] = local;
    }

    const rootPitch = noteAtOctave(chord[0], 2);
    const fifthPitch = noteAtOctave(chord[Math.min(2, chord.length - 1)], 2);
    for (const step of bassSteps) {
      if (chance(0.88 - restlessness * 0.035)) {
        bass[offset + step] = {
          note: step % 8 === 0 || step === bassSteps[0] ? rootPitch : fifthPitch,
          velocity: randomBetween([0.42, 0.66]),
          duration: step % 4 === 0 ? "8n" : "16n",
        };
      }
    }

    let motifIndex = 0;
    for (const step of leadSteps) {
      if (chance(profile.leadProbability - restlessness * 0.045)) {
        const note = motif[motifIndex % motif.length];
        const octave = choose(profile.leadOctaves);
        lead[offset + step] = {
          note: octave ? Tone.Frequency(note).transpose(octave).toNote() : note,
          velocity: randomBetween([0.34, 0.62]),
          duration: choose(["8n", "8n.", "4n"]),
        };
        motifIndex += 1;
      }
    }

    for (const step of accentSteps) {
      if (chance(profile.accentProbability - restlessness * 0.025)) {
        const note = choose(motif);
        const octave = choose(profile.accentOctaves);
        accent[offset + step] = {
          note: octave ? Tone.Frequency(note).transpose(octave).toNote() : note,
          velocity: randomBetween(profile.accentVelocity),
          duration: choose(profile.accentDurations),
        };
      }
    }

    for (const step of neonSteps) {
      if (chance(profile.neonProbability ?? 0)) {
        const note = neonMotif[(step + bar) % neonMotif.length];
        const octave = choose(profile.neonOctaves ?? [0]);
        neon[offset + step] = {
          note: octave ? Tone.Frequency(note).transpose(octave).toNote() : note,
          velocity: randomBetween(profile.neonVelocity ?? [0.35, 0.55]),
          duration: choose(profile.neonDurations ?? ["8n"]),
        };
      }
    }

    if (chance(profile.extraStepChance + restlessness * 0.025)) {
      const extraStep = choose([3, 7, 11, 15]);
      const extraNote = choose(motif);
      lead[offset + extraStep] = {
        note: extraNote,
        velocity: randomBetween([0.22, 0.42]),
        duration: "16n",
      };
    }
  }

  return { rhythm, bass, harmony, lead, accent, neon, progression };
}

function makeVariation(phaseId, stays) {
  const profile = PHASE_AUDIO[phaseId];
  if (!profile) throw new Error(`Unknown musical phase: ${phaseId}`);

  const rangeValues = (values) => Object.fromEntries(
    Object.entries(values).map(([key, range]) => [key, randomBetween(range)]),
  );

  return {
    phaseId,
    profile,
    stays,
    bpm: choose(profile.bpm),
    swing: randomBetween(profile.swing),
    mix: rangeValues(profile.mix),
    pan: rangeValues(profile.pan),
    cutoff: rangeValues(profile.cutoff),
    effects: rangeValues(profile.effects),
    phrase: buildPhrase(profile, stays),
  };
}

export class GenerativeMusic {
  constructor() {
    this.prepared = false;
    this.started = false;
    this.startPromise = null;
    this.activePhase = "evening";
    this.activeVariation = null;
    this.nodes = [];
    this.reverbs = [];
    this.sequences = {};
    this.preparePromise = this.prepare();
    this.preparePromise.catch((error) => console.error("Не удалось подготовить звук:", error));
  }

  keep(node) {
    this.nodes.push(node);
    return node;
  }

  prepare() {
    if (this.prepared) return Promise.resolve();
    if (!Tone) return Promise.reject(new Error("Tone.js не загружен"));

    this.transport = Tone.getTransport();
    this.transport.stop();
    this.transport.cancel();
    this.transport.timeSignature = 4;

    this.master = this.keep(new Tone.Gain(0));
    this.limiter = this.keep(new Tone.Limiter(-2));
    this.master.chain(this.limiter, Tone.getDestination());

    this.voices = {
      pulse: { channel: this.createChannel(-90, 0) },
      bass: { channel: this.createChannel(-90, -0.14) },
      pad: { channel: this.createChannel(-90, 0.16) },
      lead: { channel: this.createChannel(-90, 0) },
      accent: { channel: this.createChannel(-90, 0.08) },
      neon: { channel: this.createChannel(-90, -0.08) },
    };

    this.pulseBus = this.keep(new Tone.Gain(1));
    this.pulseFilter = this.keep(new Tone.Filter({ frequency: 5200, type: "lowpass", Q: 0.7 }));
    this.pulseCompressor = this.keep(new Tone.Compressor({ threshold: -26, ratio: 3, attack: 0.01, release: 0.14 }));
    this.pulseReverb = this.keep(new Tone.Reverb({ decay: 1.2, wet: 0.06 }));
    this.pulseBus.chain(this.pulseFilter, this.pulseCompressor, this.pulseReverb, this.voices.pulse.channel);

    this.kick = this.keep(new Tone.MembraneSynth({
      pitchDecay: 0.08,
      octaves: 3.2,
      envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.08 },
    }).connect(this.pulseBus));
    this.snare = this.keep(new Tone.NoiseSynth({
      noise: { type: "pink" },
      envelope: { attack: 0.001, decay: 0.16, sustain: 0, release: 0.02 },
    }).connect(this.pulseBus));
    this.hat = this.keep(new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.045, sustain: 0, release: 0.01 },
    }).connect(this.pulseBus));

    this.bass = this.keep(new Tone.MonoSynth({
      oscillator: { type: "triangle" },
      filter: { type: "lowpass", Q: 1.1, rolloff: -24 },
      envelope: { attack: 0.008, decay: 0.24, sustain: 0.28, release: 0.24 },
      filterEnvelope: { attack: 0.01, decay: 0.22, sustain: 0.18, release: 0.2, baseFrequency: 90, octaves: 2.4 },
    }));
    this.bassFilter = this.keep(new Tone.Filter({ frequency: 1100, type: "lowpass", Q: 0.9 }));
    this.bassDrive = this.keep(new Tone.Distortion({ distortion: 0.22, wet: 0.14, oversample: "2x" }));
    this.bassDelay = this.keep(new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.18, wet: 0.1 }));
    this.bassReverb = this.keep(new Tone.Reverb({ decay: 2.8, wet: 0.12 }));
    this.bass.chain(this.bassFilter, this.bassDrive, this.bassDelay, this.bassReverb, this.voices.bass.channel);

    this.pad = this.keep(new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 1.25, decay: 0.55, sustain: 0.68, release: 2.6 },
    }));
    this.padFilter = this.keep(new Tone.Filter({ frequency: 1300, type: "lowpass", Q: 0.65 }));
    this.padChorus = this.keep(new Tone.Chorus({ frequency: 0.24, delayTime: 6.8, depth: 0.52, wet: 0.25 }).start());
    this.padReverb = this.keep(new Tone.Reverb({ decay: 5.5, preDelay: 0.07, wet: 0.36 }));
    this.pad.chain(this.padFilter, this.padChorus, this.padReverb, this.voices.pad.channel);

    this.lead = this.keep(new Tone.FMSynth({
      harmonicity: 1.6,
      modulationIndex: 3.2,
      oscillator: { type: "sine" },
      modulation: { type: "triangle" },
      envelope: { attack: 0.012, decay: 0.42, sustain: 0.12, release: 1.15 },
      modulationEnvelope: { attack: 0.01, decay: 0.28, sustain: 0.08, release: 0.65 },
    }));
    this.leadFilter = this.keep(new Tone.Filter({ frequency: 2500, type: "lowpass", Q: 1.1 }));
    this.leadDelay = this.keep(new Tone.PingPongDelay({ delayTime: "8n.", feedback: 0.24, wet: 0.22 }));
    this.leadReverb = this.keep(new Tone.Reverb({ decay: 4.2, preDelay: 0.035, wet: 0.28 }));
    this.lead.chain(this.leadFilter, this.leadDelay, this.leadReverb, this.voices.lead.channel);

    this.accent = this.keep(new Tone.Synth({
      oscillator: { type: "triangle" },
      envelope: { attack: 0.004, decay: 0.24, sustain: 0.08, release: 0.42 },
    }));
    this.accentFilter = this.keep(new Tone.Filter({ frequency: 3200, type: "lowpass", Q: 1.2 }));
    this.accentDelay = this.keep(new Tone.PingPongDelay({ delayTime: "16n.", feedback: 0.28, wet: 0.24 }));
    this.accentReverb = this.keep(new Tone.Reverb({ decay: 3.4, preDelay: 0.025, wet: 0.24 }));
    this.accent.chain(this.accentFilter, this.accentDelay, this.accentReverb, this.voices.accent.channel);

    this.neon = this.keep(new Tone.MonoSynth({
      oscillator: { type: "square" },
      filter: { type: "lowpass", Q: 1.8, rolloff: -24 },
      envelope: { attack: 0.002, decay: 0.16, sustain: 0.18, release: 0.12 },
      filterEnvelope: { attack: 0.001, decay: 0.12, sustain: 0.08, release: 0.1, baseFrequency: 240, octaves: 3.2 },
    }));
    this.neonFilter = this.keep(new Tone.Filter({ frequency: 4800, type: "lowpass", Q: 1.5 }));
    this.neonDrive = this.keep(new Tone.Distortion({ distortion: 0.42, wet: 0.34, oversample: "2x" }));
    this.neonChorus = this.keep(new Tone.Chorus({ frequency: 0.7, delayTime: 3.5, depth: 0.68, wet: 0.38 }).start());
    this.neonDelay = this.keep(new Tone.PingPongDelay({ delayTime: "8n.", feedback: 0.34, wet: 0.36 }));
    this.neonReverb = this.keep(new Tone.Reverb({ decay: 2.4, preDelay: 0.012, wet: 0.22 }));
    this.neon.chain(this.neonFilter, this.neonDrive, this.neonChorus, this.neonDelay, this.neonReverb, this.voices.neon.channel);

    for (const voice of Object.values(this.voices)) voice.channel.connect(this.master);
    this.reverbs = [this.pulseReverb, this.bassReverb, this.padReverb, this.leadReverb, this.accentReverb, this.neonReverb];

    const silence = blankPhrase();
    this.sequences.rhythm = this.makeSequence((time, event) => {
      if (!event) return;
      const variation = this.activeVariation;
      if (event.kick) this.kick.triggerAttackRelease(variation?.profile.kickPitch ?? "C1", "8n", time, event.kick);
      if (event.snare) this.snare.triggerAttackRelease("8n", time, event.snare);
      if (event.hat) this.hat.triggerAttackRelease("16n", time, event.hat);
    }, silence);
    this.sequences.bass = this.makeSequence((time, event) => {
      if (event) this.bass.triggerAttackRelease(event.note, event.duration, time, event.velocity);
    }, silence);
    this.sequences.harmony = this.makeSequence((time, event) => {
      if (event) this.pad.triggerAttackRelease(event.notes, event.duration, time, event.velocity);
    }, silence);
    this.sequences.lead = this.makeSequence((time, event) => {
      if (event) this.lead.triggerAttackRelease(event.note, event.duration, time, event.velocity);
    }, silence);
    this.sequences.accent = this.makeSequence((time, event) => {
      if (event) this.accent.triggerAttackRelease(event.note, event.duration, time, event.velocity);
    }, silence);
    this.sequences.neon = this.makeSequence((time, event) => {
      if (event) this.neon.triggerAttackRelease(event.note, event.duration, time, event.velocity);
    }, silence);

    this.readyPromise = Promise.all(this.reverbs.map((reverb) => reverb.ready));
    this.prepared = true;
    return this.readyPromise;
  }

  createChannel(volume, pan) {
    return this.keep(new Tone.Channel({ volume, pan }));
  }

  makeSequence(callback, events) {
    const sequence = this.keep(new Tone.Sequence(callback, events, "16n"));
    sequence.loop = true;
    return sequence;
  }

  writePhrase(phrase) {
    this.sequences.rhythm.events = phrase.rhythm;
    this.sequences.bass.events = phrase.bass;
    this.sequences.harmony.events = phrase.harmony;
    this.sequences.lead.events = phrase.lead;
    this.sequences.accent.events = phrase.accent;
    this.sequences.neon.events = phrase.neon;
  }

  applyVariation(variation, time = Tone.now(), immediate = false) {
    this.activeVariation = variation;
    this.activePhase = variation.phaseId;
    this.currentParameters = {
      phaseId: variation.phaseId,
      bpm: variation.bpm,
      swing: variation.swing,
      mix: { ...variation.mix },
      pan: { ...variation.pan },
      cutoff: { ...variation.cutoff },
      effects: { ...variation.effects },
    };
    this.writePhrase(variation.phrase);
    this.transport.swing = variation.swing;

    if (immediate) {
      this.transport.bpm.value = variation.bpm;
      this.voices.pulse.channel.volume.value = variation.mix.pulse;
      this.voices.bass.channel.volume.value = variation.mix.bass;
      this.voices.pad.channel.volume.value = variation.mix.pad;
      this.voices.lead.channel.volume.value = variation.mix.lead;
      this.voices.accent.channel.volume.value = variation.mix.accent;
      this.voices.neon.channel.volume.value = variation.mix.neon;
      this.voices.pulse.channel.pan.value = variation.pan.pulse;
      this.voices.bass.channel.pan.value = variation.pan.bass;
      this.voices.pad.channel.pan.value = variation.pan.pad;
      this.voices.lead.channel.pan.value = variation.pan.lead;
      this.voices.accent.channel.pan.value = variation.pan.accent;
      this.voices.neon.channel.pan.value = variation.pan.neon;
      this.pulseFilter.frequency.value = variation.cutoff.pulse;
      this.bassFilter.frequency.value = variation.cutoff.bass;
      this.padFilter.frequency.value = variation.cutoff.pad;
      this.leadFilter.frequency.value = variation.cutoff.lead;
      this.accentFilter.frequency.value = variation.cutoff.accent;
      this.neonFilter.frequency.value = variation.cutoff.neon;
      this.pulseReverb.wet.value = variation.effects.pulseReverb;
      this.bassDrive.wet.value = variation.effects.bassDrive;
      this.bassDelay.wet.value = variation.effects.bassDelay;
      this.bassReverb.wet.value = variation.effects.bassReverb;
      this.padChorus.wet.value = variation.effects.padChorus;
      this.padReverb.wet.value = variation.effects.padReverb;
      this.leadDelay.wet.value = variation.effects.leadDelay;
      this.leadReverb.wet.value = variation.effects.leadReverb;
      this.accentDelay.wet.value = variation.effects.accentDelay;
      this.accentDelay.feedback.value = variation.effects.accentFeedback;
      this.accentReverb.wet.value = variation.effects.accentReverb;
      this.neonDrive.wet.value = variation.effects.neonDrive;
      this.neonChorus.wet.value = variation.effects.neonChorus;
      this.neonDelay.wet.value = variation.effects.neonDelay;
      this.neonDelay.feedback.value = variation.effects.neonFeedback;
      this.neonReverb.wet.value = variation.effects.neonReverb;
      this.bass.oscillator.type = variation.profile.waves.bass;
      this.lead.oscillator.type = variation.profile.waves.lead;
      this.accent.oscillator.type = variation.profile.waves.accent;
      this.pad.set({ oscillator: { type: variation.profile.waves.pad } });
      this.neon.oscillator.type = variation.profile.waves.neon;
      return;
    }

    const ramp = 1.6;
    this.transport.bpm.rampTo(variation.bpm, ramp, time);
    this.voices.pulse.channel.volume.rampTo(variation.mix.pulse, ramp, time);
    this.voices.bass.channel.volume.rampTo(variation.mix.bass, ramp, time);
    this.voices.pad.channel.volume.rampTo(variation.mix.pad, ramp, time);
    this.voices.lead.channel.volume.rampTo(variation.mix.lead, ramp, time);
    this.voices.accent.channel.volume.rampTo(variation.mix.accent, ramp, time);
    this.voices.neon.channel.volume.rampTo(variation.mix.neon, ramp, time);
    this.voices.pulse.channel.pan.rampTo(variation.pan.pulse, ramp, time);
    this.voices.bass.channel.pan.rampTo(variation.pan.bass, ramp, time);
    this.voices.pad.channel.pan.rampTo(variation.pan.pad, ramp, time);
    this.voices.lead.channel.pan.rampTo(variation.pan.lead, ramp, time);
    this.voices.accent.channel.pan.rampTo(variation.pan.accent, ramp, time);
    this.voices.neon.channel.pan.rampTo(variation.pan.neon, ramp, time);
    this.pulseFilter.frequency.rampTo(variation.cutoff.pulse, ramp, time);
    this.bassFilter.frequency.rampTo(variation.cutoff.bass, ramp, time);
    this.padFilter.frequency.rampTo(variation.cutoff.pad, ramp, time);
    this.leadFilter.frequency.rampTo(variation.cutoff.lead, ramp, time);
    this.accentFilter.frequency.rampTo(variation.cutoff.accent, ramp, time);
    this.neonFilter.frequency.rampTo(variation.cutoff.neon, ramp, time);
    this.pulseReverb.wet.rampTo(variation.effects.pulseReverb, ramp, time);
    this.bassDrive.wet.rampTo(variation.effects.bassDrive, ramp, time);
    this.bassDelay.wet.rampTo(variation.effects.bassDelay, ramp, time);
    this.bassReverb.wet.rampTo(variation.effects.bassReverb, ramp, time);
    this.padChorus.wet.rampTo(variation.effects.padChorus, ramp, time);
    this.padReverb.wet.rampTo(variation.effects.padReverb, ramp, time);
    this.leadDelay.wet.rampTo(variation.effects.leadDelay, ramp, time);
    this.leadReverb.wet.rampTo(variation.effects.leadReverb, ramp, time);
    this.accentDelay.wet.rampTo(variation.effects.accentDelay, ramp, time);
    this.accentDelay.feedback.rampTo(variation.effects.accentFeedback, ramp, time);
    this.accentReverb.wet.rampTo(variation.effects.accentReverb, ramp, time);
    this.neonDrive.wet.rampTo(variation.effects.neonDrive, ramp, time);
    this.neonChorus.wet.rampTo(variation.effects.neonChorus, ramp, time);
    this.neonDelay.wet.rampTo(variation.effects.neonDelay, ramp, time);
    this.neonDelay.feedback.rampTo(variation.effects.neonFeedback, ramp, time);
    this.neonReverb.wet.rampTo(variation.effects.neonReverb, ramp, time);
    this.bass.oscillator.type = variation.profile.waves.bass;
    this.lead.oscillator.type = variation.profile.waves.lead;
    this.accent.oscillator.type = variation.profile.waves.accent;
    this.pad.set({ oscillator: { type: variation.profile.waves.pad } });
    this.neon.oscillator.type = variation.profile.waves.neon;
  }

  setParameter(voiceId, parameter, value, ramp = 0.12) {
    const voice = this.voices?.[voiceId];
    if (!voice) return false;

    const targets = {
      pulse: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.pulseFilter.frequency,
        reverb: this.pulseReverb.wet,
      },
      bass: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.bassFilter.frequency,
        distortion: this.bassDrive.wet,
        delay: this.bassDelay.wet,
        reverb: this.bassReverb.wet,
      },
      pad: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.padFilter.frequency,
        chorus: this.padChorus.wet,
        reverb: this.padReverb.wet,
      },
      lead: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.leadFilter.frequency,
        delay: this.leadDelay.wet,
        reverb: this.leadReverb.wet,
      },
      accent: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.accentFilter.frequency,
        delay: this.accentDelay.wet,
        reverb: this.accentReverb.wet,
      },
      neon: {
        level: voice.channel.volume,
        pan: voice.channel.pan,
        cutoff: this.neonFilter.frequency,
        distortion: this.neonDrive.wet,
        chorus: this.neonChorus.wet,
        delay: this.neonDelay.wet,
        reverb: this.neonReverb.wet,
      },
    };
    const target = targets[voiceId][parameter];
    if (!target) return false;
    target.rampTo(Number(value), ramp, Tone.now());
    return true;
  }

  async start(phaseId, stays = 0) {
    if (this.started) return;
    if (this.startPromise) return this.startPromise;

    this.startPromise = (async () => {
      const contextStart = Tone.start();
      await this.preparePromise;
      await contextStart;
      if (this.started) return;

      const variation = this.pendingVariation?.phaseId === phaseId
        ? this.pendingVariation
        : makeVariation(phaseId, stays);
      this.pendingVariation = null;
      this.applyVariation(variation, Tone.now(), true);
      this.transport.stop();
      this.transport.cancel();
      this.transport.position = "0:0:0";
      this.sequences.rhythm.start(0);
      this.sequences.bass.start(0);
      this.sequences.harmony.start(0);
      this.sequences.lead.start(0);
      this.sequences.accent.start(0);
      this.sequences.neon.start(0);
      this.started = true;

      const now = Tone.now();
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(0, now);
      this.master.gain.linearRampToValueAtTime(MASTER_LEVEL, now + 1.25);
      this.transport.start(now + 0.05);
    })().catch((error) => {
      this.startPromise = null;
      throw error;
    });

    return this.startPromise;
  }

  enterPhase(phaseId, stays = 0, { immediate = false } = {}) {
    const variation = makeVariation(phaseId, stays);
    this.activePhase = phaseId;

    if (!this.started) {
      this.pendingVariation = variation;
      return;
    }

    this.applyVariation(variation, Tone.now(), immediate);
  }

  fadeOut(duration = 0.65) {
    if (!this.started) return;
    const now = Tone.now();
    this.master.gain.cancelAndHoldAtTime(now);
    this.master.gain.linearRampToValueAtTime(0, now + duration);
  }

  fadeIn(duration = 1.1) {
    if (!this.started) return;
    const now = Tone.now();
    this.master.gain.cancelAndHoldAtTime(now);
    this.master.gain.linearRampToValueAtTime(MASTER_LEVEL, now + duration);
  }

  dispose() {
    if (this.started) this.transport.stop();
    for (const sequence of Object.values(this.sequences)) sequence.dispose();
    this.nodes.slice().reverse().forEach((node) => node.dispose());
    this.started = false;
  }
}

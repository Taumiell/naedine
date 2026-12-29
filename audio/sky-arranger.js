// Rebuild the current four-bar phrase from its own harmony; never reroll on drag.
export function arrangeSky(base, sky, transpose) {
  const density = Math.min(2, Math.floor(sky.density * 3));
  const register = Math.min(2, Math.floor(sky.brightness * 3));
  const profile = base.profile;
  const night = base.phaseId === 'night';
  const shift = [-12, 0, 12][register];
  const phrase = Object.fromEntries(['rhythm', 'bass', 'harmony', 'lead', 'accent', 'neon'].map(id => [id, Array(64).fill(null)]));
  const leadSteps = night
    ? [[0, 10], [0, 6, 12], [0, 3, 6, 10, 12, 15]][density]
    : [[0, 8], [0, 4, 7, 12], [0, 2, 4, 6, 8, 11, 12, 14]][density];
  const bassSteps = [[0, 8], [0, 6, 8, 14], [0, 3, 6, 8, 10, 12, 14]][density];
  const chordSteps = register === 0 ? [0, 1, 0, 1] : register === 1 ? [0, 1, 2, 1] : [0, 2, 1, 3, 2, 0, 3, 1];
  const soften = [1, .9, .78][density];
  const note = (pitch, octaves = 0) => transpose(pitch, octaves);

  for (let bar = 0; bar < 4; bar++) {
    const offset = bar * 16;
    const chord = base.phrase.progression[bar];
    const kick = density === 0 ? [0] : profile.kickPatterns[Math.min(density - 1, profile.kickPatterns.length - 1)];
    const snare = density === 0 ? [] : profile.snarePatterns[Math.min(density - 1, profile.snarePatterns.length - 1)];
    const hats = density === 0 ? [6, 14] : density === 1 ? profile.hatPatterns[0] : night ? [2, 6, 10, 14] : [0, 2, 4, 6, 8, 10, 12, 14];
    for (let step = 0; step < 16; step++) {
      const event = { kick: kick.includes(step) ? .6 * soften : 0, snare: snare.includes(step) ? profile.snareLevel * soften : 0, hat: hats.includes(step) ? profile.hatLevel * soften : 0 };
      if (event.kick || event.snare || event.hat) phrase.rhythm[offset + step] = event;
    }
    for (const step of bassSteps) {
      const source = chord[step % 8 === 0 ? 0 : 2];
      phrase.bass[offset + step] = { note: source.replace(/-?\d+$/, '2'), duration: density === 0 ? '4n' : '8n', velocity: .54 * soften };
    }
    if (bar % profile.chordEveryBars === 0) phrase.harmony[offset] = { notes: chord, duration: profile.padDuration, velocity: (profile.padVelocity[0] + profile.padVelocity[1]) / 2 };
    leadSteps.forEach((step, index) => {
      const chordIndex = chordSteps[(index + bar) % chordSteps.length] % chord.length;
      // All three registers stay inside this period's harmony.
      phrase.lead[offset + step] = { note: note(chord[chordIndex], 12 + shift), duration: density === 0 ? '2n' : density === 1 ? '8n.' : '16n', velocity: .48 * soften };
      if (density > 0 && index % 2 === 1) {
        const replyStep = Math.min(15, step + (density === 2 ? 1 : 2));
        phrase.accent[offset + replyStep] = { note: note(chord[(chordIndex + 1) % chord.length], 12 + shift), duration: '8n', velocity: (profile.accentVelocity[0] + profile.accentVelocity[1]) / 2 * soften };
      }
    });
    if (base.phaseId === 'evening') {
      const steps = [[0, 8], [0, 3, 6, 8, 11, 14], [0, 2, 3, 5, 6, 8, 10, 11, 13, 14]][density];
      steps.forEach((step, index) => {
        phrase.neon[offset + step] = { note: note(chord[chordSteps[index % chordSteps.length] % chord.length], 12 + shift), duration: density === 0 ? '8n' : '16n', velocity: .45 * soften };
      });
    }
  }
  return { ...phrase, progression: base.phrase.progression };
}

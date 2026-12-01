(() => {
  "use strict";
  const A = window.AOS;
  let ctx, master, sfx, music;
  let settings = {};
  let scene;
  let beat = 0;
  let nextBeat = 0;
  let pitchStep = 0;
  let lastCombat = -Infinity;
  const targets = { master: null, sfx: null, music: null };
  const tracks = {};
  const last = Object.create(null);

  const patterns = {
    click: [[475, 0.065, 0.11, "sine", 1.28]],
    shoot: [[372, 0.073, 0.052, "sine", 0.64]],
    hit: [[184, 0.046, 0.040, "triangle", 0.71]],
    die: [[262, 0.10, 0.072, "sine", 0.66]],
    hurt: [[148, 0.16, 0.21, "triangle", 0.49], [90, 0.13, 0.10, "sine", 0.68, 0.035]],
    level: [[392, 0.18, 0.14], [523.25, 0.19, 0.13, "triangle", 1, 0.09], [659.25, 0.25, 0.12, "sine", 1, 0.17]],
    chest: [[294, 0.16, 0.15, "triangle", 0.84], [587.33, 0.19, 0.14, "triangle", 1, 0.24], [880, 0.34, 0.14, "sine", 1, 0.34]],
    revive: [[220, 0.17, 0.14, "sine", 1.9], [440, 0.26, 0.16, "triangle", 1.4, 0.12]],
    milestone: [[523.25, 0.18, 0.16], [659.25, 0.19, 0.14, "triangle", 1, 0.08], [783.99, 0.22, 0.14, "triangle", 1, 0.16], [1046.50, 0.36, 0.12, "sine", 1, 0.24]],
    warning: [[174.61, 0.25, 0.17, "triangle", 1.4], [174.61, 0.28, 0.17, "triangle", 1.4, 0.29], [130.81, 0.47, 0.14, "sine", 0.88, 0.60]],
    win: [[261.63, 0.23, 0.16], [329.63, 0.22, 0.15, "triangle", 1, 0.11], [392, 0.23, 0.15, "triangle", 1, 0.22], [523.25, 0.54, 0.17, "triangle", 1, 0.34], [659.25, 0.48, 0.08, "sine", 1, 0.36]]
  };
  const throttle = { click: 0.08, hit: 0.15, shoot: 0.19, die: 0.15, gem: 0.073, warning: 0.85 };
  const pitchOffsets = [0, -16, 9, -5, 17, -11, 4, 12, -19];
  const scores = {
    title: {
      stepTime: 0.36,
      chords: [[48, 55, 59, 62, 64], [45, 52, 55, 59, 60], [41, 53, 57, 64, 67], [43, 55, 57, 60, 62]],
      bass: [0, 4], lead: [4, -1, -1, 3, -1, 2, 3, -1], octave: 12,
      bassLength: 2.5, bassGain: 0.13, leadGain: 0.070, padLength: 6.9
    },
    battle: {
      stepTime: 0.277,
      chords: [[50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [41, 53, 57, 60, 64], [48, 55, 58, 62, 64]],
      bass: [0, 3, 6], lead: [-1, 2, 4, -1, 3, -1, 2, -1], octave: 12,
      bassLength: 1.35, bassGain: 0.16, leadGain: 0.063, padLength: 5.7
    },
    boss: {
      stepTime: 0.234,
      chords: [[43, 50, 55, 58, 62], [44, 51, 56, 60, 63], [43, 50, 55, 58, 62], [41, 48, 53, 56, 62]],
      bass: [0, 2, 4, 6, 7], lead: [3, -1, 2, 3, -1, 4, -1, 2], octave: 0,
      bassLength: 0.95, bassGain: 0.22, leadGain: 0.088, padLength: 6.8
    }
  };

  function note(bus, from, duration, volume, type = "triangle", ratio = 1, when = ctx.currentTime, attack = 0.018) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, when);
    if (ratio !== 1) osc.frequency.exponentialRampToValueAtTime(from * ratio, when + duration * 0.78);
    env.gain.setValueAtTime(0.001, when);
    env.gain.exponentialRampToValueAtTime(volume, when + Math.min(attack, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(env).connect(bus);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
    osc.start(when);
    osc.stop(when + duration + 0.015);
  }

  function midi(key) {
    return 440 * 2 ** ((key - 69) / 12);
  }

  function setScene(nextScene, now) {
    if (scene === nextScene) return;
    if (scene) tracks[scene].gain.setTargetAtTime(0, now, 0.10);
    tracks[nextScene].gain.setTargetAtTime(1, now, 0.09);
    scene = nextScene;
    beat = 0;
    nextBeat = 0;
  }

  function musicBeat() {
    const score = scores[scene];
    const track = tracks[scene];
    const step = beat % 8;
    const bar = Math.floor(beat / 8);
    const chord = score.chords[bar];
    if (score.bass.includes(step)) {
      const bass = chord[step === 7 ? 1 : 0] - 12;
      note(track, midi(bass), score.bassLength * score.stepTime, score.bassGain, scene === "title" ? "sine" : "triangle", 1, nextBeat);
    }
    if (step === 0) {
      note(track, midi(chord[1]), score.padLength * score.stepTime, 0.065, "triangle", 1, nextBeat, 0.20);
      note(track, midi(chord[3]), score.padLength * score.stepTime, 0.049, "sine", 1, nextBeat + 0.025, 0.22);
    }
    const lead = score.lead[step];
    if (lead >= 0) {
      const offset = scene === "title" && step % 2 ? 0.05 : 0;
      note(track, midi(chord[lead] + score.octave), score.stepTime * 1.25, score.leadGain, "sine", 1, nextBeat + offset);
    }
    nextBeat += score.stepTime;
    beat = (beat + 1) % (score.chords.length * 8);
  }

  A.Audio = {
    unlock() {
      if (!ctx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        try {
          ctx = new AudioContext();
          master = ctx.createGain();
          sfx = ctx.createGain();
          music = ctx.createGain();
          master.gain.value = settings.muted ? 0 : 0.25;
          sfx.gain.value = settings.sfx ?? 0.72;
          music.gain.value = settings.music ?? 0.46;
          sfx.connect(master);
          music.connect(master);
          master.connect(ctx.destination);
          for (const name of Object.keys(scores)) {
            const track = ctx.createGain();
            track.gain.value = 0;
            track.connect(music);
            tracks[name] = track;
          }
        } catch {
          ctx = undefined;
          return;
        }
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    },
    play(name, value = 1) {
      if (!ctx || ctx.state !== "running" || settings.muted || !settings.sfx) return;
      const now = ctx.currentTime;
      if (now - (last[name] ?? -Infinity) < (throttle[name] ?? 0.10)) return;
      const combat = name === "shoot" || name === "hit" || name === "die";
      if (combat && now - lastCombat < 0.047) return;
      if (combat) lastCombat = now;
      last[name] = now;
      // Keep cosmetic variation independent of the seeded gameplay random stream.
      const pitch = 2 ** (pitchOffsets[pitchStep] / 1200);
      pitchStep = (pitchStep + 1) % pitchOffsets.length;
      if (name === "gem") {
        note(sfx, 392 * pitch * 2 ** (Math.min(14, value) / 19), 0.10, 0.10, "sine", 1.28);
        return;
      }
      for (const [freq, duration, gain, type, ratio, delay = 0] of patterns[name] || []) {
        note(sfx, freq * pitch, duration, gain, type, ratio, now + delay);
      }
    },
    update(nextSettings, state, bossActive = false) {
      settings = nextSettings;
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const nextScene = state === "title" ? "title"
        : state === "playing" || state === "levelup" ? (bossActive ? "boss" : "battle") : null;
      const masterVolume = settings.muted ? 0 : 0.25;
      const musicVolume = nextScene ? settings.music : 0;
      if (targets.master !== masterVolume) {
        master.gain.setTargetAtTime(masterVolume, now, 0.025);
        targets.master = masterVolume;
      }
      if (targets.sfx !== settings.sfx) {
        sfx.gain.setTargetAtTime(settings.sfx, now, 0.025);
        targets.sfx = settings.sfx;
      }
      if (targets.music !== musicVolume) {
        music.gain.setTargetAtTime(musicVolume, now, 0.12);
        targets.music = musicVolume;
      }
      if (nextScene) setScene(nextScene, now);
      if (!nextScene || !musicVolume || settings.muted) {
        nextBeat = 0;
        return;
      }
      if (nextBeat <= now) nextBeat = now + 0.025;
      if (nextBeat <= now + 0.11) musicBeat();
    }
  };
})();

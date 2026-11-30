(() => {
  "use strict";
  const A = window.AOS;
  let ctx, master, sfx, music;
  let settings = {};
  let beat = 0;
  let nextBeat = 0;
  const targets = { master: null, sfx: null, music: null };
  const last = Object.create(null);

  const patterns = {
    click: [[470, 0.07, 0.14, "sine", 1.4]],
    shoot: [[440, 0.065, 0.055, "triangle", 0.56]],
    hit: [[165, 0.045, 0.055, "triangle", 0.55]],
    die: [[264, 0.08, 0.095, "sine", 0.55]],
    hurt: [[148, 0.15, 0.24, "triangle", 0.44], [88, 0.13, 0.14, "sine", 0.62, 0.03]],
    level: [[392, 0.20, 0.17], [523.25, 0.18, 0.16, "triangle", 1, 0.09], [659.25, 0.29, 0.17, "triangle", 1, 0.17]],
    chest: [[392, 0.15, 0.16], [587.33, 0.17, 0.15, "triangle", 1, 0.08], [880, 0.27, 0.13, "sine", 1, 0.16]],
    revive: [[220, 0.17, 0.17, "sine", 2.0], [440, 0.24, 0.19, "triangle", 1.5, 0.12]],
    warning: [[172, 0.34, 0.22, "triangle", 1.5], [172, 0.36, 0.22, "triangle", 1.55, 0.40], [144, 0.53, 0.16, "triangle", 0.77, 0.82]],
    win: [[261.63, 0.23, 0.21], [329.63, 0.22, 0.19, "triangle", 1, 0.11], [392, 0.23, 0.18, "triangle", 1, 0.22], [523.25, 0.54, 0.20, "triangle", 1, 0.34], [659.25, 0.48, 0.09, "sine", 1, 0.36]]
  };
  const throttle = { click: 0.06, hit: 0.085, shoot: 0.14, die: 0.092, gem: 0.045 };
  const chords = [[45, 52, 55, 60], [41, 48, 52, 57], [48, 55, 59, 64], [43, 50, 53, 62]];
  const motif = [2, -1, 3, -1, 1, 2, -1, 3];

  function note(bus, from, duration, volume, type = "triangle", ratio = 1, when = ctx.currentTime) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, when);
    if (ratio !== 1) osc.frequency.exponentialRampToValueAtTime(from * ratio, when + duration * 0.78);
    env.gain.setValueAtTime(0.001, when);
    env.gain.exponentialRampToValueAtTime(Math.max(0.002, volume), when + Math.min(0.018, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(env).connect(bus);
    osc.onended = () => { osc.disconnect(); env.disconnect(); };
    osc.start(when);
    osc.stop(when + duration + 0.015);
  }

  function midi(key) {
    return 440 * 2 ** ((key - 69) / 12);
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
      if (now - (last[name] ?? -10) < (throttle[name] || 0.10)) return;
      last[name] = now;
      if (name === "gem") {
        note(sfx, 430 * 2 ** (Math.min(15, value) / 19), 0.105, 0.14, "sine", 1.48);
        return;
      }
      for (const [freq, duration, gain, type, ratio, delay = 0] of patterns[name] || []) {
        note(sfx, freq, duration, gain, type, ratio, now + delay);
      }
    },
    update(nextSettings, state) {
      settings = nextSettings;
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const playMusic = state === "title" || state === "playing" || state === "levelup";
      const masterVolume = settings.muted ? 0 : 0.25;
      const musicVolume = playMusic ? settings.music : 0;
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
      if (!playMusic || !settings.music || settings.muted) {
        nextBeat = 0;
        return;
      }
      if (nextBeat < now) nextBeat = now + 0.025;
      if (nextBeat > now + 0.11) return;
      const step = beat % 8;
      const chord = chords[Math.floor(beat / 8) % chords.length];
      if (step === 0 || step === 4) note(music, midi(chord[0] - 12), 0.54, 0.23, "sine", 1, nextBeat);
      if (step === 0) {
        note(music, midi(chord[1]), 1.07, 0.065, "triangle", 1, nextBeat);
        note(music, midi(chord[2]), 1.02, 0.06, "sine", 1, nextBeat + 0.018);
      }
      if (motif[step] >= 0) note(music, midi(chord[motif[step]] + 12), 0.3, 0.08, "sine", 1, nextBeat);
      nextBeat += 0.31;
      beat = (beat + 1) % 32;
    }
  };
})();

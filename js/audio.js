(() => {
  "use strict";
  const A = window.AOS;
  let ctx, master, sfx, music, duck, bgmGain;
  let settings = { sfx: 0.72, music: 0.46 };
  let scene;
  let runTrack = "office";
  let bgm;
  let resumePending;
  let pendingUi;
  let beat = 0;
  let nextBeat = 0;
  let pitchStep = 0;
  let impactStep = 0;
  let lastCombat = -Infinity;
  let hitSeed = Date.now() >>> 0;
  let hitVoices = 0;
  let lightVoices = 0;
  const targets = {};
  const tracks = {};
  const last = Object.create(null);
  const buffers = new Map();
  const effects = new Set();
  const bgmFiles = { office: "bgm/bgm_no_gravity", server: "bgm/bgm_out_of_the_orbit" };
  const uiSamples = {
    click: "ui/ui_click", hover: "ui/ui_hover", back: "ui/ui_back", upgrade: "ui/ui_upgrade", error: "ui/ui_error"
  };
  const glitchSamples = {
    elite: "glitch/glitch_elite_spawn", hurt: "glitch/glitch_player_hurt",
    bossAlarm: "glitch/glitch_boss_alarm", win: "glitch/glitch_boss_down"
  };
  const hitFiles = ["glitch/glitch_hit_01", "glitch/glitch_hit_02", "glitch/glitch_hit_03"];
  const sampleGains = { click: 0.42, hover: 0.24, back: 0.42, upgrade: 0.52, error: 0.42,
    elite: 0.32, hurt: 0.52, bossAlarm: 0.58, win: 0.56 };
  const actionCues = {
    select: "hover", "collection-tab": "hover", title: "back", skip: "back",
    choice: null, resume: null, "close-page": null, "cancel-reset": null, purchase: null, unlock: null
  };
  const fallback = { hover: "click", back: "click", error: "click", upgrade: "level", elite: "die", bossAlarm: "warning" };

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
  const throttle = { click: 0.08, hover: 0.13, hit: 0.15, shoot: 0.19, die: 0.15, gem: 0.073,
    warning: 0.85, bossAlarm: 0.85, elite: 0.50, hurt: 0.30 };
  const pitchOffsets = [0, -16, 9, -5, 17, -11, 4, 12, -19];
  const scores = {
    midnight: {
      stepTime: 0.375,
      chords: [[45, 52, 55, 59, 64], [41, 48, 52, 57, 60], [48, 55, 59, 62, 67], [43, 50, 53, 57, 62]],
      bass: [0, 3, 5, 7], lead: [4, -1, 3, 2, -1, 4, 1, -1], octave: 0,
      bassLength: 1.1, bassGain: 0.19, leadGain: 0.085, padLength: 7.5
    },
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

  async function loadSample(file) {
    try {
      const response = await fetch(`assets/audio/${file}.mp3`);
      if (response.ok) buffers.set(file, await ctx.decodeAudioData(await response.arrayBuffer()));
    } catch {
      // Keep the synthesized cue if the asset is unavailable or undecodable.
    }
  }

  function loadSamples() {
    // Browsers block fetch on file://, where the synthesizer already works offline.
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== "function") return;
    const files = [...Object.values(bgmFiles), ...Object.values(uiSamples), ...Object.values(glitchSamples), ...hitFiles];
    for (const file of files) loadSample(file);
  }

  function playSample(buffer, volume, rate = 1, isHit = false, isLight = false) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain).connect(sfx);
    effects.add(source);
    if (isHit) hitVoices++;
    if (isLight) lightVoices++;
    source.onended = () => {
      effects.delete(source);
      if (isHit) hitVoices--;
      if (isLight) lightVoices--;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  function syncMaster() {
    const volume = settings.muted || document.hidden ? 0 : 0.25;
    if (targets.master === volume) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    if (volume) master.gain.setTargetAtTime(volume, now, 0.025);
    else {
      master.gain.setValueAtTime(0, now);
      pendingUi = null;
      for (const source of effects) source.stop();
    }
    targets.master = volume;
  }

  function startBgm(buffer, now) {
    for (const track of Object.values(tracks)) {
      track.gain.cancelScheduledValues(now);
      track.gain.setValueAtTime(0, now);
    }
    scene = null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(bgmGain);
    bgm = { source, stopping: false };
    source.onended = () => { source.disconnect(); bgm = null; };
    bgmGain.gain.cancelScheduledValues(now);
    bgmGain.gain.setValueAtTime(0, now);
    bgmGain.gain.linearRampToValueAtTime(0.64, now + 0.20);
    source.start(now);
  }

  function stopBgm() {
    if (!bgm || bgm.stopping) return;
    const now = ctx.currentTime;
    holdGain(bgmGain.gain, now);
    bgmGain.gain.linearRampToValueAtTime(0, now + 0.16);
    bgm.source.stop(now + 0.16);
    bgm.stopping = true;
  }

  function holdGain(param, now) {
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
      const value = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
    }
  }

  function setScene(nextScene, now) {
    if (scene === nextScene) return;
    if (scene) {
      holdGain(tracks[scene].gain, now);
      tracks[scene].gain.setTargetAtTime(0, now, 0.10);
    }
    if (nextScene) {
      holdGain(tracks[nextScene].gain, now);
      tracks[nextScene].gain.setTargetAtTime(1, now, 0.09);
    }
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
    if (scene === "midnight") {
      // 80 BPM: pitched kick, soft rim and tonal hats; no random/noise source.
      if (step === 0 || step === 4 || (bar % 2 && step === 6)) note(track, 95, .17, .25, "sine", .38, nextBeat, .003);
      if (step === 2 || step === 6) {
        note(track, 185, .085, .065, "triangle", .55, nextBeat + .025, .002);
        note(track, 940, .035, .026, "sine", .7, nextBeat + .025, .002);
      }
      if (step % 2) note(track, 3100, .025, .017, "square", .85, nextBeat + .035, .002);
    }
    nextBeat += score.stepTime;
    beat = (beat + 1) % (score.chords.length * 8);
  }

  function updateMusic(state, bossActive, now) {
    const ducked = state === "paused" || state === "levelup";
    const inRun = state === "playing" || ducked;
    if (!inRun) stopBgm();
    const duckVolume = ducked ? 0.24 : 1;
    if ((inRun || !bgm) && targets.duck !== duckVolume) {
      duck.gain.setTargetAtTime(duckVolume, now, 0.08);
      targets.duck = duckVolume;
    }

    const buffer = inRun && buffers.get(bgmFiles[runTrack]);
    if (buffer && !bgm) startBgm(buffer, now);
    const nextScene = bgm ? null : state === "title" ? "title" : inRun ? (runTrack === "midnight" ? "midnight" : bossActive ? "boss" : "battle") : null;
    setScene(nextScene, now);
    if (!nextScene || !settings.music || !targets.master) {
      nextBeat = 0;
      return;
    }
    if (nextBeat <= now) nextBeat = now + 0.025;
    if (nextBeat <= now + 0.11) musicBeat();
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
          master.gain.value = settings.muted || document.hidden ? 0 : 0.25;
          sfx.gain.value = settings.sfx;
          music.gain.value = settings.music;
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -20;
          limiter.knee.value = 12;
          limiter.ratio.value = 6;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.16;
          sfx.connect(limiter).connect(master);
          master.connect(ctx.destination);
          for (const name of Object.keys(scores)) {
            if (name === "midnight") continue;
            const track = ctx.createGain();
            track.gain.value = 0;
            track.connect(music);
            tracks[name] = track;
          }
          duck = ctx.createGain();
          music.connect(duck).connect(master);
          bgmGain = ctx.createGain();
          bgmGain.gain.value = 0;
          bgmGain.connect(music);
          tracks.midnight = ctx.createGain();
          tracks.midnight.gain.value = 0;
          tracks.midnight.connect(music);
        } catch {
          ctx = undefined;
          return;
        }
        loadSamples();
      }
      if (ctx.state !== "running") {
        const request = ctx.resume();
        resumePending = request;
        request.then(() => {
          const cue = pendingUi;
          pendingUi = null;
          if (cue && performance.now() - cue.at < 250) A.Audio.play(cue.name);
        }).catch(() => {
          if (resumePending === request) pendingUi = null;
        }).finally(() => {
          if (resumePending === request) resumePending = null;
        });
      }
    },
    play(name, value = 1) {
      if (name === "run-start") {
        runTrack = value;
        stopBgm();
        return;
      }
      if (name === "click" && Object.hasOwn(actionCues, value)) name = actionCues[value];
      if (!name || !ctx || document.hidden || settings.muted || !settings.sfx) return;
      if (ctx.state !== "running") {
        if (resumePending && Object.hasOwn(uiSamples, name)) pendingUi = { name, at: performance.now() };
        return;
      }
      const now = ctx.currentTime;
      const isHit = name === "hit" || name === "die";
      const light = name === "hit" && value !== "crit" && value !== "heavy";
      // Independent, low-gain impact layers; never consume gameplay RNG.
      // Light ticks have their own clock and need no decoded sample or long-lived voice.
      const sinceImpact = now - (last.impact ?? -Infinity);
      if (isHit && (light || (sinceImpact >= 0.024 && sinceImpact < 0.09)) &&
          now - (last.tick ?? -Infinity) >= 0.024) {
        last.tick = now;
        note(sfx, 220, .024, .028, "sine", .78, now, .002);
      }
      if (isHit && !light && now - (last.impact ?? -Infinity) >= 0.09) {
        last.impact = now;
        const pitch = 2 ** (pitchOffsets[impactStep] / 1200);
        impactStep = (impactStep + 1) % pitchOffsets.length;
        note(sfx, 155 * pitch, .065, .13, "triangle", .35, now, .003);
        if ((value === "crit" || value === "heavy" || name === "die") && now - (last.metal ?? -Infinity) >= .16) {
          last.metal = now;
          note(sfx, 790 * pitch, .055, .045, "square", .38, now, .002);
          note(sfx, 78 * pitch, .11, .10, "sine", .40, now, .004);
        }
      }
      if (isHit && hitFiles.some(file => buffers.has(file))) {
        // Reserve sample capacity for strong hits/kills. Quiet light samples cannot
        // consume all three voices or delay either the tick or the heavy layers.
        const channel = light ? "lightSample" : "hitSample";
        if (hitVoices >= 3 || (light && (lightVoices >= 1 || hitVoices >= 2)) ||
            now - (last[channel] ?? -Infinity) < (light ? 0.22 : 0.09)) return;
        // Use an independent random stream even when the game replaces Math.random.
        hitSeed = (Math.imul(hitSeed, 1664525) + 1013904223) >>> 0;
        const buffer = buffers.get(hitFiles[(hitSeed >>> 16) % hitFiles.length]);
        if (buffer) {
          playSample(buffer, light ? 0.09 : 0.24, 0.9 + (hitSeed & 65535) / 65535 * 0.2, true, light);
          last[channel] = now;
          return;
        }
      }
      if (isHit) return; // Synth layers above also cover missing/offline samples.
      if (now - (last[name] ?? -Infinity) < (throttle[name] ?? 0.10)) return;
      const buffer = buffers.get(uiSamples[name] || glitchSamples[name]);
      if (buffer) {
        playSample(buffer, sampleGains[name]);
        last[name] = now;
        return;
      }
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
      for (const [freq, duration, gain, type, ratio, delay = 0] of patterns[fallback[name] || name] || []) {
        note(sfx, freq * pitch, duration, gain, type, ratio, now + delay);
      }
    },
    update(nextSettings, state, bossActive = false) {
      settings = nextSettings;
      if (!ctx) return;
      syncMaster();
      const now = ctx.currentTime;
      if (targets.sfx !== settings.sfx) {
        sfx.gain.setValueAtTime(settings.sfx, now);
        targets.sfx = settings.sfx;
      }
      if (targets.music !== settings.music) {
        music.gain.setValueAtTime(settings.music, now);
        targets.music = settings.music;
      }
      if (ctx.state === "running") updateMusic(state, bossActive, now);
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (!ctx || !document.hidden) return;
    syncMaster();
    if (bgm || scene === "battle" || scene === "boss" || scene === "midnight") {
      const now = ctx.currentTime;
      duck.gain.cancelScheduledValues(now);
      duck.gain.setValueAtTime(0.24, now);
      targets.duck = 0.24;
    }
  });

  document.addEventListener("pointerover", event => {
    if ((event.pointerType !== "mouse" && event.pointerType !== "pen") || !matchMedia("(any-hover: hover)").matches) return;
    const control = event.target.closest?.("#ui button[data-action], #ui select, #ui .mode-option, #ui .map-option");
    if (control && !control.contains(event.relatedTarget) && !control.matches(":disabled") && !control.closest("[inert]")) {
      A.Audio.play("hover");
    }
  });

  // Disabled buttons suppress click events, but pointer release still identifies the attempted action.
  document.addEventListener("pointerup", event => {
    if (event.button !== 0 || !event.isTrusted) return;
    const control = event.target.closest?.("#ui button[data-action]:disabled");
    if (!control || control.closest("[inert]")) return;
    A.Audio.unlock();
    A.Audio.play("error");
  }, { capture: true, passive: true });
})();

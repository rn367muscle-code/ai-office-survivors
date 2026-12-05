(() => {
  "use strict";
  const A = window.AOS;
  const KEY = "aos.office-survival";
  const VERSION = 9; // All previous versions migrate through normalize, including equipment defaults.
  const GameSpeeds = Object.freeze([1, 1.5, 2]);
  const Shop = [
    { id: "hp", nameKey: "shop.hp.name", descriptionKey: "shop.hp.description", max: 5, cost: 90 },
    { id: "attack", nameKey: "shop.attack.name", descriptionKey: "shop.attack.description", max: 5, cost: 110 },
    { id: "speed", nameKey: "shop.speed.name", descriptionKey: "shop.speed.description", max: 5, cost: 85 },
    { id: "pickup", nameKey: "shop.pickup.name", descriptionKey: "shop.pickup.description", max: 5, cost: 75 },
    { id: "xp", nameKey: "shop.xp.name", descriptionKey: "shop.xp.description", max: 5, cost: 125 },
    { id: "revive", nameKey: "shop.revive.name", descriptionKey: "shop.revive.description", max: 2, cost: 350 },
    { id: "reroll", nameKey: "shop.reroll.name", descriptionKey: "shop.reroll.description", max: 3, cost: 95 },
    { id: "skip", nameKey: "shop.skip.name", descriptionKey: "shop.skip.description", max: 3, cost: 80 },
    { id: "banish", nameKey: "shop.banish.name", descriptionKey: "shop.banish.description", max: 3, cost: 105 }
  ];

  function mapRecords() {
    return {
      classic: { time: 0, kills: 0, endlessMilestone: 0, wins: 0, score: 0 },
      energy: { time: 0, kills: 0, energy: 0, clearTime: 0, endlessMilestone: 0, wins: 0, score: 0 }
    };
  }

  function fresh() {
    return {
      version: VERSION,
      points: 0,
      equipment: A.Equipment.fresh(),
      records: Object.fromEntries(Object.keys(A.Maps).map(id => [id, mapRecords()])),
      perks: {},
      unlocked: [0, 1, 2],
      seen: { weapons: [], passives: [], enemies: [], evolutions: [] },
      settings: {
        muted: false, sfx: 0.72, music: 0.46, shake: true, reduceShake: false, numbers: true,
        quality: "auto", joystick: "floating", fps: false, speed: GameSpeeds[0], mode: "energy", map: "office", difficulty: "normal", language: null
      },
      tutorialSeen: false
    };
  }

  function number(value, fallback = 0, max = Number.MAX_SAFE_INTEGER) {
    return typeof value === "number" && Number.isFinite(value) ? A.clamp(value, 0, max) : fallback;
  }

  function normalize(raw) {
    const save = fresh();
    if (!raw || typeof raw !== "object") return save;
    save.points = Math.floor(number(raw.points ?? raw.currency));
    save.equipment = A.Equipment.normalize(raw.equipment);
    const legacy = raw.record;
    const hasLegacyEnergy = legacy?.energy != null || legacy?.clearTime != null;
    const legacyMode = raw.version === 3 || (raw.version == null && hasLegacyEnergy) ? "energy" : "classic";
    const legacyStats = { time: legacy?.time ?? raw.bestTime, kills: legacy?.kills ?? raw.bestKills };
    for (const [mapId, records] of Object.entries(save.records)) {
      const office = mapId === "office";
      for (const [id, record] of Object.entries(records)) {
        const stored = raw.records?.[mapId]?.[id] ?? (office ? raw.records?.[id] : null);
        const previous = office && id === legacyMode ? legacyStats : null;
        record.time = number(stored?.time ?? previous?.time);
        record.kills = Math.floor(number(stored?.kills ?? previous?.kills));
        record.endlessMilestone = Math.floor(number(stored?.endlessMilestone));
        record.wins = Math.floor(number(stored?.wins));
        record.score = Math.floor(number(stored?.score));
        if (id === "energy") {
          record.energy = number(stored?.energy ?? (office ? legacy?.energy : 0), 0, 100);
          record.clearTime = number(stored?.clearTime ?? (office ? legacy?.clearTime : 0));
        }
      }
    }
    for (const perk of Shop) {
      const level = Math.floor(number(raw.perks?.[perk.id], 0, perk.max));
      if (level) save.perks[perk.id] = level;
    }
    if (Array.isArray(raw.unlocked)) {
      for (const index of [3, 4]) if (raw.unlocked.includes(index)) save.unlocked.push(index);
    }
    for (const group of Object.keys(save.seen)) {
      if (Array.isArray(raw.seen?.[group])) {
        const ids = raw.seen[group].slice(0, 150).filter(x => typeof x === "string");
        if (group === "evolutions" && !(raw.version >= 7) && ids.length) {
          // Older codex entries could be stored under the original display name.
          const legacyNames = new Map(Object.values(A.WeaponDefs).map(def => [A.I18n.original(def.evolutionKey), def.id]));
          save.seen[group] = [...new Set(ids.map(id => legacyNames.get(id) ?? id))];
        } else {
          save.seen[group] = [...new Set(ids)];
        }
      }
    }
    const settings = raw.settings || {};
    if (typeof raw.muted === "boolean") save.settings.muted = raw.muted;
    for (const id of ["muted", "shake", "reduceShake", "numbers", "fps"]) {
      if (typeof settings[id] === "boolean") save.settings[id] = settings[id];
    }
    for (const id of ["sfx", "music"]) save.settings[id] = number(settings[id], save.settings[id], 1);
    if (["auto", "high", "low"].includes(settings.quality)) save.settings.quality = settings.quality;
    if (["floating", "fixed"].includes(settings.joystick)) save.settings.joystick = settings.joystick;
    if (GameSpeeds.includes(settings.speed)) save.settings.speed = settings.speed;
    if (settings.mode === "classic" || settings.mode === "energy") save.settings.mode = settings.mode;
    if (Object.hasOwn(A.Maps, settings.map)) save.settings.map = settings.map;
    if (Object.hasOwn(A.Difficulties, settings.difficulty)) save.settings.difficulty = settings.difficulty;
    if (A.I18n.valid(settings.language)) save.settings.language = settings.language;
    save.tutorialSeen = raw.tutorialSeen === true;
    return save;
  }

  let sessionOnly = false;
  const Save = {
    key: KEY,
    fresh,
    load(fallback = fresh()) {
      if (sessionOnly) return fallback;
      try {
        const raw = localStorage.getItem(KEY);
        return raw === null ? fallback : normalize(JSON.parse(raw));
      } catch {
        return fallback;
      }
    },
    write(save) {
      try {
        localStorage.setItem(KEY, JSON.stringify(save));
        sessionOnly = false;
      } catch {
        // Storage can be disabled for local files or private sessions.
        sessionOnly = true;
      }
    }
  };

  Object.assign(A, { Save, Shop, GameSpeeds });
})();

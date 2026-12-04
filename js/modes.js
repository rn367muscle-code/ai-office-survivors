(() => {
  "use strict";
  const A = window.AOS;
  const { clamp } = A;
  const bossInterval = 300;
  const clockEpsilon = 1e-7;
  // All difficulty factors; contact is the shared melee cooldown in seconds.
  const Difficulties = Object.freeze(Object.fromEntries(Object.entries({
    easy:   { spawn: 1, maxCount: 0.72, eliteHp: 1, bossHp: 1, unlock: 1, attacks: 1, projectile: 1, aggression: 1, damage: 1, contact: 24, reward: 1 },
    normal: { spawn: 1.15, maxCount: 0.84, eliteHp: 1.06, bossHp: 1.05, unlock: 1.20, attacks: 1.06, projectile: 1.04, aggression: 1.04, damage: 1, contact: 8, reward: 1 },
    hard:   { spawn: 1.40, maxCount: 0.94, eliteHp: 1.28, bossHp: 1.22, unlock: 1.55, attacks: 1.22, projectile: 1.12, aggression: 1.11, damage: 1.15, contact: 3.5, reward: 1.35 }
  }).map(([id, row]) => [id, Object.freeze({ id, ...row })])));
  const Maps = Object.freeze({
    __proto__: null,
    office: Object.freeze({ id: "office", nameKey: "map.office.name", bosses: Object.freeze(["blue", "zombie", "prod"]) }),
    server: Object.freeze({ id: "server", nameKey: "map.server.name", bosses: Object.freeze(["heat", "router", "blackout"]) }),
    midnight: Object.freeze({ id: "midnight", nameKey: "map.midnight.name", bosses: Object.freeze(["deadline", "overtime", "burnout"]), spawn: 1.05, unlock: 1.05, attacks: 1.03, aggression: 1.02, specialChance: 0.08, reward: 1.20 })
  });
  const BossTypes = Maps.office.bosses;
  const laterWaveRates = [4.75, 5.65, 6.60];
  const classicSwarmStart = 110;
  const classicSwarmStep = 60;
  const energySwarmStart = 8;
  const energySwarmStep = 9;

  function nextSwarm(pressure, start, step) {
    return start + (Math.floor((pressure - start) / step) + 1) * step;
  }

  // Integer units keep the displayed milestones aligned with the spawn thresholds.
  const Energy = {
    perPercent: 10000,
    full: 1000000,
    normal: { bug: 140, ghost: 220, syntax: 400, leak: 300, leakling: 140, loop: 280, popup: 340, spam: 400, crash: 520, packet: 140, mortar: 360, scanner: 380 },
    eliteMultiplier: 12,
    finalNormalScale: 0.15,
    milestones: [
      { pct: 30, gain: 40000 },
      { pct: 60, gain: 60000 },
      { pct: 90, gain: "fill" }
    ]
  };

  // Each row is [threshold, HP, damage, speed, spawn rate, elite frequency].
  function tierRows(rows) {
    return rows.map(([at, hp, dmg, speed, spawn, elite], i) => Object.freeze({ at, tier: i + 1, hp, dmg, speed, spawn, elite }));
  }

  const classicTiers = tierRows([
    [0,    1.00, 1.00, 1.00, 1.00, 1.00],
    [150,  1.22, 1.08, 1.04, 1.05, 1.05],
    [300,  1.52, 1.18, 1.09, 1.10, 1.10],
    [450,  1.82, 1.35, 1.14, 1.16, 1.16],
    [600,  2.20, 1.55, 1.20, 1.22, 1.24],
    [750,  2.58, 1.78, 1.25, 1.28, 1.32],
    [900,  2.95, 2.02, 1.30, 1.35, 1.42],
    [1050, 3.23, 2.13, 1.33, 1.41, 1.48],
    [1200, 3.51, 2.24, 1.36, 1.46, 1.54],
    [1350, 3.78, 2.34, 1.39, 1.51, 1.60],
    [1500, 4.05, 2.44, 1.42, 1.55, 1.65]
  ]);

  const energyTiers = tierRows([
    [0,  1.00, 1.00, 1.00, 1.00, 1.00],
    [15, 1.24, 1.07, 1.03, 1.05, 1.05],
    [30, 1.53, 1.17, 1.06, 1.10, 1.10],
    [45, 1.82, 1.32, 1.10, 1.16, 1.16],
    [60, 2.14, 1.50, 1.15, 1.22, 1.24],
    [75, 2.48, 1.71, 1.21, 1.28, 1.32],
    [90, 2.80, 1.90, 1.27, 1.35, 1.38]
  ]);
  const overclockSteps = 14;
  const overclockGain = { hp: .10, dmg: .04, speed: .01, spawn: .02, elite: .02 };
  const lastEnergyTier = energyTiers.at(-1);
  const overclockTiers = Array.from({ length: overclockSteps }, (_, i) => {
    const step = i + 1;
    const row = { tier: lastEnergyTier.tier + step };
    for (const key of Object.keys(overclockGain)) row[key] = Math.round((lastEnergyTier[key] + step * overclockGain[key]) * 100) / 100;
    return Object.freeze(row);
  });

  function mobTier(g) {
    if (g.mode.id === "classic") {
      const time = g.time + clockEpsilon;
      return classicTiers.findLast(row => time >= row.at);
    }
    const { energyPct, energyLoop } = g;
    const local = energyTiers.findLastIndex(row => energyPct >= row.at);
    if (!energyLoop) return energyTiers[local];
    return overclockTiers[Math.min(overclockSteps - 1, (energyLoop - 1) * energyTiers.length + local)];
  }

  function energyThreshold(index) {
    const { milestones, perPercent, full } = Energy;
    return Math.floor(index / milestones.length) * full + milestones[index % milestones.length].pct * perPercent;
  }

  function surviveRecord(g, record, progress = false) {
    if (!progress && Math.floor(g.time) <= Math.floor(record.time) && g.kills <= record.kills) return false;
    record.time = Math.max(record.time, g.time);
    record.kills = Math.max(record.kills, g.kills);
    return true;
  }

  function announceDefeat(g, type) {
    g.announce("boss.defeated", "boss.pickupChest", 3.0, { name: { key: A.EnemyDefs[type].nameKey } });
  }

  const classic = Object.freeze({
    id: "classic",
    nameKey: "mode.classic.name",
    milestones: Object.freeze([300, 600, 900]),
    waveThresholds: [0, 60, 120, 180, 360, 510],
    waveRates: [2.70, 3.20, 4.05, ...laterWaveRates],
    firstElite: 76,
    firstSwarm: classicSwarmStart,
    pressure: g => g.time,
    minutes: pressure => pressure / 60,
    eliteBase: g => g.director.nextElite,
    swarmDue: g => g.time + clockEpsilon >= g.director.nextSwarm,
    advanceSwarm: g => nextSwarm(g.time + clockEpsilon, classicSwarmStart, classicSwarmStep),
    swarmHasGhosts: g => g.time >= 240,
    advanceBoss(g, index) {
      const due = Math.floor((g.time + clockEpsilon) / bossInterval);
      // A late clear joins the current boss cycle without spawning past bosses in succession.
      if (g.endless) return Math.max(index, due);
      return index < g.map.bosses.length && due > index ? index + 1 : index;
    },
    endlessMilestones: Object.freeze({ start: 900, step: 180, progress: g => g.time + clockEpsilon }),
    endlessRound: g => Math.max(1, Math.floor((g.time + clockEpsilon) / bossInterval) - 3),
    jump(g, next) {
      const d = g.director;
      const index = Math.max(0, Math.ceil(next / bossInterval) - 1);
      d.nextBoss = next > g.time ? Math.max(d.nextBoss, index) : index;
      d.nextSwarm = Math.max(classicSwarmStart, nextSwarm(next - 0.08, classicSwarmStart, classicSwarmStep));
      return Boolean(g.boss && next < g.boss.birth);
    },
    xpRamp: g => (g.time - 480) / 120,
    isVictory: (g, type) => type === g.map.bosses.at(-1),
    endlessHintKey: "mode.classic.endlessHint",
    announceDefeat(g, type) {
      if (g.map.id === "office" && type === g.map.bosses[0]) g.announce("boss.firstCrash", "boss.pickupChest", 3.0);
      else announceDefeat(g, type);
    },
    updateRecord: surviveRecord
  });

  const energy = Object.freeze({
    id: "energy",
    nameKey: "mode.energy.name",
    milestones: Object.freeze(Energy.milestones.map(entry => entry.pct)),
    waveThresholds: [0, 3, 9, 19, 44, 66],
    waveRates: [2.70, 3.35, 4.15, ...laterWaveRates],
    firstElite: 55,
    firstSwarm: energySwarmStart,
    // Slow runs still advance the mix through the first few waves.
    pressure: g => Math.max(g.energy / Energy.perPercent, Math.min(22, g.time * 0.04)),
    minutes: pressure => pressure * 0.15,
    eliteBase: g => g.time,
    swarmDue: g => g.time >= 105 && g.director.pressure >= g.director.nextSwarm,
    advanceSwarm: g => nextSwarm(g.director.pressure, energySwarmStart, energySwarmStep),
    swarmHasGhosts: g => g.director.pressure >= 24,
    advanceBoss(g, index) {
      while ((index < g.map.bosses.length || g.endless) && g.energy >= energyThreshold(index)) index++;
      return index;
    },
    endlessMilestones: Object.freeze({ start: Energy.full, step: Energy.full / 2, progress: g => g.energy }),
    endlessRound: g => Math.max(1, g.director.nextBoss - 3),
    setEnergy(g, pct) {
      if (g.state !== "playing" || !Number.isFinite(pct)) return;
      const target = g.energyLoop * Energy.full + Math.round(clamp(pct, 0, 99.99) * Energy.perPercent);
      const rewind = target < g.energy;
      g.energy = target;
      if (rewind) {
        const d = g.director;
        while (d.nextBoss > 0 && target < energyThreshold(d.nextBoss - 1)) d.nextBoss--;
        if (g.boss && g.boss.milestone >= d.nextBoss) A.Enemies.retireBoss(g);
      }
      g.ui.update();
    },
    onKill(g, type, boss, elite, variantScale = 1) {
      const { full, perPercent, milestones, normal, eliteMultiplier, finalNormalScale } = Energy;
      const loopEnd = (g.energyLoop + 1) * full;
      const award = boss ? milestones[g.map.bosses.indexOf(type)].gain
        : normal[type] * (elite ? eliteMultiplier : g.boss?.type === g.map.bosses.at(-1) ? finalNormalScale : 1) * variantScale;
      g.energy = award === "fill" ? loopEnd : Math.min(loopEnd - perPercent / 100, g.energy + Math.round(award));
    },
    xpRamp: g => Math.max(classic.xpRamp(g), (g.energy / Energy.perPercent - 42) / 22),
    isVictory: g => g.energy === Energy.full,
    endlessHintKey: "mode.energy.endlessHint",
    announceDefeat(g, type) {
      if (type === g.map.bosses.at(-1)) g.announce("boss.overclockComplete", "boss.overclockNext", 3.0, undefined, { round: g.energyLoop });
      else announceDefeat(g, type);
    },
    updateRecord(g, record) {
      const best = g.endless ? 100 : g.energyPct;
      const faster = g.clearTime > 0 && (!record.clearTime || g.clearTime < record.clearTime);
      const improved = surviveRecord(g, record, best > record.energy || faster);
      record.energy = Math.max(record.energy, best);
      if (faster) record.clearTime = g.clearTime;
      return improved;
    }
  });

  const Modes = Object.freeze({ __proto__: null, classic, energy });
  Object.assign(A, { Maps, Modes, Energy, BossTypes, mobTier, Difficulties });
})();

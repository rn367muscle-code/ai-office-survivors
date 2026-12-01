(() => {
  "use strict";
  const A = window.AOS;
  const { clamp } = A;
  const bossInterval = 300;
  const clockEpsilon = 1e-7;
  const BossTypes = Object.freeze(["blue", "zombie", "prod"]);
  const laterWaveRates = [3.55, 4.30, 4.95];

  // Integer units keep the displayed milestones aligned with the spawn thresholds.
  const Energy = {
    perPercent: 10000,
    full: 1000000,
    normal: { bug: 140, ghost: 220, syntax: 400, leak: 300, leakling: 140, loop: 280, popup: 340, spam: 400, crash: 520 },
    eliteMultiplier: 12,
    finalNormalScale: 0.15,
    milestones: [
      { pct: 30, type: "blue", gain: 40000 },
      { pct: 60, type: "zombie", gain: 60000 },
      { pct: 90, type: "prod", gain: "fill" }
    ]
  };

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
    g.announce(A.EnemyDefs[type].name + "已排除", "拾取頭目留下的寶箱", 3.0);
  }

  const classic = Object.freeze({
    id: "classic",
    name: "經典時間制",
    milestones: Object.freeze([300, 600, 900]),
    waveThresholds: [0, 60, 120, 180, 360, 510],
    waveRates: [2.10, 2.18, 2.93, ...laterWaveRates],
    firstElite: 76,
    firstSwarm: 120,
    pressure: g => g.time,
    minutes: pressure => pressure / 60,
    eliteBase: g => g.director.nextElite,
    swarmDue: g => g.time + clockEpsilon >= g.director.nextSwarm,
    advanceSwarm: g => g.director.nextSwarm + 120,
    swarmHasGhosts: g => g.time >= 240,
    advanceBoss(g, index) {
      return (index < BossTypes.length || g.endless) && g.time + clockEpsilon >= (index + 1) * bossInterval
        ? index + 1 : index;
    },
    endlessRound: g => Math.max(1, Math.floor((g.time + clockEpsilon) / bossInterval) - 3),
    jump(g, next) {
      const d = g.director;
      const index = Math.max(0, Math.ceil(next / bossInterval) - 1);
      d.nextBoss = next > g.time ? Math.max(d.nextBoss, index) : index;
      d.nextSwarm = Math.max(120, Math.ceil((next - 0.08) / 120) * 120);
      return Boolean(g.boss && next < g.boss.birth);
    },
    xpRamp: g => (g.time - 480) / 120,
    isVictory: (_g, type) => type === "prod",
    endlessHint: "下一位頭目將在五分鐘週期出現",
    announceDefeat(g, type) {
      if (type === "blue") g.announce("你撐過了第一次當機！", "拾取頭目留下的寶箱", 3.0);
      else announceDefeat(g, type);
    },
    updateRecord: surviveRecord
  });

  const energy = Object.freeze({
    id: "energy",
    name: "除錯能量制",
    milestones: Object.freeze(Energy.milestones.map(entry => entry.pct)),
    waveThresholds: [0, 3, 9, 19, 44, 66],
    waveRates: [2.10, 2.52, 3.06, ...laterWaveRates],
    firstElite: 55,
    firstSwarm: 9,
    // Slow runs still advance the mix through the first few waves.
    pressure: g => Math.max(g.energy / Energy.perPercent, Math.min(22, g.time * 0.04)),
    minutes: pressure => pressure * 0.15,
    eliteBase: g => g.time,
    swarmDue: g => g.director.pressure >= g.director.nextSwarm,
    advanceSwarm: g => 9 + (Math.floor((g.director.pressure - 9) / 12) + 1) * 12,
    swarmHasGhosts: g => g.director.pressure >= 24,
    advanceBoss(g, index) {
      while ((index < BossTypes.length || g.endless) && g.energy >= energyThreshold(index)) index++;
      return index;
    },
    endlessRound: g => Math.max(1, g.director.nextBoss - 3),
    jump(g, next) {
      g.director.nextElite = next + 18;
      return false;
    },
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
    onKill(g, type, boss, elite) {
      const { full, perPercent, milestones, normal, eliteMultiplier, finalNormalScale } = Energy;
      const loopEnd = (g.energyLoop + 1) * full;
      const award = boss ? milestones.find(entry => entry.type === type).gain
        : normal[type] * (elite ? eliteMultiplier : g.boss?.type === "prod" ? finalNormalScale : 1);
      g.energy = award === "fill" ? loopEnd : Math.min(loopEnd - perPercent / 100, g.energy + Math.round(award));
    },
    xpRamp: g => Math.max(classic.xpRamp(g), (g.energy / Energy.perPercent - 42) / 22),
    isVictory: g => g.energy === Energy.full,
    endlessHint: "累積除錯能量，迎戰更強的超頻頭目",
    announceDefeat(g, type) {
      if (type === "prod") g.announce("超頻完成", `進入第 ${g.energyLoop} 輪，拾取頭目留下的寶箱`, 3.0);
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
  Object.assign(A, { Modes, Energy, BossTypes });
})();

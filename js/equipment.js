(() => {
  "use strict";
  const A = window.AOS;
  const slots = ["laptop", "keyboard", "badge", "mug"];
  const rarities = ["common", "rare", "epic", "legendary"];
  const mains = { laptop: "mainDamage", keyboard: "haste", badge: "hp", mug: "crit" };
  const bases = { mainDamage: .08, haste: .06, hp: 12, defense: .025, speed: .025, crit: .015, pickup: .08, coins: .06, xp: .05 };
  const pools = {
    office: ["mainDamage", "haste", "hp", "defense", "speed", "crit", "pickup", "coins", "xp"],
    server: ["haste", "defense", "hp", "crit"],
    midnight: ["haste", "haste", "speed", "coins", "coins", "xp"]
  };
  const limit = 60;
  // Never consume Math.random: loot cannot advance the combat RNG stream.
  function random() { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }
  const pick = xs => xs[Math.floor(random() * xs.length)];
  const fresh = () => ({ items: [], equipped: {}, starterClaimed: false, nextId: 1 });
  function normalize(raw) {
    const e = fresh();
    if (!raw || typeof raw !== "object") return e;
    e.starterClaimed = raw.starterClaimed === true;
    const used = new Set();
    for (const item of (Array.isArray(raw.items) ? raw.items.slice(0, limit) : [])) {
      if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || item.id >= Number.MAX_SAFE_INTEGER || used.has(item.id) ||
          !slots.includes(item.slot) || !rarities.includes(item.rarity) || !Object.hasOwn(pools, item.map)) continue;
      const stats = (Array.isArray(item.subs) ? item.subs : []).filter(s => s && Object.hasOwn(bases, s.stat) &&
        s.stat !== mains[item.slot] && Number.isFinite(s.roll)).slice(0, 3);
      used.add(item.id);
      e.items.push({ id: item.id, slot: item.slot, rarity: item.rarity, map: item.map,
        level: Number.isFinite(item.level) ? Math.max(1, Math.min(5, Math.floor(item.level))) : 1,
        subs: [...new Map(stats.map(s => [s.stat, { stat: s.stat, roll: Math.max(.8, Math.min(1.2, s.roll)) }])).values()] });
      e.nextId = Math.max(e.nextId, item.id + 1);
    }
    for (const slot of slots) {
      const id = raw.equipped?.[slot];
      if (e.items.some(item => item.id === id && item.slot === slot)) e.equipped[slot] = id;
    }
    return e;
  }
  function create(e, map = "office", slot = pick(slots), rarity) {
    const roll = rarity ? 0 : random();
    rarity ||= roll < .55 ? "common" : roll < .85 ? "rare" : roll < .98 ? "epic" : "legendary";
    const available = [...new Set(pools[map])].filter(s => s !== mains[slot]);
    const subs = [];
    for (let i = 0; i < Math.min(3, rarities.indexOf(rarity) + 1); i++) {
      if (!available.length) break;
      const stat = pick(available); available.splice(available.indexOf(stat), 1);
      subs.push({ stat, roll: .8 + random() * .4 });
    }
    return { id: e.nextId++, slot, rarity, map, level: 1, subs };
  }
  function stats(item) {
    const factor = (1 + rarities.indexOf(item.rarity) * .6) * (1 + (item.level - 1) * .3);
    const out = { [mains[item.slot]]: bases[mains[item.slot]] * factor };
    for (const s of item.subs) out[s.stat] = (out[s.stat] || 0) + bases[s.stat] * factor * .65 * s.roll;
    return out;
  }
  function bonuses(e) {
    const out = {};
    for (const slot of slots) {
      const item = e.items.find(i => i.id === e.equipped[slot]);
      if (item) for (const [stat, value] of Object.entries(stats(item))) out[stat] = (out[stat] || 0) + value;
    }
    return out;
  }
  const upgradeCost = item => Math.ceil(65 * (rarities.indexOf(item.rarity) + 1) * item.level ** 1.6);
  const sellValue = item => 20 * (rarities.indexOf(item.rarity) + 1) * item.level;
  function act(g, action, value) {
    if (g.state !== "title") return false;
    return g.commitSave(save => {
      const e = save.equipment;
      if (action === "starter") {
        if (e.starterClaimed || e.items.length > limit - 4) return false;
        slots.forEach(slot => e.items.push(create(e, "office", slot, "common")));
        e.starterClaimed = true;
      } else if (action === "buy") {
        if (!slots.includes(value) || save.points < 100 || e.items.length >= limit) return false;
        save.points -= 100; e.items.push(create(e, "office", value, "common"));
      } else {
        const item = e.items.find(i => i.id === Number(value));
        if (!item) return false;
        if (action === "equip") {
          if (e.equipped[item.slot] === item.id) delete e.equipped[item.slot];
          else e.equipped[item.slot] = item.id;
        } else if (action === "upgrade") {
          const cost = upgradeCost(item);
          if (item.level >= 5 || save.points < cost) return false;
          save.points -= cost; item.level++;
        } else if (action === "sell") {
          if (e.equipped[item.slot] === item.id) delete e.equipped[item.slot];
          e.items.splice(e.items.indexOf(item), 1);
          save.points = Math.min(Number.MAX_SAFE_INTEGER, save.points + sellValue(item));
        } else return false;
      }
      return true;
    });
  }
  function drops(g, save, won) {
    // Bosses grant immediately; later victory can top up to two, never duplicate.
    if (!(won || g.bossKills > 0 || g.time >= 180 || g.kills >= 100 || g.energyPct >= 30)) return false;
    const target = won || g.bossKills >= 2 ? 2 : 1;
    const count = target - (g.equipmentRewarded || 0);
    if (count <= 0) return false;
    g.equipmentRewarded = target;
    for (let i = 0; i < count; i++) {
      const item = create(save.equipment, g.map.id);
      const sold = save.equipment.items.length >= limit;
      if (sold) save.points = Math.min(Number.MAX_SAFE_INTEGER, save.points + sellValue(item));
      else save.equipment.items.push(item);
      g.equipmentDrops.push({ ...item, sold });
    }
    return true;
  }
  A.Equipment = { slots, rarities, limit, fresh, normalize, stats, bonuses, upgradeCost, sellValue, act, drops };
})();

(() => {
  "use strict";
  const A = window.AOS;
  const SLOT_DEFS = [
    { id: "laptop", main: "mainDamage", icon: "laptop", side: "left", order: 1 },
    { id: "keyboard", main: "haste", icon: "keyboard", side: "left", order: 2 },
    { id: "badge", main: "hp", icon: "badge", side: "left", order: 3 },
    { id: "headset", main: "xp", icon: "headset", side: "right", order: 1 },
    { id: "mug", main: "crit", icon: "mug", side: "right", order: 2 },
    { id: "slippers", main: "speed", icon: "slippers", side: "right", order: 3 }
  ];
  const slots = () => SLOT_DEFS.map(s => s.id);
  const slotDef = id => SLOT_DEFS.find(s => s.id === id);
  const rarities = ["common", "rare", "epic", "legendary"];
  const STAT_DEFS = Object.fromEntries(Object.entries({ mainDamage: .08, haste: .06, hp: 12, defense: .025, speed: .025, crit: .015, pickup: .08, coins: .06, xp: .05 })
    .map(([key, base]) => [key, { base, gsWeight: 1, fmt: key === "hp" ? "number" : "percent" }]));
  const SET_DEFS = {};
  const pools = {
    office: null, // null means every registered stat, including future additions.
    server: ["haste", "defense", "hp", "crit"],
    midnight: ["haste", "haste", "speed", "coins", "coins", "xp"]
  };
  const limit = 60;
  // Never consume Math.random: loot cannot advance the combat RNG stream.
  let seed = ((Date.now() + (window.performance?.now?.() || 0)) >>> 0) || 0x9e3779b9;
  function random() {
    try { if (window.crypto?.getRandomValues) return window.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; } catch {}
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  // Reserved schema: enhance affects stats; sockets/setId/ext are retained for future systems.
  const reserved = item => ({ enhance: Number.isFinite(item.enhance) ? Math.max(0, Math.min(100, Math.floor(item.enhance))) : 0,
    sockets: Array.isArray(item.sockets) ? JSON.parse(JSON.stringify(item.sockets)) : [],
    setId: typeof item.setId === "string" ? item.setId : null,
    ext: item.ext && typeof item.ext === "object" && !Array.isArray(item.ext) ? JSON.parse(JSON.stringify(item.ext)) : {} });
  const pick = xs => xs[Math.floor(random() * xs.length)];
  const fresh = () => ({ items: [], equipped: {}, starterClaimed: false, nextId: 1 });
  function normalize(raw) {
    const e = fresh();
    if (!raw || typeof raw !== "object") return e;
    e.starterClaimed = raw.starterClaimed === true;
    if (Number.isSafeInteger(raw.nextId) && raw.nextId > 0 && raw.nextId < Number.MAX_SAFE_INTEGER) e.nextId = raw.nextId;
    const used = new Set();
    for (const item of (Array.isArray(raw.items) ? raw.items.slice(0, limit) : [])) {
      if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || item.id >= Number.MAX_SAFE_INTEGER || used.has(item.id) ||
          !slots().includes(item.slot) || !rarities.includes(item.rarity) || !Object.hasOwn(pools, item.map)) continue;
      const stats = (Array.isArray(item.subs) ? item.subs : []).filter(s => s && typeof s.stat === "string" &&
        s.stat !== slotDef(item.slot).main && Number.isFinite(s.roll));
      used.add(item.id);
      e.items.push({ id: item.id, slot: item.slot, rarity: item.rarity, map: item.map,
        level: Number.isFinite(item.level) ? Math.max(1, Math.min(5, Math.floor(item.level))) : 1,
        subs: [...new Map(stats.map(s => [s.stat, { stat: s.stat, roll: Object.hasOwn(STAT_DEFS, s.stat) ? Math.max(.8, Math.min(1.2, s.roll)) : s.roll }])).values()], ...reserved(item) });
      e.nextId = Math.max(e.nextId, item.id + 1);
    }
    for (const slot of slots()) {
      const id = raw.equipped?.[slot];
      if (e.items.some(item => item.id === id && item.slot === slot)) e.equipped[slot] = id;
    }
    return e;
  }
  function create(e, map = "office", slot = pick(slots()), rarity) {
    const roll = rarity ? 0 : random();
    rarity ||= roll < .55 ? "common" : roll < .85 ? "rare" : roll < .98 ? "epic" : "legendary";
    const available = [...new Set(pools[map] || Object.keys(STAT_DEFS))].filter(s => s !== slotDef(slot)?.main && Object.hasOwn(STAT_DEFS, s));
    const subs = [];
    for (let i = 0; i < Math.min(3, rarities.indexOf(rarity) + 1); i++) {
      if (!available.length) break;
      const stat = pick(available); available.splice(available.indexOf(stat), 1);
      subs.push({ stat, roll: .8 + random() * .4 });
    }
    return { id: e.nextId++, slot, rarity, map, level: 1, subs, ...reserved({}) };
  }
  function stats(item) {
    if (!item) return {};
    const enhance = Number.isFinite(item.enhance) ? Math.max(0, Math.min(100, Math.floor(item.enhance))) : 0;
    const factor = (1 + rarities.indexOf(item.rarity) * .6) * (1 + (item.level - 1) * .3) * (1 + enhance * .1);
    const main = slotDef(item.slot)?.main, out = {};
    if (Object.hasOwn(STAT_DEFS, main)) out[main] = STAT_DEFS[main].base * factor;
    for (const s of item.subs || []) if (Object.hasOwn(STAT_DEFS, s.stat)) out[s.stat] = (out[s.stat] || 0) + STAT_DEFS[s.stat].base * factor * .65 * s.roll;
    return out;
  }
  const score = item => Math.round(Object.entries(stats(item)).reduce((sum, [key, value]) => sum + value / STAT_DEFS[key].base * STAT_DEFS[key].gsWeight * 20, 0));
  function setBonuses(items) {
    const out = {};
    for (const [id, hook] of Object.entries(SET_DEFS)) {
      const members = items.filter(i => i.setId === id);
      if (typeof hook === "function") for (const [key, value] of Object.entries(hook(members) || {})) {
        if (Object.hasOwn(STAT_DEFS, key) && Number.isFinite(value)) out[key] = (out[key] || 0) + value;
      }
    }
    return out;
  }
  function bonuses(e) {
    const out = {};
    const worn = slots().map(slot => e.items.find(i => i.id === e.equipped[slot] && i.slot === slot)).filter(Boolean);
    for (const item of worn) {
      if (item) for (const [stat, value] of Object.entries(stats(item))) out[stat] = (out[stat] || 0) + value;
    }
    for (const [key, value] of Object.entries(setBonuses(worn))) out[key] = (out[key] || 0) + value;
    return out;
  }
  const upgradeCost = item => Math.ceil(65 * (rarities.indexOf(item.rarity) + 1) * item.level ** 1.6);
  const sellValue = item => 20 * (rarities.indexOf(item.rarity) + 1) * item.level;
  function act(g, action, value) {
    if (g.state !== "title") return false;
    return g.commitSave(save => {
      const e = save.equipment;
      if (action === "starter") {
        if (e.starterClaimed || e.items.length > limit - slots().length) return false;
        slots().forEach(slot => e.items.push(create(e, "office", slot, "common")));
        e.starterClaimed = true;
      } else if (action === "buy") {
        if (!slots().includes(value) || save.points < 100 || e.items.length >= limit) return false;
        save.points -= 100; e.items.push(create(e, "office", value, "common"));
      } else if (action === "best") {
        for (const slot of slots()) {
          const best = e.items.filter(i => i.slot === slot).sort((a, b) => score(b) - score(a) || rarities.indexOf(b.rarity) - rarities.indexOf(a.rarity) || a.id - b.id)[0];
          if (best) e.equipped[slot] = best.id;
        }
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
  A.Equipment = { SLOT_DEFS, STAT_DEFS, SET_DEFS, get slots() { return slots(); }, slotDef, rarities, limit, fresh, normalize, create, stats, score, setBonuses, bonuses, upgradeCost, sellValue, act, drops };
})();

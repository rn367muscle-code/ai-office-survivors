(() => {
  "use strict";
  const A = window.AOS;
  const { TAU, clamp } = A;
  const defs = {};
  function define(id, nameKey, descriptionKey, color, r, hp, speed, damage, xp) {
    defs[id] = { id, nameKey, descriptionKey, color, r, hp, speed, damage, xp };
  }

  define("bug", "enemy.bug.name", "enemy.bug.description", "#96eb95", 14, 18, 92, 10, 1);
  define("ghost", "enemy.ghost.name", "enemy.ghost.description", "#c1b6ff", 16, 34, 94, 13, 2);
  define("syntax", "enemy.syntax.name", "enemy.syntax.description", "#ff7c80", 21, 100, 56, 20, 5);
  define("leak", "enemy.leak.name", "enemy.leak.description", "#80dfc7", 24, 65, 69, 17, 4);
  define("leakling", "enemy.leakling.name", "enemy.leakling.description", "#8be9c2", 11, 16, 124, 9, 1);
  define("loop", "enemy.loop.name", "enemy.loop.description", "#ffae77", 17, 49, 121, 15, 3);
  define("popup", "enemy.popup.name", "enemy.popup.description", "#ffe688", 19, 57, 85, 15, 4);
  define("spam", "enemy.spam.name", "enemy.spam.description", "#f397c2", 16, 76, 89, 18, 4);
  define("crash", "enemy.crash.name", "enemy.crash.description", "#94c5ff", 27, 190, 52, 24, 8);
  define("mortar", "enemy.mortar.name", "enemy.mortar.description", "#ff9b53", 21, 210, 112, 16, 6);
  define("scanner", "enemy.scanner.name", "enemy.scanner.description", "#70e3ff", 19, 245, 127, 15, 6);
  define("blue", "enemy.blue.name", "enemy.blue.description", "#67acff", 52, 5200, 70, 22, 25);
  define("zombie", "enemy.zombie.name", "enemy.zombie.description", "#b2ef9d", 55, 12500, 78, 27, 34);
  define("prod", "enemy.prod.name", "enemy.prod.description", "#ff9176", 59, 24500, 85, 33, 44);
  define("heat", "enemy.heat.name", "enemy.heat.description", "#ffb56f", 52, 5200, 70, 22, 25);
  define("router", "enemy.router.name", "enemy.router.description", "#c7b6ff", 55, 12500, 78, 27, 34);
  define("blackout", "enemy.blackout.name", "enemy.blackout.description", "#ff9490", 59, 24500, 85, 33, 44);
  define("packet", "enemy.packet.name", "enemy.packet.description", "#c7b6ff", 11, 14, 137, 7, 1);
  define("deadline", "enemy.deadline.name", "enemy.deadline.description", "#ffca72", 52, 5200, 70, 22, 25);
  define("overtime", "enemy.overtime.name", "enemy.overtime.description", "#f6a2d8", 55, 12500, 78, 27, 34);
  define("burnout", "enemy.burnout.name", "enemy.burnout.description", "#ad9aff", 59, 24500, 85, 33, 44);
  defs.deadline.titleKey = "enemy.deadline.title";
  defs.overtime.titleKey = "enemy.overtime.title";
  defs.burnout.titleKey = "enemy.burnout.title";

  for (const id of ["blue", "zombie", "prod", "heat", "router", "blackout", "deadline", "overtime", "burnout"]) defs[id].boss = true;

  // Weight columns cover tiers 4, 5–6, 7–9 and 10+ respectively.
  const variants = {
    armor: { id: "armor", nameKey: "variant.armor.name", color: "#bceaff", tier: 4, weights: [4, 4, 4, 4],
      hp: 1.08, dmg: 1, xp: 1.25, energy: 1.15, hits: 4, damageTaken: 0.5, knockback: 0.2,
      descriptionKey: "variant.armor.description" },
    dash: { id: "dash", nameKey: "variant.dash.name", color: "#ff9a63", tier: 4, weights: [3, 4, 4, 5],
      hp: 1.06, dmg: 1.06, xp: 1.20, energy: 1.12, windup: 0.68, range: 295, speed: 345, duration: 0.38, recovery: 3.5,
      descriptionKey: "variant.dash.description" },
    split: { id: "split", nameKey: "variant.split.name", color: "#f3a7ff", tier: 4, weights: [3, 3, 4, 4],
      hp: 1.06, dmg: 0.95, xp: 1.20, energy: 1.12, fragments: 2,
      descriptionKey: "variant.split.description" },
    burst: { id: "burst", nameKey: "variant.burst.name", color: "#f9e677", tier: 4, weights: [2, 3, 4, 5],
      hp: 1.08, dmg: 1, xp: 1.25, energy: 1.15, windup: 0.72, range: 370, shotSpeed: 182,
      shotDamage: 0.68, shotLife: 2.35, shotInterval: 0.14, shotAngles: [-0.10, 0, 0.10], recovery: 3.4,
      descriptionKey: "variant.burst.description" }
  };
  const variantList = Object.values(variants);
  const fragmentLimit = 12;
  const fragment = { hp: 0.75, dmg: 0.55, speed: 1.16, safeTime: 0.32 };
  const variantChance = [0.10, 0.14, 0.18, 0.22, 0.25, 0.28, 0.30, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38];
  const variantCap = tier => Math.min(18, 8 + (tier - 4) * 2);

  const openingTime = 0.65;
  const waves = [
    [["bug"], [1]],
    [["bug", "ghost"], [0.64, 0.36]],
    [["bug", "ghost", "syntax", "leak"], [0.38, 0.27, 0.17, 0.18]],
    [["bug", "ghost", "syntax", "leak", "loop", "popup"], [0.27, 0.18, 0.14, 0.14, 0.15, 0.12]],
    [["bug", "ghost", "syntax", "leak", "loop", "popup", "spam"], [0.17, 0.14, 0.13, 0.15, 0.15, 0.12, 0.14]],
    [["bug", "ghost", "syntax", "leak", "loop", "popup", "spam", "crash"], [0.13, 0.12, 0.10, 0.12, 0.15, 0.12, 0.15, 0.11]]
  ];
  const crowd = [];
  const threats = [];
  const bulletColors = { blue: "#ff758b", zombie: "#ff967b", prod: "#ff695d", overtime: "#ffe5f5", popup: "#ffad79", burst: variants.burst.color };
  const dangerColor = "#ff7d87";
  const mortar = { first: 105, interval: 18, distance: 385, range: 540, radius: 62,
    delay: 1.05, linger: 0.68, recovery: 6.2, damage: 8, color: "#ffb45d" };
  const scanner = { first: 118, interval: 24, distance: 338, range: 455, length: 235, halfWidth: 25,
    delay: 0.88, recovery: 7.6, damage: 6, color: "#70e3ff" };
  const spamRush = { duration: 0.69, speed: 2.52 };
  const eliteShock = { radius: 105, delay: 1.08, recovery: 4.8, damage: 1.15, color: "#ffe08a" };
  const eliteHp = 10;
  const lateWave = time => clamp((time - 150) / 135, 0, 1);

  function lateSurge(g) {
    const server = g.map.id === "server";
    if (g.mode.id === "classic") return (server ? 1.02 : 0.85) * clamp((g.time - 470) / 225, 0, 1);
    return server ? 0.48 * clamp((g.energyPct - 82) / 8, 0, 1) : 0;
  }
  const phaseThresholds = [0.68, 0.34, 0];
  const serverWarnings = {
    "heat-zone": "#ffb76e", "heat-ring": "#ffb76e", "packet-beam": "#d8bcff",
    "link-node": "#bca7ff", "power-surge": "#ff938f", "safe-zone": "#aaffb7"
  };
  const pulse = { start: 55, end: 197, halfWidth: 10, duration: 0.74 };

  function init(g) {
    g.enemyBullets = new A.Pool(400);
    g.warnings = new A.Pool(56);
    g.director = {
      credit: 0, opening: true, pressure: 0, minutes: 0, nextBoss: 0,
      mobTier: A.mobTier(g), tierNoticeUntil: 0, fragments: [],
      variantSeen: new Set(), variantQueue: [], variantNotice: null, variantNoticeUntil: 0,
      nextElite: g.mode.firstElite, nextSwarm: g.mode.firstSwarm, nextPressure: mortar.first, nextScanner: scanner.first,
      swarms: 0, uid: 0, frame: 0, splits: [], nextContact: 0
    };
  }

  function rollVariant(g, tier) {
    const chance = variantChance[Math.min(variantChance.length - 1, tier - 4)];
    if (!chance) return null;
    let roll = Math.random() / chance;
    if (roll >= 1) return null;
    let count = 0;
    for (const e of g.enemyPool.items) if (e.variant) count++;
    if (count >= variantCap(tier)) return null;
    const band = tier < 5 ? 0 : tier < 7 ? 1 : tier < 10 ? 2 : 3;
    let sum = 0;
    for (const v of variantList) if (tier >= v.tier) sum += v.weights[band];
    roll *= sum;
    for (const v of variantList) {
      if (tier < v.tier) continue;
      roll -= v.weights[band];
      if (roll < 0) return v;
    }
    return null;
  }

  function spawn(g, type, x, y, elite = false, wave = false, isFragment = false) {
    if (!g.enemyPool.free.length) return null;
    const d = defs[type];
    const isBoss = d.boss === true;
    const mob = isBoss ? null : g.director.mobTier;
    const variant = wave && mob && !elite && !isFragment ? rollVariant(g, mob.tier) : null;
    if (Number.isFinite(x) === false || Number.isFinite(y) === false) {
      const angle = Math.random() * TAU;
      const margin = Math.min(160, 85 + Math.random() * 80) / g.zoom;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const padding = d.r * (elite ? 1.24 : 1) + 6 / g.zoom;
      const edge = Math.min((g.width / (2 * g.zoom) + padding) / Math.max(1e-9, Math.abs(dx)),
        (g.height / (2 * g.zoom) + padding) / Math.max(1e-9, Math.abs(dy)));
      x = g.camera.x + dx * (edge + margin);
      y = g.camera.y + dy * (edge + margin);
    }
    // Scripted swarm rings must also clear the entire live viewport, including
    // wide / tall screens, camera lag, shake and the enemy's body.
    if (wave || type === "mortar" || type === "scanner") {
      const dx = x - g.camera.x, dy = y - g.camera.y;
      const padding = d.r + 12 / g.zoom;
      const scale = Math.min((g.width / (2 * g.zoom) + padding) / Math.max(1e-9, Math.abs(dx)),
        (g.height / (2 * g.zoom) + padding) / Math.max(1e-9, Math.abs(dy)));
      if (scale > 1) {
        x = g.camera.x + dx * scale;
        y = g.camera.y + dy * scale;
      }
    }
    // Fresh waves harden after the opening. Boss summons keep their own pacing.
    const waveRamp = wave ? lateWave(g.time) : 0;
    const surge = wave ? lateSurge(g) : 0;
    const speedRamp = g.mode.id === "energy" && g.map.id === "server" ? 0.58 : 0.70;
    let hp = d.hp;
    if (mob) hp *= mob.hp * (elite ? eliteHp : 1) * (isFragment ? fragment.hp : variant?.hp ?? 1) *
      (1 + 2.7 * waveRamp + 2.7 * surge);
    else if (g.endless) {
      const round = g.mode.endlessRound(g);
      hp = defs[(g.map?.bosses ?? A.BossTypes).at(-1)].hp * (1 + round * 0.31 + round * round * 0.04);
    }
    const id = ++g.director.uid;
    hp *= isBoss ? g.difficulty.bossHp : elite ? g.difficulty.eliteHp : 1;
    const enemy = g.enemyPool.use({
      id, type, x, y, r: d.r * (elite ? 1.24 : 1),
      hp, maxHp: hp, elite, boss: isBoss, mob, wave, waveSpeed: 1 + speedRamp * waveRamp + 0.53 * surge,
      phase: 1, attack: 0, phaseAttack: 0, phaseReady: Infinity,
      birth: g.time, hit: 0, face: 1, vx: 0, vy: 0, pushX: 0, pushY: 0,
      sepX: 0, sepY: 0, pullX: 0, pullY: 0, aim: 0,
      cooldown: isBoss ? 2.9 : type === "mortar" || type === "scanner" ? 0.65 : (type === "spam" ? 1.5 : 1.1) + Math.random() * 1.55,
      eliteAttackAt: g.time + 1.9, eliteWindupUntil: 0,
      windup: 0, rush: 0, variant, fragment: isFragment, variantMet: false,
      armorHits: variant?.hits ?? 0, burstLeft: 0, contactSafeUntil: 0
    });
    if (enemy && !isFragment) g.discover("enemies", type);
    if (enemy && (elite || variant)) g.sound("elite");
    return enemy;
  }

  function weighted([types, weights]) {
    let roll = Math.random();
    for (let i = 0; i < types.length - 1; i++) {
      roll -= weights[i];
      if (roll < 0) return types[i];
    }
    return types[types.length - 1];
  }

  function spawnBoss(g, index) {
    const bosses = g.map?.bosses ?? A.BossTypes;
    const type = bosses[index % bosses.length];
    const dx = Math.max(108, Math.min(365, g.width / g.zoom * 0.33));
    const dy = Math.max(94, Math.min(150, g.height / g.zoom * 0.24));
    const shortLandscape = g.height < 480 && g.width > g.height;
    if (g.enemyPool.free.length === 0) {
      const old = g.enemyPool.items.find(e => !e.boss && !e.elite) || g.enemyPool.items[0];
      g.enemyPool.remove(old);
    }
    g.boss = spawn(g, type, g.player.x - dx * g.player.face, g.player.y + dy * (shortLandscape ? 0.72 : -1));
    if (!g.boss) return;
    g.boss.milestone = index;
    g.announce(defs[type].nameKey, defs[type].titleKey && index < bosses.length ? defs[type].titleKey : index < bosses.length ? "boss.appearance" : "boss.endlessAppearance", 2.8);
    g.sound("bossAlarm");
    g.effect("boss", g.boss.x, g.boss.y, defs[type].color, 26);
  }

  function retireBoss(g) {
    if (!g.boss) return;
    clearHazards(g, g.boss.id);
    g.enemyPool.remove(g.boss);
    g.boss = null;
  }

  function schedule(g, dt) {
    const s = g.director;
    const p = g.player;
    const mode = g.mode;
    const pressure = s.pressure = mode.pressure(g) * g.difficulty.unlock * (g.map.unlock ?? 1);
    const minutes = s.minutes = mode.minutes(pressure);
    const tier = A.mobTier(g);
    if (tier !== s.mobTier) {
      s.tierNoticeUntil = tier.tier > s.mobTier.tier ? g.time + 3 : 0;
      s.mobTier = tier;
    }
    let waveIndex = 0;
    while (waveIndex + 1 < waves.length && pressure >= mode.waveThresholds[waveIndex + 1]) waveIndex++;
    const wave = waves[waveIndex];
    const openingRamp = clamp((g.time - 8) / 22, 0, 1);
    const rate = 2.10 + (mode.waveRates[waveIndex] - 2.10) * openingRamp;
    const spawnRate = rate + minutes * (0.15 + 0.02 * openingRamp) + Math.max(0, minutes - 15) * 0.19;
    s.credit = Math.min(3, s.credit + dt * Math.min(24, spawnRate * tier.spawn * g.difficulty.spawn * (g.map.spawn ?? 1)));
    const limit = Math.min(299, Math.floor((g.settings.quality === "low" ? 210 : 290) * g.difficulty.maxCount));
    const far = Math.hypot(g.width, g.height) / (2 * g.zoom) + 640;
    if (s.opening && g.time >= openingTime) {
      s.opening = false;
      const rotation = Math.random() * TAU;
      for (let i = 0; i < 4; i++) {
        const a = rotation + i * TAU / 4;
        spawn(g, "bug", p.x + Math.cos(a) * 240, p.y + Math.sin(a) * 240);
      }
    }
    if (++s.frame % 45 === 0) {
      for (let i = g.enemyPool.items.length - 1; i >= 0; i--) {
        const e = g.enemyPool.items[i];
        if (!e.boss && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 > far ** 2) {
          const type = e.type;
          const elite = e.elite;
          g.enemyPool.remove(e);
          if (elite) spawn(g, type, undefined, undefined, true);
        }
      }
    }
    for (const split of s.splits) {
      spawn(g, "leakling", split.x - 18, split.y);
      spawn(g, "leakling", split.x + 18, split.y);
    }
    s.splits.length = 0;
    for (let i = 0; i < s.fragments.length; i += 2) {
      spawn(g, "leakling", s.fragments[i], s.fragments[i + 1], false, false, true);
    }
    s.fragments.length = 0;
    while (s.credit >= 1 && g.enemyPool.items.length < limit) {
      s.credit--;
      // Midnight favors its signature enemies without bypassing ranged-enemy unlocks.
      const type = g.map.id === "midnight" && Math.random() < g.map.specialChance ? (wave[0].includes("popup") ? "popup" : "ghost") : weighted(wave);
      spawn(g, type, undefined, undefined, false, true);
    }

    const nextBoss = mode.advanceBoss(g, s.nextBoss);
    if (nextBoss !== s.nextBoss) {
      s.nextBoss = nextBoss;
      retireBoss(g);
      spawnBoss(g, nextBoss - 1);
    }
    if (g.time >= s.nextElite) {
      s.nextElite = mode.eliteBase(g) + Math.max(27, 58 - minutes * 1.5) / tier.elite;
      const elite = spawn(g, weighted(wave), undefined, undefined, true);
      if (elite && !g.boss) g.announce("elite.warning", "elite.warningTip", 1.8);
    }
    if (mode.swarmDue(g)) {
      s.nextSwarm = mode.advanceSwarm(g);
      const ghosts = mode.swarmHasGhosts(g);
      const count = Math.min(64, 34 + Math.floor(minutes * 2.5));
      const distance = Math.max(280, Math.min(g.width, g.height) / (2 * g.zoom) + 62);
      const rotation = Math.random() * TAU;
      const flanks = s.swarms++ % 2 === 1;
      const heavy = waveIndex >= 5 ? "crash" : waveIndex >= 2 ? "syntax" : "bug";
      const fast = waveIndex >= 4 ? "spam" : waveIndex >= 3 ? "loop" : ghosts ? "ghost" : "bug";
      for (let i = 0; i < count && g.enemyPool.items.length < limit; i++) {
        const a = flanks ? rotation + (i % 3) * TAU / 3 + (i / count - 0.5) * 1.30 : rotation + i * TAU / count;
        const type = i % 5 < (flanks ? 2 : 1) ? heavy : i % 5 < 4 ? fast : "bug";
        spawn(g, type, p.x + Math.cos(a) * distance, p.y + Math.sin(a) * distance, false, true);
      }
      if (!g.boss) g.announce(flanks ? "swarm.flanks" : "swarm.ring", "swarm.escape", 2.0);
    }
    if (g.time + 1e-7 >= s.nextPressure) {
      spawnPressure(g, "mortar", mortar, g.time < 150 ? 1 : g.time < 225 ? 2 : 3);
      s.nextPressure = g.time + mortar.interval;
    }
    if (g.time + 1e-7 >= s.nextScanner) {
      spawnPressure(g, "scanner", scanner, g.time < 185 ? 1 : g.time < 260 ? 2 : 3);
      s.nextScanner = g.time + scanner.interval;
    }
  }

  function spawnPressure(g, type, attack, limit) {
    if (g.enemyPool.free.length <= 1) return;
    const count = g.enemyPool.items.reduce((n, e) => n + Number(e.type === type), 0);
    if (count >= limit) return;
    const p = g.player;
    const angle = Math.random() * TAU;
    const distance = attack.distance / g.zoom;
    spawn(g, type, p.x + Math.cos(angle) * distance, p.y + Math.sin(angle) * distance);
  }

  function bullet(g, x, y, angle, speed, type, radius, damage, owner = 0, life = 5.2) {
    speed *= g.difficulty.projectile;
    g.enemyBullets.use({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: radius, life, damage, color: bulletColors[type], owner, document: type === "overtime" });
  }

  function ring(g, e, count, speed, angle) {
    for (let i = 0; i < count; i++) {
      const a = angle + i * TAU / count;
      bullet(g, e.x + Math.cos(a) * e.r * 0.72, e.y + Math.sin(a) * e.r * 0.72, a, speed, e.type, e.type === "prod" ? 9 : 7, defs[e.type].damage * 0.69, e.id);
    }
  }

  function warning(g, e, type, x, y, size, angle, delay, damage) {
    return g.warnings.use({ type, x, y, size, angle, delay, life: delay, damage, fired: false,
      owner: e.id, contacted: false, summons: 0, linkX: 0, linkY: 0 });
  }

  function clearHazards(g, owner) {
    for (const pool of [g.enemyBullets, g.warnings]) {
      for (let i = pool.items.length - 1; i >= 0; i--) {
        if (pool.items[i].owner === owner) pool.remove(pool.items[i]);
      }
    }
  }

  function summon(g, e, type, count) {
    const rotation = Math.random() * TAU;
    for (let i = 0; i < count && g.enemyPool.items.length < 285; i++) {
      const angle = rotation + i * TAU / count;
      spawn(g, type, e.x + Math.cos(angle) * (e.r + 32), e.y + Math.sin(angle) * (e.r + 32));
    }
    g.effect("boss", e.x, e.y, defs[e.type].color, 12);
  }

  const serverAttacks = {
    deadline(g, e) {
      warning(g, e, "deadline-ring", e.x, e.y, pulse.end, 0, 1.35, defs.deadline.damage * .72);
      if (e.phase >= 2) warning(g, e, "deadline-ring", e.x, e.y, pulse.end, 0, 2.25, defs.deadline.damage * .72);
      if (e.phase === 3) warning(g, e, "circle", g.player.x, g.player.y, 64, 0, 1.7, defs.deadline.damage * .8);
      return e.phase >= 2 ? 3.0 : 2.1;
    },
    overtime(g, e, aim) {
      const w = warning(g, e, "document-fan", e.x, e.y, 340, aim, 1.05, defs.overtime.damage * .73);
      if (w) w.summons = e.phase;
      return 1.3;
    },
    burnout(g, e, aim, attack) {
      warning(g, e, "night-ring", e.x, e.y, pulse.end, 0, 1.15, defs.burnout.damage * .69);
      if (e.phase >= 2 || attack % 2 === 1) {
        const a = aim + (attack % 2 ? 1 : -1) * Math.PI / 2;
        warning(g, e, "night-step", g.player.x + Math.cos(a) * 175, g.player.y + Math.sin(a) * 175, e.r, 0, 1.45, 0);
      }
      return 2.0;
    },
    heat(g, e, aim, attack) {
      const p = g.player;
      const damage = defs.heat.damage;
      warning(g, e, "heat-zone", p.x, p.y, 72, 0, 0.94, damage);
      if (e.phase === 1) return 1.1;
      warning(g, e, "heat-ring", e.x, e.y, pulse.end, 0, 0.80, damage * 0.72);
      if (e.phase === 3) {
        const side = attack % 2 ? -1 : 1;
        warning(g, e, "heat-zone", p.x - Math.sin(aim) * 77 * side, p.y + Math.cos(aim) * 77 * side, 67, 0, 1.34, damage);
      }
      return 1.57;
    },
    router(g, e, aim, attack) {
      const p = g.player;
      const damage = defs.router.damage;
      warning(g, e, "packet-beam", e.x + Math.cos(aim) * 215, e.y + Math.sin(aim) * 215, 215, aim, 0.87, damage * 0.92);
      if (e.phase === 1) return 1.02;
      const angle = Math.atan2(e.y - p.y, e.x - p.x) + (attack % 2 ? -1 : 1) * 1.95;
      const node = warning(g, e, "link-node", p.x + Math.cos(angle) * 169, p.y + Math.sin(angle) * 169, e.r, 0, 1.14, 0);
      if (!node) return 1.02;
      node.summons = e.phase === 3 ? 4 : 0;
      node.linkX = e.x;
      node.linkY = e.y;
      return 1.3;
    },
    blackout(g, e, aim, attack) {
      const p = g.player;
      const damage = defs.blackout.damage;
      if (e.phase === 1) {
        warning(g, e, "power-surge", p.x, p.y, 395, aim, 1.05, damage * 1.1);
        return 1.2;
      }
      const direction = aim + (attack % 2 ? -1 : 1) * Math.PI / 2;
      warning(g, e, "safe-zone", p.x + Math.cos(direction) * 128, p.y + Math.sin(direction) * 128, 86, 0, 1.62, damage * 0.85);
      if (e.phase === 3) warning(g, e, "power-surge", p.x, p.y, 395, aim, 1.94, damage * 1.1);
      return e.phase === 3 ? 2.1 : 1.77;
    }
  };

  function fireAt(g, e, aim) {
    const p = g.player;
    const phase = e.phase;
    const d = defs[e.type];
    const attack = e.phaseAttack++;
    e.attack++;
    if (serverAttacks[e.type]) return serverAttacks[e.type](g, e, aim, attack);
    const cross = (x, y, angle) => warning(g, e, "line", x, y, 440, angle, 1.08, d.damage * 1.15);
    if (e.type === "blue") {
      if (phase === 1) {
        if (attack % 2 === 0) warning(g, e, "circle", p.x, p.y, 75, 0, 1.05, d.damage);
        e.rush = 1.0;
        e.aim = aim;
      } else {
        ring(g, e, phase === 2 ? 13 : 19, phase === 2 ? 158 : 182, aim + attack * 0.21);
        if (phase === 3 && attack % 2 === 0) {
          summon(g, e, "bug", 7);
          warning(g, e, "circle", p.x, p.y, 104, 0, 1.15, d.damage);
        }
      }
    } else if (e.type === "zombie") {
      const spread = phase + 2;
      for (let i = -spread; i <= spread; i++) bullet(g, e.x, e.y, aim + i * 0.15, 152 + phase * 19, e.type, 8, d.damage * 0.73, e.id);
      if (attack % 2 === 0) summon(g, e, phase === 1 ? "leakling" : "ghost", 5 + phase * 2);
      if (phase >= 2) {
        warning(g, e, "circle", p.x, p.y, 88, 0, 1.0, d.damage);
        if (phase === 3) warning(g, e, "circle", p.x + Math.cos(aim) * 105, p.y + Math.sin(aim) * 105, 85, 0, 1.27, d.damage);
      }
    } else {
      cross(p.x, p.y, aim);
      if (phase >= 2) cross(p.x, p.y, aim + Math.PI / 2);
      if (attack % 2 === 0 || phase >= 2) ring(g, e, 13 + phase * 4, 155 + phase * 24, aim + attack * 0.25);
      if (phase === 3) {
        warning(g, e, "circle", p.x, p.y, 92, 0, 1.32, d.damage);
        if (attack % 2 === 0) summon(g, e, "spam", 5);
      }
    }
  }

  // Strong builds can reach the threshold early, but each phase gets one readable attack.
  function healthFloor(g, e) {
    const threshold = phaseThresholds[e.phase - 1];
    if (g.time < e.phaseReady) return e.maxHp * (threshold || 0.01);
    return e.maxHp * threshold;
  }

  function bossAction(g, e, dt, aim) {
    if (e.phase < 3 && g.time >= e.phaseReady && e.hp <= e.maxHp * phaseThresholds[e.phase - 1]) {
      e.phase++;
      e.phaseAttack = 0;
      e.phaseReady = Infinity;
      e.cooldown = Math.min(e.cooldown, 1.3);
      const phaseKey = e.phase === 2 ? "boss.phase2" : "boss.phase3";
      if (e.type === "blackout") {
        g.announce(defs[e.type].nameKey, "boss.blackoutPhase", 1.8, undefined, { phase: { key: phaseKey } });
      } else {
        g.announce(defs[e.type].nameKey, phaseKey, 1.8);
      }
      g.effect("boss", e.x, e.y, defs[e.type].color, 24);
      g.sound("bossAlarm");
    }
    e.cooldown -= dt;
    if (e.cooldown <= 0) {
      const attackDuration = fireAt(g, e, e.aim);
      e.windup = 0;
      if (e.phaseReady === Infinity) e.phaseReady = g.time + (attackDuration ?? 1.4);
      e.cooldown = (e.type === "blue" || e.type === "heat" ? 4.0 : 3.65) - 0.42 * (e.phase - 1);
    } else if (e.cooldown < 0.64 && e.windup === 0) {
      e.windup = e.cooldown;
      e.aim = aim;
    }
  }

  function visible(g, e, inset = 0) {
    return Math.abs(e.x - g.camera.x) <= g.width / (2 * g.zoom) - inset &&
      Math.abs(e.y - g.camera.y) <= g.height / (2 * g.zoom) - inset;
  }

  function variantAction(g, e, dt, aim, dist) {
    const v = e.variant;
    if (e.windup > 0) {
      e.windup = Math.max(0, e.windup - dt);
      if (e.windup > 0) return;
      if (v.id === "dash") {
        e.rush = v.duration;
        e.cooldown = v.recovery;
        return;
      }
      e.burstLeft = v.shotAngles.length;
      e.cooldown = 0;
    }
    e.cooldown = Math.max(0, e.cooldown - dt);
    if (e.cooldown > 0) return;
    if (e.burstLeft) {
      const a = e.aim + v.shotAngles[v.shotAngles.length - e.burstLeft];
      if (g.enemyBullets.free.length > 64) {
        const r = e.r * 0.55;
        bullet(g, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, a, v.shotSpeed, v.id, 6,
          defs[e.type].damage * e.mob.dmg * v.dmg * v.shotDamage, e.id, v.shotLife);
      }
      e.cooldown = --e.burstLeft ? v.shotInterval : v.recovery;
    } else if (e.rush <= 0 && dist <= v.range && visible(g, e, e.r * 0.55)) {
      e.windup = v.windup;
      e.aim = aim;
    }
  }

  function queueEncounter(g, entry) {
    const s = g.director;
    if (s.variantSeen.has(entry.id)) return;
    s.variantSeen.add(entry.id);
    s.variantQueue.push(entry);
    g.discover("enemies", entry.id);
  }

  function encounter(g, e) {
    if (e.variantMet || !visible(g, e)) return;
    e.variantMet = true;
    queueEncounter(g, e.variant);
  }

  function mortarAction(g, e, dt, aim, dist) {
    if (!g.director.variantSeen.has(e.type) && visible(g, e)) queueEncounter(g, defs[e.type]);
    e.cooldown = Math.max(0, e.cooldown - dt);
    if (dist <= mortar.range && e.cooldown === 0 && g.warnings.free.length > 12) {
      const p = g.player;
      const ramp = lateWave(g.time);
      const classic = g.mode.id === "classic";
      const spread = classic ? clamp((g.time - 195) / 115, 0, 1) : 0;
      const radius = mortar.radius + 45 * spread;
      const shot = warning(g, e, "mortar-zone", p.x, p.y, radius, aim + Math.PI, mortar.delay,
        (mortar.damage + 22 * ramp) * e.mob.dmg);
      shot.linger = mortar.linger + 1.75 * spread;
      e.cooldown = mortar.recovery - 1.6 * ramp;
      queueEncounter(g, defs[e.type]);
      g.sound("warning");
    }
    if (dist < 260) return -0.38;
    return dist < 330 ? 0.12 : 1;
  }

  function scannerAction(g, e, dt, aim, dist) {
    if (!g.director.variantSeen.has(e.type) && visible(g, e)) queueEncounter(g, defs[e.type]);
    e.cooldown = Math.max(0, e.cooldown - dt);
    if (dist <= scanner.range && e.cooldown === 0 && g.warnings.free.length > 12) {
      const p = g.player;
      const ramp = lateWave(g.time);
      const charge = clamp((g.time - 153) / 28, 0, 1);
      warning(g, e, "scanner-line", p.x, p.y, scanner.length, aim, scanner.delay,
        (scanner.damage + 30 * charge + 14 * ramp) * e.mob.dmg);
      e.cooldown = scanner.recovery - 4.1 * ramp;
      queueEncounter(g, defs[e.type]);
      g.sound("warning");
    }
    if (dist < 205) return -0.25;
    return dist < 275 ? 0.18 : 1;
  }

  function eliteAction(g, e, dist) {
    if (g.time < e.eliteWindupUntil) return true;
    if (g.time < e.eliteAttackAt || e.rush > 0 || e.windup > 0 || dist > eliteShock.radius + g.player.r ||
        g.warnings.free.length <= 12) return false;
    const damage = defs[e.type].damage * eliteShock.damage * e.mob.dmg;
    warning(g, e, "elite-shock", e.x, e.y, eliteShock.radius, 0, eliteShock.delay, damage);
    e.eliteWindupUntil = g.time + eliteShock.delay;
    e.eliteAttackAt = e.eliteWindupUntil + eliteShock.recovery / (g.difficulty.attacks * (g.map.attacks ?? 1));
    return true;
  }

  function attackReach(e) {
    return e.variant.id === "dash" ? e.variant.speed * e.mob.speed * e.variant.duration : e.variant.range;
  }

  function move(g, dt) {
    const p = g.player;
    const s = g.director;
    if (g.time >= s.variantNoticeUntil && s.variantQueue.length) {
      s.variantNotice = s.variantQueue.shift();
      s.variantNoticeUntil = g.time + 2.5;
    }
    for (const e of g.enemyPool.items) {
      const d = defs[e.type];
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const aim = Math.atan2(dy, dx);
      const age = g.time - e.birth;
      let heading = aim;
      let speed = d.speed * (e.elite ? 1.09 : 1) * (e.mob?.speed ?? (1 + Math.min(0.39, g.time * 0.00024))) * e.waveSpeed;
      speed *= g.difficulty.aggression * (g.map.aggression ?? 1);
      // Accelerate attack recovery only; telegraph durations remain readable.
      if (e.cooldown > 0.7) e.cooldown -= dt * (g.difficulty.attacks * (g.map.attacks ?? 1) - 1);
      if (e.type === "ghost") heading += Math.sin(age * 2.8 + e.id) * 0.37;
      if (e.type === "loop") heading += Math.sin(age * 2.35 + e.id) * 1.1;
      const v = e.variant;
      if (v) encounter(g, e);
      if (e.elite && eliteAction(g, e, dist)) {
        e.vx = e.vy = e.pushX = e.pushY = e.pullX = e.pullY = 0;
        e.hit = Math.max(0, e.hit - dt);
        continue;
      }
      if (e.type === "mortar") speed *= mortarAction(g, e, dt, aim, dist);
      else if (e.type === "scanner") speed *= scannerAction(g, e, dt, aim, dist);
      if (e.fragment) speed *= fragment.speed;
      if (v?.windup) {
        variantAction(g, e, dt, aim, dist);
        if (v.id === "burst" && dist < 195 && e.windup === 0 && !e.burstLeft) speed *= -0.25;
        if (e.windup > 0 || e.burstLeft) speed *= 0.08;
      } else {
        e.windup = Math.max(0, e.windup - dt);
      }
      if (e.type === "popup" && !v?.windup) {
        if (dist < 210) speed *= -0.27;
        else if (dist < 335) speed *= 0.12;
        if (dist < 490) {
          e.cooldown -= dt;
          if (e.cooldown < 0) {
            const a = e.aim;
            bullet(g, e.x, e.y, a, 132, e.type, 6, d.damage * e.mob.dmg * (v?.dmg ?? 1));
            e.cooldown = 2.2 + Math.random() * 0.7;
          } else if (e.cooldown < 0.48 && e.windup === 0) {
            e.aim = aim;
            e.windup = e.cooldown;
          }
        }
      }
      if (e.type === "spam" && !v?.windup) {
        if (e.cooldown > 0.47 || e.windup > 0) e.cooldown -= dt;
        if (dist < 390 && e.cooldown <= 0.47 && e.windup === 0 && e.cooldown > 0) {
          e.aim = aim;
          e.windup = e.cooldown + dt;
        }
        if (e.cooldown <= 0) {
          e.cooldown = 2.7;
          e.rush = spamRush.duration;
        } else if (e.windup > 0) {
          speed *= 0.42;
        }
      }
      if (e.boss) {
        bossAction(g, e, dt, aim);
        if (e.windup > 0) speed *= 0.24;
      }
      const charging = e.rush > 0 && v?.id === "dash";
      if (e.rush > 0) {
        e.rush -= dt;
        heading = e.aim;
        speed = charging ? v.speed * e.mob.speed : speed * (e.boss ? 1.55 : spamRush.speed);
      }

      if ((s.frame + e.id) % 4 === 0) {
        e.sepX = 0;
        e.sepY = 0;
        if (dist < 465) {
          g.grid.query(e.x, e.y, e.r + 58, crowd);
          let neighbors = 0;
          for (const other of crowd) {
            if (other === e) continue;
            const ax = e.x - other.x;
            const ay = e.y - other.y;
            const sq = ax * ax + ay * ay;
            const reach = (e.r + other.r) * 0.80;
            if (sq > 0.01 && sq < reach * reach) {
              const overlap = 1 - Math.sqrt(sq) / reach;
              e.sepX += ax / reach * overlap * 177;
              e.sepY += ay / reach * overlap * 177;
              if (++neighbors === 10) break;
            }
          }
        }
      }
      const damp = e.type === "crash" || e.boss ? 0.81 : 0.88;
      e.pushX *= damp;
      e.pushY *= damp;
      const steer = charging || v?.windup && (e.windup > 0 || e.burstLeft) ? 0.20 : 1;
      e.vx += (Math.cos(heading) * speed + e.sepX * steer - e.vx) * 0.23;
      e.vy += (Math.sin(heading) * speed + e.sepY * steer - e.vy) * 0.23;
      e.x += (e.vx + e.pushX) * dt + e.pullX;
      e.y += (e.vy + e.pushY) * dt + e.pullY;
      e.pullX = e.pullY = 0;
      e.face = p.x < e.x ? -1 : 1;
      e.hit = Math.max(0, e.hit - dt);
    }
  }

  function pulseRadius(w) {
    return pulse.start + (pulse.end - pulse.start) * clamp(-w.life / pulse.duration, 0, 1);
  }

  function lineHazard(type) {
    return type === "line" || type === "packet-beam" || type === "power-surge" || type === "scanner-line";
  }

  function lineHalfWidth(type) {
    return type === "scanner-line" ? scanner.halfWidth : 20;
  }

  function activateNode(g, w) {
    const e = g.boss;
    if (!e || e.id !== w.owner) return;
    g.effect("boss", e.x, e.y, defs.router.color, 12);
    e.x = w.x;
    e.y = w.y;
    e.vx = e.vy = e.pushX = e.pushY = e.sepX = e.sepY = 0;
    e.contactSafeUntil = g.time + 0.55;
    if (w.summons) summon(g, e, "packet", w.summons);
    else g.effect("boss", e.x, e.y, defs.router.color, 12);
    g.grid.rebuild(g.enemyPool.items);
  }

  function hazards(g, dt) {
    const p = g.player;
    const active = g.enemyBullets.items;
    for (let i = active.length - 1; i >= 0; i--) {
      const b = active[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      const hit = (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (p.r + b.r) ** 2;
      if (hit && p.invuln <= 0) g.hurt(b.damage);
      if (hit || b.life <= 0) g.enemyBullets.remove(b);
      if (g.state !== "playing") return;
    }
    const areas = g.warnings.items;
    for (let i = areas.length - 1; i >= 0; i--) {
      const w = areas[i];
      w.life -= dt;
      if (w.life > 0) continue;
      if (w.type === "document-fan" && !w.fired) {
        w.fired = true;
        const spread = 3 + w.summons;
        for (let j = -spread; j <= spread; j++) bullet(g, w.x, w.y, w.angle + j * .14,
          170 + w.summons * 12, "overtime", 7, w.damage, w.owner, 3.3);
        continue;
      }
      if (w.type === "night-step" && !w.fired) {
        w.fired = true;
        const e = g.boss;
        if (e?.id === w.owner) {
          g.effect("boss", e.x, e.y, defs.burnout.color, 12);
          e.x = w.x; e.y = w.y;
          e.vx = e.vy = e.pushX = e.pushY = 0;
          e.contactSafeUntil = g.time + .65;
          warning(g, e, "night-ring", e.x, e.y, pulse.end, 0, 1.1, defs.burnout.damage * .69);
          g.grid.rebuild(g.enemyPool.items);
        }
        continue;
      }
      if (w.type === "mortar-zone") {
        if (w.life < -w.linger) {
          g.warnings.remove(w);
          continue;
        }
        w.fired = true;
        if (p.invuln <= 0 && (p.x - w.x) ** 2 + (p.y - w.y) ** 2 < (w.size + p.r) ** 2) g.hurt(w.damage);
        if (g.state !== "playing") return;
        continue;
      }
      if (w.type === "heat-ring" || w.type === "deadline-ring" || w.type === "night-ring") {
        if (w.life < -pulse.duration) {
          g.warnings.remove(w);
          continue;
        }
        w.fired = true;
        if (!w.contacted && Math.abs(Math.hypot(p.x - w.x, p.y - w.y) - pulseRadius(w)) < pulse.halfWidth + p.r) {
          w.contacted = true;
          g.hurt(w.damage);
        }
        if (g.state !== "playing") return;
        continue;
      }
      if (w.fired) {
        if (w.life < -0.24) g.warnings.remove(w);
        continue;
      }
      w.fired = true;
      if (w.type === "link-node") activateNode(g, w);
      if (!w.damage) continue;
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const hit = lineHazard(w.type) ?
        Math.abs(dy * Math.cos(w.angle) - dx * Math.sin(w.angle)) < lineHalfWidth(w.type) + p.r &&
        Math.abs(dx * Math.cos(w.angle) + dy * Math.sin(w.angle)) < w.size + p.r :
        w.type === "safe-zone" ? dx * dx + dy * dy > w.size ** 2 : dx * dx + dy * dy < (w.size + p.r) ** 2;
      if (hit) g.hurt(w.damage);
      if (g.state !== "playing") return;
    }
    g.grid.query(p.x, p.y, 76, threats);
    for (const e of threats) {
      if (p.invuln > 0) break;
      if (e.fragment && g.time - e.birth < fragment.safeTime) continue;
      if (e.contactSafeUntil > g.time) continue;
      if (!e.boss && g.time < g.director.nextContact) continue;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (p.r + e.r * 0.87) ** 2) {
        g.hurt(defs[e.type].damage * (e.elite ? 1.35 : 1) * (e.mob?.dmg ?? 1) * (e.fragment ? fragment.dmg : e.variant?.dmg ?? 1));
        // Give new runs room to recover from accidental body contact.
        if (!e.boss) g.director.nextContact = g.time + g.difficulty.contact * clamp((171 - g.time) / 71, 0, 1);
      }
    }
  }

  function onDeath(g, e) {
    if (e.fragment) return;
    const { type, x, y, elite, boss } = e;
    const d = defs[type];
    if (elite) clearHazards(g, e.id);
    // Denser classic waves should yield more targets without filling every weapon slot early.
    const waveXp = e.wave && g.mode.id === "classic" ? 1 - 0.55 * lateWave(g.time) : 1;
    g.spawnLoot("gem", x, y, d.xp * (elite ? 3 : 1) * (e.variant?.xp ?? 1) * waveXp);
    if (elite || boss) {
      g.spawnLoot("chest", x + 21, y + 12, 1);
    } else {
      const roll = Math.random();
      // Previously: early 1.32%, late default 0.4224%, late energy/server 0.7524%.
      const coffeeTaper = g.mode.id === "energy" && g.map.id === "server" ? 0.32 : 0.50;
      const healthRatio = g.player.hp / g.player.maxHp;
      const coffeeBoost = healthRatio < .40 ? 1.8 : healthRatio < .60 ? 1.35 : 1;
      const coffeeChance = 0.022 * (1 - coffeeTaper * lateWave(g.time)) * coffeeBoost;
      if (roll < 0.0038) g.spawnLoot("magnet", x, y + 16, 1);
      else if (roll < 0.0038 + coffeeChance) g.spawnLoot("coffee", x, y + 16, 1);
    }
    if (e.variant?.fragments) {
      const queue = g.director.fragments;
      let count = queue.length / 2;
      for (const other of g.enemyPool.items) if (other.fragment) count++;
      const angle = Math.atan2(y - g.player.y, x - g.player.x) + Math.PI / 2;
      const distance = Math.max(17, e.r * 0.9);
      for (let i = 0; i < e.variant.fragments && count + i < fragmentLimit; i++) {
        const side = i === 0 ? 1 : -1;
        queue.push(x + Math.cos(angle) * distance * side, y + Math.sin(angle) * distance * side);
      }
    } else if (type === "leak") {
      g.director.splits.push({ x, y });
    }
  }

  function jump(g, newTime) {
    if (Math.abs(newTime - g.time) < 3) return;
    g.director.opening = newTime < openingTime;
    g.director.nextElite = newTime + 18;
    g.director.nextPressure = Math.max(mortar.first, newTime + 3);
    g.director.nextScanner = Math.max(scanner.first, newTime + 6);
    g.director.nextContact = 0;
    if (g.mode.jump?.(g, newTime)) retireBoss(g);
  }

  const dashes = [7, 5];
  let blackoutMask;

  function drawBlackout(ctx, g, halfW, halfH) {
    if (g.boss?.type !== "blackout") return;
    const shelter = g.warnings.items.find(w => w.type === "safe-zone");
    if (!shelter) return;
    if (!blackoutMask) {
      blackoutMask = document.createElement("canvas");
      blackoutMask.width = blackoutMask.height = 256;
      const mask = blackoutMask.getContext("2d");
      const glow = mask.createRadialGradient(128, 128, 35, 128, 128, 124);
      glow.addColorStop(0, "rgba(2, 5, 13, 0)");
      glow.addColorStop(0.6, "rgba(2, 5, 13, 0.62)");
      glow.addColorStop(1, "rgba(2, 5, 13, 0.88)");
      mask.fillStyle = glow;
      mask.fillRect(0, 0, 256, 256);
    }
    const p = g.player;
    const radius = Math.max(halfW + Math.abs(g.camera.x - p.x), halfH + Math.abs(g.camera.y - p.y));
    ctx.save();
    ctx.globalAlpha = shelter.fired ? clamp(1 + shelter.life / 0.24, 0, 1) : clamp((shelter.delay - shelter.life) * 3.6, 0, 1);
    ctx.drawImage(blackoutMask, p.x - radius, p.y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  function drawSpecialWarning(ctx, w, foreground, progress) {
    if (w.type === "heat-ring" || w.type === "deadline-ring" || w.type === "night-ring") {
      ctx.beginPath();
      ctx.arc(0, 0, w.fired ? pulseRadius(w) : pulse.start + (pulse.end - pulse.start) * progress * 0.25, 0, TAU);
      ctx.lineWidth = foreground ? (w.fired ? 4 : 2.5) : pulse.halfWidth * 2;
      if (!foreground) ctx.globalAlpha *= 0.33;
      ctx.stroke();
      if (foreground && !w.fired) {
        ctx.globalAlpha *= 0.55;
        ctx.beginPath();
        ctx.arc(0, 0, w.size, 0, TAU);
        ctx.stroke();
        if (w.type === "deadline-ring") {
          // Three bright marks disappear as the countdown approaches zero.
          ctx.setLineDash([]);
          for (let i = 0; i < Math.ceil(w.life / w.delay * 3); i++) ctx.fillRect(-17 + i * 13, -8, 8, 16);
        }
      }
      return;
    }
    const r = w.size;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    if (!foreground) {
      ctx.globalAlpha *= w.fired ? 0.45 : 0.26;
      ctx.fill();
      return;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    if (w.type === "link-node") {
      ctx.moveTo(0, -r * 0.6);
      ctx.lineTo(r * 0.6, 0);
      ctx.lineTo(0, r * 0.6);
      ctx.lineTo(-r * 0.6, 0);
      ctx.closePath();
    } else {
      ctx.arc(0, 0, 7, 0, TAU);
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4;
        ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    }
    ctx.stroke();
  }

  function drawPressureWarning(ctx, w, foreground, progress) {
    const r = w.size;
    const isMortar = w.type === "mortar-zone";
    const color = isMortar ? mortar.color : eliteShock.color;
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = w.fired ? 3.6 : 3;
    ctx.globalAlpha = w.fired ? (isMortar ? 0.9 - 0.27 * clamp(-w.life / w.linger, 0, 1) :
      clamp(1 + w.life / 0.24, 0, 1)) : 0.62 + progress * 0.3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    if (!foreground) {
      ctx.globalAlpha *= w.fired ? 0.29 : 0.13;
      ctx.fill();
      return;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (isMortar) {
      ctx.arc(0, 0, w.fired ? r * .64 : Math.max(7, r * progress), 0, TAU);
      ctx.moveTo(r + 1, 0);
      ctx.lineTo(r + 10, -5);
      ctx.lineTo(r + 10, 5);
      ctx.closePath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(-4, 0);
      ctx.moveTo(4, 0);
      ctx.lineTo(9, 0);
      ctx.moveTo(0, -9);
      ctx.lineTo(0, -4);
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 9);
    } else {
      ctx.arc(0, 0, w.fired ? r : Math.max(14, r * progress), 0, TAU);
    }
    ctx.stroke();
  }

  function draw(ctx, g, halfW, halfH, foreground) {
    const { x, y } = g.camera;
    for (const w of g.warnings.items) {
      if (Math.abs(w.x - x) > halfW + w.size || Math.abs(w.y - y) > halfH + w.size) continue;
      const fired = w.fired;
      const progress = clamp(1 - w.life / w.delay, 0, 1);
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle);
      ctx.strokeStyle = ctx.fillStyle = w.type === "scanner-line" ? scanner.color : serverWarnings[w.type] ?? dangerColor;
      if (w.type.startsWith("night-")) ctx.strokeStyle = ctx.fillStyle = defs.burnout.color;
      if (w.type === "deadline-ring") ctx.strokeStyle = ctx.fillStyle = defs.deadline.color;
      if (w.type === "document-fan") ctx.strokeStyle = ctx.fillStyle = defs.overtime.color;
      ctx.lineWidth = fired ? 4 : 2.5;
      const expandingRing = w.type === "heat-ring" || w.type === "deadline-ring" || w.type === "night-ring";
      ctx.globalAlpha = fired ? clamp(0.83 + w.life / (expandingRing ? 2.1 : 0.25), 0, 0.83) : 0.36 + progress * 0.36;
      if (!fired && w.type === "scanner-line") {
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.64 + progress * 0.27;
      }
      if (!fired) ctx.setLineDash(dashes);
      if (w.type === "document-fan") {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, w.size, -(3 + w.summons) * .14, (3 + w.summons) * .14);
        ctx.closePath();
        if (foreground) ctx.stroke();
        else { ctx.globalAlpha *= .25; ctx.fill(); }
      } else if (w.type === "mortar-zone" || w.type === "elite-shock") {
        drawPressureWarning(ctx, w, foreground, progress);
      } else if (lineHazard(w.type)) {
        const halfWidth = lineHalfWidth(w.type);
        if (foreground) ctx.strokeRect(-w.size, -halfWidth, w.size * 2, halfWidth * 2);
        else {
          ctx.globalAlpha *= fired ? 0.66 : 0.31;
          ctx.fillRect(-w.size, -halfWidth, w.size * 2, halfWidth * 2);
        }
      } else if (["heat-ring", "deadline-ring", "night-ring", "night-step", "link-node", "safe-zone"].includes(w.type)) {
        if (foreground && w.type === "link-node" && !fired) {
          ctx.beginPath();
          ctx.moveTo(w.linkX - w.x, w.linkY - w.y);
          ctx.lineTo(0, 0);
          ctx.stroke();
        }
        drawSpecialWarning(ctx, w, foreground, progress);
      } else {
        ctx.beginPath();
        if (foreground) {
          ctx.arc(0, 0, w.size, 0, TAU);
          ctx.stroke();
        } else {
          ctx.globalAlpha *= fired ? 0.50 : 0.28;
          ctx.arc(0, 0, w.size * Math.max(0.1, progress), 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    if (!foreground) return;
    for (const e of g.enemyPool.items) {
      if (e.windup <= 0 && !e.burstLeft) continue;
      const v = e.variant;
      const reach = v?.windup ? attackReach(e) : 0;
      const rushReach = !reach && e.type === "spam" ?
        defs.spam.speed * (e.elite ? 1.09 : 1) * e.mob.speed * e.waveSpeed * spamRush.speed * spamRush.duration : 0;
      const drawReach = Math.max(reach, rushReach);
      if (Math.abs(e.x - x) > halfW + drawReach || Math.abs(e.y - y) > halfH + drawReach) continue;
      const directional = e.type === "spam" || e.type === "popup" || e.type === "zombie" || (e.type === "blue" && e.phase === 1);
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.strokeStyle = e.boss ? "#ffc1a4" : dangerColor;
      ctx.lineWidth = e.boss ? 3 : 2;
      ctx.setLineDash(dashes);
      ctx.beginPath();
      if (reach) {
        ctx.rotate(e.aim);
        ctx.strokeStyle = v.color;
        ctx.lineWidth = 2.8;
        const angles = v.shotAngles || [0];
        for (const a of angles) {
          ctx.moveTo((e.r + 4) * Math.cos(a), (e.r + 4) * Math.sin(a));
          ctx.lineTo(reach * Math.cos(a), reach * Math.sin(a));
        }
        if (v.id === "dash") {
          ctx.moveTo(reach - 14, -9);
          ctx.lineTo(reach, 0);
          ctx.lineTo(reach - 14, 9);
        }
      } else if (directional) {
        ctx.rotate(e.aim);
        ctx.moveTo(e.r + 4, 0);
        ctx.lineTo(e.r + (rushReach || (e.boss ? 104 : 62)), 0);
        if (e.type === "zombie") {
          const angle = (e.phase + 2) * 0.15;
          for (const side of [-1, 1]) {
            ctx.moveTo(0, 0);
            ctx.lineTo(124 * Math.cos(angle), side * 124 * Math.sin(angle));
          }
        }
      } else {
        ctx.arc(0, 0, e.r + 13 + 9 * e.windup, 0, TAU);
      }
      ctx.stroke();
      ctx.restore();
    }
    for (const b of g.enemyBullets.items) {
      if (Math.abs(b.x - x) > halfW || Math.abs(b.y - y) > halfH) continue;
      ctx.fillStyle = b.color;
      if (b.document) {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.fillRect(-7, -5, 14, 10);
        ctx.strokeStyle = "#a53c83"; ctx.lineWidth = 1.5;
        ctx.strokeRect(-7, -5, 14, 10);
        ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(4, -2); ctx.moveTo(-4, 2); ctx.lineTo(1, 2); ctx.stroke();
        ctx.restore(); continue;
      }
      if (g.qualityScale > 0.55) {
        ctx.globalAlpha = 0.23;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r + 4, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = "#361629";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff6ea";
      ctx.beginPath();
      ctx.arc(b.x - 1, b.y - 1, b.r * 0.4, 0, TAU);
      ctx.fill();
    }
  }

  Object.assign(A, { EnemyDefs: defs, EnemyVariantDefs: variants,
    Enemies: { init, schedule, move, hazards, clearHazards, healthFloor, onDeath, retireBoss, jump, draw, drawBlackout, attackReach } });
})();

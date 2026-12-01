(() => {
  "use strict";
  const A = window.AOS;
  const { TAU, clamp } = A;
  const defs = {};
  function define(id, name, description, color, r, hp, speed, damage, xp) {
    defs[id] = { id, name, description, color, r, hp, speed, damage, xp };
  }

  define("bug", "小蟲", "跟著你跑的小毛病。", "#96eb95", 14, 18, 92, 10, 1);
  define("ghost", "404 幽靈", "找不到自己的位置，會飄來找你。", "#c1b6ff", 16, 34, 94, 13, 2);
  define("syntax", "語法錯誤", "走得慢，挨得住。大括號少一邊的後果很嚴重。", "#ff7c80", 21, 100, 56, 20, 5);
  define("leak", "記憶體洩漏", "倒下後會分裂成兩團小洩漏。", "#80dfc7", 24, 65, 69, 17, 4);
  define("leakling", "小洩漏", "從記憶體洩漏分裂而來，跑得特別快。", "#8be9c2", 11, 16, 124, 9, 1);
  define("loop", "無限迴圈", "沿著曲線逼近，持續改變進攻方向。", "#ffae77", 17, 49, 121, 15, 3);
  define("popup", "彈出視窗", "保持距離，瞄準後發射慢速彈。", "#ffe688", 19, 57, 85, 15, 4);
  define("spam", "垃圾訊息", "讀取進度跑滿時會向前衝刺。", "#f397c2", 16, 76, 89, 18, 4);
  define("crash", "無回應程式", "疑似當機，受到重擊時仍會向前推進。", "#94c5ff", 27, 190, 52, 24, 8);
  define("blue", "藍色當機畫面", "經典時間制 5:00、除錯能量制 30% 時登場。隨生命下降加入環射、區域攻擊與召喚。", "#67acff", 52, 5200, 70, 22, 25);
  define("zombie", "殭屍程序", "經典時間制 10:00、除錯能量制 60% 時登場。會召喚殘存程序並發動扇形攻勢。", "#b2ef9d", 55, 12500, 78, 27, 34);
  define("prod", "生產環境爆炸", "經典時間制 15:00、除錯能量制 90% 時登場。火線與環射隨階段交錯，擊倒後過關。", "#ff9176", 59, 24500, 85, 33, 44);

  // Weight columns cover tiers 4, 5–6, 7–9 and 10+ respectively.
  const variants = {
    armor: { id: "armor", name: "裝甲 Bug", color: "#bceaff", tier: 4, weights: [4, 4, 4, 4],
      hp: 1.08, dmg: 1, xp: 1.25, energy: 1.15, hits: 4, damageTaken: 0.5, knockback: 0.2,
      description: "威脅等級 4 起。銀藍護板減半前四次命中的傷害，並抵抗擊退。護板碎裂後就能全力輸出。" },
    dash: { id: "dash", name: "超頻 Bug", color: "#ff9a63", tier: 4, weights: [3, 4, 4, 5],
      hp: 1.06, dmg: 1.06, xp: 1.20, energy: 1.12, windup: 0.68, range: 295, speed: 345, duration: 0.38, recovery: 3.5,
      description: "威脅等級 4 起。橘紅拖尾，蓄力後沿虛線直衝。看到預警就往側邊閃。" },
    split: { id: "split", name: "分裂 Bug", color: "#f3a7ff", tier: 4, weights: [3, 3, 4, 4],
      hp: 1.06, dmg: 0.95, xp: 1.20, energy: 1.12, fragments: 2,
      description: "威脅等級 4 起。紫紅裂紋，擊倒後散成兩個快速碎片。碎片沒有晶片或除錯能量。" },
    burst: { id: "burst", name: "連射 Bug", color: "#f9e677", tier: 4, weights: [2, 3, 4, 5],
      hp: 1.08, dmg: 1, xp: 1.25, energy: 1.15, windup: 0.72, range: 370, shotSpeed: 182,
      shotDamage: 0.68, shotLife: 2.35, shotInterval: 0.14, shotAngles: [-0.10, 0, 0.10], recovery: 3.4,
      description: "威脅等級 4 起。亮黃雙天線，亮出扇形瞄準線後連發三顆光彈。" }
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
  const bulletColors = { blue: "#ff758b", zombie: "#ff967b", prod: "#ff695d", popup: "#ffad79", burst: variants.burst.color };
  const dangerColor = "#ff7d87";
  const phaseThresholds = [0.68, 0.34, 0];

  function init(g) {
    g.enemyBullets = new A.Pool(400);
    g.warnings = new A.Pool(56);
    g.director = {
      credit: 0, opening: true, pressure: 0, minutes: 0, nextBoss: 0,
      mobTier: A.mobTier(g), tierNoticeUntil: 0, fragments: [],
      variantSeen: new Set(), variantQueue: [], variantNotice: null, variantNoticeUntil: 0,
      nextElite: g.mode.firstElite, nextSwarm: g.mode.firstSwarm, uid: 0, frame: 0, splits: []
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
    const isBoss = type === "blue" || type === "zombie" || type === "prod";
    const mob = isBoss ? null : g.director.mobTier;
    const variant = wave && mob && !elite && !isFragment ? rollVariant(g, mob.tier) : null;
    if (Number.isFinite(x) === false || Number.isFinite(y) === false) {
      const angle = Math.random() * TAU;
      const margin = Math.min(140, 65 + Math.random() * 80);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const edge = Math.min(g.width / (2 * g.zoom * Math.max(0.02, Math.abs(dx))), g.height / (2 * g.zoom * Math.max(0.02, Math.abs(dy))));
      x = g.camera.x + dx * (edge + margin);
      y = g.camera.y + dy * (edge + margin);
    }
    let hp = d.hp;
    if (mob) hp *= mob.hp * (elite ? 4.5 : 1) * (isFragment ? fragment.hp : variant?.hp ?? 1);
    else if (g.endless) {
      const round = g.mode.endlessRound(g);
      hp = defs.prod.hp * (1 + round * 0.31 + round * round * 0.04);
    }
    const id = ++g.director.uid;
    const enemy = g.enemyPool.use({
      id, type, x, y, r: d.r * (elite ? 1.24 : 1),
      hp, maxHp: hp, elite, boss: isBoss, mob, phase: 1, attack: 0, phaseAttack: 0, phaseReady: Infinity,
      birth: g.time, hit: 0, face: 1, vx: 0, vy: 0, pushX: 0, pushY: 0,
      sepX: 0, sepY: 0, pullX: 0, pullY: 0, aim: 0,
      cooldown: isBoss ? 2.9 : (type === "spam" ? 1.5 : 1.1) + Math.random() * 1.55,
      windup: 0, rush: 0, variant, fragment: isFragment, variantMet: false,
      armorHits: variant?.hits ?? 0, burstLeft: 0
    });
    if (enemy && !isFragment) g.discover("enemies", type);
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
    const type = A.BossTypes[index % A.BossTypes.length];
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
    g.announce(defs[type].name, index < A.BossTypes.length ? "頭目出現" : "無盡模式｜頭目出現", 2.8);
    g.sound("warning");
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
    const pressure = s.pressure = mode.pressure(g);
    const minutes = s.minutes = mode.minutes(pressure);
    const tier = A.mobTier(g);
    if (tier !== s.mobTier) {
      s.tierNoticeUntil = tier.tier > s.mobTier.tier ? g.time + 3 : 0;
      s.mobTier = tier;
    }
    let waveIndex = 0;
    while (waveIndex + 1 < waves.length && pressure >= mode.waveThresholds[waveIndex + 1]) waveIndex++;
    const wave = waves[waveIndex];
    const rate = mode.waveRates[waveIndex];
    const spawnRate = rate + minutes * 0.15 + Math.max(0, minutes - 15) * 0.17;
    s.credit = Math.min(3, s.credit + dt * Math.min(13, spawnRate * tier.spawn));
    const limit = g.settings.quality === "low" ? 210 : 290;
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
      spawn(g, weighted(wave), undefined, undefined, false, true);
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
      if (elite && !g.boss) g.announce("菁英異常", "擊倒菁英可開啟寶箱", 1.8);
    }
    if (mode.swarmDue(g)) {
      s.nextSwarm = mode.advanceSwarm(g);
      const ghosts = mode.swarmHasGhosts(g);
      const count = Math.min(48, 24 + Math.floor(minutes * 2));
      const distance = Math.max(280, Math.min(g.width, g.height) / (2 * g.zoom) + 62);
      const rotation = Math.random() * TAU;
      for (let i = 0; i < count && g.enemyPool.items.length < limit; i++) {
        const a = rotation + i * TAU / count;
        spawn(g, i % 5 === 0 && ghosts ? "ghost" : "bug", p.x + Math.cos(a) * distance, p.y + Math.sin(a) * distance, false, true);
      }
      if (!g.boss) g.announce("小蟲包圍", "缺口會隨移動改變", 2.0);
    }
  }

  function bullet(g, x, y, angle, speed, type, radius, damage, owner = 0, life = 5.2) {
    g.enemyBullets.use({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: radius, life, damage, color: bulletColors[type], owner });
  }

  function ring(g, e, count, speed, angle) {
    for (let i = 0; i < count; i++) {
      const a = angle + i * TAU / count;
      bullet(g, e.x + Math.cos(a) * e.r * 0.72, e.y + Math.sin(a) * e.r * 0.72, a, speed, e.type, e.type === "prod" ? 9 : 7, defs[e.type].damage * 0.69, e.id);
    }
  }

  function warning(g, e, type, x, y, size, angle, delay, damage) {
    g.warnings.use({ type, x, y, size, angle, delay, life: delay, damage, fired: false, owner: e.id });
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

  function fireAt(g, e, aim) {
    const p = g.player;
    const phase = e.phase;
    const d = defs[e.type];
    const attack = e.phaseAttack++;
    e.attack++;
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
      g.announce(defs[e.type].name, e.phase === 2 ? "第二階段" : "第三階段", 1.8);
      g.effect("boss", e.x, e.y, defs[e.type].color, 24);
      g.sound("warning");
    }
    e.cooldown -= dt;
    if (e.cooldown <= 0) {
      fireAt(g, e, e.aim);
      e.windup = 0;
      if (e.phaseReady === Infinity) e.phaseReady = g.time + 1.4;
      e.cooldown = (e.type === "blue" ? 4.0 : 3.65) - 0.42 * (e.phase - 1);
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

  function encounter(g, e) {
    if (e.variantMet || !visible(g, e)) return;
    e.variantMet = true;
    const id = e.variant.id;
    const s = g.director;
    if (s.variantSeen.has(id)) return;
    s.variantSeen.add(id);
    s.variantQueue.push(e.variant);
    g.discover("enemies", id);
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
      let speed = d.speed * (e.elite ? 1.09 : 1) * (e.mob?.speed ?? (1 + Math.min(0.39, g.time * 0.00024)));
      if (e.type === "ghost") heading += Math.sin(age * 2.8 + e.id) * 0.37;
      if (e.type === "loop") heading += Math.sin(age * 2.35 + e.id) * 1.1;
      const v = e.variant;
      if (v) encounter(g, e);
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
          e.rush = 0.69;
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
        speed = charging ? v.speed * e.mob.speed : speed * (e.boss ? 1.55 : 2.52);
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
      if (w.fired) {
        if (w.life < -0.24) g.warnings.remove(w);
        continue;
      }
      w.fired = true;
      if (!w.damage) continue;
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const hit = w.type === "line" ?
        Math.abs(dy * Math.cos(w.angle) - dx * Math.sin(w.angle)) < 20 + p.r &&
        Math.abs(dx * Math.cos(w.angle) + dy * Math.sin(w.angle)) < w.size + p.r :
        dx * dx + dy * dy < (w.size + p.r) ** 2;
      if (hit) g.hurt(w.damage);
      if (g.state !== "playing") return;
    }
    g.grid.query(p.x, p.y, 76, threats);
    for (const e of threats) {
      if (p.invuln > 0) break;
      if (e.fragment && g.time - e.birth < fragment.safeTime) continue;
      if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (p.r + e.r * 0.87) ** 2) {
        g.hurt(defs[e.type].damage * (e.elite ? 1.35 : 1) * (e.mob?.dmg ?? 1) * (e.fragment ? fragment.dmg : e.variant?.dmg ?? 1));
      }
    }
  }

  function onDeath(g, e) {
    if (e.fragment) return;
    const { type, x, y, elite, boss } = e;
    const d = defs[type];
    g.spawnLoot("gem", x, y, d.xp * (elite ? 3 : 1) * (e.variant?.xp ?? 1));
    if (elite || boss) {
      g.spawnLoot("chest", x + 21, y + 12, 1);
    } else {
      const roll = Math.random();
      if (roll < 0.0038) g.spawnLoot("magnet", x, y + 16, 1);
      else if (roll < 0.017) g.spawnLoot("coffee", x, y + 16, 1);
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
    if (g.mode.jump?.(g, newTime)) retireBoss(g);
  }

  const dashes = [7, 5];

  function draw(ctx, g, halfW, halfH, foreground) {
    const { x, y } = g.camera;
    for (const w of g.warnings.items) {
      if (Math.abs(w.x - x) > halfW + w.size || Math.abs(w.y - y) > halfH + w.size) continue;
      const fired = w.fired;
      const progress = clamp(1 - w.life / w.delay, 0, 1);
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle);
      ctx.strokeStyle = ctx.fillStyle = dangerColor;
      ctx.lineWidth = fired ? 4 : 2.5;
      ctx.globalAlpha = fired ? clamp(0.83 + w.life / 0.25, 0, 0.83) : 0.36 + progress * 0.36;
      if (!fired) ctx.setLineDash(dashes);
      if (w.type === "line") {
        if (foreground) ctx.strokeRect(-w.size, -20, w.size * 2, 40);
        else {
          ctx.globalAlpha *= fired ? 0.66 : 0.31;
          ctx.fillRect(-w.size, -20, w.size * 2, 40);
        }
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
      if (Math.abs(e.x - x) > halfW + reach || Math.abs(e.y - y) > halfH + reach) continue;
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
        ctx.lineTo(e.r + (e.boss ? 104 : 62), 0);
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
    Enemies: { init, schedule, move, hazards, clearHazards, healthFloor, onDeath, retireBoss, jump, draw, attackReach } });
})();

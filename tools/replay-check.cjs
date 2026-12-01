"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const viewports = { desktop: [1280, 800], portrait: [390, 844], landscape: [844, 390] };
const seeds = [51321, 78493, 126917];
const tick = 1 / 60;
const args = process.argv.slice(2);
const [output, ...characters] = args.filter(arg => !arg.startsWith("--"));
const option = name => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const revision = option("revision");
const language = option("lang");
const compare = option("compare");
const afk = args.includes("--afk");
const afkSmart = args.includes("--afk-smart");
const casual = args.includes("--casual");
const reportOnly = args.includes("--report-only");
const parkAfter = option("park-after") === undefined ? null : Number(option("park-after"));
const standStill = afk || afkSmart;
const stationary = standStill || parkAfter !== null;
const requestedMode = option("mode") || (stationary ? "both" : undefined);
const requestedMap = option("map") || (stationary ? "both" : "office");
const recordServerBaseline = args.includes("--record-server-baseline");
const viewport = option("viewport") || "portrait";
const openingOnly = args.includes("--opening-only");
const mainOnly = args.includes("--main-only");
const endlessDuration = 9 * 60;
const steerEvery = casual ? 36 : 12;
const bulletRange = casual ? 110 : 160;
const limit = openingOnly ? 120 : 960;
const only = characters.map(Number);
if ((afk && afkSmart) || (standStill && (casual || openingOnly))) {
  throw new Error("Choose either --afk or --afk-smart independently of --casual and --opening-only");
}
if (parkAfter !== null && (!(parkAfter > 0 && parkAfter < limit) || standStill || casual || openingOnly)) {
  throw new Error("--park-after requires a positive time within the main run and uses standard steering before parking");
}
if (requestedMode && !["energy", "classic", "both"].includes(requestedMode)) throw new Error("Unsupported mode: " + requestedMode);
if (!["office", "server", "both"].includes(requestedMap)) throw new Error("Unsupported map: " + requestedMap);
if (recordServerBaseline && (requestedMap === "office" || revision || requestedMode !== "both")) {
  throw new Error("Recording the server baseline requires the worktree, --mode=both and --map=server|both");
}
if (viewport !== "all" && !Object.hasOwn(viewports, viewport)) throw new Error("Unsupported viewport: " + viewport);
if (language && !["zh-TW", "en", "ja"].includes(language)) throw new Error("Unsupported language: " + language);
if (only.some(index => !Number.isInteger(index) || index < 0 || index > 4)) throw new Error("Choose characters 0–4");

function readSource(relative, fromRevision) {
  const file = path.join(root, relative);
  const source = fromRevision ? execFileSync("git", ["show", `${fromRevision}:${relative}`], { cwd: root, encoding: "utf8" }) : fs.readFileSync(file, "utf8");
  return { file, source };
}

function readSources(fromRevision) {
  return [...readSource("index.html", fromRevision).source.matchAll(/<script src="(js\/[^\"]+)"/g)]
    .map(([, file]) => file)
    .filter(file => !["js/audio.js", "js/sprites.js", "js/server-boss-art.js", "js/server-floor.js", "js/ui.js", "js/main.js"].includes(file))
    .map(file => readSource(file, fromRevision));
}

const sources = readSources(revision);
const bossBaselineRevision = "92e73d5";
const serverBaselineFile = path.join(__dirname, "fixtures", "boss-server.json");
const smartPerks = Object.freeze({ hp: 3, attack: 4, pickup: 4, xp: 3, revive: 1 });

function instance(seed, dimensions, storage = new Map(), scripts = sources) {
  const [width, height] = dimensions;
  const sandbox = vm.createContext({
    innerWidth: width, innerHeight: height, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "0px" }),
    addEventListener() {}, requestAnimationFrame() {}, document: { addEventListener() {} },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, data) => storage.set(key, data) },
    performance: { now: () => 0 }
  });
  sandbox.window = sandbox;
  vm.runInContext(`const Math = globalThis.Math; let seed = ${seed};
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);`, sandbox);
  for (const { file, source } of scripts) vm.runInContext(source, sandbox, { filename: file });
  sandbox.AOS.UI = { init: () => ({ render() {}, update() {} }) };
  sandbox.AOS.Audio = { play() {}, update() {} };
  const game = new sandbox.AOS.Game({ getContext: () => ({}), addEventListener() {} }, undefined, language);
  return { game, A: sandbox.AOS, clock: sandbox.performance };
}

function select(game, A) {
  const player = game.player;
  const owned = Object.keys(player.weapons).length;
  const score = choice => {
    if (choice.kind === "evolution") return 40;
    if (choice.kind === "heal") return player.hp / player.maxHp < .62 ? 33 : 1;
    if (choice.kind === "weapon") return choice.level > 1 ? 14 + choice.level : owned < 3 ? 18 : 10;
    if (choice.kind === "passive") {
      const partner = Object.keys(player.weapons).some(id => A.WeaponDefs[id].passive === choice.id);
      return 8 + (partner && choice.level === 1 ? 11 : 0) + (choice.id === "backup" ? 4 : 0) + choice.level;
    }
    return 2;
  };
  let best = 0;
  for (let i = 1; i < game.choices.length; i++) if (score(game.choices[i]) > score(game.choices[best])) best = i;
  return best;
}

function telegraphPenalty(e, x, y, playerRadius) {
  const { variant, aim } = e;
  const dx = x - e.x;
  const dy = y - e.y;
  const along = dx * Math.cos(aim) + dy * Math.sin(aim);
  const side = Math.abs(dy * Math.cos(aim) - dx * Math.sin(aim));
  const dash = variant.id === "dash";
  const reach = dash ? variant.speed * e.mob.speed * (e.rush || variant.duration) : variant.range;
  if (along < 0 || along > reach + playerRadius) return 0;
  const margin = playerRadius + (dash ? e.r : 6 + along * Math.sin(variant.shotAngles.at(-1)));
  return Math.max(0, 1 - side / (margin + 12)) * (dash ? 2.2 : 1.5);
}

function serverWarningPenalty(w, x, y, playerRadius) {
  const dx = x - w.x;
  const dy = y - w.y;
  const distance = Math.hypot(dx, dy);
  const ramp = (margin, reach) => Math.max(0, 1 - margin / reach);
  if (w.type === "safe-zone") return w.fired ? 0 : Math.min(3, distance / w.size);
  if (w.type === "heat-ring") {
    const ring = w.fired ? 55 + (w.size - 55) * Math.min(1, -w.life / .74) : 55;
    return (w.fired || w.life < .3) ? ramp(Math.abs(distance - ring), playerRadius + 27) * 2.7 : 0;
  }
  if (w.fired || w.type === "link-node") return 0;
  if (w.type === "packet-beam" || w.type === "power-surge") {
    const along = dx * Math.cos(w.angle) + dy * Math.sin(w.angle);
    const side = Math.abs(dy * Math.cos(w.angle) - dx * Math.sin(w.angle));
    return Math.abs(along) < w.size + playerRadius ? ramp(side, playerRadius + 48) * 3 : 0;
  }
  return ramp(distance, w.size + playerRadius + 32) * 3.2;
}

function pressureWarningPenalty(w, p, dx, dy) {
  // The scanner's visible rectangle is already fixed when its countdown begins.
  if (w.type === "scanner-line") {
    const horizon = Math.min(.75, Math.max(tick, w.life));
    const x = p.x + dx * p.stats.speed * horizon - w.x;
    const y = p.y + dy * p.stats.speed * horizon - w.y;
    const cos = Math.cos(w.angle);
    const sin = Math.sin(w.angle);
    const along = x * cos + y * sin;
    const across = y * cos - x * sin;
    const pastEnds = Math.max(0, Math.abs(along) - w.size);
    const pastSides = Math.max(0, Math.abs(across) - 25);
    return Math.max(0, 1 - Math.hypot(pastEnds, pastSides) / (p.r + 22)) * 6;
  }
  // Score the projected position around impact or the next chance to change course.
  const horizon = w.fired ? .21 : Math.min(.75, Math.max(.21, w.life));
  const distance = Math.hypot(p.x + dx * p.stats.speed * horizon - w.x, p.y + dy * p.stats.speed * horizon - w.y);
  return Math.max(0, 1 - distance / (w.size + p.r + 22)) * 6;
}

function steer(game, seed) {
  const p = game.player;
  let goal = null;
  let best = 480;
  for (const item of game.gems.items) {
    const healing = item.type === "coffee" || item.type === "supply";
    if (item.pulled || (healing && p.hp > p.maxHp * .80)) continue;
    const distance = Math.hypot(item.x - p.x, item.y - p.y);
    const priority = item.type === "chest" || healing ? .55 : item.type === "magnet" ? .68 : 1;
    if (distance * priority >= best) continue;
    best = distance * priority;
    goal = item;
  }
  if (!goal && game.boss && Math.hypot(game.boss.x - p.x, game.boss.y - p.y) > 235) goal = game.boss;
  const heading = goal ? Math.atan2(goal.y - p.y, goal.x - p.x) : game.time * .88 + seed;
  const nearby = game.enemyPool.items.filter(e => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 240 ** 2);
  const signals = nearby.filter(e => e.variant?.windup && e.variantMet && (e.windup > 0 || e.rush > 0 || e.burstLeft));
  const bullets = game.enemyBullets.items.filter(e => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < bulletRange ** 2);
  const warnings = game.map?.id === "server" ? game.warnings.items.filter(w => w.owner === game.boss?.id) : [];
  const pressureWarnings = game.warnings.items.filter(w => {
    if (w.type !== "mortar-zone" && (w.fired || (w.type !== "elite-shock" && w.type !== "scanner-line"))) return false;
    return Math.abs(w.x - game.camera.x) <= game.width / (2 * game.zoom) + w.size &&
      Math.abs(w.y - game.camera.y) <= game.height / (2 * game.zoom) + w.size;
  });
  let direction = { dx: 0, dy: 0 };
  let value = -Infinity;
  for (let i = 0; i <= 8; i++) {
    const angle = heading + i * Math.PI / 4;
    const dx = i === 8 ? 0 : Math.cos(angle);
    const dy = i === 8 ? 0 : Math.sin(angle);
    const x = p.x + dx * p.stats.speed * .21;
    const y = p.y + dy * p.stats.speed * .21;
    let score = i === 8 ? (goal ? 0 : .6) : Math.cos(angle - heading) * (goal ? 1 : .42);
    for (const e of nearby) {
      const distance = Math.hypot(e.x + e.vx * .18 - x, e.y + e.vy * .18 - y) - e.r - p.r;
      score -= Math.max(0, (65 - distance) / 65) ** 2 * (e.boss ? 3.1 : 1.3);
    }
    for (const e of bullets) {
      const distance = Math.hypot(e.x + e.vx * .16 - x, e.y + e.vy * .16 - y);
      score -= Math.max(0, (55 - distance) / 55) ** 2 * 2.8;
    }
    for (const e of signals) score -= telegraphPenalty(e, x, y, p.r);
    for (const w of warnings) score -= serverWarningPenalty(w, x, y, p.r);
    for (const w of pressureWarnings) score -= pressureWarningPenalty(w, p, dx, dy);
    if (score <= value) continue;
    value = score;
    direction = { dx, dy };
  }
  Object.assign(game.joystick, direction);
}

function replay(seed, character, map, mode, dimensions) {
  const storage = afkSmart ? new Map([[smartSaveKey, JSON.stringify(smartSave)]]) : new Map();
  const { game, A, clock } = instance(seed, dimensions, storage);
  let ms = 1;
  clock.now = () => ms;
  game.start(character, mode, map);
  if (game.mode && game.mode.id !== mode) throw new Error("Game started in the wrong mode: " + game.mode.id);
  if (game.map && game.map.id !== map) throw new Error("Game started on the wrong map: " + game.map.id);
  const expected = game.map?.bosses ?? ["blue", "zombie", "prod"];
  if (afkSmart) assert.deepEqual({ ...game.runPerks }, smartPerks, "Smart replay loaded the shop perks");
  let parkedAt = standStill ? { x: game.player.x, y: game.player.y, time: game.time } : null;
  const damage = game.damage.bind(game);
  const stages = {};
  const variantCounts = A.EnemyVariantDefs && Object.fromEntries(Object.keys(A.EnemyVariantDefs).map(id => [id, { met: 0, killed: 0 }]));
  const met = new Set();
  const registerEncounter = enemy => {
    if (!met.has(enemy.id)) {
      met.add(enemy.id);
      variantCounts[enemy.variant.id].met++;
    }
  };
  if (variantCounts) {
    const onDeath = A.Enemies.onDeath;
    A.Enemies.onDeath = (g, enemy) => {
      if (enemy.variant && !g.endless) {
        registerEncounter(enemy);
        variantCounts[enemy.variant.id].killed++;
      }
      onDeath(g, enemy);
    };
  }
  game.damage = (enemy, power, id, knockback) => {
    const amount = damage(enemy, power, id, knockback);
    if (amount && !game.endless) {
      if (enemy.variant) registerEncounter(enemy);
      const stage = game.player.weapons[id]?.evolved ? id + "+" : id;
      stages[stage] = (stages[stage] || 0) + amount;
    }
    return amount;
  };
  const advanceBattle = step => {
    if (!parkedAt && parkAfter !== null && !game.endless && game.time + 1e-7 >= parkAfter) {
      parkedAt = { x: game.player.x, y: game.player.y, time: game.time };
      game.joystick.dx = game.joystick.dy = 0;
    }
    if (!parkedAt && (step % steerEvery === 0 || !game.joystick.dx && !game.joystick.dy && step % (steerEvery / 2) === 0)) {
      steer(game, seed);
    }
    game.update(tick);
    if (parkedAt && (game.player.x !== parkedAt.x || game.player.y !== parkedAt.y)) {
      throw new Error("Stationary replay moved");
    }
  };
  const chooseReward = () => {
    ms += 1000;
    if (!game.choose(select(game, A))) throw new Error("Replay could not resolve " + game.reward);
  };
  const prompts = { level: [0, 0], chest: [0, 0] };
  const promptsAt8 = { level: [0, 0], chest: [0, 0] };
  const levelsByHalf = [0, 0];
  const pacing = { initialNextXp: game.player.nextXp, firstWaveSeconds: null, firstLevelUpSeconds: null, at60: null, at120: null };
  const hasEnergy = mode === "energy";
  const pressureByTier = {};
  if (A.mobTier) {
    const enterTier = () => pressureByTier[game.director.mobTier.tier] ??= { hpLost: 0, deaths: 0 };
    enterTier();
    const hurt = game.hurt.bind(game);
    game.hurt = amount => {
      const before = game.player.hp;
      const tookHit = game.state === "playing" && game.player.invuln <= 0;
      hurt(amount);
      if (!tookHit || game.endless) return;
      const sample = enterTier();
      sample.hpLost += Math.min(before, amount);
      if (game.state === "gameover") sample.deaths++;
    };
  }
  let midpointSeconds = null;
  let firstKillEnergy = null;
  let minimumLateBossHp = 100;
  let minimumAfter8Hp = 100;
  let priorBoss = 0;
  const bossFights = [];
  for (let step = 0; step < limit * 60; step++) {
    advanceBattle(step);
    const tier = game.director?.mobTier?.tier;
    if (tier) pressureByTier[tier] ??= { hpLost: 0, deaths: 0 };
    if (variantCounts && tier >= 4) {
      for (const enemy of game.enemyPool.items) if (enemy.variantMet) registerEncounter(enemy);
    }
    game.animate(tick);
    ms += tick * 1000;
    if (pacing.firstWaveSeconds === null && game.enemyPool.items.length) pacing.firstWaveSeconds = game.time;
    if (hasEnergy && firstKillEnergy === null && game.kills > 0) firstKillEnergy = game.energyPct;
    const pastMidpoint = hasEnergy ? game.energyPct >= 50 : game.time + 1e-8 >= 450;
    if (pastMidpoint && midpointSeconds === null) midpointSeconds = game.time;
    if (game.boss && game.boss.id !== priorBoss) {
      priorBoss = game.boss.id;
      bossFights.push({ start: game.time, type: game.boss.type, energyPct: hasEnergy ? game.energyPct : null });
    }
    const hpPercent = 100 * game.player.hp / game.player.maxHp;
    if (game.time >= 480) minimumAfter8Hp = Math.min(minimumAfter8Hp, hpPercent);
    if (game.boss?.type === expected.at(-1)) minimumLateBossHp = Math.min(minimumLateBossHp, hpPercent);
    while (game.state === "levelup") {
      if (game.reward === "level") {
        if (pacing.firstLevelUpSeconds === null) pacing.firstLevelUpSeconds = game.time;
        levelsByHalf[Number(pastMidpoint)]++;
      }
      prompts[game.reward][Number(game.time >= 600)]++;
      promptsAt8[game.reward][Number(game.time >= 480)]++;
      chooseReward();
    }
    if (step + 1 === 60 * 60) pacing.at60 = { level: game.player.level, kills: game.kills };
    if (step + 1 === 120 * 60) pacing.at120 = { level: game.player.level, kills: game.kills };
    if (game.state !== "playing") break;
  }
  if (hasEnergy) {
    const thresholds = [30, 60, 90];
    if (firstKillEnergy !== null && firstKillEnergy <= 0) throw new Error("First kill did not gain energy");
    for (const [i, fight] of bossFights.entries()) {
      if (fight.type !== expected[i] || fight.energyPct < thresholds[i]) {
        throw new Error("Unexpected boss milestone " + JSON.stringify(fight));
      }
    }
    if (game.state === "victory" && (game.energyPct !== 100 || bossFights.length !== expected.length || game.boss)) {
      throw new Error("Victory must follow the final boss and show 100% energy");
    }
  } else {
    for (const [i, fight] of bossFights.entries()) {
      if (fight.type !== expected[i] || Math.abs(fight.start - (i + 1) * 300) > tick + 1e-7) {
        throw new Error("Unexpected classic boss milestone " + JSON.stringify(fight));
      }
    }
    if (game.state === "victory" && (game.time < 900 - 1e-7 || bossFights.length !== expected.length || game.boss)) {
      throw new Error("Classic victory must follow the boss that spawns at 15:00");
    }
  }
  if (game.mode && (pacing.firstWaveSeconds === null || pacing.firstWaveSeconds > .51)) {
    throw new Error("The opening wave must arrive around 0.5 seconds");
  }
  const total = Object.values(game.weaponDamage).reduce((sum, amount) => sum + amount, 0);
  const shares = values => Object.fromEntries(Object.entries(values).map(([id, amount]) => [id, amount / total]));
  const damageShares = shares(game.weaponDamage);
  const [topWeapon] = Object.entries(damageShares).sort((a, b) => b[1] - a[1]);
  const name = A.Characters[character].name ?? A.I18n.original(A.Characters[character].nameKey);
  const run = {
    seed, character, name, state: game.state, seconds: game.time,
    kills: game.kills, level: game.player.level, energyPct: hasEnergy ? game.energyPct : null, firstKillEnergy,
    ...(parkAfter !== null && { parkedAtSeconds: parkedAt?.time ?? null }),
    ...(afkSmart && { evolutions: Object.keys(game.player.weapons).filter(id => game.player.weapons[id].evolved) }),
    pacing, levelsByHalf, midpointSeconds, prompts, promptsAt8, bossFights, bossKills: game.bossKills,
    finalHpPercent: 100 * game.player.hp / game.player.maxHp, minimumAfter8Hp, minimumLateBossHp,
    ...(A.mobTier && { pressureByTier }),
    ...(variantCounts && { variants: variantCounts }),
    topDps: topWeapon ? { weapon: topWeapon[0], percent: 100 * topWeapon[1] } : null,
    damage: damageShares, stages: shares(stages)
  };
  if (!mainOnly && run.state === "victory" && game.mode?.endlessMilestones) {
    const milestones = [];
    game.continueEndless();
    for (let step = 0; step < endlessDuration * 60 && game.state === "playing"; step++) {
      advanceBattle(step);
      const count = game.endlessMilestones.count;
      if (count > milestones.length) {
        assert.equal(count, milestones.length + 1, "Replay advances one milestone at a time");
        milestones.push({ count, time: game.time, energyPct: hasEnergy ? game.energyPct : null,
          energyLoop: hasEnergy ? game.energyLoop : null });
      }
      game.animate(tick);
      ms += tick * 1000;
      while (game.state === "levelup") chooseReward();
    }
    run.endless = {
      state: game.state === "playing" ? "survived" : game.state, seconds: game.time - run.seconds,
      reached: game.endlessMilestones.count, points: game.endlessMilestonePoints, milestones,
      damagePercent: game.endlessMilestones.damagePercent, bossKills: game.bossKills - run.bossKills
    };
    assert.ok(["survived", "gameover"].includes(run.endless.state), "Unexpected endless outcome");
  }
  return run;
}

function bossSnapshot(map, mode, dimensions, scripts) {
  const { game, A } = instance(seeds[0], dimensions, new Map(), scripts);
  const classic = mode === "classic";
  const server = map === "server";
  game.start(0, mode, map);
  const p = game.player;
  const snapshots = [];
  for (let index = 0; index < 6; index++) {
    const time = classic ? (index + 1) * 300 : 240 + index * 210;
    const pct = classic ? null : (index % 3 + 1) * 30;
    game.setTime(time);
    if (!classic) game.setEnergy(pct);
    // Isolate the boss's behavior while using the real director for its spawn.
    game.director.opening = false;
    game.director.nextElite = game.director.nextSwarm = game.director.nextPressure = Infinity;
    game.director.nextScanner = Infinity;
    A.Enemies.schedule(game, 0);
    const e = game.boss;
    assert.equal(e?.type, (game.map?.bosses ?? A.BossTypes)[index % 3]);
    assert.equal(e.milestone, index);
    assert.ok(!e.mob, "Bosses must not carry a mob tier");
    assert.ok(!e.variant && !e.fragment, "Bosses must never become variants or fragments");
    const { hp, maxHp, r, x, y, elite, cooldown, phase, attack, phaseAttack, windup, rush } = e;
    const spawn = { hp, maxHp, r, x, y, elite, cooldown, phase, attack, phaseAttack, windup, rush };
    game.grid.rebuild([e]);
    let contact;
    const hurt = game.hurt;
    game.hurt = amount => { contact = amount; };
    const position = { x: p.x, y: p.y };
    p.x = x;
    p.y = y;
    p.invuln = 0;
    A.Enemies.hazards(game, tick);
    Object.assign(p, position);
    game.hurt = hurt;
    assert.ok(contact > 0);
    const phases = [];
    let speed;
    for (let step = 0; step < 32 * 60 && phases[2]?.readyFloor === undefined; step++) {
      game.time += tick;
      const previousAttack = e.attack;
      A.Enemies.move(game, tick);
      if (step === 0) speed = Math.hypot(e.vx, e.vy) / .23;
      const entry = phases[e.phase - 1] ??= { blockedFloor: A.Enemies.healthFloor(game, e), attacks: [] };
      if (e.attack !== previousAttack) {
        const bullets = Array.from(game.enemyBullets.items, ({ vx, vy, r, damage, life }) => ({ vx, vy, r, damage, life }));
        const warnings = Array.from(game.warnings.items, ({ type, angle, size, delay, damage }) => ({ type, angle, size, delay, damage }));
        const summons = Array.from(game.enemyPool.items.filter(enemy => enemy !== e), enemy => {
          assert.ok(!enemy.variant && !enemy.fragment, "Boss summons keep their base behavior");
          return enemy.type;
        });
        entry.attacks.push({ cooldown: e.cooldown, rush: e.rush, bullets, warnings, summons });
        if (server) entry.attacks.at(-1).resolved = [];
        else {
          game.enemyBullets.clear();
          game.warnings.clear();
          for (const summon of game.enemyPool.items.slice().reverse()) if (summon !== e) game.enemyPool.remove(summon);
        }
      }
      if (server) {
        const due = game.warnings.items.filter(w => !w.fired && w.life > 0 && w.life <= tick);
        const origin = { x: e.x, y: e.y };
        p.invuln = 2;
        A.Enemies.hazards(game, tick);
        const summoned = game.enemyPool.items.filter(enemy => enemy !== e);
        for (const w of due) {
          assert.ok(w.fired, `${w.type} fired after its telegraph`);
          const result = { type: w.type };
          if (w.type === "link-node") {
            assert.ok(Math.hypot(e.x - origin.x, e.y - origin.y) > 50, "Router jumps to its marked node");
            result.summons = Array.from(summoned, enemy => enemy.type).sort();
          }
          entry.attacks.at(-1).resolved.push(result);
        }
        for (const summon of summoned) game.enemyPool.remove(summon);
      }
      if (entry.attacks.length >= 2 && game.time >= e.phaseReady && (!server || !game.warnings.items.length)) {
        entry.readyFloor = A.Enemies.healthFloor(game, e);
        if (e.phase < 3) e.hp = entry.readyFloor;
      }
    }
    assert.equal(phases[2]?.readyFloor, 0, "Sample both attacks and the health gate in all three phases");
    const before = game.energy;
    game.damage(e, e.maxHp * 3, "code");
    assert.equal(game.boss, null, `Sample defeats ${e.type} through Game.damage`);
    snapshots.push({ type: e.type, time, pct, spawn, contact, speed, phases, energyReward: game.energy - before });
    if (index === 2) game.continueEndless();
  }
  return snapshots;
}

function rulesProbe(map, mode, dimensions) {
  const { game, A } = instance(seeds[0], dimensions);
  game.start(0, mode, map);
  const bosses = game.map?.bosses ?? A.BossTypes;
  game.player.weapons = {};
  game.player.invuln = 100;
  const classic = mode === "classic";
  const milestones = classic ? [300, 600, 900] : [30, 60, 90];
  const setProgress = value => classic ? game.setTime(value) : game.setEnergy(value);
  const schedule = () => {
    game.director.nextPressure = Infinity;
    game.director.nextScanner = Infinity;
    A.Enemies.schedule(game, 0);
  };
  const fights = [];
  for (const [index, milestone] of milestones.entries()) {
    const earlier = game.boss;
    setProgress(milestone - 0.01);
    schedule();
    assert.equal(game.boss, earlier, `${mode} does not spawn before ${milestone}`);
    setProgress(milestone);
    schedule();
    const type = bosses[index];
    assert.equal(game.boss?.type, type, `${mode} spawns ${type} at ${milestone}`);
    fights.push({ milestone, type, hp: game.boss.maxHp });
  }
  assert.equal(game.state, "playing", "Reaching the final milestone alone does not clear the run");
  if (!classic) {
    game.setEnergy(99.99);
    game.mode.onKill(game, "bug", false, false);
    assert.equal(game.energyPct, 99.99, "Normal enemies cannot complete the energy run");
  }
  const history = new Set();
  for (let step = 0; step < 15 * 60 && game.boss; step++) {
    const boss = game.boss;
    const attacks = boss.attack;
    game.update(tick);
    if (boss.attack > attacks) history.add(boss.phase);
    game.damage(boss, boss.maxHp * 3, "code");
  }
  assert.deepEqual([...history], [1, 2, 3]);
  assert.equal(game.state, "victory", "Defeating the final boss clears the run");
  if (game.map) {
    assert.equal(game.save.records[map][mode].wins, 1);
    assert.equal(game.save.records[map][mode].score, game.earned);
  }
  const clearProgress = classic ? game.time : game.energyPct;
  if (classic) assert.ok(clearProgress >= 900);
  else assert.equal(clearProgress, 100);
  game.continueEndless();
  assert.equal(game.state, "playing");
  const next = classic ? 1200 : 30;
  if (!classic) assert.equal(game.energyLoop, 1);
  setProgress(next - 0.01);
  schedule();
  assert.equal(game.boss, null);
  setProgress(next);
  schedule();
  assert.equal(game.boss?.type, bosses[0]);
  assert.ok(game.boss.maxHp > fights[0].hp, "The repeating boss is stronger");
  return { fights, finalPhases: [...history], clearProgress, endless: { milestone: next, type: game.boss.type, hp: game.boss.maxHp } };
}

function speedProbe(map, mode, dimensions) {
  const samples = [];
  for (const speed of [1, 1.5, 2]) {
    const { game } = instance(seeds[0], dimensions);
    game.start(0, mode, map);
    game.player.weapons = {};
    game.player.invuln = 2;
    game.setSpeed(speed);
    let draws = 0;
    game.draw = () => { draws++; };
    game.frame(0);
    const startDraws = draws;
    for (let frame = 1; frame <= 60; frame++) game.frame(frame * tick * 1000);
    assert.equal(game.logicSteps, 60 * speed);
    assert.equal(draws - startDraws, 60);
    assert.ok(Math.abs(game.time - speed) < 1e-7);
    const steps = game.logicSteps;
    game.frame(1500);
    assert.equal(game.logicSteps - steps, game.maxSubsteps, "A stalled frame obeys the substep cap");
    game.frame(1500 + tick * 1000);
    assert.ok(game.frameSteps <= Math.ceil(speed), "A stalled frame leaves no whole-step backlog");
    samples.push({ speed, steps, draws: 60, substepCap: game.maxSubsteps });
  }
  for (const speed of [1.5, 2]) {
    const { game, A } = instance(seeds[0], dimensions);
    game.start(0, mode, map);
    game.setSpeed(speed);
    game.draw = () => {};
    const p = game.player;
    p.weapons = {};
    game.director.credit = 1;
    A.Enemies.schedule(game, 0);
    const enemy = game.enemyPool.items[0];
    enemy.x = p.x + 160;
    enemy.y = p.y;
    game.arsenal.shots.use({ type: "bolt", id: "code", x: p.x + 100, y: p.y, r: 3, life: 1, age: 0,
      vx: 7200, vy: 0, power: enemy.maxHp * 5, pierce: 0, knock: 0, hitIds: new Set(), evolved: false });
    game.enemyBullets.use({ x: p.x - 50, y: p.y, vx: 3000, vy: 0, r: 4, life: 1, damage: 7, owner: 0 });
    game.frame(0);
    game.frame(tick * 1000);
    assert.equal(game.kills, 1, `${speed}x weapon shot crosses and hits an enemy`);
    assert.ok(p.hp < p.maxHp, `${speed}x fixed substep lands the enemy bullet`);
  }
  return { samples, sweptProjectileSpeeds: [1.5, 2] };
}

function saveProbe(map, mode, dimensions) {
  const { A } = instance(seeds[0], dimensions);
  const key = A.Save.key;
  const version = A.Save.fresh().version;
  const freshFields = {
    ...(version >= 5 && { endlessMilestone: 0 }),
    ...(version >= 6 && { score: 0, wins: 0 })
  };
  const plain = value => JSON.parse(JSON.stringify(value));
  const officeRecords = save => version >= 6 ? save.records.office : save.records;
  const oldTimeRecord = { time: 911, kills: 3021 };
  const oldEnergyRecord = { time: 673, kills: 2321, energy: 100, clearTime: 651 };
  const fixtures = [
    { data: { version: 1, bestTime: 911, bestKills: 3021, currency: 347 }, target: "classic", record: oldTimeRecord },
    { data: { version: 2, record: oldTimeRecord, points: 347 }, target: "classic", record: oldTimeRecord },
    { data: { version: 3, record: oldEnergyRecord, points: 347 }, target: "energy", record: oldEnergyRecord }
  ];
  for (const { data, target, record } of fixtures) {
    const storage = new Map([[key, JSON.stringify({ ...data, perks: { attack: 2 },
      unlocked: [0, 1, 2, 4], seen: { weapons: ["code"] },
      settings: { muted: true, sfx: 0.33, speed: 1.5 }, tutorialSeen: true })]]);
    const { game } = instance(seeds[0], dimensions, storage);
    const otherMode = target === "classic" ? "energy" : "classic";
    assert.deepEqual(plain(officeRecords(game.save)[target]), { ...record, ...freshFields });
    assert.equal(officeRecords(game.save)[otherMode].kills, 0);
    game.setMode(mode === "classic" ? "energy" : "classic");
    assert.equal(game.setMode(mode), mode);
    if (version >= 6) assert.equal(game.setMap(map), map);
    const { game: loaded } = instance(seeds[0], dimensions, storage);
    assert.equal(loaded.mode.id, mode);
    assert.equal(loaded.save.version, version);
    assert.equal(loaded.save.points, 347);
    assert.equal(loaded.save.perks.attack, 2);
    assert.ok(loaded.save.unlocked.includes(4));
    assert.ok(loaded.save.seen.weapons.includes("code"));
    assert.equal(loaded.settings.muted, true);
    assert.equal(loaded.settings.sfx, 0.33);
    assert.equal(loaded.settings.speed, 1.5);
    assert.equal(loaded.save.tutorialSeen, true);
    if (version >= 6) assert.equal(loaded.map.id, map);
    assert.deepEqual(plain(officeRecords(loaded.save)[target]), { ...record, ...freshFields });
  }
  const migratedVersions = fixtures.map(({ data }) => data.version);
  for (const previous of [4, 5, 6].filter(previous => version > previous)) {
    const fixture = require(`./fixtures/save-v${previous}.json`);
    const storage = new Map([[key, JSON.stringify(fixture)]]);
    const { game } = instance(seeds[0], dimensions, storage);
    const expected = { ...fixture, version, settings: { ...fixture.settings } };
    if (previous < 6) {
      const oldRecords = {
        classic: { ...freshFields, ...fixture.records.classic },
        energy: { ...freshFields, ...fixture.records.energy }
      };
      expected.records = version >= 6 ? { office: oldRecords, server: plain(A.Save.fresh().records.server) } : oldRecords;
      if (version >= 6) expected.settings.map = "office";
    } else {
      expected.seen = { ...fixture.seen, evolutions: ["pulse", "laser"] };
    }
    if (version >= 7) expected.settings.language = null;
    assert.deepEqual(plain(game.save), expected);
    game.grantMeta(1);
    assert.deepEqual(JSON.parse(storage.get(key)), { ...expected, points: fixture.points + 1 });
    migratedVersions.push(previous);
  }
  return { migratedVersions, selectedModeAfterReload: mode, ...(version >= 6 && { selectedMapAfterReload: map }) };
}

function distribution(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = list.length;
  if (!n) return { n };
  const percentile = p => {
    const i = (n - 1) * p;
    const lower = list[Math.floor(i)];
    return lower + (list[Math.ceil(i)] - lower) * (i % 1);
  };
  const round = value => Number(value.toFixed(3));
  return {
    n, min: round(list[0]), p25: round(percentile(.25)), median: round(percentile(.5)), p75: round(percentile(.75)),
    max: round(list[n - 1]), mean: round(list.reduce((sum, value) => sum + value, 0) / n)
  };
}

function scenario(map, mode, name, dimensions, verifyRules) {
  const probes = verifyRules ? {
    rules: rulesProbe(map, mode, dimensions), speed: speedProbe(map, mode, dimensions), save: saveProbe(map, mode, dimensions)
  } : null;
  const runs = [];
  for (const seed of seeds) {
    for (let character = 0; character < 5; character++) {
      if (only.length && !only.includes(character)) continue;
      const run = replay(seed, character, map, mode, dimensions);
      runs.push(run);
      const { state, seconds, level, pacing } = run;
      const result = run.endless;
      const endless = result ? ` | endless: ${result.reached} milestones, +${result.damagePercent}% damage, ` +
        `+${result.points} points, ${result.state} after ${result.seconds.toFixed(1)}s` : "";
      console.log(`${map}/${mode}/${name} ${seed}/${character} ${state} ${seconds.toFixed(1)}s L${level} first level ${pacing.firstLevelUpSeconds?.toFixed(1) ?? "-"}s${endless}`);
    }
  }
  const victories = runs.filter(run => run.state === "victory");
  const deaths = runs.filter(run => run.state === "gameover");
  const tiers = [...new Set(runs.flatMap(run => Object.keys(run.pressureByTier || {}).map(Number)))].sort((a, b) => a - b);
  const summary = {
    victories: victories.length, clearRate: victories.length / runs.length, deaths: deaths.length,
    timeouts: openingOnly ? 0 : runs.filter(run => run.state === "playing").length,
    clearSeconds: distribution(victories.map(run => run.seconds)),
    deathSeconds: distribution(deaths.map(run => run.seconds)),
    clearsAt9To12Minutes: victories.filter(run => run.seconds >= 540 && run.seconds <= 720).length,
    firstWaveSeconds: distribution(runs.map(run => run.pacing.firstWaveSeconds)),
    firstLevelUpSeconds: distribution(runs.map(run => run.pacing.firstLevelUpSeconds)),
    levelAt60: distribution(runs.map(run => run.pacing.at60?.level)),
    levelAt120: distribution(runs.map(run => run.pacing.at120?.level)),
    killsAt60: distribution(runs.map(run => run.pacing.at60?.kills)),
    levelsPerMinuteBeforeMidpoint: distribution(victories.map(run => run.levelsByHalf[0] * 60 / run.midpointSeconds)),
    levelsPerMinuteAfterMidpoint: distribution(victories.map(run => run.levelsByHalf[1] * 60 / (run.seconds - run.midpointSeconds))),
    levelUpsAfter8Minutes: distribution(victories.map(run => run.promptsAt8.level[1])),
    topDpsPercent: distribution(victories.map(run => run.topDps?.percent))
  };
  if (tiers.length) summary.pressureByTier = tiers.map(tier => {
    const samples = runs.flatMap(run => run.pressureByTier[tier] ? [run.pressureByTier[tier]] : []);
    const deathCounts = samples.map(sample => sample.deaths);
    return { tier, runs: samples.length, deaths: deathCounts.reduce((sum, count) => sum + count, 0),
      medianDeaths: distribution(deathCounts).median, hpLost: distribution(samples.map(sample => sample.hpLost)) };
  });
  if (parkAfter !== null) {
    const parked = runs.filter(run => run.parkedAtSeconds !== null);
    const parkedDeaths = parked.filter(run => run.state === "gameover");
    summary.parked = {
      atSeconds: parkAfter, runs: parked.length, deaths: parkedDeaths.length,
      secondsFromParkToDeath: distribution(parkedDeaths.map(run => run.seconds - run.parkedAtSeconds))
    };
  }
  if (standStill) {
    summary.standStill = {
      aliveAt120: runs.filter(run => run.seconds >= 120).length,
      aliveAt240: runs.filter(run => run.seconds >= 240).length,
      ...(afkSmart && { evolvedWeapons: distribution(runs.map(run => run.evolutions.length)) })
    };
  }
  if (runs[0]?.variants) {
    summary.variants = Object.fromEntries(Object.keys(runs[0].variants).map(id => [id, {
      met: distribution(runs.map(run => run.variants[id].met)),
      killed: distribution(runs.map(run => run.variants[id].killed))
    }]));
  }
  const endlessRuns = victories.flatMap(run => run.endless ? [run.endless] : []);
  if (endlessRuns.length) {
    summary.endless = {
      targetSeconds: endlessDuration, continued: endlessRuns.length,
      survived: endlessRuns.filter(run => run.state === "survived").length,
      deaths: endlessRuns.filter(run => run.state === "gameover").length,
      deathSeconds: distribution(endlessRuns.filter(run => run.state === "gameover").map(run => run.seconds)),
      reached: distribution(endlessRuns.map(run => run.reached)),
      points: distribution(endlessRuns.map(run => run.points)),
      damagePercent: distribution(endlessRuns.map(run => run.damagePercent)),
      counts: endlessRuns.reduce((counts, run) => ({ ...counts, [run.reached]: (counts[run.reached] || 0) + 1 }), {})
    };
  }
  console.log(`${map}/${mode}/${name} ${JSON.stringify(summary)}`);
  return { map, mode, viewport: name, dimensions, midpoint: mode === "energy" ? "50% energy" : "7:30", summary, ...(probes && { probes }), runs };
}

function balanceMisses(scenarios) {
  if (revision || only.length || parkAfter !== null) return [];
  const misses = [];
  for (const { map, mode, viewport, summary, runs } of scenarios) {
    const name = `${map}/${mode}/${viewport}`;
    if (!(summary.firstLevelUpSeconds.median <= 9)) {
      misses.push(`${name} median first level-up ${summary.firstLevelUpSeconds.median ?? "missing"}s exceeds 9s`);
    }
    if (standStill) {
      const label = afkSmart ? "AFK-smart" : "AFK";
      const { min, median, max } = summary.deathSeconds;
      if (summary.deaths !== runs.length) misses.push(`${name} ${label} deaths ${summary.deaths}/${runs.length}, expected all runs`);
      if (min < 60) misses.push(`${name} ${label} earliest death ${min}s is below 60s`);
      if (afk && (median < 145 || median > 185)) {
        misses.push(`${name} ${label} median death ${median}s is outside tolerance for 150–180s`);
      }
      if (max > 240) misses.push(`${name} ${label} latest death ${max}s exceeds 240s`);
      continue;
    }
    // A full 15-run sample is quantized in 6.7-point steps.
    const [minimum, maximum] = casual ? [5, 9] : [9, 13];
    if (!openingOnly && (summary.victories < minimum || summary.victories > maximum)) {
      misses.push(`${name} clears ${summary.victories}/${runs.length}, expected ${minimum}–${maximum}`);
    }
  }
  return misses;
}

const { A, game } = instance(seeds[0], viewports.portrait);
const smartSaveKey = A.Save?.key;
let smartSave;
let smartCost;
if (afkSmart) {
  if (!A.Shop || !A.Maps || !smartSaveKey) throw new Error("--afk-smart requires a game with shop perks and map saves");
  // Fund only regular shop purchases and character unlocks used by this profile.
  smartCost = Object.entries(smartPerks).reduce((total, [id, level]) => {
    const perk = A.Shop.find(item => item.id === id);
    assert.ok(perk && level <= perk.max, `Invalid smart replay shop level for ${id}`);
    return total + perk.cost * level * (level + 1) / 2;
  }, A.Characters.reduce((total, character) => total + character.cost, 0));
  game.grantMeta(smartCost);
  for (const [id, level] of Object.entries(smartPerks)) {
    for (let purchase = 0; purchase < level; purchase++) assert.ok(game.purchase(id), `Could not purchase ${id}`);
  }
  for (const [index, character] of A.Characters.entries()) if (character.cost) assert.ok(game.unlock(index));
  game.dismissTutorial();
  assert.equal(game.save.points, 0);
  smartSave = game.save;
}
const availableModes = A.Modes ? ["classic", "energy"] : [Number.isFinite(game.energyPct) ? "energy" : "classic"];
const modes = requestedMode === "both" ? ["classic", "energy"] : [requestedMode || game.mode?.id || availableModes[0]];
for (const mode of modes) if (!availableModes.includes(mode)) throw new Error("Selected revision does not support " + mode);
const maps = requestedMap === "both" ? ["office", "server"] : [requestedMap];
if (maps.includes("server") && !A.Maps?.server) throw new Error("Selected revision does not support the server map");
const names = viewport === "all" ? Object.keys(viewports) : [viewport];
let bossRegression;
if (!revision && A.mobTier && maps.includes("office")) {
  const baseline = readSources(bossBaselineRevision);
  const snapshots = Object.fromEntries(modes.map(mode => {
    const actual = bossSnapshot("office", mode, viewports.portrait, sources);
    assert.deepEqual(actual, bossSnapshot("office", mode, viewports.portrait, baseline), `${mode} office bosses diverged from ${bossBaselineRevision}`);
    return [mode, actual.map(({ phases, ...entry }) => ({ ...entry,
      phases: phases.map(({ blockedFloor, readyFloor, attacks }) => ({ blockedFloor, readyFloor,
        attacks: attacks.map(({ cooldown, rush, bullets, warnings, summons }) => ({ cooldown, rush,
          projectiles: bullets.length, warnings: warnings.length, summons })) })) }))];
  }));
  bossRegression = { baseline: bossBaselineRevision, snapshots };
  console.log(`Office boss snapshots match ${bossBaselineRevision}: ${modes.map(mode => mode + " 6/6").join(", ")}`);
}
let serverBossRegression;
if (maps.includes("server") && !revision) {
  const snapshots = Object.fromEntries(modes.map(mode => [mode, bossSnapshot("server", mode, viewports.portrait, sources)]));
  if (recordServerBaseline) fs.writeFileSync(serverBaselineFile, JSON.stringify(snapshots, null, 2) + "\n");
  const expected = JSON.parse(fs.readFileSync(serverBaselineFile, "utf8"));
  for (const mode of modes) assert.deepEqual(snapshots[mode], expected[mode], `${mode} server bosses diverged from the recorded baseline`);
  serverBossRegression = { baseline: "tools/fixtures/boss-server.json", matched: Object.fromEntries(modes.map(mode => [mode, snapshots[mode].length])) };
  console.log(`Server boss snapshots ${recordServerBaseline ? "recorded" : "matched"}: ${modes.map(mode => mode + " 6/6").join(", ")}`);
}
const scenarios = maps.flatMap(map => modes.flatMap(mode => names.map(name => scenario(map, mode, name, viewports[name], Boolean(A.Modes)))));
const misses = balanceMisses(scenarios);
let steering = casual ? "600ms checks, 110-unit bullet scan" : "200ms checks, 160-unit bullet scan";
if (parkAfter !== null) steering += ` for ${parkAfter}s, then stationary with normal reward selection`;
if (standStill) steering = "stationary with the standard bot's reward selection";
let afkSummary;
if (standStill) {
  const runs = scenarios.flatMap(scenario => scenario.runs);
  const deaths = runs.filter(run => run.state === "gameover");
  afkSummary = { runs: runs.length, deaths: deaths.length, deathSeconds: distribution(deaths.map(run => run.seconds)) };
}
const report = {
  steering,
  initialSave: smartSave ? { version: smartSave.version, perks: smartPerks, unlocked: smartSave.unlocked, spentPoints: smartCost } : "empty",
  damageEnabled: true, maxSeconds: limit, revision: revision || null,
  ...(language && { language }),
  tickSeconds: tick, seeds, openingOnly, mainOnly, afk, afkSmart, parkAfter, balanceMisses: misses,
  ...(afkSummary && { afkSummary }),
  ...(bossRegression && { bossRegression }),
  ...(serverBossRegression && { serverBossRegression }),
  ...(scenarios.length === 1 ? scenarios[0] : { scenarios })
};
if (compare) {
  const baseline = JSON.parse(fs.readFileSync(path.join(root, "_codex", "test", path.basename(compare)), "utf8"));
  const oldScenarios = baseline.scenarios ?? [baseline];
  const comparable = ({ probes, ...results }) => ({ ...results, rules: probes?.rules, speed: probes?.speed });
  assert.deepEqual(scenarios.map(comparable), oldScenarios.map(comparable), "The seeded replay differs from " + compare);
  report.comparison = { baseline: path.basename(compare), matchingRuns: scenarios.reduce((sum, item) => sum + item.runs.length, 0) };
  console.log(`Seeded replay matches ${compare}: ${report.comparison.matchingRuns} runs`);
}
if (output) fs.writeFileSync(path.join(root, "_codex", "test", path.basename(output)), JSON.stringify(report, null, 2) + "\n");
if (afkSummary) console.log(`${afkSmart ? "AFK-smart" : "AFK"}: ${afkSummary.deaths}/${afkSummary.runs} deaths, median ${afkSummary.deathSeconds.median ?? "-"}s`);
for (const miss of misses) console.error(miss);
if (misses.length && !reportOnly) process.exitCode = 1;

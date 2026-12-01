"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const viewports = { desktop: [1280, 800], portrait: [390, 844], landscape: [844, 390] };
const seeds = [51321, 78493, 126917];
const tick = 1 / 60;
const args = process.argv.slice(2);
const [output, ...characters] = args.filter(arg => !arg.startsWith("--"));
const option = name => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const revision = option("revision");
const requestedMode = option("mode");
const viewport = option("viewport") || "portrait";
const casual = args.includes("--casual");
const steerEvery = casual ? 36 : 12;
const bulletRange = casual ? 110 : 160;
const limit = 960;
const only = characters.map(Number);
if (requestedMode && !["energy", "classic", "both"].includes(requestedMode)) throw new Error("Unsupported mode: " + requestedMode);
if (viewport !== "all" && !Object.hasOwn(viewports, viewport)) throw new Error("Unsupported viewport: " + viewport);
if (only.some(index => !Number.isInteger(index) || index < 0 || index > 4)) throw new Error("Choose characters 0–4");

function readSource(relative) {
  const file = path.join(root, relative);
  const source = revision ? execFileSync("git", ["show", `${revision}:${relative}`], { cwd: root, encoding: "utf8" }) : fs.readFileSync(file, "utf8");
  return { file, source };
}

const sources = [...readSource("index.html").source.matchAll(/<script src="(js\/[^\"]+)"/g)]
  .map(([, file]) => file)
  .filter(file => !["js/audio.js", "js/sprites.js", "js/ui.js", "js/main.js"].includes(file))
  .map(readSource);

function instance(seed, dimensions) {
  const [width, height] = dimensions;
  const sandbox = vm.createContext({
    innerWidth: width, innerHeight: height, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => "0px" }),
    addEventListener() {}, document: { addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    performance: { now: () => 0 }
  });
  sandbox.window = sandbox;
  vm.runInContext(`let seed = ${seed};
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);`, sandbox);
  for (const { file, source } of sources) vm.runInContext(source, sandbox, { filename: file });
  sandbox.AOS.UI = { init: () => ({ render() {}, update() {} }) };
  sandbox.AOS.Audio = { play() {}, update() {} };
  const game = new sandbox.AOS.Game({ getContext: () => ({}), addEventListener() {} });
  return sandbox.AOS ? { game, A: sandbox.AOS, clock: sandbox.performance } : null;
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

function steer(game, seed) {
  const p = game.player;
  let goal = null;
  let best = 480;
  for (const item of game.gems.items) {
    if (item.pulled || (item.type === "coffee" && p.hp > p.maxHp * .80)) continue;
    const distance = Math.hypot(item.x - p.x, item.y - p.y);
    const priority = item.type === "chest" || item.type === "coffee" ? .55 : item.type === "magnet" ? .68 : 1;
    if (distance * priority >= best) continue;
    best = distance * priority;
    goal = item;
  }
  if (!goal && game.boss && Math.hypot(game.boss.x - p.x, game.boss.y - p.y) > 235) goal = game.boss;
  const heading = goal ? Math.atan2(goal.y - p.y, goal.x - p.x) : game.time * .88 + seed;
  const nearby = game.enemyPool.items.filter(e => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 240 ** 2);
  const bullets = game.enemyBullets.items.filter(e => (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < bulletRange ** 2);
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
    if (score <= value) continue;
    value = score;
    direction = { dx, dy };
  }
  Object.assign(game.joystick, direction);
}

function replay(seed, character, mode, dimensions) {
  const { game, A, clock } = instance(seed, dimensions);
  let ms = 1;
  clock.now = () => ms;
  game.start(character, mode);
  if (game.mode && game.mode.id !== mode) throw new Error("Game started in the wrong mode: " + game.mode.id);
  const damage = game.damage.bind(game);
  const stages = {};
  game.damage = (enemy, power, id, knockback) => {
    const amount = damage(enemy, power, id, knockback);
    if (amount) {
      const stage = game.player.weapons[id]?.evolved ? id + "+" : id;
      stages[stage] = (stages[stage] || 0) + amount;
    }
    return amount;
  };
  const prompts = { level: [0, 0], chest: [0, 0] };
  const promptsAt8 = { level: [0, 0], chest: [0, 0] };
  const levelsByHalf = [0, 0];
  const pacing = { firstWaveSeconds: null, firstLevelUpSeconds: null, at60: null, at120: null };
  const hasEnergy = mode === "energy";
  let midpointSeconds = null;
  let firstKillEnergy = null;
  let minimumLateBossHp = 100;
  let minimumAfter8Hp = 100;
  let priorBoss = 0;
  const bossFights = [];
  for (let step = 0; step < limit * 60; step++) {
    if (step % steerEvery === 0 || !game.joystick.dx && !game.joystick.dy && step % (steerEvery / 2) === 0) steer(game, seed);
    game.update(tick);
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
    if (game.boss?.type === "prod") minimumLateBossHp = Math.min(minimumLateBossHp, hpPercent);
    while (game.state === "levelup") {
      if (game.reward === "level") {
        if (pacing.firstLevelUpSeconds === null) pacing.firstLevelUpSeconds = game.time;
        levelsByHalf[Number(pastMidpoint)]++;
      }
      prompts[game.reward][Number(game.time >= 600)]++;
      promptsAt8[game.reward][Number(game.time >= 480)]++;
      ms += 1000;
      if (!game.choose(select(game, A))) throw new Error("Replay could not resolve " + game.reward);
    }
    if (step + 1 === 60 * 60) pacing.at60 = { level: game.player.level, kills: game.kills };
    if (step + 1 === 120 * 60) pacing.at120 = { level: game.player.level, kills: game.kills };
    if (game.state !== "playing") break;
  }
  if (hasEnergy) {
    const thresholds = [30, 60, 90];
    const expected = ["blue", "zombie", "prod"];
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
    const expected = ["blue", "zombie", "prod"];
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
  return {
    seed, character, name: A.Characters[character].name, state: game.state, seconds: game.time,
    kills: game.kills, level: game.player.level, energyPct: hasEnergy ? game.energyPct : null, firstKillEnergy,
    pacing, levelsByHalf, midpointSeconds, prompts, promptsAt8, bossFights, bossKills: game.bossKills,
    finalHpPercent: 100 * game.player.hp / game.player.maxHp, minimumAfter8Hp, minimumLateBossHp,
    topDps: topWeapon ? { weapon: topWeapon[0], percent: 100 * topWeapon[1] } : null,
    damage: damageShares, stages: shares(stages)
  };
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

function scenario(mode, name, dimensions) {
  const runs = [];
  for (const seed of seeds) {
    for (let character = 0; character < 5; character++) {
      if (only.length && !only.includes(character)) continue;
      const run = replay(seed, character, mode, dimensions);
      runs.push(run);
      const { state, seconds, level, pacing } = run;
      console.log(`${mode}/${name} ${seed}/${character} ${state} ${seconds.toFixed(1)}s L${level} first level ${pacing.firstLevelUpSeconds?.toFixed(1) ?? "-"}s`);
    }
  }
  const victories = runs.filter(run => run.state === "victory");
  const summary = {
    victories: victories.length, deaths: runs.filter(run => run.state === "gameover").length,
    timeouts: runs.filter(run => run.state === "playing").length,
    clearSeconds: distribution(victories.map(run => run.seconds)),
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
  console.log(`${mode}/${name} ${JSON.stringify(summary)}`);
  return { mode, viewport: name, dimensions, midpoint: mode === "energy" ? "50% energy" : "7:30", summary, runs };
}

const { A, game } = instance(seeds[0], viewports.portrait);
const availableModes = A.Modes ? ["classic", "energy"] : [Number.isFinite(game.energyPct) ? "energy" : "classic"];
const modes = requestedMode === "both" ? ["classic", "energy"] : [requestedMode || game.mode?.id || availableModes[0]];
for (const mode of modes) if (!availableModes.includes(mode)) throw new Error("Selected revision does not support " + mode);
const names = viewport === "all" ? Object.keys(viewports) : [viewport];
const scenarios = modes.flatMap(mode => names.map(name => scenario(mode, name, viewports[name])));
const report = {
  steering: casual ? "600ms checks, 110-unit bullet scan" : "200ms checks, 160-unit bullet scan",
  initialSave: "empty", damageEnabled: true, maxSeconds: limit, revision: revision || null,
  ...(scenarios.length === 1 ? scenarios[0] : { scenarios })
};
if (output) fs.writeFileSync(path.join(root, "_codex", "test", path.basename(output)), JSON.stringify(report, null, 2) + "\n");

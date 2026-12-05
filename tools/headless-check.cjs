"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { setTimeout: wait } = require("node:timers/promises");
const checkAudio = require("./audio-check.cjs");

const root = path.resolve(__dirname, "..");
const scratch = path.resolve(process.env.AOS_TEST_SCRATCH || path.join(root, "_codex", "tmp"));
process.env.TEMP = process.env.TMP = scratch;
const defaultOutput = "_codex/test";
const requestedOutput = path.resolve(root, process.env.AOS_TEST_OUTPUT || defaultOutput);
const output = requestedOutput;
const gameUrl = pathToFileURL(path.join(root, "index.html")).href;
const chrome = process.argv[2];
const testCases = [
  ["desktop", 1280, 800, false],
  ["portrait", 390, 844, true],
  ["landscape", 844, 390, true]
];
const classicRecord = Object.freeze({ time: 0, kills: 0, endlessMilestone: 0, wins: 0, score: 0 });
const energyRecord = Object.freeze({ ...classicRecord, energy: 0, clearTime: 0 });
const emptyMapRecords = Object.freeze({ classic: classicRecord, energy: energyRecord });
const emptyEquipment = Object.freeze({ items: [], equipped: {}, starterClaimed: false, nextId: 1 });
const launchFlags = [
  "--headless", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  "--disable-background-networking", "--disable-component-update", "--disable-sync",
  "--disable-crash-reporter", "--disable-client-side-phishing-detection", "--disable-default-apps",
  "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--disable-gpu", "--mute-audio",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding"
];
if (process.argv.includes("--no-sandbox")) launchFlags.push("--no-sandbox");

async function writeArtifact(filename, data) {
  const destination = path.join(output, filename);
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.writeFile(destination, data);
      return;
    } catch (error) {
      if (attempt === 2 || !["EBUSY", "EPERM", "UNKNOWN"].includes(error.code)) throw error;
      await wait(100 * (attempt + 1));
    }
  }
}

// Runs inside the browser. Only the wave's RNG is seeded when choosing a test spawn.
function variantFixture(mode) {
  const g = window.testGame;
  const E = AOS.Enemies;
  const classic = mode === "classic";
  const dt = 1 / 60;
  const rolls = { armor: .02, dash: .045, split: .07, burst: .092 };
  function setup(tier, boss = false) {
    g.start(0, mode);
    g.setTime(classic ? (tier - 1) * 150 : 650);
    if (!classic) g.setEnergy([0, 15, 30, 45, 60, 75, 90][tier - 1]);
    const s = g.director;
    Object.assign(s, { opening: false, nextElite: Infinity, nextSwarm: Infinity, nextPressure: Infinity,
      nextScanner: Infinity, nextBoss: boss ? 2 : Infinity });
    E.schedule(g, 0);
    Object.assign(g.player, { weapons: {}, nextXp: Infinity, invuln: 30 });
    Object.assign(g.player.stats, { attack: 1, crit: 0 });
    return s.mobTier.tier;
  }
  function spawn(roll, x, y, typeRoll = .01) {
    const random = Math.random;
    let index = 0;
    Math.random = () => [typeRoll, roll][index++] ?? .5;
    try {
      g.director.credit = 1;
      E.schedule(g, 0);
    } finally {
      Math.random = random;
    }
    const e = g.enemyPool.items.at(-1);
    return Object.assign(e, { x, y });
  }
  function move(steps) {
    for (let i = 0; i < steps; i++) {
      g.time += dt;
      g.grid.rebuild(g.enemyPool.items);
      E.move(g, dt);
    }
  }
  return { g, E, classic, setup, spawn, move, rolls };
}

// Executed in the browser with the normal renderer and deterministic fixed-step combat.
function serverFixture(mode) {
  const g = window.testGame;
  const E = AOS.Enemies;
  const classic = mode === "classic";
  const dt = 1 / 60;
  const step = () => {
    g.director.credit = 0;
    g.update(dt);
  };
  const freeze = () => { g.step = () => {}; };
  freeze();
  Object.assign(g.player, { invuln: 6000, weapons: {}, xp: 0, nextXp: Infinity });
  g.player.stats.crit = 0;
  Object.assign(g.director, { opening: false, credit: 0, nextElite: Infinity, nextSwarm: Infinity,
    nextPressure: Infinity, nextScanner: Infinity });
  const jump = value => {
    if (classic) g.setTime(value);
    else g.setEnergy(value);
    g.director.nextElite = g.director.nextSwarm = g.director.nextPressure = g.director.nextScanner = Infinity;
    E.schedule(g, 0);
  };
  const slot = (index, endless = false) => {
    if (!endless) {
      g.enemyPool.clear();
      g.gems.clear();
      g.effects.clear();
      g.numbers.clear();
    }
    const threshold = classic ? (index + 1 + (endless ? 3 : 0)) * 300 : (index + 1) * 30;
    jump(threshold - .01);
    const before = g.boss?.type ?? null;
    jump(threshold);
    const { type, maxHp, milestone, mob, variant } = g.boss;
    const { damage, speed } = AOS.EnemyDefs[type];
    return { before, type, maxHp, milestone, mob, variant, threshold, damage, speed };
  };
  function advanceUntil(condition, maxSteps = 1020) {
    for (let i = 0; i < maxSteps; i++) {
      if (condition()) return true;
      step();
    }
    return false;
  }
  function watchPhase(phase, expected) {
    const boss = g.boss;
    const announced = {};
    const fired = {};
    const seen = new WeakSet();
    const executed = new WeakSet();
    let teleport = 0;
    let packets = 0;
    for (let i = 0; i < 960; i++) {
      const x = boss.x;
      const y = boss.y;
      step();
      if (boss.phase !== phase) continue;
      for (const w of g.warnings.items) {
        if (w.owner !== boss.id) continue;
        if (!w.fired && !seen.has(w)) {
          announced[w.type] = (announced[w.type] || 0) + 1;
          seen.add(w);
        }
        if (w.fired && seen.has(w) && !executed.has(w)) {
          fired[w.type] = (fired[w.type] || 0) + 1;
          executed.add(w);
          if (w.type === "link-node") teleport = Math.max(teleport, Math.hypot(boss.x - x, boss.y - y));
        }
      }
      packets = Math.max(packets, g.enemyPool.items.filter(e => e.type === "packet").length);
      if (Object.entries(expected).every(([type, count]) => fired[type] >= count)) {
        return { phase, announced, fired, teleport, packets, incomplete: false };
      }
    }
    return { phase, announced, fired, teleport, packets, incomplete: true };
  }
  function showcase() {
    const boss = g.boss;
    E.clearHazards(g, boss.id);
    const offset = Math.min(140, g.width / g.zoom * .25);
    Object.assign(boss, { x: g.player.x - offset, y: g.player.y + 76, vx: 0, vy: 0 });
    const prior = boss.attack;
    if (!advanceUntil(() => boss.attack !== prior)) return false;
    for (let i = 0; i < 19; i++) step();
    return true;
  }
  function probeCollision(type) {
    const warning = g.warnings.items.find(w => w.type === type && w.owner === g.boss.id);
    if (!warning) throw new Error("Missing warning for collision probe: " + type);
    const p = g.player;
    const x = p.x;
    const y = p.y;
    const hurt = g.hurt;
    const warningState = { life: warning.life, fired: warning.fired, contacted: warning.contacted };
    const otherWarnings = g.warnings.items.filter(w => w !== warning).map(w => [w, w.life]);
    const damage = [];
    for (const [w] of otherWarnings) w.life = Infinity;
    g.hurt = amount => damage.push(amount);
    try {
      const hit = (offset, life) => {
        damage.length = 0;
        p.x = warning.x + offset;
        p.y = warning.y;
        Object.assign(warning, { life, fired: false, contacted: false });
        E.hazards(g, 0);
        return damage.slice();
      };
      return type === "safe-zone" ? [hit(0, 0), hit(warning.size + 25, 0)] : [hit(150, 0), hit(150, -.5)];
    } finally {
      g.hurt = hurt;
      p.x = x;
      p.y = y;
      Object.assign(warning, warningState);
      for (const [w, life] of otherWarnings) w.life = life;
    }
  }
  function defeat() {
    const boss = g.boss;
    if (!advanceUntil(() => g.time >= boss.phaseReady)) throw new Error("Boss phase never became vulnerable");
    const before = g.energy;
    g.damage(boss, boss.maxHp * 8, "code");
    return { state: g.state, removed: !g.boss, gain: g.energy - before,
      remainingHazards: [...g.warnings.items, ...g.enemyBullets.items].filter(item => item.owner === boss.id).length };
  }
  function dense() {
    freeze();
    for (const e of [...g.enemyPool.items]) if (e !== g.boss) g.enemyPool.remove(e);
    g.warnings.clear();
    g.enemyBullets.clear();
    g.gems.clear();
    g.effects.clear();
    g.numbers.clear();
    const { spawn } = window.testVariantFixture(mode);
    g.director.nextElite = g.director.nextSwarm = Infinity;
    const p = g.player;
    for (let i = 0; i < 76; i++) {
      const angle = i * 2.39996;
      const distance = 150 + i * 2.4;
      const rolls = [.02, .12, .22, .29];
      const e = spawn(i < 12 ? rolls[i % 4] : .99, p.x + Math.cos(angle) * distance, p.y + Math.sin(angle) * distance, (i * .19) % 1);
      if (e.variant) e.cooldown = .12 + (i % 3) * .22;
    }
    p.invuln = 30;
    if (!Object.keys(p.weapons).length) {
      for (const id of ["pulse", "laser", "cloud", "coffee"]) {
        for (let level = 0; level < 4; level++) AOS.Upgrades.apply(g, { kind: "weapon", id });
      }
    }
    const boss = g.boss;
    Object.assign(boss, { phase: 3, phaseReady: 0, phaseAttack: 0, cooldown: .12, x: p.x - 125, y: p.y + 90 });
    delete g.step;
    return { enemies: g.enemyPool.items.length, tier: g.director.mobTier.tier,
      variants: g.enemyPool.items.filter(e => e.variant).length, boss: boss.type };
  }
  return { slot, watchPhase, showcase, probeCollision, defeat, dense };
}

async function checkServer({ send, evaluate, eventually, click, key, capture, state, speedSample, report }) {
  const { checks, width, height, mode, name } = report;
  const classic = mode === "classic";
  const otherMode = classic ? "energy" : "classic";
  const bossIds = ["heat", "router", "blackout"];
  const bossNames = ["機櫃過熱核心", "斷線路由巨獸", "機房總斷電災難"];
  const attackPlans = [
    [{ "heat-zone": 1 }, { "heat-zone": 1, "heat-ring": 1 }, { "heat-zone": 2, "heat-ring": 1 }],
    [{ "packet-beam": 1 }, { "packet-beam": 1, "link-node": 1 }, { "packet-beam": 1, "link-node": 1 }],
    [{ "power-surge": 1 }, { "safe-zone": 1 }, { "safe-zone": 1, "power-surge": 1 }]
  ];
  const mapChoice = 'input[name="game-map"]';
  const officeLabel = '[for="game-map-office"]';
  const serverLabel = '[for="game-map-server"]';
  const selectedMap = `document.querySelector(${JSON.stringify(mapChoice + ':checked')})`;
  await send("Page.navigate", { url: gameUrl });
  await state("title");
  assert.equal(await evaluate(`${selectedMap}?.value`), "office");
  report.selector = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(mapChoice)}), input => {
    const label = input.labels[0];
    const rect = label.getBoundingClientRect();
    return { id: input.value, width: rect.width, height: rect.height, label: label.textContent.trim(),
      inViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
      canvas: Boolean(label.querySelector('canvas[data-art="map"]')) };
  })`);
  assert.deepEqual(report.selector.map(item => item.id), ["office", "server", "midnight"]);
  assert.ok(report.selector.every(item => item.width >= 44 && item.height >= 44 && item.canvas), JSON.stringify(report.selector));
  await click(serverLabel);
  await eventually(`${selectedMap}?.value === "server" && __game.map === "server"`);
  await click(officeLabel);
  await eventually(`${selectedMap}?.value === "office"`);
  await evaluate(`${selectedMap}.focus()`);
  await key("ArrowRight", "ArrowRight");
  await eventually(`${selectedMap}?.value === "server" && document.activeElement === ${selectedMap}`);
  await evaluate(`__game.setMode(${JSON.stringify(mode)})`);
  await send("Page.navigate", { url: gameUrl + "?remember-map=1" });
  await eventually(`location.search === "?remember-map=1" && window.__game?.state === "title" &&
    __game.map === "server" && __game.mode === ${JSON.stringify(mode)} && ${selectedMap}?.value === "server"`);
  const previews = await evaluate(`(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return [...document.querySelectorAll('canvas[data-art="map"]')].map(canvas => {
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      let fingerprint = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] === 0) continue;
        const pixel = (pixels[i] << 16) + (pixels[i + 1] << 8) + pixels[i + 2];
        colors.add(pixel);
        fingerprint = (Math.imul(fingerprint, 31) + pixel) >>> 0;
      }
      return { id: canvas.dataset.id, colorCount: colors.size, fingerprint };
    });
  })()`);
  assert.deepEqual(previews.map(preview => preview.id), ["office", "server", "midnight"]);
  assert.ok(previews.every(preview => preview.colorCount > 10));
  assert.notEqual(previews[0].fingerprint, previews[1].fingerprint);
  report.previews = previews;
  await evaluate(`document.querySelector(${JSON.stringify(serverLabel)}).scrollIntoView({ block: "nearest" })`);
  await capture("title-selector");
  checks.push("map-preview-radios-click-keyboard-and-persistence");
  await click('[data-action="start"]');
  await state("playing");
  assert.equal(await evaluate("__game.map"), "server");
  const floor = await evaluate(`(() => {
    const g = testGame;
    g.step = () => {};
    const current = g.runMap;
    const time = g.time;
    const copy = document.createElement("canvas");
    copy.width = g.ctx.canvas.width;
    copy.height = g.ctx.canvas.height;
    const reader = copy.getContext("2d", { willReadFrequently: true });
    const frame = () => {
      g.draw();
      reader.drawImage(g.ctx.canvas, 0, 0);
      return reader.getImageData(0, 0, copy.width, copy.height).data;
    };
    let office;
    let server;
    let blinking;
    try {
      g.time = 0;
      server = frame();
      g.time = .6;
      blinking = frame();
      g.time = 0;
      g.runMap = AOS.Maps.office;
      office = frame();
    } finally {
      g.runMap = current;
      g.time = time;
      g.draw();
    }
    let samples = 0;
    let changed = 0;
    let darker = 0;
    let greenPixels = 0;
    let blinkPixels = 0;
    for (let i = 0; i < server.length; i += 4) {
      samples++;
      const distance = Math.abs(server[i] - office[i]) + Math.abs(server[i + 1] - office[i + 1]) + Math.abs(server[i + 2] - office[i + 2]);
      if (distance > 26) changed++;
      if (server[i] + server[i + 1] + server[i + 2] + 12 < office[i] + office[i + 1] + office[i + 2]) darker++;
      const x = (i / 4) % copy.width;
      const y = Math.floor(i / 4 / copy.width);
      if ((Math.abs(x - copy.width / 2) > 45 || Math.abs(y - copy.height / 2) > 45) &&
          server[i + 1] > 110 && server[i + 1] - server[i] > 35) greenPixels++;
      if (Math.abs(server[i + 1] - blinking[i + 1]) > 5) blinkPixels++;
    }
    return { samples, changed, darker, greenPixels, blinkPixels };
  })()`);
  assert.equal(floor.samples, width * height);
  assert.ok(floor.changed / floor.samples > .25 && floor.darker / floor.samples > .35 && floor.greenPixels > 10, JSON.stringify(floor));
  assert.ok(floor.blinkPixels > 0 && floor.blinkPixels / floor.samples < .01, "Only small LED regions blink: " + JSON.stringify(floor));
  report.floor = floor;
  await capture("floor");
  checks.push("server-world-renders-distinct-dark-floor-and-green-detail");
  await evaluate(`window.testVariantFixture = (${variantFixture.toString()});
    window.serverFight = (${serverFixture.toString()})(${JSON.stringify(mode)});`);
  if (!classic) await evaluate("testGame.setTime(610)");
  report.bosses = [];
  for (const [i, id] of bossIds.entries()) {
    const spawn = await evaluate(`serverFight.slot(${i})`);
    assert.deepEqual(spawn, { before: null, type: id, maxHp: [5200, 12500, 24500][i] * await evaluate("testGame.difficulty.bossHp"), milestone: i,
      mob: null, variant: null, threshold: (i + 1) * (classic ? 300 : 30), damage: [22, 27, 33][i], speed: [70, 78, 85][i] });
    await eventually(`document.querySelector('.boss-health')?.textContent.includes(${JSON.stringify(bossNames[i])})`);
    const phases = [];
    for (const [index, attacks] of attackPlans[i].entries()) {
      const phase = index + 1;
      if (phase > 1) await evaluate('testGame.damage(testGame.boss, testGame.boss.maxHp * 8, "code")');
      const sample = await evaluate(`serverFight.watchPhase(${phase}, ${JSON.stringify(attacks)})`);
      assert.ok(!sample.incomplete, `${id} phase ${phase} attack evidence: ${JSON.stringify(sample)}`);
      for (const [type, count] of Object.entries(attacks)) {
        assert.ok(sample.announced[type] >= count && sample.fired[type] >= count, `${id} phase ${phase} ${type}`);
      }
      if (id === "router" && phase >= 2) assert.ok(sample.teleport > 40, "Link warning moves the boss to its node");
      if (id === "router" && phase === 3) assert.ok(sample.packets >= 4, "Router summons four packets");
      if (phase === 2 && id !== "router") {
        const type = id === "heat" ? "heat-ring" : "safe-zone";
        const collision = await evaluate(`serverFight.probeCollision(${JSON.stringify(type)})`);
        assert.deepEqual(collision[0], [], `${type} safe location does not hit`);
        assert.ok(collision[1].length === 1 && collision[1][0] > 0, `${type} active hazard deals damage`);
        sample.collision = collision;
      }
      phases.push(sample);
    }
    if (name === (classic ? "desktop" : "portrait")) {
      assert.equal(await evaluate("serverFight.showcase()"), true);
      await capture("boss-" + id);
    }
    const defeated = await evaluate("serverFight.defeat()");
    assert.equal(defeated.state, i === 2 ? "victory" : "playing");
    assert.equal(defeated.removed, true);
    assert.equal(defeated.remainingHazards, 0);
    assert.equal(defeated.gain, classic ? 0 : [40000, 60000, 100000][i]);
    report.bosses.push({ ...spawn, name: bossNames[i], phases, defeated });
    checks.push(`server-${id}-spawns-at-milestone-and-all-telegraphs-and-attacks-fire`);
  }

  await state("victory");
  assert.equal(await evaluate("document.querySelector('.result-map')?.textContent.trim()"), "深夜機房");
  await capture("victory");
  const afterWin = await evaluate(`(() => {
    const g = testGame;
    g.settle();
    return { server: g.save.records.server, office: g.save.records.office,
      discovered: g.save.seen.enemies.filter(id => AOS.Maps.server.bosses.includes(id)) };
  })()`);
  assert.deepEqual(afterWin.office, emptyMapRecords);
  assert.deepEqual(afterWin.server[otherMode], emptyMapRecords[otherMode]);
  assert.equal(afterWin.server[mode].wins, 1);
  assert.ok(afterWin.server[mode].time >= (classic ? 900 : 610) && afterWin.server[mode].kills >= 3 && afterWin.server[mode].score > 0);
  assert.deepEqual(afterWin.discovered, bossIds);
  checks.push("server-victory-map-and-one-win-in-current-map-mode-only");
  await click('[data-action="endless"]');
  await state("playing");
  report.endless = [];
  const endlessHp = [33075, 43610, 56105];
  for (const [i, id] of bossIds.entries()) {
    const slot = await evaluate(`serverFight.slot(${i}, true)`);
    assert.equal(slot.type, id);
    assert.equal(slot.milestone, i + 3);
    assert.equal(Math.round(slot.maxHp), Math.round(endlessHp[i] * await evaluate("testGame.difficulty.bossHp")));
    report.endless.push(slot);
  }
  // The final boss chest still sits under the player in the isolated boss fixture.
  await evaluate("testGame.gems.clear(); testGame.update(0)");
  const milestone = await evaluate("testGame.endlessMilestones.count");
  assert.equal(milestone, classic ? 5 : 1);
  checks.push("server-endless-rotation-hp-scaling-and-milestones");
  report.speedSamples = [];
  for (const speed of [1, 1.5, 2]) {
    const dense = await evaluate("serverFight.dense()");
    assert.ok(dense.enemies >= 77 && dense.variants >= 8 && dense.boss === "blackout" && dense.tier >= 11, JSON.stringify(dense));
    const sample = { ...dense, ...await speedSample(speed) };
    assert.equal(sample.draws, 75);
    assert.equal(sample.invalidDt, 0);
    assert.equal(sample.updates, sample.logicSteps);
    assert.ok(sample.fps >= 55 && sample.fps <= 65 && Math.abs(sample.frameStepRatio - speed) < .15 && sample.averageEnemies >= 45,
      `Dense server ${speed}× performance: ${JSON.stringify(sample)}`);
    report.speedSamples.push(sample);
  }
  await capture("dense-late-fight");
  checks.push("dense-server-fight-with-boss-and-variants-renders-near-60-fps-at-all-speeds");
  const finalScore = await evaluate(`(() => {
    const g = testGame;
    g.player.invuln = g.tools.revive = 0;
    g.hurt(g.player.maxHp * 4);
    return g.earned;
  })()`);
  await state("gameover");
  assert.equal(await evaluate("document.querySelector('.result-map')?.textContent.trim()"), "深夜機房");
  checks.push("server-defeat-settlement-displays-map-and-preserves-win-count");
  report.records = await evaluate("testGame.save.records");
  assert.equal(report.records.server[mode].endlessMilestone, milestone);
  assert.equal(report.records.server[mode].wins, 1);
  assert.equal(report.records.server[mode].score, Math.max(finalScore, afterWin.server[mode].score));
  assert.deepEqual(report.records.server[otherMode], emptyMapRecords[otherMode]);
  assert.deepEqual(report.records.office, emptyMapRecords);
  await send("Page.navigate", { url: gameUrl + "?record=server" });
  await eventually(`location.search === "?record=server" && window.__game?.state === "title" && __game.map === "server"`);
  assert.equal(await evaluate("document.querySelector('.record-milestone strong')?.textContent"), String(milestone));
  await click('[data-action="collection"]');
  await click('.catalog-tab[data-value="enemies"]');
  const entries = await evaluate("document.querySelector('.catalog-pane').textContent");
  assert.ok(bossNames.every(text => entries.includes(text)), "Enemy catalog displays the three discovered server bosses");
  checks.push("server-records-persist-and-three-discovered-bosses-appear-in-catalog");
  await send("Page.navigate", { url: gameUrl + "?map=office" });
  await eventually(`location.search === "?map=office" && window.__game?.state === "title" && __game.map === "office"`);
  assert.equal(await evaluate("document.querySelector('.record-milestone strong')?.textContent"), "0");
  await send("Page.navigate", { url: gameUrl + "?map=server&mode=" + mode });
  await eventually(`location.search.includes("map=server") && window.__game?.state === "playing" && __game.map === "server" &&
    __game.mode === ${JSON.stringify(mode)}`);
  checks.push("map-query-selects-office-and-autostarts-server-with-mode");
}

// Pass 5 fixtures run against the live game and Canvas renderer in an isolated page.
function difficultyFixture(mode, map, spawnFixture) {
  const g = window.testGame;
  const E = AOS.Enemies;
  const dt = 1 / 60;
  const step = g.step;
  const collect = g.collect;
  const freeze = () => { g.step = () => {}; };
  function begin() {
    freeze();
    g.start(0, mode, map);
    return g.player;
  }
  function seed(value) {
    const random = Math.random;
    Math.random = () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296;
    return () => { Math.random = random; };
  }
  function advance(condition, maxSteps, tick) {
    for (let i = 0; i < maxSteps; i++) {
      if (condition()) return true;
      tick();
    }
    return Boolean(condition());
  }
  function dodge(warning, dx, dy) {
    Object.assign(g.joystick, { dx, dy });
    try {
      return advance(() => warning.fired, 120, () => g.update(dt));
    } finally {
      Object.assign(g.joystick, { dx: 0, dy: 0 });
    }
  }
  function sampleDrawing(draw) {
    const ctx = g.ctx;
    const original = { stroke: ctx.stroke, strokeRect: ctx.strokeRect, fillRect: ctx.fillRect, arc: ctx.arc, drawImage: ctx.drawImage };
    const result = { strokes: [], boxes: [], fills: [], radii: [], sprites: [] };
    ctx.stroke = function (...args) {
      result.strokes.push([this.strokeStyle, this.getLineDash()]);
      return original.stroke.apply(this, args);
    };
    ctx.strokeRect = function (...args) {
      result.boxes.push([args[2], args[3], this.getLineDash(), this.strokeStyle]);
      return original.strokeRect.apply(this, args);
    };
    ctx.fillRect = function (...args) {
      result.fills.push([this.fillStyle, args[2], args[3]]);
      return original.fillRect.apply(this, args);
    };
    ctx.arc = function (...args) {
      result.radii.push(args[2]);
      return original.arc.apply(this, args);
    };
    ctx.drawImage = function (sprite, ...args) {
      result.sprites.push([sprite.width, sprite.height]);
      return original.drawImage.call(this, sprite, ...args);
    };
    try {
      ctx.save();
      draw(ctx);
    } finally {
      ctx.restore();
      Object.assign(ctx, original);
    }
    return result;
  }
  function tierAndElite() {
    const p = begin();
    Object.assign(g.director, { credit: 1, nextElite: 0 });
    E.schedule(g, 0);
    const normal = g.enemyPool.items.find(e => !e.elite);
    const elite = g.enemyPool.items.find(e => e.elite);
    Object.assign(normal, { x: 110, y: -30 });
    Object.assign(elite, { x: -90, y: 48 });
    p.stats.crit = 0;
    g.damage(normal, 1, "code", 100);
    g.damage(elite, 1, "code", 100);
    const knockback = Math.hypot(elite.pushX, elite.pushY) / Math.hypot(normal.pushX, normal.pushY);
    elite.pushX = elite.pushY = 0;
    const art = sampleDrawing(ctx => AOS.Art.enemy(ctx, elite, 0));
    const normalArt = sampleDrawing(ctx => AOS.Art.enemy(ctx, normal, 0));
    function actualContact(e) {
      p.x = e.x;
      p.y = e.y;
      p.hp = p.maxHp;
      p.invuln = 0;
      g.grid.rebuild([e]);
      E.hazards(g, 0);
      return p.maxHp - p.hp;
    }
    const contact = actualContact(normal);
    const repeatContact = actualContact(normal);
    g.director.nextContact = 0;
    const eliteContact = actualContact(elite);
    Object.assign(p, { x: 0, y: 0, hp: p.maxHp, invuln: 0 });
    g.enemyPool.remove(normal);
    g.time = g.mode.firstElite;
    if (g.tutorial) g.dismissTutorial();
    const shock = () => g.warnings.items.find(w => w.type === "elite-shock");
    if (!advance(shock, 360, () => {
      g.time += dt;
      g.grid.rebuild(g.enemyPool.items);
      E.move(g, dt);
    })) throw new Error("Elite in range never telegraphed a shockwave");
    const w = shock();
    const warning = { type: w.type, delay: w.delay, damage: w.damage, radius: w.size, ownerMatched: w.owner === elite.id };
    const telegraph = sampleDrawing(ctx => E.draw(ctx, g, g.width / 2, g.height / 2, true));
    g.shake = g.hitFlash = 0;
    return { multiplier: normal.mob.dmg, baseContact: AOS.EnemyDefs[normal.type].damage,
      contact, repeatContact, eliteContact, normalMaxHp: normal.maxHp, eliteMaxHp: elite.maxHp, knockback, art, normalArt, warning,
      telegraph };
  }
  function eliteImpact() {
    const p = g.player;
    const w = g.warnings.items.find(w => w.type === "elite-shock");
    const life = w.life;
    p.x = w.x;
    p.y = w.y;
    g.grid.rebuild([]);
    E.hazards(g, w.delay / 2);
    const beforeImpact = p.maxHp - p.hp;
    E.hazards(g, w.delay / 2 + dt);
    const impact = p.maxHp - p.hp;
    const fired = w.fired;
    Object.assign(w, { life, fired: false });
    Object.assign(p, { hp: p.maxHp, invuln: 0 });
    advance(() => w.fired, 120, () => {
      p.x += p.stats.speed * dt;
      E.hazards(g, dt);
    });
    return { beforeImpact, impact, fired, dodged: w.fired && p.hp === p.maxHp };
  }
  function pressureCharge(type, warningType) {
    const p = begin();
    const restore = seed(51321);
    try {
      Object.assign(g.director, { opening: false, nextElite: Infinity, nextSwarm: Infinity });
      const pressureEnemy = () => g.enemyPool.items.find(e => e.type === type);
      g.time = 89.9;
      if (g.tutorial) g.dismissTutorial();
      E.schedule(g, 0);
      const early = Boolean(pressureEnemy());
      if (!advance(pressureEnemy, 1810, () => {
        g.time += dt;
        E.schedule(g, 0);
      })) throw new Error(`${type} did not spawn in the 1:30–2:00 window`);
      const e = pressureEnemy();
      Object.assign(g.director, { nextPressure: Infinity, nextScanner: Infinity });
      for (let i = g.enemyPool.items.length - 1; i >= 0; i--) {
        if (g.enemyPool.items[i] !== e) g.enemyPool.remove(g.enemyPool.items[i]);
      }
      const warning = () => g.warnings.items.find(w => w.type === warningType);
      if (!advance(warning, 600, () => {
        g.time += dt;
        E.move(g, dt);
      })) throw new Error(`${type} never aimed`);
      const w = warning();
      E.move(g, dt);
      const drawing = sampleDrawing(ctx => E.draw(ctx, g, g.width / 2, g.height / 2, true));
      const art = sampleDrawing(ctx => AOS.Art.enemy(ctx, e, 0));
      return { early, firstSpawn: e.birth, delay: w.delay, x: w.x, y: w.y, px: p.x, py: p.y,
        angle: w.angle, size: w.size, damage: w.damage, ownerMatched: w.owner === e.id, drawing, art };
    } finally {
      restore();
    }
  }
  function mortarImpact() {
    const p = g.player;
    const w = g.warnings.items.find(w => w.type === "mortar-zone");
    const origin = [w.x, w.y];
    g.grid.rebuild([]);
    E.hazards(g, w.delay * .6);
    const beforeImpact = p.maxHp - p.hp;
    dodge(w, 1, 0);
    const dodged = p.maxHp - p.hp;
    const fired = w.fired;
    const activeDrawing = sampleDrawing(ctx => E.draw(ctx, g, g.width / 2, g.height / 2, true));
    p.x = w.x;
    p.y = w.y;
    E.hazards(g, .25);
    const lingering = p.maxHp - p.hp;
    const unchanged = w.x === origin[0] && w.y === origin[1];
    E.hazards(g, 5);
    return { beforeImpact, dodged, fired, lingering, unchanged, expired: w.slot < 0, activeDrawing };
  }
  function scannerImpact() {
    const p = g.player;
    const w = g.warnings.items.find(w => w.type === "scanner-line");
    const origin = [w.x, w.y, w.angle];
    const life = w.life;
    const previous = { x: p.x, y: p.y, hp: p.hp, invuln: p.invuln };
    g.grid.rebuild([]);
    E.hazards(g, life / 2);
    const beforeImpact = p.maxHp - p.hp;
    E.hazards(g, life / 2 + dt);
    const impact = p.maxHp - p.hp;
    const fired = w.fired;
    Object.assign(w, { life, fired: false });
    Object.assign(p, previous);
    const dodged = dodge(w, -Math.sin(w.angle), Math.cos(w.angle)) && p.hp === p.maxHp;
    const unchanged = origin[0] === w.x && origin[1] === w.y && origin[2] === w.angle;
    E.hazards(g, 5);
    return { beforeImpact, impact, fired, dodged, unchanged, expired: w.slot < 0 };
  }
  function swarms() {
    begin();
    const restore = seed(78493);
    try {
      Object.assign(g.director, { opening: false, nextElite: Infinity, nextPressure: Infinity, nextScanner: Infinity });
      const classic = mode === "classic";
      g.time = classic ? g.director.nextSwarm : 120;
      if (!classic) g.setEnergy(g.director.nextSwarm);
      const sizes = [];
      for (let round = 0; round < 2; round++) {
        E.schedule(g, 0);
        const angles = g.enemyPool.items.map(e => Math.atan2(e.y, e.x)).sort((a, b) => a - b);
        const largestGap = Math.max(angles[0] + Math.PI * 2 - angles.at(-1),
          ...angles.slice(1).map((a, i) => a - angles[i]));
        sizes.push({ number: angles.length, largestGap, time: g.time, pressure: g.director.pressure });
        g.enemyPool.clear();
        if (classic) g.time = g.director.nextSwarm;
        else g.setEnergy(g.director.nextSwarm);
      }
      return sizes;
    } finally {
      restore();
    }
  }
  function afk() {
    const now = performance.now();
    let clock = now;
    const restore = seed(51321);
    Object.defineProperty(performance, "now", { configurable: true, value: () => clock });
    try {
      const p = begin();
      let choices = 0;
      let firstLevel = null;
      let firstPressure = null;
      let maxTravel = 0;
      for (let i = 0; i < 16500 && g.time < 240 && g.state !== "gameover"; i++) {
        clock += 1000 * dt;
        if (g.state === "levelup") {
          if (g.canChooseReward() && g.choose(0)) choices++;
        } else {
          step.call(g);
        }
        if (firstLevel === null && p.level > 1) firstLevel = g.time;
        if (firstPressure === null && g.enemyPool.items.some(e => e.type === "mortar")) firstPressure = g.time;
        maxTravel = Math.max(maxTravel, Math.hypot(p.x, p.y));
      }
      return { seed: 51321, state: g.state, seconds: g.time, hp: p.hp, maxTravel, firstLevel, firstPressure,
        choices, kills: g.kills };
    } finally {
      delete performance.now;
      restore();
    }
  }
  function dense() {
    const p = begin();
    const restore = seed(126917);
    try {
      g.setTime(900);
      if (mode !== "classic") g.setEnergy(90);
      Object.assign(g.director, { nextElite: Infinity, nextSwarm: Infinity, nextPressure: Infinity, nextScanner: Infinity });
      E.schedule(g, 0);
      const { spawn } = spawnFixture(mode);
      const rolls = [.02, .08, .13, .19];
      for (let i = 0; i < 124; i++) {
        const angle = i * 2.39996;
        const radius = 128 + (i % 40) * 5.6;
        const variant = i < 12 ? rolls[i % 4] : .99;
        const e = spawn(variant, Math.cos(angle) * radius, Math.sin(angle) * radius, i < 12 ? .01 : (i * .19) % 1);
        if (e.variant) e.cooldown = .1 + (i % 3) * .25;
      }
      for (const x of [-105, 107]) {
        const old = new Set(g.enemyPool.items);
        Object.assign(g.director, { nextElite: g.time, nextPressure: g.time, nextScanner: g.time });
        E.schedule(g, 0);
        for (const e of g.enemyPool.items) {
          if (old.has(e)) continue;
          const pressureY = e.type === "scanner" ? 88 : -52;
          Object.assign(e, { x: e.elite ? x : x * 1.72, y: e.elite ? 32 : pressureY, cooldown: 0, eliteAttackAt: g.time });
        }
      }
      const boss = g.boss;
      Object.assign(boss, { x: -80, y: -118, phase: 3, phaseReady: 0, phaseAttack: 0, cooldown: .12 });
      for (const id of ["pulse", "laser", "cloud", "coffee", "sticky"]) {
        for (let level = 0; level < 5; level++) AOS.Upgrades.apply(g, { kind: "weapon", id });
      }
      Object.assign(p, { invuln: 30, nextXp: Infinity });
      p.stats.crit = 0;
      g.settings.shake = false;
      // Combat can drop a chest at the player. Leave the draft menu out of continuous play samples.
      g.collect = function (item) {
        if (item.type !== "chest") return collect.call(this, item);
      };
      delete g.step;
      return { enemies: g.enemyPool.items.length, tier: g.director.mobTier.tier, boss: boss.type,
        elites: g.enemyPool.items.filter(e => e.elite).length, mortars: g.enemyPool.items.filter(e => e.type === "mortar").length,
        scanners: g.enemyPool.items.filter(e => e.type === "scanner").length };
    } finally {
      restore();
    }
  }
  function endDense() {
    freeze();
    delete g.collect;
  }
  return { tierAndElite, eliteImpact, pressureCharge, mortarImpact, scannerImpact, swarms, afk, dense, endDense };
}

async function checkDifficulty({ send, evaluate, eventually, click, capture, speedSample, report }) {
  const { checks, mode, map } = report;
  await evaluate("testGame.toTitle(); testGame.flushSave(); localStorage.removeItem(AOS.Save.key)");
  await send("Page.navigate", { url: gameUrl + "?pass5=1" });
  await eventually("location.search === '?pass5=1' && window.__game?.state === 'title'");
  await evaluate(`window.pass5 = (${difficultyFixture.toString()})(${JSON.stringify(mode)}, ${JSON.stringify(map)}, ${variantFixture.toString()}); true`);
  const difficulty = report.difficulty = {};
  const elite = difficulty.elite = await evaluate("pass5.tierAndElite()");
  const near = (actual, expected) => Math.abs(actual - expected) < 1e-8;
  assert.ok(elite.multiplier >= 1 && near(elite.contact, elite.baseContact * elite.multiplier), JSON.stringify(elite));
  assert.equal(elite.repeatContact, 0, "Opening contact grace gives time to recover between body hits");
  assert.ok(near(elite.eliteContact, elite.contact * 1.35));
  checks.push("tier-one-contact-damage-at-least-base");
  assert.ok(elite.eliteMaxHp >= elite.normalMaxHp * 8 && Math.abs(elite.knockback - .4) < 1e-8, JSON.stringify(elite));
  assert.ok(elite.art.strokes.some(([color]) => color === "#ffd77d") &&
    !elite.normalArt.strokes.some(([color]) => color === "#ffd77d"), "Actual elite-only gold aura draw");
  assert.ok(elite.art.fills.some(([color, w, h]) => color === "#ffe08a" && w > 0 && h > 0) &&
    !elite.normalArt.fills.some(([color]) => color === "#ffe08a"), "Actual elite-only health bar draw");
  checks.push("elites-have-high-hp-knockback-resistance-and-draw-aura-and-hp-bar");
  assert.ok(elite.warning.ownerMatched && elite.warning.delay >= .7 && elite.warning.radius >= 60 &&
    elite.telegraph.radii.includes(elite.warning.radius) && elite.telegraph.strokes.some(([, dash]) => dash.length), JSON.stringify(elite));
  await capture("pass5-elite-shock");
  elite.impact = await evaluate("pass5.eliteImpact()");
  assert.ok(elite.impact.beforeImpact === 0 && elite.impact.fired && elite.impact.dodged &&
    near(elite.impact.impact, elite.warning.damage), JSON.stringify(elite));
  checks.push("elite-shock-has-drawn-advance-warning-and-can-be-dodged-at-normal-speed");
  const mortar = difficulty.mortar = await evaluate('pass5.pressureCharge("mortar", "mortar-zone")');
  assert.ok(!mortar.early && mortar.firstSpawn >= 90 && mortar.firstSpawn <= 120 && mortar.ownerMatched &&
    near(mortar.x, mortar.px) && near(mortar.y, mortar.py) && mortar.delay >= .7 &&
    mortar.drawing.radii.includes(mortar.size) && mortar.drawing.strokes.some(([, dash]) => dash.length) &&
    mortar.art.sprites.some(([w, h]) => w > 0 && h > 0), JSON.stringify(mortar));
  mortar.toast = await eventually("document.querySelector('.hud-variant-toast')?.textContent");
  assert.equal(mortar.toast, "新威脅：排程轟炸器");
  checks.push("mortar-scheduled-at-90-to-120-seconds-draws-aimed-warning-and-announces-first-encounter");
  await capture("pass5-mortar-warning");
  const impact = difficulty.impact = await evaluate("pass5.mortarImpact()");
  assert.ok(impact.fired && impact.unchanged && impact.expired && impact.beforeImpact === 0 && impact.dodged === 0 &&
    impact.lingering > 0 && impact.activeDrawing.radii.includes(mortar.size), JSON.stringify(impact));
  checks.push("moving-dodges-mortar-lock-then-pool-damages-on-reentry-and-expires");
  const scanner = difficulty.scanner = await evaluate('pass5.pressureCharge("scanner", "scanner-line")');
  assert.ok(!scanner.early && scanner.firstSpawn >= 90 && scanner.firstSpawn <= 120 && scanner.ownerMatched &&
    near(scanner.x, scanner.px) && near(scanner.y, scanner.py) && scanner.delay >= .7 &&
    scanner.drawing.boxes.some(([width, height, dash, color]) => near(width, scanner.size * 2) &&
      height > 0 && dash.length && color === "#70e3ff") &&
    scanner.art.sprites.some(([w, h]) => w > 0 && h > 0), JSON.stringify(scanner));
  scanner.toast = await eventually("document.querySelector('.hud-variant-toast')?.textContent");
  assert.equal(scanner.toast, "新威脅：超載掃描器");
  checks.push("scanner-scheduled-at-90-to-120-seconds-draws-locked-line-and-announces-first-encounter");
  await capture("pass5-scanner-warning");
  scanner.impact = await evaluate("pass5.scannerImpact()");
  assert.ok(scanner.impact.beforeImpact === 0 && scanner.impact.fired && scanner.impact.dodged &&
    scanner.impact.unchanged && scanner.impact.expired && near(scanner.impact.impact, scanner.damage), JSON.stringify(scanner));
  checks.push("scanner-line-damages-after-warning-and-can-be-dodged-at-normal-speed");
  await evaluate("testGame.toTitle()");
  await click('[data-action="collection"]');
  await click('.catalog-tab[data-value="enemies"]');
  const codex = await evaluate(`Array.from(document.querySelectorAll(".catalog-card.known h3"), card => card.textContent)`);
  assert.ok(codex.includes("排程轟炸器") && codex.includes("超載掃描器"), "Pressure encounters unlock both codex entries");
  checks.push("both-pressure-enemies-appear-in-codex");
  const swarms = difficulty.swarms = await evaluate("pass5.swarms()");
  assert.ok(swarms.every(swarm => swarm.number >= 33) &&
    swarms[0].largestGap < .25 && swarms[1].largestGap > .8, JSON.stringify(swarms));
  checks.push("denser-swarms-alternate-encircling-ring-and-three-sided-burst");
  const afk = difficulty.afk = await evaluate("pass5.afk()");
  // This fixture picks upgrades automatically; pure AFK has the tighter 60–100s check in afk-check.cjs.
  assert.ok(afk.state === "gameover" && afk.seconds >= 60 && afk.seconds <= 240 && afk.hp === 0 && afk.maxTravel === 0 &&
    afk.firstLevel !== null && afk.firstLevel <= 12 && afk.choices > 0 && afk.kills > 0, JSON.stringify(afk));
  checks.push("normal-stationary-fixed-step-run-dies-by-four-minutes-with-automatic-upgrades");
  difficulty.denseSamples = [];
  try {
    for (const speed of [1, 1.5, 2]) {
      const scene = await evaluate("pass5.dense()");
      assert.ok(scene.enemies >= 130 && scene.elites >= 2 && scene.mortars >= 1 && scene.scanners >= 1, JSON.stringify(scene));
      const sample = { ...scene, ...await speedSample(speed) };
      difficulty.denseSamples.push(sample);
      assert.deepEqual(sample.states, ["playing"], `Dense Pass 5 ${speed}× remains in active combat`);
      assert.ok(sample.fps >= 55 && sample.fps <= 65 && sample.p95Ms <= 25 && sample.draws === 75 &&
        sample.invalidDt === 0 && sample.updates === sample.logicSteps && sample.averageEnemies >= 85 &&
        sample.peakVariants >= 8 && sample.peakElites >= 2 && sample.peakMortars > 0 && sample.peakScanners > 0 &&
        sample.peakMortarWarnings > 0 && sample.peakScannerWarnings > 0 && Math.abs(sample.frameStepRatio - speed) < .15,
        `Dense Pass 5 ${speed}× sample: ${JSON.stringify(sample)}`);
    }
  } finally {
    await evaluate("pass5.endDense()");
  }
  await capture("pass5-dense-late-swarm");
  checks.push("late-swarm-with-elites-both-pressure-enemies-and-boss-renders-near-60-fps-at-each-speed");
}

class Browser {
  constructor(profile) {
    this.id = 0;
    this.pending = new Map();
    this.console = [];
    this.diagnostics = "";
    this.buffer = "";
    this.child = spawn(chrome, [...launchFlags, "--user-data-dir=" + profile, "about:blank"], {
      stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], windowsHide: true,
      env: { ...process.env, TEMP: scratch, TMP: scratch, LOCALAPPDATA: profile, APPDATA: profile }
    });
    this.closed = new Promise(resolve => this.child.once("close", resolve));
    this.child.on("error", error => this.fail(error));
    this.child.on("exit", code => this.fail(new Error("Chrome exited (" + code + ")")));
    this.child.stderr.on("data", chunk => { this.diagnostics += chunk; });
    this.child.stdio[3].on("error", error => this.fail(error));
    this.child.stdio[4].setEncoding("utf8").on("data", chunk => {
      this.buffer += chunk;
      let boundary;
      while ((boundary = this.buffer.indexOf("\0")) !== -1) {
        this.receive(JSON.parse(this.buffer.slice(0, boundary)));
        this.buffer = this.buffer.slice(boundary + 1);
      }
    });
  }

  fail(error) {
    for (const request of this.pending.values()) request.reject(error);
  }

  receive(message) {
    if (message.id) {
      const request = this.pending.get(message.id);
      if (request) {
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
      }
      return;
    }
    this.onEvent?.(message);
    const entry = message.params;
    if (message.method === "Runtime.exceptionThrown") {
      this.console.push({ source: "exception", text: entry.exceptionDetails.exception?.description || entry.exceptionDetails.text });
    }
    if (message.method === "Runtime.consoleAPICalled" && ["assert", "error", "warning", "warn"].includes(entry.type)) {
      this.console.push({ source: entry.type, text: entry.args.map(arg => arg.value ?? arg.description).join(" ") });
    }
    if (message.method === "Log.entryAdded" && ["warning", "error"].includes(entry.entry.level)) {
      this.console.push({ source: entry.entry.source, text: entry.entry.text, url: entry.entry.url });
    }
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chrome timed out on " + method)), Number(process.env.AOS_TEST_TIMEOUT) || 15000);
      this.pending.set(id, { resolve, reject });
      this.child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
      this.pending.get(id).cleanup = () => clearTimeout(timer);
    }).finally(() => {
      this.pending.get(id)?.cleanup();
      this.pending.delete(id);
    });
  }

  async close() {
    this.send("Browser.close").catch(() => {});
    const watchdog = setTimeout(() => this.child.kill(), 2500);
    await this.closed;
    clearTimeout(watchdog);
  }
}

function exposeGame(browserLanguage) {
  const mockedLanguage = new URLSearchParams(location.search).get("browserLocale") || browserLanguage;
  Object.defineProperty(Navigator.prototype, "language", { configurable: true, get: () => mockedLanguage });
  let namespace;
  Object.defineProperty(window, "AOS", {
    get() { return namespace; },
    set(value) {
      if (namespace === value) return;
      namespace = value;
      let Game;
      Object.defineProperty(value, "Game", {
        get() { return Game; },
        set(value) {
          Game = new Proxy(value, { construct(target, args) {
            return window.testGame = Reflect.construct(target, args);
          } });
        }
      });
    }
  });
}

async function openPage(browser, width, height, mobile, browserLanguage) {
  const { targetInfos } = await browser.send("Target.getTargets");
  const { sessionId } = await browser.send("Target.attachToTarget", {
    targetId: targetInfos.find(target => target.type === "page").targetId, flatten: true
  });
  const send = (method, params) => browser.send(method, params, sessionId);
  for (const domain of ["Page", "Log", "Runtime", "Network"]) await send(`${domain}.enable`);
  await send("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile, screenWidth: width, screenHeight: height,
    screenOrientation: { type: width < height ? "portraitPrimary" : "landscapePrimary", angle: width < height ? 0 : 90 }
  });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${exposeGame})(${JSON.stringify(browserLanguage)})` });
  const evaluate = async expression => {
    const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  };
  const eventually = async (expression, timeout = 12000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = await evaluate(expression);
      if (value) return value;
      await wait(80);
    }
    throw new Error("Timed out: " + expression);
  };
  return { send, evaluate, eventually };
}

async function check(name, width, height, mobile, mode, map) {
  const classic = mode === "classic";
  const modeName = classic ? "經典時間制" : "除錯能量制";
  const otherMode = classic ? "energy" : "classic";
  const prefix = `pass6-regression-${name}-${map}-${mode}`;
  const selector = '.mode-selector input[name="game-mode"]';
  const profile = await fs.mkdtemp(path.join(scratch, "chrome-" + prefix + "-"));
  const browser = new Browser(profile);
  const checks = [];
  const report = { name, map, mode, width, height, checks, console: browser.console };
  let evaluate;
  try {
    const { send, evaluate: pageEvaluate, eventually } = await openPage(browser, width, height, mobile, "zh-TW");
    evaluate = pageEvaluate;
    const click = async selector => {
      const point = await evaluate(`(() => {
        const button = document.querySelector(${JSON.stringify(selector)});
        if (!button || button.disabled || !button.getClientRects().length) return null;
        button.scrollIntoView({ block: "nearest" });
        const r = button.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      assert.ok(point, "Available control " + selector);
      if (mobile) {
        await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
        await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
      }
    };
    const key = async (code, value) => {
      const keyCodes = { ArrowLeft: 37, ArrowRight: 39, Escape: 27 };
      const options = { code, key: value, windowsVirtualKeyCode: keyCodes[code] };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...options });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...options });
    };
    const capture = async step => {
      await wait(220);
      const layout = await evaluate(`(() => {
        const frame = document.querySelector(".pane, .title-shell") || document.body;
        const overflow = Array.from(frame.querySelectorAll("button, h2, h3, .record-stats, .result-stats strong"))
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.textContent.trim());
        return { width: innerWidth, height: innerHeight, overflow,
          narrowButtons: Array.from(frame.querySelectorAll("button")).filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.width && (rect.width < 43.5 || rect.height < 43.5);
          }).map(el => el.getAttribute("aria-label") || el.textContent.trim()) };
      })()`);
      assert.equal(layout.width, report.width);
      assert.equal(layout.height, report.height);
      assert.deepEqual(layout.overflow, [], "Text overflow in " + step);
      assert.deepEqual(layout.narrowButtons, [], "Touch target size in " + step);
      if (step.startsWith("pass5-")) {
        const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        await writeArtifact(prefix + "-" + step.slice("pass5-".length) + ".png", Buffer.from(data, "base64"));
      }
      checks.push(step);
    };
    const state = name => eventually("window.__game?.state === " + JSON.stringify(name));
    const frozen = async description => {
      const snapshot = "[testGame.time, __game.logicSteps]";
      const before = await evaluate(snapshot);
      await wait(140);
      assert.deepEqual(await evaluate(snapshot), before, description);
    };
    const speedSample = speed => evaluate(`(async () => {
      const g = testGame;
      const step = g.step;
      const update = g.update;
      const draw = g.draw;
      const collect = g.collect;
      // A randomly dropped chest pauses simulation; measure continuous combat.
      // Chest opening / pause behavior is tested separately below.
      g.collect = function (item) {
        if (item.type !== "chest") return collect.call(this, item);
      };
      let updates = 0;
      let draws = 0;
      let invalidDt = 0;
      let largest = 0;
      let frameSteps = 0;
      const frameTimes = [];
      const states = new Set();
      let minimumEnemies = g.enemyPool.items.length;
      let enemyTotal = 0;
      let peakVariants = 0;
      let peakFragments = 0;
      let peakBurstBullets = 0;
      let peakElites = 0;
      let peakMortars = 0;
      let peakScanners = 0;
      let peakMortarWarnings = 0;
      let peakScannerWarnings = 0;
      __game.setSpeed(${speed});
      await new Promise(requestAnimationFrame);
      const start = await new Promise(requestAnimationFrame);
      const startSteps = __game.logicSteps;
      const startCapHits = __game.stepCapHits;
      g.step = function () {
        frameSteps++;
        return step.call(this);
      };
      g.update = function (dt) {
        updates++;
        if (dt !== 1 / 60) invalidDt++;
        return update.call(this, dt);
      };
      g.draw = function () {
        draws++;
        return draw.call(this);
      };
      let end = start;
      try {
        for (let i = 0; i < 75; i++) {
          const now = await new Promise(requestAnimationFrame);
          frameTimes.push(now - end);
          end = now;
          states.add(g.reward ? g.state + ':' + g.reward : g.state);
          largest = Math.max(largest, __game.frameSteps);
          minimumEnemies = Math.min(minimumEnemies, g.enemyPool.items.length);
          enemyTotal += g.enemyPool.items.length;
          if (g.director.mobTier.tier >= 4) {
            let variants = 0;
            let fragments = 0;
            let burstBullets = 0;
            let elites = 0;
            let mortars = 0;
            let scanners = 0;
            for (const e of g.enemyPool.items) {
              if (e.variant) variants++;
              if (e.fragment) fragments++;
              if (e.elite) elites++;
              if (e.type === "mortar") mortars++;
              if (e.type === "scanner") scanners++;
            }
            for (const b of g.enemyBullets.items) if (b.color === AOS.EnemyVariantDefs.burst.color) burstBullets++;
            peakVariants = Math.max(peakVariants, variants);
            peakFragments = Math.max(peakFragments, fragments);
            peakBurstBullets = Math.max(peakBurstBullets, burstBullets);
            peakElites = Math.max(peakElites, elites);
            peakMortars = Math.max(peakMortars, mortars);
            peakScanners = Math.max(peakScanners, scanners);
            peakMortarWarnings = Math.max(peakMortarWarnings, g.warnings.items.filter(w => w.type === "mortar-zone").length);
            peakScannerWarnings = Math.max(peakScannerWarnings, g.warnings.items.filter(w => w.type === "scanner-line").length);
          }
        }
      } finally {
        g.step = step;
        g.update = update;
        g.draw = draw;
        g.collect = collect;
      }
      frameTimes.sort((a, b) => a - b);
      return { speed: g.settings.speed, fps: draws * 1000 / (end - start), updates, draws,
        invalidDt, largest, cap: __game.maxSubsteps, logicSteps: __game.logicSteps - startSteps,
        capHits: __game.stepCapHits - startCapHits, p95Ms: frameTimes[Math.ceil(frameTimes.length * .95) - 1],
        maxFrameMs: frameTimes.at(-1), states: [...states],
        minimumEnemies, averageEnemies: enemyTotal / 75, peakVariants, peakFragments, peakBurstBullets,
        peakElites, peakMortars, peakScanners, peakMortarWarnings, peakScannerWarnings,
        frameStepRatio: frameSteps * (1000 / 60) / (end - start),
        stepsPerFrame: updates / draws, simulationRatio: updates * (1000 / 60) / (end - start) };
    })()`);

    if (!mobile) await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      const probe = window.testAudio = { targets: [], tones: 0 };
      const prototype = AudioContext.prototype;
      const createGain = prototype.createGain;
      const createOscillator = prototype.createOscillator;
      prototype.createGain = function () {
        const node = createGain.call(this);
        if (probe.targets.length < 6) {
          const index = probe.targets.push(node.gain.value) - 1;
          for (const method of ["setTargetAtTime", "setValueAtTime"]) {
            const setValue = node.gain[method].bind(node.gain);
            node.gain[method] = (value, ...args) => {
              probe.targets[index] = value;
              return setValue(value, ...args);
            };
          }
        }
        return node;
      };
      prototype.createOscillator = function () {
        probe.tones++;
        return createOscillator.call(this);
      };
    ` });
    if (map === "server") {
      await checkServer({ send, evaluate, eventually, click, key, capture, state, speedSample, report });
      await checkDifficulty({ send, evaluate, eventually, click, capture, speedSample, report });
      assert.deepEqual(browser.console, [], "Browser console messages");
      return true;
    }
    await send("Page.navigate", { url: gameUrl });
    await state("title");
    assert.equal(await evaluate("document.querySelector('.record-milestone strong').textContent"), "0");
    await capture("01-title");
    const options = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)}), input => {
      const label = input.labels[0];
      const bounds = label.getBoundingClientRect();
      return { value: input.value, width: bounds.width, height: bounds.height, disabled: input.disabled };
    })`);
    assert.deepEqual(options.map(option => option.value), ["classic", "energy"]);
    assert.ok(options.every(option => option.width >= 44 && option.height >= 44 && !option.disabled));
    const checkedMode = `${JSON.stringify(selector + ":checked")}`;
    await evaluate(`__game.setMode(${JSON.stringify(mode)})`);
    assert.equal(await evaluate(`document.querySelector(${checkedMode})?.value`), mode);
    const recordHeading = await evaluate("document.querySelector('.record h2').textContent.trim()");
    const mapName = await evaluate("AOS.I18n.t(testGame.map.nameKey)");
    for (const label of [mapName, modeName, "最高紀錄"]) assert.ok(recordHeading.includes(label), recordHeading);
    await click(`[for="game-mode-${otherMode}"]`);
    await eventually(`document.querySelector(${checkedMode})?.value === ${JSON.stringify(otherMode)}`);
    await evaluate(`document.querySelector(${checkedMode}).focus()`);
    const arrow = classic ? "ArrowLeft" : "ArrowRight";
    await key(arrow, arrow);
    await eventually(`document.querySelector(${checkedMode})?.value === ${JSON.stringify(mode)}`);
    assert.equal(await evaluate(`document.activeElement === document.querySelector(${checkedMode})`), true,
      "Keyboard mode changes keep the newly selected radio focused");
    await send("Page.navigate", { url: gameUrl + "?selector=1" });
    await eventually(`location.search === '?selector=1' && window.__game?.state === 'title' && __game.mode === ${JSON.stringify(mode)}`);
    assert.equal(await evaluate(`document.querySelector(${checkedMode})?.value`), mode);
    await capture("01a-mode-selector");
    checks.push("44px-mode-selector-by-pointer-and-keyboard-persists-after-navigation");
    report.titleLayout = await evaluate(`(() => {
      const stage = document.querySelector(".cast-stage").getBoundingClientRect();
      const art = document.querySelector(".cast-feature").getBoundingClientRect();
      const shell = document.querySelector(".title-shell");
      const element = document.querySelector(".title-footer");
      const scroll = shell.scrollTop;
      // The existing difficulty/map options make mobile preparation scrollable.
      // Verify the footer is reachable at native UI scale, without resizing it.
      if (${mobile}) element.scrollIntoView({ block: "end", behavior: "instant" });
      const footer = element.getBoundingClientRect();
      const result = { stageHeight: stage.height, artHeight: art.height,
        footerTop: footer.top, footerBottom: footer.bottom, scrollHeight: shell.scrollHeight };
      shell.scrollTop = scroll;
      return result;
    })()`);
    assert.ok(report.titleLayout.artHeight <= report.titleLayout.stageHeight &&
      report.titleLayout.footerTop >= 0 && report.titleLayout.footerBottom <= height + 1,
      "Title preview fits and footer is reachable: " + JSON.stringify(report.titleLayout));
    await click('[data-action="select"][data-value="2"]');
    if (!mobile) await eventually("testAudio.targets[3] === 1 && testAudio.tones > 1");
    await capture("02-character");
    for (const [step, page] of [["03-shop", "shop"], ["04-collection", "collection"], ["05-settings", "settings"]]) {
      await click('.desk-nav [data-action="' + page + '"]');
      if (page === "collection") {
        await click('.catalog-tab[data-value="enemies"]');
        const intro = await evaluate("document.querySelector('.catalog-pane .pane-header p')?.textContent");
        for (const text of ["5:00、10:00、15:00", "30%、60%、90%", "回到標題畫面"]) assert.ok(intro.includes(text));
        checks.push("collection-explains-both-modes-and-switching");
      }
      await capture(step);
      await key("Escape", "Escape");
      assert.equal(await evaluate("document.querySelectorAll('[role=dialog]').length"), 0);
    }
    await click('[data-action="select"][data-value="0"]');
    // Track opening pace in the real browser. Move toward available crystals and
    // otherwise walk a small loop, choosing the first ready card with the keyboard.
    await evaluate(`(() => {
      const g = testGame;
      const update = g.update;
      const probe = window.openingProbe = { firstSpawn: null, firstLevel: null, steerAt: 0 };
      const random = Math.random;
      let seed = 51321;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      g.update = function (dt) {
        if (g.time >= probe.steerAt) {
          const p = g.player;
          let distance = 480 ** 2;
          let goal = null;
          for (const item of g.gems.items) {
            if (item.type !== "gem" || item.pulled) continue;
            const squared = (item.x - p.x) ** 2 + (item.y - p.y) ** 2;
            if (squared >= distance) continue;
            distance = squared;
            goal = item;
          }
          const heading = goal ? Math.atan2(goal.y - p.y, goal.x - p.x) : g.time * .88 + 51321;
          g.joystick.dx = Math.cos(heading);
          g.joystick.dy = Math.sin(heading);
          probe.steerAt = g.time + .2;
        }
        update.call(g, dt);
        if (probe.firstSpawn === null && g.enemyPool.items.length) probe.firstSpawn = g.time;
        if (probe.firstLevel === null && g.player.level > 1) {
          probe.firstLevel = g.time;
          probe.firstChoices = g.choices.map(choice => choice.kind);
        }
      };
      probe.stop = () => {
        g.update = update;
        Math.random = random;
        g.joystick.dx = g.joystick.dy = 0;
      };
    })()`);
    await click('[data-action="start"]');
    await state("playing");
    assert.equal(await evaluate("__game.mode"), mode);
    const hint = await eventually("document.querySelector('.tutorial-panel:not([hidden])')?.textContent");
    assert.ok(hint.includes(classic ? "5:00、10:00、15:00" : "30%、60%、90%") && hint.includes("回到標題畫面"));
    checks.push("tutorial-explains-selected-mode");
    if (!mobile) {
      await eventually("testAudio.targets[3] === 0 && testAudio.targets[4] === 1");
      await evaluate("testGame.changeSetting('sfx', .25); testGame.changeSetting('music', .33)");
      await eventually("testAudio.targets[1] === .25 && testAudio.targets[2] === .33");
      await click('[data-action="mute"]');
      await eventually("testAudio.targets[0] === 0");
      await click('[data-action="mute"]');
      await eventually("testAudio.targets[0] === .40");
      const simultaneousTones = await evaluate(`(() => {
        const before = testAudio.tones;
        for (let i = 0; i < 15; i++) for (const name of ["shoot", "hit", "die"]) AOS.Audio.play(name);
        // One shoot + light tick + heavy thud/metal/bass = at most five synth voices.
        return testAudio.tones - before;
      })()`);
      report.simultaneousCombat = { events: 45, tones: simultaneousTones, maximum: 5 };
      assert.ok(simultaneousTones <= 5, "Simultaneous combat effects are throttled");
    }
    await evaluate("__game.player.invuln = 60");
    await evaluate("__game.setSpeed(2)");
    // Exercise the first actual simulation minute before manipulating rewards.
    const deadline = Date.now() + 100000;
    while (Date.now() < deadline) {
      const current = await evaluate("({ time: testGame.time, state: __game.state, ready: testGame.canChooseReward() })");
      assert.notEqual(current.state, "gameover", "Opening minute stays active through early rewards");
      if (current.ready) await key("Digit1", "1");
      if (current.time >= 60) break;
      await wait(160);
    }
    report.gameplay = await evaluate(`(() => {
      const { firstSpawn, firstLevel, firstChoices, stop } = openingProbe;
      stop();
      __game.setSpeed(1);
      return { seconds: testGame.time, enemies: __game.enemies, kills: testGame.kills,
        spawned: testGame.director.uid, fps: __game.fps,
        firstSpawn, firstLevel, firstChoices };
    })()`);
    assert.ok(report.gameplay.seconds >= 60 && report.gameplay.enemies > 0 && report.gameplay.kills > 0);
    assert.ok(report.gameplay.firstSpawn > 0 && report.gameplay.firstSpawn <= .51, "First wave arrives in about half a second");
    assert.ok(report.gameplay.spawned >= 120, "The director keeps the denser first minute");
    assert.ok(report.gameplay.firstLevel > report.gameplay.firstSpawn && report.gameplay.firstLevel <= 12,
      "The fixed browser replay reaches the first level early: " + report.gameplay.firstLevel);
    assert.ok(report.gameplay.firstChoices.includes("weapon"), "First draft offers a weapon");
    checks.push("natural-first-wave-level-up-and-first-minute");
    // Keep normal combat active without unrelated level-up prompts or hit-stop events.
    await evaluate("__game.player.xp = 0; __game.player.nextXp = Infinity; __game.player.stats.crit = 0");
    if (await evaluate("__game.state") === "levelup") {
      await eventually("testGame.canChooseReward()");
      await key("Digit1", "1");
    }
    if (mobile) {
      const point = { x: 72, y: height - 95, id: 1 };
      const initialX = await evaluate("__game.player.x");
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      const owner = await evaluate("testGame.joystick.id");
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point, { x: width - 64, y: height / 2, id: 2 }] });
      assert.ok(owner !== null && owner === await evaluate("testGame.joystick.id"));
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, x: 127 }] });
      await eventually("__game.player.x > " + (initialX + 15));
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await eventually("testGame.joystick.id === null");
      await click('[data-action="pause"]');
      await click('[data-action="settings"]');
      await evaluate(`(() => {
        const select = document.querySelector('[data-setting="joystick"]');
        select.value = "fixed";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await key("Escape", "Escape");
      await key("Escape", "Escape");
      await state("playing");
      const far = { x: width - 64, y: height / 2 };
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [far] });
      assert.equal(await evaluate("testGame.joystick.id"), null);
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const pad = await evaluate("({ x: testGame.padX, y: testGame.padY })");
      const playerX = await evaluate("__game.player.x");
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pad] });
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...pad, x: pad.x + 45 }] });
      await eventually("__game.player.x > " + (playerX + 10));
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await eventually("testGame.joystick.id === null");
      checks.push("floating-multitouch-and-fixed-pad");
    } else {
      const playerX = await evaluate("__game.player.x");
      await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyD", key: "d" });
      await eventually("__game.player.x > " + (playerX + 15));
      await send("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyD", key: "d" });
    }
    // Freeze spontaneous drafts after the opening so each scripted screen has one trigger.
    await evaluate("__game.player.xp = 0; __game.player.nextXp = Infinity");
    if (await evaluate("__game.state") === "levelup") await key("Digit1", "1");
    const progress = classic ? ".hud-classic" : ".energy-track";
    const markers = classic ? ".classic-tick" : ".energy-tick";
    report.hudLayout = await evaluate(`(() => {
      const button = document.querySelector('[data-action="speed"]');
      const progress = document.querySelector(${JSON.stringify(progress)});
      const bounds = button.getBoundingClientRect();
      const bar = progress.getBoundingClientRect();
      const ticks = Array.from(document.querySelectorAll(${JSON.stringify(markers)}), tick => Number(tick.dataset.milestone));
      return { speedWidth: bounds.width, speedHeight: bounds.height, progressWidth: bar.width,
        fits: bar.left >= 0 && bar.right <= innerWidth, ticks, mode: document.querySelector('.hud-mode')?.textContent.trim(),
        timer: document.querySelector('.hud-classic .hud-time')?.textContent.trim() || null,
        energy: progress.hasAttribute('aria-valuenow') ? Number(progress.getAttribute('aria-valuenow')) : null };
    })()`);
    const hud = report.hudLayout;
    assert.ok(hud.speedWidth >= 44 && hud.speedHeight >= 44 && hud.progressWidth >= 100 && hud.fits,
      "Mode progress and a 44 px speed button fit the HUD: " + JSON.stringify(hud));
    assert.equal(hud.mode, modeName);
    if (classic) assert.match(hud.timer, /^01:[0-5]\d$/);
    else assert.ok(hud.energy > 0);
    assert.deepEqual(hud.ticks, classic ? [300, 600, 900] : [30, 60, 90]);
    checks.push("mode-name-and-milestones-fit-hud");
    await click('[data-action="speed"]');
    await eventually("testGame.settings.speed === 1.5");
    await key("KeyF", "f");
    await eventually("testGame.settings.speed === 2");
    await click('[data-action="speed"]');
    await eventually("testGame.settings.speed === 1");
    await click('[data-action="pause"]');
    await click('[data-action="settings"]');
    const configured = await evaluate(`(() => {
      const setting = document.querySelector('[data-setting="speed"]');
      const options = Array.from(setting.options, option => Number(option.value));
      setting.value = "1.5";
      setting.dispatchEvent(new Event("change", { bubbles: true }));
      return { options, speed: testGame.settings.speed };
    })()`);
    assert.deepEqual(configured, { options: [1, 1.5, 2], speed: 1.5 });
    await key("Escape", "Escape");
    await key("Escape", "Escape");
    await state("playing");
    checks.push("hud-keyboard-and-settings-speed-cycle");
    report.speedSamples = [];
    for (const speed of [1, 1.5, 2]) {
      const sample = await speedSample(speed);
      report.speedSamples.push(sample);
      assert.equal(sample.speed, speed);
      assert.equal(sample.draws, 75, "Canvas draws once per frame");
      assert.equal(sample.updates, sample.logicSteps);
      assert.equal(sample.invalidDt, 0, "All combat steps are exactly 1/60 second");
      assert.ok(sample.largest <= sample.cap);
      assert.ok(Math.abs(sample.simulationRatio - speed) < .15, "Simulation rate matches chosen speed");
      assert.ok(sample.fps >= 50 && sample.fps <= 70, `${speed}x renders near 60 FPS`);
    }
    const [normal, faster, fastest] = report.speedSamples;
    assert.ok(normal.stepsPerFrame < faster.stepsPerFrame && faster.stepsPerFrame < fastest.stepsPerFrame);
    checks.push("fixed-step-and-single-draw-at-all-speeds");
    await capture("06-gameplay");
    report.cappedFrames = await evaluate(`(async () => {
      const g = testGame;
      const before = __game.stepCapHits;
      const initialQuality = g.qualityScale;
      const steps = [];
      for (let i = 0; i < 8; i++) {
        g.last = performance.now() - 750;
        await new Promise(requestAnimationFrame);
        steps.push(__game.frameSteps);
      }
      await new Promise(requestAnimationFrame);
      return { hits: __game.stepCapHits - before, steps, after: __game.frameSteps,
        cap: __game.maxSubsteps, initialQuality, finalQuality: g.qualityScale };
    })()`);
    assert.ok(report.cappedFrames.cap >= 4 && report.cappedFrames.cap <= 8);
    assert.ok(report.cappedFrames.hits >= 6 && Math.max(...report.cappedFrames.steps) === report.cappedFrames.cap);
    assert.ok(report.cappedFrames.after < report.cappedFrames.cap, "Excess time is discarded");
    assert.ok(report.cappedFrames.finalQuality < report.cappedFrames.initialQuality, "Repeated cap hits reduce auto quality");
    checks.push("sub-step-cap-drops-backlog-and-reduces-quality");
    for (const speed of [1.5, 2]) {
      assert.ok(await evaluate(`(async () => {
      const g = testGame;
      const p = g.player;
      __game.setSpeed(${speed});
      g.enemyPool.clear();
      g.gems.clear();
      g.arsenal.shots.clear();
      g.enemyBullets.clear();
      const weapons = p.weapons;
      p.weapons = {};
      p.invuln = 0;
      const hp = p.hp;
      // Start outside the player's collision radius. One fixed step reaches the
      // center. A single 2/60 step would end outside the radius on the other side.
      g.enemyBullets.use({ x: p.x - 50, y: p.y, vx: 3000, vy: 0, r: 4, life: 1,
        damage: 7, type: 'blue', owner: 0 });
      g.director.credit = 1;
      AOS.Enemies.schedule(g, 0);
      const target = g.enemyPool.items[0];
      const kills = g.kills;
      target.x = p.x + 160;
      target.y = p.y;
      // Start and end outside the enemy radius while crossing it in one step.
      g.arsenal.shots.use({ type: 'bolt', id: 'code', x: p.x + 100, y: p.y, r: 3,
        life: 1, age: 0, vx: 7200, vy: 0, power: target.maxHp * 5, pierce: 0, knock: 0,
        hitIds: new Set(), evolved: false });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      p.weapons = weapons;
      p.invuln = 60;
      return g.settings.speed === ${speed} && p.hp < hp && g.kills === kills + 1;
    })()`), `${speed}x preserves enemy bullet and swept weapon collisions`);
    }
    checks.push("accelerated-projectile-collision-without-tunneling");
    await evaluate(`(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    })()`);
    await state("paused");
    await frozen("Visibility pause stops combat at 2x");
    await evaluate("delete document.hidden");
    await key("Escape", "Escape");
    await state("playing");
    checks.push("2x-visibility-pause-freezes-logic");
    await click('[data-action="pause"]');
    await state("paused");
    await frozen("Pause stops combat at 2x");
    assert.equal(await evaluate("document.querySelector('.pause-mode')?.textContent.trim()"), modeName);
    await capture("07-pause");
    await key("Escape", "Escape");
    await state("playing");
    await evaluate("__game.forceLevelUp(); __game.player.nextXp = Infinity");
    await state("levelup");
    await frozen("Level-up stops combat at 2x");
    await capture("08-levelup");
    const first = await evaluate("testGame.choices[0]");
    const draft = await evaluate("JSON.stringify(testGame.choices)");
    const levelTime = await evaluate("testGame.time");
    await key("Escape", "Escape");
    await state("paused");
    await key("Digit1", "1");
    assert.equal(await evaluate("testGame.time"), levelTime);
    await key("Escape", "Escape");
    await state("levelup");
    assert.equal(await evaluate("JSON.stringify(testGame.choices)"), draft);
    checks.push("pause-preserves-level-up");
    await key("Digit1", "1");
    await state("playing");
    assert.ok(await evaluate(`Boolean(__game.player.weapons[${JSON.stringify(first.id)}] || __game.player.passives[${JSON.stringify(first.id)}])`));
    assert.ok(await evaluate(`(() => {
      __game.forceLevelUp();
      __game.player.xp = __game.player.nextXp;
      const level = __game.player.level;
      const press = () => document.dispatchEvent(new KeyboardEvent("keydown", {
        key: "1", code: "Digit1", bubbles: true
      }));
      press();
      press();
      return testGame.state === "levelup" && __game.player.level === level + 1 &&
        !testGame.canChooseReward() && testGame.choices.length > 0;
    })()`), "A double activation cannot consume a second draft");
    await eventually("testGame.canChooseReward()");
    await key("Digit1", "1");
    await state("playing");
    checks.push("chained-draft-double-activation");
    await evaluate("__game.player.xp = 0; __game.player.nextXp = Infinity");
    await evaluate("testGame.spawnLoot('chest', __game.player.x, __game.player.y)");
    await eventually("__game.state === 'levelup' && testGame.reward === 'chest'");
    await frozen("Chest animation stops combat at 2x");
    assert.equal(await evaluate("testGame.choices.length"), 4);
    await key("Digit1", "1");
    assert.equal(await evaluate("__game.state"), "levelup", "Opening animation blocks premature choice");
    await capture("09a-chest-opening");
    await eventually("testGame.canChooseReward() && !document.querySelector('.chest-reveal')");
    await capture("09-four-choices");
    await click('[data-action="choice"][data-value="3"]');
    await state("playing");
    const quietCombat = () => evaluate(`(() => {
      window.openingWeapons = __game.player.weapons;
      __game.player.weapons = {};
      __game.player.invuln = 60;
      __game.player.nextXp = Infinity;
      testGame.arsenal.shots.clear();
    })()`);
    const classicMilestone = async (seconds, type) => {
      const setup = await evaluate(`(() => {
        __game.setTime(${seconds - 1});
        AOS.Enemies.schedule(testGame, 0);
        const before = testGame.boss?.type || null;
        __game.setTime(${seconds});
        AOS.Enemies.schedule(testGame, 0);
        const boss = testGame.boss;
        return { before, type: boss?.type, birth: boss?.birth, state: __game.state, maxHp: boss?.maxHp };
      })()`);
      assert.notEqual(setup.before, type, `The ${type} boss waits until ${seconds}s`);
      assert.equal(setup.type, type);
      assert.equal(setup.birth, seconds);
      assert.equal(setup.state, "playing");
      return setup;
    };
    if (classic) {
      await quietCombat();
      await evaluate("__game.setEnergy(90); AOS.Enemies.schedule(testGame, 0)");
      assert.equal(await evaluate("testGame.boss"), null, "Energy cannot spawn a classic boss");
      assert.equal(await evaluate("__game.energyPct"), 0);
      report.firstBoss = await classicMilestone(300, "blue");
      await eventually("document.querySelector('.classic-tick[data-milestone=\"300\"]').classList.contains('reached')");
      checks.push("classic-time-gates-5-minute-boss-and-hud-marker");
    } else {
      report.killEnergy = await evaluate(`(() => {
      const g = testGame;
      window.testKill = (type, elite = false) => {
        const current = new Set(g.enemyPool.items);
        const random = Math.random;
        g.director.credit = 1;
        try {
          // Sample the original enemy value even after variants unlock.
          Math.random = () => .55;
          AOS.Enemies.schedule(g, 0);
        } finally {
          Math.random = random;
        }
        const target = g.enemyPool.items.find(enemy => !enemy.boss && !enemy.variant && !enemy.fragment && !current.has(enemy));
        target.type = type;
        target.elite = elite;
        const before = g.energyPct;
        g.damage(target, target.maxHp * 5, 'code');
        return g.energyPct - before;
      };
      return { bug: testKill('bug'), ghost: testKill('ghost'), syntax: testKill('syntax'), elite: testKill('bug', true) };
    })()`);
      const { bug, ghost, syntax, elite } = report.killEnergy;
      assert.ok([bug, ghost, syntax, elite].every((award, i) => Math.abs(award - [.014, .022, .04, .168][i]) < 1e-8));
      checks.push("enemy-tiers-and-elite-kills-grant-original-energy-values");
      await quietCombat();
      await evaluate("__game.setTime(901); __game.setEnergy(29.9)");
      await eventually("testGame.time > 901.1");
      assert.equal(await evaluate("testGame.boss"), null, "Elapsed time never triggers a boss or win");
      const blue = await evaluate("__game.setEnergy(30); testGame.energyPct");
      assert.equal(blue, 30);
      await eventually("testGame.boss?.type === 'blue' && Number(document.querySelector('.energy-track').getAttribute('aria-valuenow')) === 30");
      checks.push("elapsed-time-is-secondary-and-30-percent-spawns-blue");
    }
    if (!mobile) {
      await eventually("testAudio.targets[4] === 0 && testAudio.targets[5] === 1");
      const tones = await evaluate("testAudio.tones");
      await eventually("testAudio.tones > " + tones);
      checks.push("synthesized-title-battle-boss-and-audio-settings");
    }
    await evaluate(`(() => {
      __game.player.weapons = openingWeapons;
      for (const id of Object.keys(AOS.WeaponDefs).slice(0, 6)) AOS.Upgrades.apply(testGame, { kind: "weapon", id });
      for (const id of Object.keys(AOS.Passives).slice(0, 6)) AOS.Upgrades.apply(testGame, { kind: "passive", id });
    })()`);
    await capture("10-boss");
    assert.ok(await evaluate(`(() => {
      const gear = document.querySelector(".hud-player").getBoundingClientRect();
      const bar = document.querySelector(".boss-health").getBoundingClientRect();
      return gear.bottom < bar.top || gear.right < bar.left || bar.right < gear.left;
    })()`), "Boss health does not cover full inventory");
    await eventually(`document.querySelector('.hud-threat').textContent === '威脅等級 3' &&
      document.querySelector('.hud-threat-toast').textContent === '威脅等級 3' && !document.querySelector('.boss-notice').hidden`);
    assert.ok(await evaluate(`(() => {
      const toast = document.querySelector('.hud-threat-toast').getBoundingClientRect();
      const boss = document.querySelector('.boss-health').getBoundingClientRect();
      const banner = document.querySelector('.boss-notice').getBoundingClientRect();
      return toast.bottom <= Math.min(boss.top, banner.top) && toast.x >= 0 && toast.right <= innerWidth;
    })()`), "The tier toast fits above boss health and the boss announcement");
    await capture("10a-threat");
    checks.push("threat-toast-and-boss-announcement-visible-together");
    await evaluate("__game.player.invuln = 0; testGame.hurt(__game.player.maxHp * 2)");
    await state("gameover");
    assert.equal(await evaluate("document.querySelector('.result-mode')?.textContent.trim()"), modeName);
    const lossStats = await evaluate("Array.from(document.querySelectorAll('.result-stats span'), node => node.textContent.trim())");
    assert.ok(lossStats.includes("存活時間") && lossStats.includes("擊倒數"));
    assert.equal(lossStats.includes("除錯能量"), !classic);
    const recordedLoss = await evaluate("testGame.save.records.office");
    if (classic) {
      assert.ok(recordedLoss.classic.time >= 300 && recordedLoss.classic.kills > 0);
      assert.deepEqual(recordedLoss.energy, energyRecord);
    } else {
      assert.ok(recordedLoss.energy.energy >= 30 && recordedLoss.energy.energy < 100 && !recordedLoss.energy.clearTime);
      assert.deepEqual(recordedLoss.classic, classicRecord);
    }
    await capture("11-gameover");
    await click('[data-action="restart"]');
    await eventually("__game.state === 'playing' && testGame.time < 5 && __game.player.level === 1");
    assert.equal(await evaluate("__game.mode"), mode);
    await capture("12-restart");
    await quietCombat();
    if (classic) {
      await classicMilestone(300, "blue");
      const owner = await evaluate(`(() => {
        const id = testGame.boss.id;
        testGame.enemyBullets.use({ x: 1500, y: 1500, vx: 0, vy: 0, r: 6, life: 60, damage: 10, owner: id });
        return id;
      })()`);
      report.classicMilestones = [await classicMilestone(600, "zombie"), await classicMilestone(900, "prod")];
      assert.ok(await evaluate("!testGame.enemyBullets.items.some(item => item.owner === " + owner + ")"));
      await eventually("Array.from(document.querySelectorAll('.classic-tick.reached')).length === 3");
      checks.push("10-and-15-minute-bosses-replace-and-clear-hazards");
      checks.push("15-minute-final-boss-gates-classic-victory");
    } else {
      await evaluate("__game.setTime(615); __game.setEnergy(59.9)");
      const blueBefore = await eventually("testGame.boss?.type === 'blue' && testGame.time > 615.1 && testGame.boss.id");
      assert.ok(blueBefore, "Crossing 30% with a setEnergy jump still reaches the blue milestone");
      await evaluate("__game.setEnergy(60)");
      await eventually("testGame.boss?.type === 'zombie'");
      const replaced = await evaluate(`(() => {
        const id = testGame.boss.id;
        testGame.enemyBullets.use({ x: 1500, y: 1500, vx: 0, vy: 0, r: 6, life: 60, damage: 10, owner: id });
        __game.setEnergy(89.9);
        return id;
      })()`);
      await wait(140);
      assert.equal(await evaluate("testGame.boss?.id"), replaced, "Zombie remains until 90%");
      await evaluate("__game.setEnergy(90)");
      await eventually("testGame.boss?.type === 'prod'");
      assert.ok(await evaluate("!testGame.enemyBullets.items.some(item => item.owner === " + replaced + ")"));
      const slowed = await evaluate("testKill('bug')");
      report.killEnergy.finalBossBug = slowed;
      assert.ok(Math.abs(slowed - .0021) < 1e-8, "The final boss heavily reduces regular kill energy");
      await evaluate("__game.setEnergy(99.99); testKill('syntax')");
      assert.ok(await evaluate("__game.state === 'playing' && testGame.energyPct < 100"), "Normal kills cannot finish the clear");
      checks.push("60-and-90-percent-bosses-replace-and-clear-hazards");
      checks.push("final-boss-energy-penalty-and-win-gate");
    }
    await evaluate("testGame.openReward('chest')");
    const opening = await evaluate("testGame.chestAnim");
    await key("Escape", "Escape");
    await state("paused");
    assert.ok(await evaluate(`(() => {
      const hp = testGame.boss.hp;
      const time = testGame.time;
      testGame.damage(testGame.boss, hp * 10, "code");
      testGame.hurt(__game.player.maxHp * 10);
      testGame.update(1 / 60);
      return testGame.boss.hp === hp && testGame.time === time && __game.player.hp > 0;
    })()`), "Combat cannot resolve while a reward is suspended");
    await key("Escape", "Escape");
    await state("levelup");
    assert.equal(await evaluate("testGame.chestAnim"), opening);
    assert.equal(await evaluate("testGame.reward"), "chest");
    await eventually("testGame.canChooseReward()");
    await key("Digit1", "1");
    await state("playing");
    checks.push("boss-freezes-through-chest-and-pause");
    const phaseCombat = await evaluate(`(() => {
      const game = testGame;
      const started = game.time;
      const history = new Set();
      for (let i = 0; i < 600 && game.boss; i++) {
        const boss = game.boss;
        const previous = boss.attack;
        game.update(1 / 60);
        if (boss.attack > previous) history.add(boss.phase);
        game.damage(boss, boss.maxHp * 2, "code");
      }
      return { started, phases: [...history] };
    })()`);
    assert.deepEqual(phaseCombat.phases, [1, 2, 3]);
    await state("victory");
    assert.equal(await evaluate("document.querySelector('.result-mode')?.textContent.trim()"), modeName);
    report.victory = await evaluate(`({ time: testGame.clearTime, energy: testGame.energyPct,
      stats: Array.from(document.querySelectorAll('.result-stats span'), node => node.textContent.trim()) })`);
    assert.ok(report.victory.time >= (classic ? 900 : 615) && report.victory.time <= phaseCombat.started + 10.01);
    assert.equal(report.victory.energy, classic ? 0 : 100);
    assert.ok(report.victory.stats.includes("通關時間"));
    assert.equal(report.victory.stats.includes("除錯能量"), !classic);
    await frozen("Victory stops combat at 2x");
    await capture("13-victory");
    await click('[data-action="endless"]');
    await eventually("__game.state === 'playing' && testGame.endless");
    if (classic) {
      const blue = await classicMilestone(1200, "blue");
      assert.equal(await evaluate("testGame.director.mobTier.tier"), 9);
      const zombie = await classicMilestone(1500, "zombie");
      assert.equal(await evaluate("testGame.director.mobTier.tier"), 11);
      assert.ok(blue.maxHp > report.firstBoss.maxHp);
      assert.ok(zombie.maxHp > blue.maxHp);
      report.endless = [blue, zombie];
      checks.push("classic-endless-spawns-stronger-bosses-every-five-minutes");
    } else {
      assert.equal(await evaluate("testGame.energyLoop"), 1);
      assert.ok(await evaluate("testGame.energyPct < 30"));
      await eventually("testGame.director.mobTier.tier === 8");
      await evaluate("__game.setEnergy(30)");
      await eventually("testGame.boss?.type === 'blue' && testGame.boss.maxHp > AOS.EnemyDefs.blue.hp");
      assert.equal(await evaluate("testGame.director.mobTier.tier"), 10);
      checks.push("endless-energy-loop-spawns-stronger-repeat-boss");
    }
    await send("Page.reload");
    await state("title");
    const stored = await evaluate("testGame.save");
    const officeRecords = stored.records.office;
    assert.ok(stored.points > 0 && officeRecords[mode].kills > 0 && officeRecords[mode].score > 0);
    assert.equal(officeRecords[mode].wins, 1);
    assert.deepEqual(stored.records.server, emptyMapRecords);
    if (classic) {
      assert.ok(officeRecords.classic.time >= 900);
      assert.deepEqual(officeRecords.energy, energyRecord);
    } else {
      const { energy, clearTime, time } = officeRecords.energy;
      assert.ok(time >= 901 && clearTime >= 615 && clearTime < time);
      assert.equal(energy, 100);
      assert.deepEqual(officeRecords.classic, classicRecord);
    }
    assert.equal(stored.settings.speed, 2);
    assert.equal(stored.settings.mode, mode);
    assert.equal(stored.version, 9);
    assert.equal(stored.settings.map, "office");
    checks.push("mode-specific-records-and-speed-persist");
    await send("Page.navigate", { url: gameUrl + "?autostart=1&char=2&debug=1&mode=" + otherMode });
    await eventually(`location.search.includes('autostart=1') && window.__game?.state === 'playing' &&
      __game.mode === ${JSON.stringify(otherMode)} && testGame.charIndex === 2 && !document.querySelector('.fps-meter').hidden`);
    await evaluate("__game.grantMeta(500); __game.openShop()");
    await eventually("__game.state === 'title' && document.querySelector('.shop-pane') && testGame.save.points >= 500");
    checks.push("autostart-mode-character-debug-and-shop-hooks");
    if (!mobile) {
      const points = await evaluate("testGame.save.points");
      const alternate = await browser.send("Target.createTarget", { url: "about:blank", background: true });
      try {
        const tab = await browser.send("Target.attachToTarget", { targetId: alternate.targetId, flatten: true });
        const sendAlternate = (method, params) => browser.send(method, params, tab.sessionId);
        await sendAlternate("Runtime.enable");
        await sendAlternate("Log.enable");
        await sendAlternate("Page.addScriptToEvaluateOnNewDocument", { source: `
          // Keep a deliberately stale in-memory snapshot in this tab.
          window.addEventListener("storage", event => event.stopImmediatePropagation(), true);
        ` });
        await sendAlternate("Page.navigate", { url: gameUrl });
        const alternateEval = async expression => {
          const response = await sendAlternate("Runtime.evaluate", { expression, returnByValue: true });
          assert.equal(response.exceptionDetails, undefined);
          return response.result.value;
        };
        const alternateReady = Date.now() + 10000;
        while (Date.now() < alternateReady && !(await alternateEval("window.__game?.state === 'title'"))) await wait(60);
        assert.equal(await alternateEval("__game.state"), "title");
        await evaluate("__game.grantMeta(173); testGame.changeSetting('music', .41)");
        assert.equal(await alternateEval("__game.grantMeta(89)"), points + 262);
        await eventually("testGame.save.points === " + (points + 262));
        await evaluate("__game.grantMeta(27)");
      } finally {
        await browser.send("Target.closeTarget", { targetId: alternate.targetId });
      }
      assert.deepEqual(await evaluate(`(() => {
        const save = JSON.parse(localStorage.getItem(AOS.Save.key));
        return [save.points, save.settings.music];
      })()`), [points + 289, .41]);
      checks.push("stale-tab-preserves-points-and-settings");
    }
    await evaluate(`__game.start(0, ${JSON.stringify(mode)}); testGame.openReward('chest'); testGame.pause()`);
    assert.equal(await evaluate("__game.mode"), mode);
    await click('[data-action="restart"]');
    await eventually("testGame.state === 'playing' && testGame.reward === '' && testGame.chestAnim === 0 && !document.querySelector('.chest-reveal')");
    checks.push("restart-interrupts-chest-animation");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert.ok(await evaluate(`(() => {
      testGame.openReward("chest");
      return testGame.canChooseReward() && !document.querySelector(".chest-reveal");
    })()`));
    await key("Digit1", "1");
    await state("playing");
    await send("Emulation.setEmulatedMedia", { features: [] });
    checks.push("reduced-motion-chest-is-immediate");
    report.threat = await evaluate(`(() => {
      const g = testGame;
      const classic = ${classic};
      g.start(0, ${JSON.stringify(mode)});
      g.player.weapons = {};
      g.player.nextXp = Infinity;
      g.player.invuln = 30;
      const thresholds = classic ? [150, 300, 450, 600, 750, 900] : [15, 30, 45, 60, 75, 90];
      if (!classic) g.setTime(900);
      g.director.nextPressure = g.director.nextScanner = Infinity;
      const step = value => {
        if (classic) g.setTime(value);
        else g.setEnergy(value);
        AOS.Enemies.schedule(g, 0);
        return g.director.mobTier.tier;
      };
      const initial = step(0);
      g.director.credit = 1;
      AOS.Enemies.schedule(g, 0);
      const existing = g.enemyPool.items.find(enemy => !enemy.boss);
      const initialDamage = existing.mob.dmg;
      const hits = thresholds.map(at => ({ before: step(at - .01), at: step(at) }));
      const retainedTier = existing.mob.tier;
      for (const enemy of g.enemyPool.items.slice().reverse()) if (!enemy.boss) g.enemyPool.remove(enemy);
      g.director.credit = 0;
      const rateSample = 1 / 60;
      AOS.Enemies.schedule(g, rateSample);
      const rate = g.director.credit / rateSample;
      const random = Math.random;
      try {
        Math.random = () => .68;
        g.director.credit = 1;
        g.director.nextElite = g.time;
        AOS.Enemies.schedule(g, 0);
      } finally {
        Math.random = random;
      }
      const p = g.player;
      const mobs = g.enemyPool.items.filter(e => !e.boss);
      for (const e of mobs) e.cooldown = Infinity;
      const stats = mobs.map(e => {
        e.x = p.x + 100;
        e.y = p.y;
        e.cooldown = 0;
        AOS.Enemies.move(g, 1 / 60);
        const projectile = g.enemyBullets.items[0]?.damage;
        e.cooldown = Infinity;
        g.enemyBullets.clear();
        e.x = p.x;
        e.y = p.y;
        p.invuln = 0;
        p.hp = p.maxHp;
        g.grid.rebuild([e]);
        AOS.Enemies.hazards(g, 1 / 60);
        return { type: e.type, elite: e.elite, hp: e.hp, maxHp: e.maxHp, projectile, contact: p.maxHp - p.hp };
      });
      p.invuln = 10;
      return { initial, initialDamage, hits, retainedTier, rate,
        normal: stats.find(e => !e.elite), elite: stats.find(e => e.elite) };
    })()`);
    assert.equal(report.threat.initial, 1);
    assert.ok(report.threat.initialDamage >= 1, "Tier-one enemies retain at least their base damage");
    assert.deepEqual(report.threat.hits, Array.from({ length: 6 }, (_, i) => ({ before: i + 1, at: i + 2 })));
    assert.equal(report.threat.retainedTier, 1);
    assert.ok(report.threat.rate > (classic ? 9.72 : 9.41625), "Tier-seven density increases from Pass 4");
    const lateHp = classic ? 2.95 : 2.80;
    const lateDmg = classic ? 2.02 : 1.90;
    for (const sample of [report.threat.normal, report.threat.elite]) {
      assert.equal(sample.type, "popup");
      assert.ok(sample.maxHp >= 57 * lateHp * (sample.elite ? 8 : 1));
      assert.equal(sample.hp, sample.maxHp);
      assert.ok(Math.abs(sample.projectile - 15 * lateDmg) < 1e-8);
      assert.ok(Math.abs(sample.contact - 15 * lateDmg * (sample.elite ? 1.35 : 1)) < 1e-8);
    }
    checks.push("every-main-threat-gate-and-spawn-time-tier", "tier-seven-spawn-hp-contact-and-projectile-scaling");
    await evaluate("testGame.setTime(testGame.director.tierNoticeUntil + .01)");
    await eventually("document.querySelector('.hud-threat-toast').textContent === '' && document.querySelector('.hud-threat').textContent === '威脅等級 7'");
    checks.push("threat-toast-expires-and-hud-keeps-current-tier");
    await evaluate(`window.item2 = (${variantFixture.toString()})(${JSON.stringify(mode)}); true`);
    report.variants = await evaluate(`(() => {
      const { g, E, setup, spawn, move, rolls } = item2;
      const ids = Object.keys(rolls);
      const early = [1, 2, 3].map(tier => {
        setup(tier);
        return ids.map(id => spawn(rolls[id], 100, 0).variant?.id ?? null);
      });
      const samples = ids.map(id => {
        setup(4);
        const base = spawn(.99, 100, 0);
        const baseHp = base.maxHp;
        g.damage(base, 1e6, "code");
        const baseXp = g.gems.items.filter(gem => gem.type === "gem").at(-1).value;
        const e = spawn(rolls[id], 100, 0);
        const before = g.energy;
        g.damage(e, 1e6, "code");
        return { id: e.variant?.id, tier: e.mob.tier, hp: e.maxHp, baseHp, baseXp,
          xp: g.gems.items.filter(gem => gem.type === "gem").at(-1).value,
          energy: g.energy - before };
      });
      const recycled = spawn(.99, 100, 0);
      const resetFields = !recycled.variant && !recycled.fragment && !recycled.armorHits && !recycled.burstLeft && !recycled.variantMet;
      setup(4);
      const tierFourCap = Array.from({ length: 24 }, () => spawn(0, 200, 0)).filter(e => e.variant).length;
      setup(4);
      const chanceFour = !!spawn(.16, 200, 0).variant;
      setup(6);
      const chanceSix = !!spawn(.16, 200, 0).variant;
      setup(7);
      g.endless = true;
      if (${classic}) g.setTime(1500);
      else g.energy = 2 * AOS.Energy.full + 90 * AOS.Energy.perPercent;
      g.director.nextBoss = ${classic ? 5 : 9};
      E.schedule(g, 0);
      const tier = g.director.mobTier.tier;
      const chanceEndless = !!spawn(.27, 200, 0).variant;
      const endlessCap = Number(chanceEndless) + Array.from({ length: 25 }, () => spawn(0, 200, 0)).filter(e => e.variant).length;
      setup(7, true);
      const boss = { type: g.boss.type, hp: g.boss.maxHp, variant: Boolean(g.boss.variant), fragment: g.boss.fragment };
      const e = spawn(0, 200, 0);
      const before = g.energy;
      g.damage(e, 1e6, "code");
      return { early, samples, resetFields, tierFourCap, chanceFour, chanceSix, tier, chanceEndless, endlessCap, boss, finalEnergy: g.energy - before };
    })()`);
    const variants = report.variants;
    assert.deepEqual(variants.early, Array.from({ length: 3 }, () => Array(4).fill(null)));
    assert.deepEqual(variants.samples.map(e => [e.id, e.tier]), ["armor", "dash", "split", "burst"].map(id => [id, 4]));
    assert.ok(variants.resetFields);
    assert.equal(variants.tierFourCap, 8);
    assert.deepEqual([variants.chanceFour, variants.chanceSix, variants.chanceEndless], [false, true, true]);
    assert.equal(variants.tier, classic ? 11 : 21);
    assert.equal(variants.endlessCap, 18);
    checks.push("variants-gated-at-tier-four-and-gain-chance-and-cap-in-endless", "variant-fields-reset-on-pool-reuse");
    for (const [i, e] of variants.samples.entries()) {
      assert.ok(e.baseHp >= 18 * 1.82);
      assert.ok(Math.abs(e.hp - e.baseHp * [1.08, 1.06, 1.06, 1.08][i]) < 1e-8);
      assert.ok(Math.abs(e.xp - e.baseXp * [1.25, 1.20, 1.20, 1.25][i]) < 1e-8);
      assert.equal(e.energy, classic ? 0 : [161, 157, 157, 161][i]);
    }
    assert.deepEqual(variants.boss, { type: "prod", hp: 24500 * await evaluate("testGame.difficulty.bossHp"), variant: false, fragment: false });
    assert.equal(variants.finalEnergy, classic ? 0 : 24);
    checks.push("variant-hp-xp-and-energy-stack-with-tier-and-final-boss-reduction", "tier-seven-final-boss-retains-base-hp-and-has-no-variant");

    report.variantBehavior = await evaluate(`(() => {
      const { g, E, setup, spawn, move, rolls } = item2;
      setup(4);
      let e = spawn(rolls.armor, 100, 0);
      const armor = Array.from({ length: 5 }, () => {
        e.pushX = 0;
        return { damage: g.damage(e, 4, "code", 10), armorHits: e.armorHits, push: e.pushX };
      });
      setup(4);
      e = spawn(rolls.dash, 110, 0);
      e.cooldown = 0;
      move(1);
      const dash = { warning: e.windup, reach: E.attackReach(e), aim: e.aim };
      g.player.y = 110;
      move(39);
      dash.before = e.rush;
      move(12);
      Object.assign(dash, { rush: e.rush, lockedAim: e.aim, vx: e.vx, vy: e.vy });
      g.player.x = e.x;
      g.player.y = e.y;
      g.player.invuln = 0;
      g.grid.rebuild([e]);
      E.hazards(g, 1 / 60);
      dash.contact = g.player.maxHp - g.player.hp;
      setup(4);
      e = spawn(rolls.burst, 120, 0);
      e.cooldown = 0;
      move(1);
      const burst = { warning: e.windup, before: 0, shotFrames: [] };
      g.player.y = 110;
      move(41);
      burst.before = g.enemyBullets.items.length;
      for (let i = 0; i < 35; i++) {
        const n = g.enemyBullets.items.length;
        move(1);
        if (g.enemyBullets.items.length > n) burst.shotFrames.push(i);
      }
      burst.shots = g.enemyBullets.items.map(b => ({ angle: Math.atan2(b.vy, b.vx), damage: b.damage, owner: b.owner }));
      burst.owner = e.id;
      setup(4);
      // Energy tier 4 now uses the earlier wave after the unlock retune.
      e = spawn(rolls.split, 100, 0, g.mode.id === "classic" ? .40 : .50);
      const parentType = e.type;
      g.damage(e, 1e6, "code");
      const deferred = g.enemyPool.items.length === 0;
      E.schedule(g, 0);
      const firstPair = g.enemyPool.items.filter(enemy => enemy.fragment);
      const fragmentStats = firstPair.map(f => ({ type: f.type, hp: f.maxHp, variant: Boolean(f.variant) }));
      firstPair[0].x = firstPair[0].y = 0;
      g.grid.rebuild(firstPair);
      g.player.invuln = 0;
      E.hazards(g, 1 / 60);
      const birthSafe = g.player.hp === g.player.maxHp;
      g.time += .34;
      E.hazards(g, 1 / 60);
      const fragmentContact = g.player.maxHp - g.player.hp;
      const parents = Array.from({ length: 7 }, () => spawn(rolls.split, 100, 0));
      for (const parent of parents) g.damage(parent, 1e6, "code");
      E.schedule(g, 0);
      const fragments = g.enemyPool.items.filter(enemy => enemy.fragment);
      const before = [g.energy, g.gems.items.length, g.kills];
      for (const f of fragments) g.damage(f, 1e6, "code");
      const after = [g.energy, g.gems.items.length, g.kills];
      return { armor, dash, burst, split: { parentType, deferred, fragmentStats, birthSafe, fragmentContact, count: fragments.length, before, after } };
    })()`);
    const { armor, dash, burst, split } = report.variantBehavior;
    const tierDamage = classic ? 1.35 : 1.32;
    assert.deepEqual(armor.map(e => e.damage), [2, 2, 2, 2, 4]);
    assert.deepEqual(armor.map(e => e.armorHits), [3, 2, 1, 0, 0]);
    assert.deepEqual(armor.map(e => e.push), [5.2, 5.2, 5.2, 5.2, 26]);
    checks.push("armor-halves-four-hits-and-resists-knockback-until-shell-breaks");
    assert.equal(dash.warning, .68);
    assert.equal(dash.before, 0);
    assert.ok(dash.reach > 140 && dash.rush > 0 && dash.vx < -300 && Math.abs(dash.vy) < 25);
    assert.equal(dash.aim, dash.lockedAim);
    assert.ok(Math.abs(dash.contact - 10 * tierDamage * 1.06) < 1e-8);
    checks.push("dash-locks-aim-telegraphs-and-bursts-with-tiered-contact");
    assert.equal(burst.warning, .72);
    assert.equal(burst.before, 0);
    assert.equal(burst.shotFrames.length, 3);
    assert.ok(burst.shotFrames.slice(1).every((frame, i) => frame - burst.shotFrames[i] === 9));
    for (const [i, shot] of burst.shots.entries()) {
      assert.ok(Math.abs(shot.angle - Math.PI - [-.1, 0, .1][i]) < 1e-8 || Math.abs(shot.angle + Math.PI - [-.1, 0, .1][i]) < 1e-8);
      assert.ok(Math.abs(shot.damage - 10 * tierDamage * .68) < 1e-8);
      assert.equal(shot.owner, burst.owner);
    }
    checks.push("burst-telegraphs-three-locked-shots-with-tiered-damage");
    assert.equal(split.parentType, "leak");
    assert.equal(split.deferred, true);
    assert.equal(split.birthSafe, true);
    assert.ok(Math.abs(split.fragmentContact - 9 * tierDamage * .55) < 1e-8);
    assert.equal(split.count, 12);
    assert.equal(split.fragmentStats.length, 2);
    for (const f of split.fragmentStats) assert.ok(f.type === "leakling" && !f.variant && Math.abs(f.hp - 16 * 1.82 * .75) < 1e-8);
    assert.deepEqual(split.before, split.after);
    checks.push("split-replaces-natural-split-and-caps-deferred-reward-free-fragments");

    const notices = await evaluate(`(() => {
      const { g, setup, spawn, move, rolls } = item2;
      setup(4);
      const e = spawn(rolls.armor, -2000, 0);
      move(2);
      const offscreen = g.director.variantSeen.size;
      const edge = g.height < 480 && g.width > g.height ? 184 : 92;
      e.x = -edge;
      e.y = -105;
      spawn(rolls.dash, edge, -97).cooldown = 0;
      spawn(rolls.split, -81, 66);
      spawn(rolls.burst, 89, 82).cooldown = 0;
      move(2);
      g.hitStop = 3;
      g.ui.render();
      return { offscreen, first: document.querySelector('.hud-variant-toast').textContent, queue: g.director.variantQueue.map(v => v.id) };
    })()`);
    assert.deepEqual(notices, { offscreen: 0, first: "新威脅：裝甲 Bug", queue: ["dash", "split", "burst"] });
    await capture("variants-lineup");
    assert.deepEqual(await evaluate(`(() => {
      const { g, spawn, move, rolls } = item2;
      spawn(rolls.armor, 92, 32);
      const notices = [];
      for (let i = 0; i < 4; i++) {
        g.time = g.director.variantNoticeUntil;
        move(1);
        g.ui.render();
        notices.push(document.querySelector('.hud-variant-toast').textContent);
      }
      return notices;
    })()`), ["新威脅：超頻 Bug", "新威脅：分裂 Bug", "新威脅：連射 Bug", ""]);
    checks.push("each-first-visible-variant-queues-one-toast-per-run");
    await evaluate("testGame.toTitle()");
    await click('.desk-nav [data-action="collection"]');
    await click('.catalog-tab[data-value="enemies"]');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.catalog-card.known h3'), e => e.textContent).filter(title => title.endsWith(' Bug'))`),
      ["裝甲 Bug", "超頻 Bug", "分裂 Bug", "連射 Bug"]);
    checks.push("first-encounters-unlock-four-enemy-codex-entries");
    const initial = await evaluate(`(() => {
      const { g, setup, spawn } = item2;
      setup(7, true);
      const p = g.player;
      g.setSpeed(2);
      const special = [.02, .08, .13, .19];
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6 + .32;
        const dist = 146 + (i % 4) * 18;
        const e = spawn(special[i % 4], Math.cos(angle) * dist, Math.sin(angle) * dist);
        e.cooldown = .04 + (i % 3) * .21;
      }
      for (let i = 0; i < 64; i++) {
        const angle = i * 2.39996;
        const distance = 90 + i * 2.9;
        spawn(.99, p.x + Math.cos(angle) * distance, p.y + Math.sin(angle) * distance, (i * .19) % 1);
      }
      const variants = g.enemyPool.items.filter(e => e.variant);
      const firstSplit = variants.find(e => e.variant.id === "split");
      g.damage(firstSplit, 1e6, "code");
      for (const id of ["pulse", "laser", "cloud", "coffee"]) {
        for (let lv = 0; lv < 5; lv++) AOS.Upgrades.apply(g, { kind: "weapon", id });
      }
      return { initialEnemies: g.enemyPool.items.length, initialVariants: variants.length - 1, mobTier: g.director.mobTier.tier };
    })()`);
    assert.ok(initial.initialEnemies >= 76);
    assert.equal(initial.initialVariants, 11);
    assert.equal(initial.mobTier, 7);
    report.crowd = { ...initial, ...await speedSample(2) };
    assert.ok(report.crowd.fps >= 50 && report.crowd.fps <= 70 && report.crowd.speed === 2);
    assert.ok(report.crowd.averageEnemies >= 40, "The FPS sample contains a sustained crowd");
    assert.ok(report.crowd.peakVariants >= 8 && report.crowd.peakFragments >= 2 && report.crowd.peakBurstBullets >= 3,
      "The FPS sample includes active variants, split fragments, and burst fire: " + JSON.stringify(report.crowd));
    if (mobile && width > height) {
      assert.ok(await evaluate("document.querySelector('.boss-health').getBoundingClientRect().bottom < innerHeight / 2"),
        "The boss health bar leaves the player visible during the tier toast in landscape");
    }
    // A critical hit intentionally consumes fixed steps for hit-stop without calling update.
    assert.ok(Math.abs(report.crowd.frameStepRatio - 2) < .15, "Dense combat still receives fixed steps at 2x");
    await capture("variants-crowd");
    checks.push("2x-crowd-with-variants-fragments-and-bursts-renders-near-60-fps");
    await evaluate(`(() => {
      const g = testGame;
      g.commitSave(save => {
        for (const record of Object.values(save.records.office)) record.endlessMilestone = 0;
      });
      const jump = value => g.mode.id === "classic" ? g.setTime(value) : g.setEnergy(value);
      const finishBoss = () => {
        Object.assign(g.boss, { phase: 3, phaseReady: 0 });
        g.damage(g.boss, g.boss.maxHp * 10, "code");
      };
      const snapshot = () => ({ count: g.endlessMilestones?.count ?? 0, points: g.endlessMilestonePoints,
        damagePercent: g.endlessMilestones?.damagePercent ?? 0, hp: g.player.hp / g.player.maxHp,
        best: g.save.records.office[g.mode.id].endlessMilestone });
      window.item3 = { jump, finishBoss, snapshot };
    })()`);
    if (classic) {
      const lateClear = await evaluate(`(() => {
        const { g, setup } = item2;
        const { finishBoss, snapshot } = item3;
        return [1259.99, 1260, 1530].map(time => {
          setup(7, true);
          g.step = () => {};
          g.time = time;
          g.update(0);
          const before = { boss: g.boss.type, points: snapshot().points };
          finishBoss();
          g.continueEndless();
          g.update(0);
          return { before, target: g.endlessMilestones.next, count: snapshot().count, boss: g.boss.type };
        });
      })()`);
      const before = { boss: "prod", points: 0 };
      assert.deepEqual(lateClear, [
        { before, target: 1260, count: 0, boss: "blue" },
        { before, target: 1440, count: 0, boss: "blue" },
        { before, target: 1620, count: 0, boss: "zombie" }
      ]);
      report.lateClassicClear = lateClear;
      checks.push("late-classic-clear-joins-future-milestones-and-current-boss-cycle");
    }
    const beforeContinue = await evaluate(`(() => {
      const { g, setup } = item2;
      const { finishBoss, snapshot } = item3;
      setup(7, true);
      g.step = () => {};
      g.setSpeed(1);
      g.changeSetting("muted", false);
      g.changeSetting("music", 0);
      g.changeSetting("sfx", .4);
      const before = [g.state, document.querySelector(".hud-next-milestone").hidden, snapshot().points];
      finishBoss();
      return { before, state: g.state, best: snapshot().best,
        hidden: document.querySelector(".hud-next-milestone").hidden,
        breakdown: document.querySelector(".result-stats").textContent.includes("里程碑") };
    })()`);
    assert.deepEqual(beforeContinue, { before: ["playing", true, 0], state: "victory", best: 0, hidden: true, breakdown: false });
    checks.push("milestone-progress-rewards-and-breakdown-hidden-before-continuation");
    await click('[data-action="endless"]');
    const firstTarget = classic ? "18:00" : "50%";
    await eventually(`testGame.endless && !document.querySelector(".hud-next-milestone").hidden &&
      document.querySelector(".hud-milestone-target").textContent === "${firstTarget}"`);
    assert.equal(await evaluate("item3.snapshot().count"), 0);
    const firstMilestone = await evaluate(`(() => {
      const { g, classic, spawn } = item2;
      const { jump, snapshot } = item3;
      const p = g.player;
      p.hp = p.maxHp * .5;
      p.stats.regen = 0;
      jump(classic ? 1079.99 : 49.99);
      g.update(0);
      const before = snapshot();
      const e = spawn(.99, 120, 0);
      const damageBefore = g.damage(e, 10, "code");
      g.gems.clear();
      const chest = g.spawnLoot("chest", 900, 0);
      while (g.gems.free.length) g.spawnLoot("gem", 900, 0).pulled = true;
      const tones = window.testAudio?.tones;
      jump(classic ? 1080 : 50);
      g.update(0);
      const toneCount = tones == null ? null : testAudio.tones - tones;
      g.announce("enemy.blue.name", "boss.appearance", 6);
      const supply = g.gems.items.find(item => item.type === "supply");
      return { before, after: snapshot(), state: g.state, toneCount,
        damageMultiplier: g.damage(e, 10, "code") / damageBefore,
        supply: supply && [supply.x - p.x, supply.y - p.y],
        poolFull: g.gems.free.length === 0, chestRetained: chest.type === "chest" && chest.slot >= 0 };
    })()`);
    assert.deepEqual(firstMilestone.before, { count: 0, points: 0, damagePercent: 0, hp: .5, best: 0 });
    assert.deepEqual(firstMilestone.after, { count: 1, points: 60, damagePercent: 3, hp: .8, best: 1 });
    assert.equal(firstMilestone.state, "playing");
    assert.ok(Math.abs(firstMilestone.damageMultiplier - 1.03) < 1e-8);
    assert.deepEqual(firstMilestone.supply, [40, 0]);
    assert.ok(firstMilestone.poolFull && firstMilestone.chestRetained);
    if (!mobile) assert.equal(firstMilestone.toneCount, 4, "Milestone plays its four synthesized notes");
    checks.push("first-milestone-awards-points-heal-damage-and-pooled-supply-at-threshold");
    const nextTarget = classic ? "21:00" : "100%";
    await eventually(`document.querySelector(".milestone-notice strong").textContent === "無盡里程碑 1" &&
      document.querySelector(".hud-milestone-target").textContent === "${nextTarget}"`);
    assert.ok(await evaluate(`(() => {
      const banner = document.querySelector(".milestone-notice");
      const box = banner.getBoundingClientRect();
      const boss = document.querySelector(".boss-notice");
      return !banner.hidden && !boss.hidden && getComputedStyle(banner).pointerEvents === "none" &&
        box.width > 0 && box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
        box.top >= boss.getBoundingClientRect().bottom;
    })()`), "Celebration and boss notice fit together without covering each other");
    await capture("milestones-celebration");
    const celebration = await evaluate("({ time: testGame.time, until: testGame.endlessMilestones.notice.until, ...item3.snapshot() })");
    await click('.hud [data-action="speed"]');
    await eventually("testGame.settings.speed === 1.5 && !document.querySelector('.milestone-notice').hidden");
    await click('.hud [data-action="pause"]');
    await eventually("testGame.state === 'paused' && document.querySelector('.milestone-notice').hidden");
    await evaluate("testGame.update(1); testGame.setSpeed(2)");
    await click('[data-action="resume"]');
    await eventually("testGame.state === 'playing' && !document.querySelector('.milestone-notice').hidden && " +
      "document.querySelector('.hud [data-action=speed]').textContent === '2×'");
    assert.deepEqual(await evaluate("({ time: testGame.time, until: testGame.endlessMilestones.notice.until, ...item3.snapshot() })"), celebration);
    await evaluate("for (let i = 0; i < 301; i++) testGame.update(1 / 60)");
    await eventually("document.querySelector('.milestone-notice').hidden && item3.snapshot().count === 1");
    checks.push("milestone-banner-pauses-resumes-and-expires-on-battle-time-across-speed-changes");
    const schedule = await evaluate(`(() => {
      const { g, classic, spawn } = item2;
      const { jump, finishBoss, snapshot } = item3;
      const supply = g.gems.items.find(item => item.type === "supply");
      const p = g.player;
      p.hp = p.maxHp * .65;
      p.x = supply.x;
      g.updateLoot(0);
      const coffeeHp = p.hp / p.maxHp;
      g.gems.clear();
      jump(classic ? 1079.99 : 49.99);
      g.update(0);
      jump(classic ? 1080 : 50);
      g.update(0);
      const recross = snapshot().count;
      const hits = [];
      for (let count = 2; count <= 7; count++) {
        const completesLoop = !classic && count % 2 === 0;
        jump(classic ? 900 + 180 * count - .01 : completesLoop ? 99.99 : 49.99);
        g.update(0);
        if (completesLoop) {
          const e = spawn(.99, p.x + 125, p.y);
          g.damage(e, e.maxHp * 10, "code");
          g.update(0);
          if (g.energyPct !== 99.99) throw new Error("Only the final boss can fill the loop");
        }
        const before = snapshot().count;
        if (completesLoop) finishBoss();
        else jump(classic ? 900 + 180 * count : 50);
        g.update(0);
        const e = spawn(.99, p.x + 125, p.y);
        hits.push({ before, ...snapshot(), power: g.damage(e, 10, "code") / 10,
          at: classic ? g.time : g.energy / AOS.Energy.perPercent,
          loop: classic ? null : [g.energyLoop, g.energyPct] });
      }
      return { recross, hits, coffeeHp };
    })()`);
    assert.equal(schedule.recross, 1);
    assert.ok(Math.abs(schedule.coffeeHp - .85) < 1e-8);
    for (const [i, sample] of schedule.hits.entries()) {
      const count = i + 2;
      const damagePercent = Math.min(15, 3 * count);
      const { power, ...milestone } = sample;
      assert.deepEqual(milestone, { before: count - 1, count, points: 60 * count, damagePercent,
        hp: 1, best: count, at: classic ? 900 + 180 * count : 100 + 50 * count,
        loop: classic ? null : [1 + Math.floor(count / 2), count % 2 ? 50 : 0] });
      assert.ok(Math.abs(power - (1 + damagePercent / 100)) < 1e-8, "Damage at milestone " + count);
    }
    report.milestones = { firstTarget, nextTarget, first: firstMilestone, ...schedule };
    checks.push("milestones-are-unique-on-recross-and-trigger-at-each-mode-threshold",
      "pooled-supply-heals-and-damage-stays-at-15-percent-on-milestones-5-6-7");
    const late = await evaluate(`(() => {
      const { g, E, classic, spawn } = item2;
      E.retireBoss(g);
      g.enemyPool.clear();
      g.gems.clear();
      g.announcement = null;
      if (classic) {
        g.director.nextBoss = Math.floor(g.time / 300) - 1;
      } else {
        g.setTime(1400);
        g.setEnergy(60);
      }
      E.schedule(g, 0);
      const p = g.player;
      const variantRolls = [.02, .10, .18, .26];
      for (let i = 0; i < 76; i++) {
        const angle = i * 2.39996;
        const distance = 130 + i * 2.3;
        const e = spawn(i < 12 ? variantRolls[i % 4] : .99, p.x + Math.cos(angle) * distance, p.y + Math.sin(angle) * distance);
        if (e.variant) e.cooldown = .08 + (i % 3) * .22;
      }
      for (const id of ["pulse", "laser", "cloud", "coffee"]) {
        for (let level = 0; level < 5; level++) AOS.Upgrades.apply(g, { kind: "weapon", id });
      }
      p.invuln = 30;
      delete g.step;
      return { boss: g.boss?.type, tier: g.director.mobTier.tier, milestones: g.endlessMilestones.count,
        variants: g.enemyPool.items.filter(e => e.variant).length, enemies: g.enemyPool.items.length };
    })()`);
    assert.ok(late.boss && late.tier === (classic ? 11 : 21) && late.milestones === 7 && late.variants >= 8 && late.enemies >= 76,
      "Late endless stress fixture: " + JSON.stringify(late));
    report.lateEndless = { ...late, ...await speedSample(2) };
    const lateSample = report.lateEndless;
    assert.ok(lateSample.fps >= 55 && lateSample.fps <= 65 && lateSample.averageEnemies >= 40 &&
      lateSample.peakVariants >= 8 && Math.abs(lateSample.frameStepRatio - 2) < .15 && lateSample.invalidDt === 0,
    "Late endless 2× performance: " + JSON.stringify(lateSample));
    await capture("milestones-late-combat");
    const settlement = await evaluate(`(() => {
      const g = testGame;
      const before = g.save.points;
      const paid = g.paidPoints;
      g.tools.revive = g.player.invuln = 0;
      g.hurt(g.player.maxHp * 2);
      const base = Math.floor(g.time / 3 + g.kills * .67) + g.bossKills * 105 + g.bonusPoints;
      const points = g.save.points - before;
      g.settle();
      return { state: g.state, points, expected: base + 420 - paid, total: g.earned, base,
        repeated: g.save.points - before, text: document.querySelector(".result-stats").textContent };
    })()`);
    assert.equal(settlement.state, "gameover");
    assert.equal(settlement.points, settlement.expected);
    assert.equal(settlement.repeated, settlement.points);
    assert.equal(settlement.total, settlement.base + 420);
    assert.match(settlement.text, /達成里程碑7里程碑點數\+420獲得算力點數\+/);
    await capture("milestones-result");
    const active = await evaluate(`(() => {
      const { g } = item2;
      const { finishBoss, snapshot, jump } = item3;
      g.step = () => {};
      g.start(0, ${JSON.stringify(otherMode)});
      const classic = g.mode.id === "classic";
      g.setTime(900);
      if (!classic) g.setEnergy(90);
      g.update(0);
      finishBoss();
      g.continueEndless();
      const banked = g.save.points;
      jump(classic ? 1080 : 50);
      g.update(0);
      return { state: g.state, banked, balance: g.save.points, count: snapshot().count,
        recorded: JSON.parse(localStorage.getItem(AOS.Save.key)).records.office[g.mode.id].endlessMilestone };
    })()`);
    assert.equal(active.balance, active.banked);
    assert.deepEqual([active.state, active.count, active.recorded], ["playing", 1, 1]);
    await send("Page.navigate", { url: gameUrl + "?record=milestones" });
    await eventually("location.search === '?record=milestones' && window.__game?.state === 'title'");
    const best = await evaluate(`Object.fromEntries(Object.entries(testGame.save.records.office).map(([id, record]) => [id, record.endlessMilestone]))`);
    assert.deepEqual(best, { [mode]: 7, [otherMode]: 1 });
    assert.equal(await evaluate("testGame.save.points"), active.banked);
    assert.equal(await evaluate("testGame.mode.id"), otherMode);
    assert.deepEqual(await evaluate(`Array.from(document.querySelector('.record-milestone').children, item => item.textContent)`),
      ["最高無盡里程碑", "1"]);
    await click(`[for="game-mode-${mode}"]`);
    await eventually(`testGame.mode.id === ${JSON.stringify(mode)} && document.querySelector('.record-milestone strong').textContent === '7'`);
    await capture("milestones-title-record");
    report.milestones.settlement = settlement;
    report.milestones.bestAfterReload = best;
    checks.push("late-endless-combat-with-boss-and-variants-renders-near-60-fps-at-2x",
      "settlement-breaks-out-and-pays-milestones-once", "mid-endless-reload-keeps-banked-points-and-both-mode-bests-on-title");
    const legacyData = {
      perks: { pickup: 2, reroll: 1 }, unlocked: [0, 1, 2, 3],
      seen: { weapons: ["code"], enemies: ["bug"], passives: ["network"], evolutions: ["pulse"] },
      settings: { muted: true, sfx: .33, music: .4, joystick: "fixed", fps: true }, tutorialSeen: true
    };
    await evaluate("testGame.toTitle()");
    for (const version of [2, 3]) {
      const points = 240 + version;
      const record = { time: 924.25, kills: 2134 };
      if (version === 3) Object.assign(record, { energy: 100, clearTime: 813.25 });
      const speed = version === 3 ? 1.5 : 1;
      const legacy = { ...legacyData, version, points, record, settings: { ...legacyData.settings, speed } };
      await evaluate(`localStorage.setItem(AOS.Save.key, JSON.stringify(${JSON.stringify(legacy)}))`);
      await send("Page.navigate", { url: gameUrl + "?legacy=" + version });
      await eventually(`location.search === '?legacy=${version}' && window.__game?.state === 'title' && testGame.save.points === ${points}`);
      const migrated = await evaluate("testGame.save");
      assert.equal(migrated.version, 9);
      assert.deepEqual(migrated.records, { office: version === 2 ? {
        classic: { ...classicRecord, ...record }, energy: energyRecord
      } : {
        classic: classicRecord, energy: { ...energyRecord, ...record }
      }, server: emptyMapRecords, midnight: emptyMapRecords });
      for (const field of ["perks", "unlocked", "seen", "tutorialSeen"]) assert.deepEqual(migrated[field], legacyData[field]);
      assert.deepEqual(migrated.settings, { ...legacyData.settings, shake: true, reduceShake: false, numbers: true,
        quality: "auto", speed, mode: "energy", map: "office", difficulty: "normal", language: null });
      await evaluate("__game.grantMeta(1)");
      assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem(AOS.Save.key))"), { ...migrated, points: points + 1 });
      checks.push(`v${version}-save-migrates-to-the-right-mode-without-losing-progress`);
    }
    for (const version of [4, 5]) {
      const fixture = JSON.parse(await fs.readFile(path.join(__dirname, "fixtures", `save-v${version}.json`), "utf8"));
      await evaluate(`localStorage.setItem(AOS.Save.key, ${JSON.stringify(JSON.stringify(fixture))})`);
      await send("Page.navigate", { url: gameUrl + "?legacy=" + version });
      await eventually(`location.search === "?legacy=${version}" && window.__game?.state === "title" && testGame.save.points === ${fixture.points}`);
      const expected = { ...fixture, version: 9, equipment: emptyEquipment,
        settings: { ...fixture.settings, reduceShake: false, map: "office", difficulty: "normal", language: null }, records: {
        office: { classic: { ...classicRecord, ...fixture.records.classic }, energy: { ...energyRecord, ...fixture.records.energy } },
        server: emptyMapRecords, midnight: emptyMapRecords
      } };
      assert.deepEqual(await evaluate("testGame.save"), expected);
      await evaluate("__game.grantMeta(1)");
      assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem(AOS.Save.key))"), { ...expected, points: fixture.points + 1 });
      checks.push(`v${version}-fixture-migrates-to-v9-with-both-mode-records-and-every-setting`);
    }
    await checkDifficulty({ send, evaluate, eventually, click, capture, speedSample, report });
    assert.deepEqual(browser.console, [], "Browser console messages");
  } catch (error) {
    report.failure = error.stack;
    if (evaluate) {
      report.lastState = await evaluate(`window.testGame && ({
        state: testGame.state, time: testGame.time, reward: testGame.reward, level: testGame.player?.level,
        energy: testGame.energyPct, speed: testGame.settings.speed, boss: testGame.boss?.type
      })`).catch(() => null);
    }
  } finally {
    await browser.close();
    report.browserDiagnostics = browser.diagnostics.trim().split(/\r?\n/).filter(Boolean);
    await writeArtifact(prefix + "-report.json", JSON.stringify(report, null, 2) + "\n");
    console.log(`${map}/${mode}/${name}: ` + (report.failure || checks.length + " checks, " + browser.console.length + " console warnings/errors"));
  }
  return !report.failure;
}

function localizedLayout(selector) {
  const containers = [...document.querySelectorAll(selector)];
  const selectors = [
    "button", "select", "label", "legend", "h2", "h3", "p", "small", "strong",
    ".catalog-card", ".shop-row", ".choice-card", ".map-option", ".mode-option", ".choice-copy",
    ".result-stats > div", ".result-run > span", ".hud span", ".boss-notice span", ".milestone-notice span"
  ].join(",");
  const items = new Set(containers.flatMap(root => [root, ...root.querySelectorAll(selectors)]));
  const issues = [];
  let measured = 0;
  for (const el of items) {
    if (el.closest('[hidden], [inert], .sr-only') || !el.getClientRects().length || !el.clientWidth) continue;
    const rect = el.getBoundingClientRect();
    measured++;
    if (el.scrollWidth > el.clientWidth || rect.left < -1 || rect.right > innerWidth + 1) {
      issues.push({ element: el.className || el.tagName, copy: el.textContent.trim().slice(0, 120),
        width: el.clientWidth, scrollWidth: el.scrollWidth, left: rect.left, right: rect.right });
    }
  }
  if (containers.some(el => el.matches(".title-shell"))) {
    const board = document.querySelector(".title-board").getBoundingClientRect();
    const header = [...document.querySelectorAll(".deskbar, .deskbar button, .deskbar select")];
    const bottom = Math.max(...header.map(el => el.getBoundingClientRect().bottom));
    if (bottom > board.top + 1) issues.push({ element: "title header", bottom, board: board.top });
  }
  const notices = [...document.querySelectorAll(".boss-notice:not([hidden]), .milestone-notice:not([hidden])")];
  if (notices.every(el => containers.includes(el)) && notices.length === 2) {
    const [boss, milestone] = notices.map(el => el.getBoundingClientRect());
    if (boss.bottom > milestone.top + 1) issues.push({ element: "battle notices", boss: boss.bottom, milestone: milestone.top });
  }
  return { width: innerWidth, height: innerHeight, measured, issues };
}

async function checkEquipment(evaluate) {
  const result = await evaluate(`(() => {
    const E = AOS.Equipment, g = testGame;
    const fixture = AOS.Save.fresh(); fixture.version = 8; fixture.points = 12345;
    fixture.records.office.classic.kills = 78;
    fixture.equipment = { items: [
      { id: 4, slot: 'laptop', rarity: 'rare', map: 'office', level: 3, subs: [{ stat: 'futureStat', roll: 1 }, { stat: 'hp', roll: 1 }] },
      { id: 8, slot: 'mug', rarity: 'epic', map: 'server', level: 2, subs: [] }
    ], equipped: { laptop: 4, mug: 8 }, starterClaimed: true, nextId: 50 };
    const before = localStorage.getItem(AOS.Save.key);
    localStorage.setItem(AOS.Save.key, JSON.stringify(fixture));
    const migrated = AOS.Save.load();
    if (before === null) localStorage.removeItem(AOS.Save.key); else localStorage.setItem(AOS.Save.key, before);
    const item = migrated.equipment.items[0], scores = E.rarities.map(rarity => E.score({ ...item, rarity }));
    const noUnknown = !Object.hasOwn(E.bonuses(migrated.equipment), 'futureStat');
    E.SLOT_DEFS.push({ id: 'test-slot', main: 'futureStat', icon: 'mug', side: 'left', order: 10 });
    let extension;
    try {
      const gear = E.fresh(); gear.items.push(E.create(gear, 'office', 'test-slot', 'common'));
      gear.equipped['test-slot'] = gear.items[0].id;
      extension = E.normalize(gear).items.length === 1 && Number.isInteger(E.score(gear.items[0])) && !!E.bonuses(gear);
    } finally { E.SLOT_DEFS.pop(); }
    const rich = E.normalize({ ...migrated.equipment, items: [{ ...item, enhance: 2, sockets: [{ card: 'x' }], setId: 'test', ext: { future: { x: [1,2] } } }] });
    const roundtrip = JSON.stringify(E.normalize(JSON.parse(JSON.stringify(rich)))) === JSON.stringify(rich);
    const enhanceWorks = E.score(rich.items[0]) > E.score(item);
    E.SET_DEFS.test = members => members.length ? { hp: 7, unknown: 99 } : {};
    let setWorks;
    try { setWorks = Math.abs(E.bonuses(rich).hp - E.stats(rich.items[0]).hp - 7) < 1e-9; }
    finally { delete E.SET_DEFS.test; }
    const gear = E.fresh();
    gear.items = [E.create(gear, 'office', 'mug', 'common'), E.create(gear, 'office', 'mug', 'legendary')];
    gear.items.forEach(i => i.subs = []);
    const twin = { ...gear.items[1], id: gear.nextId++ }; gear.items.push(twin);
    let commits = 0;
    const bestWorks = E.act({ state: 'title', commitSave(fn) { commits++; return fn({ equipment: gear }); } }, 'best') && gear.equipped.mug === gear.items[1].id && commits === 1;
    return { fixture, migrated, scores, noUnknown, extension, roundtrip, enhanceWorks, setWorks, bestWorks };
  })()`);
  assert.equal(result.migrated.version, 9);
  assert.equal(result.migrated.points, result.fixture.points);
  assert.deepEqual(result.migrated.records, result.fixture.records);
  assert.deepEqual(result.migrated.equipment.equipped, result.fixture.equipment.equipped);
  assert.equal(result.migrated.equipment.nextId, 50);
  assert.equal(result.migrated.equipment.starterClaimed, true);
  assert.deepEqual(result.migrated.equipment.items, result.fixture.equipment.items.map(i => ({ ...i, enhance: 0, sockets: [], setId: null, ext: {} })));
  assert.ok(result.scores.every((s, i, all) => Number.isInteger(s) && (!i || s > all[i-1])));
  for (const key of ['noUnknown', 'extension', 'roundtrip', 'enhanceWorks', 'setWorks', 'bestWorks']) assert.ok(result[key], key);
  console.log('equipment: v8→v9 preservation, defaults, extensible slots/unknown stats, score, enhance, sets, roundtrip, atomic best passed');
}

async function checkLanguages(name, width, height, mobile) {
  const profile = await fs.mkdtemp(path.join(scratch, `chrome-pass6-${name}-`));
  const browser = new Browser(profile);
  const report = { name, width, height, languages: {}, checks: [], console: browser.console };
  try {
    const { send, evaluate, eventually } = await openPage(browser, width, height, mobile, "en-US");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const navigate = async (params, language) => {
      const search = "?" + new URLSearchParams({ debug: "1", ...params });
      await send("Page.navigate", { url: gameUrl + search });
      await eventually(`location.search === ${JSON.stringify(search)} && window.__game?.state === "title"`);
      assert.equal(await evaluate("__game.language"), language);
    };
    await send("Page.navigate", { url: gameUrl });
    await eventually('window.testGame?.state === "title"');
    await checkEquipment(evaluate);
    const waitForPaint = () => evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
    const show = async (selector, file) => {
      await waitForPaint();
      const layout = await evaluate(`(${localizedLayout})(${JSON.stringify(selector)})`);
      assert.deepEqual([layout.width, layout.height], [width, height]);
      assert.ok(layout.measured > 0, `Nothing visible in ${selector}`);
      assert.deepEqual(layout.issues, [], `Horizontal overflow in ${file}\n${JSON.stringify(layout.issues, null, 2)}`);
      if (file) {
        const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        await writeArtifact(file + ".png", Buffer.from(data, "base64"));
      }
    };
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const changeLanguage = async (area, locale) => {
      const selector = `${area} select[data-setting="language"]`;
      await waitForPaint();
      const changed = await evaluate(`(() => {
        const select = document.querySelector(${JSON.stringify(selector)});
        select.scrollIntoView({ block: "nearest" });
        const box = select.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        if (select.disabled || select.closest("[inert]") || box.top < 0 || box.bottom > innerHeight ||
            select.offsetWidth < 44 || select.offsetHeight < 44 || hit !== select) return { bounds: box.toJSON(), hit: hit?.className || hit?.tagName };
        select.focus({ preventScroll: true });
        select.value = ${JSON.stringify(locale)};
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return document.documentElement.lang === ${JSON.stringify(locale)} &&
          document.activeElement === document.querySelector(${JSON.stringify(selector)});
      })()`);
      assert.equal(changed, true, `Language control is reachable, switches live and retains focus (${area} / ${locale})`);
    };

    for (const [browserLocale, locale] of [["zh-HK", "zh-TW"], ["ja-JP", "ja"], ["fr-FR", "en"]]) {
      await navigate({ browserLocale, lang: "unsupported" }, locale);
      assert.equal(await evaluate("testGame.save.settings.language"), null);
    }
    report.checks.push("browser-locale-resolution-and-invalid-query-fallback");
    const fixture = JSON.parse(await fs.readFile(path.join(__dirname, "fixtures", "save-v6.json"), "utf8"));
    await evaluate(`localStorage.setItem(AOS.Save.key, JSON.stringify(${JSON.stringify(fixture)}))`);
    await navigate({ migration: "6", lang: "zh-TW" }, "zh-TW");
    const expected = { ...fixture, version: 9, equipment: emptyEquipment,
      seen: { ...fixture.seen, evolutions: ["pulse", "laser"] },
      settings: { ...fixture.settings, reduceShake: false, difficulty: "normal", language: null }, records: { ...fixture.records, midnight: emptyMapRecords } };
    assert.deepEqual(await evaluate("testGame.save"), expected);
    assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem(AOS.Save.key))"), fixture,
      "Loading an old save with a URL override performs no write");
    await changeLanguage(".title-shell", "ja");
    expected.settings.language = "ja";
    assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem(AOS.Save.key))"), expected);
    await navigate({ persistence: "1", browserLocale: "en-US" }, "ja");
    assert.deepEqual(await evaluate("testGame.save"), expected);
    report.checks.push("v6-migration-with-both-maps-and-mixed-evolution-ids-query-override-and-persistence");

    const titles = { "zh-TW": "AI 辦公室求生記", en: "AI Office Survival", ja: "AIオフィスサバイバル" };
    for (const [locale, title] of Object.entries(titles)) {
      const completed = report.languages[locale] = [];
      const prefix = `pass6-${locale}-${name}`;
      const screen = async (step, selector) => {
        await show(selector, `${prefix}-${step}`);
        completed.push(step);
      };
      await navigate({ lang: locale, langTest: "1" }, locale);
      assert.deepEqual(await evaluate(`[document.title, document.documentElement.lang,
        document.querySelector(".title-shell h1").textContent, testGame.save.settings.language]`), [title, locale, title, "ja"]);
      await evaluate(`window.testLive = true; document.querySelector(".title-shell").scrollTop = 0`);
      await screen("title", ".title-shell");
      await click('.cast [data-action="select"][data-value="4"]');
      await evaluate(`document.querySelector(".cast").scrollIntoView({ block: "center" })`);
      await screen("characters", ".cast");
      await click('[for="game-map-office"]');
      await click('[for="game-mode-energy"]');
      assert.deepEqual(await evaluate("[__game.map, __game.mode]"), ["office", "energy"]);
      await evaluate(`document.querySelector(".map-selector").scrollIntoView({ block: "start" })`);
      await screen("selectors", ".map-selector, .difficulty-selector, .mode-selector");
      await click('.desk-nav [data-action="settings"]');
      await screen("title-settings", ".settings-pane");
      await click('.settings-pane [data-action="close-page"]');
      await click('.desk-nav [data-action="shop"]');
      await screen("shop", ".shop-pane");
      await click('.shop-pane [data-action="close-page"]');
      await evaluate(`(() => {
        testGame.save.seen = { weapons: Object.keys(AOS.WeaponDefs), evolutions: Object.keys(AOS.WeaponDefs),
          passives: Object.keys(AOS.Passives), enemies: [...Object.keys(AOS.EnemyDefs), ...Object.keys(AOS.EnemyVariantDefs)] };
      })()`);
      await click('.desk-nav [data-action="collection"]');
      for (const tab of ["weapons", "passives", "evolutions", "enemies"]) {
        await click(`[data-action="collection-tab"][data-value="${tab}"]`);
        assert.ok(await evaluate(`document.querySelectorAll(".catalog-card.known").length > 0`));
        await screen(`codex-${tab}`, ".catalog-pane");
      }
      await click('.catalog-pane [data-action="close-page"]');
      await evaluate(`(() => {
        const g = testGame;
        g.step = () => {};
        g.start(4, "energy", "server");
        g.tutorial = true;
        for (const id of Object.keys(AOS.WeaponDefs).slice(0, 5)) AOS.Upgrades.apply(g, { kind: "weapon", id });
        for (const id of Object.keys(AOS.Passives).slice(0, 6)) AOS.Upgrades.apply(g, { kind: "passive", id });
        g.ui.render();
      })()`);
      await screen("tutorial", ".hud, .tutorial-panel");
      await evaluate("testGame.dismissTutorial(); testGame.setEnergy(30); testGame.update(0)");
      await screen("hud", ".hud, .boss-notice");
      await evaluate(`(() => {
        const g = testGame;
        g.forceLevelUp();
        const { sticky, pulse, drone } = AOS.WeaponDefs;
        g.choices = [sticky, pulse, drone].map(def => ({ kind: "weapon", id: def.id, nameKey: def.nameKey,
          descriptionKey: def.levelKeys[7], level: 8, icon: def.id, color: def.color }));
        g.ui.render();
      })()`);
      await screen("level-up", ".draft-pane");
      await evaluate("testGame.pause()");
      await screen("pause", ".pause-pane");
      await click('.pause-pane [data-action="settings"]');
      const next = locale === "en" ? "ja" : "en";
      await changeLanguage(".settings-pane", next);
      assert.deepEqual(await evaluate("[window.testLive, __game.state, __game.language, document.title]"),
        [true, "paused", next, titles[next]]);
      assert.ok(await evaluate(`document.querySelector('.settings-pane h2').textContent === AOS.I18n.t('settings.title') &&
        document.querySelector('.speed-button').getAttribute('aria-label') === AOS.I18n.t('hud.speedStatus', { speed: testGame.settings.speed })`));
      await changeLanguage(".settings-pane", locale);
      await screen("pause-settings", ".settings-pane");
      await click('.settings-pane [data-action="close-page"]');
      await click('.pause-pane [data-action="resume"]');
      await show(".draft-pane");
      await evaluate("testGame.choose(0); testGame.setEnergy(90); testGame.update(0)");
      await evaluate(`(() => {
        const g = testGame;
        Object.assign(g.boss, { phase: 3, phaseReady: 0 });
        g.damage(g.boss, g.boss.maxHp * 10, "code");
      })()`);
      assert.equal(await evaluate("__game.state"), "victory");
      await screen("victory", ".win-pane");
      await click('.win-pane [data-action="endless"]');
      await evaluate("testGame.setEnergy(50); testGame.update(0)");
      await eventually('!document.querySelector(".milestone-notice").hidden');
      await screen("endless", ".hud, .boss-notice, .milestone-notice");
      await evaluate("testGame.tools.revive = 0; testGame.player.invuln = 0; testGame.hurt(1e6)");
      assert.equal(await evaluate("__game.state"), "gameover");
      await screen("settlement", ".lose-pane");
      await evaluate("testGame.toTitle()");
      await changeLanguage(".title-shell", next);
      assert.deepEqual(await evaluate(`[window.testLive, document.title, __game.language,
        document.querySelector('.title-shell h1').textContent]`), [true, titles[next], next, titles[next]]);
      await changeLanguage(".title-shell", "ja");
      assert.deepEqual(await evaluate("AOS.I18n.missingKeys()"), [], `${locale} has no fallback or unresolved parameters`);
      completed.push("live-switch-without-reload-and-zero-missing-keys");
    }
    assert.deepEqual(browser.console, [], "Browser console messages");
  } catch (error) {
    report.failure = error.stack;
  } finally {
    await browser.close();
    report.browserDiagnostics = browser.diagnostics.trim().split(/\r?\n/).filter(Boolean);
    await writeArtifact(`pass6-languages-${name}-report.json`, JSON.stringify(report, null, 2) + "\n");
    console.log(`i18n/${name}: ` + (report.failure || Object.entries(report.languages).map(([locale, checks]) =>
      `${locale} ${checks.length} checks`).join(", ") + `, ${browser.console.length} console warnings/errors`));
  }
  return !report.failure;
}

async function main() {
  assert.ok(chrome, "Pass the Chrome executable path");
  // Node replay environments have no crypto. Loot must still avoid combat Math.random.
  const vm = require("node:vm");
  const lootMath = Object.create(Math);
  lootMath.random = () => { throw new Error("Equipment consumed combat RNG"); };
  const sandbox = { window: { AOS: {} }, Math: lootMath };
  vm.runInNewContext(await fs.readFile(path.join(root, "js/equipment.js"), "utf8"), sandbox);
  const E = sandbox.window.AOS.Equipment, equipment = E.fresh();
  for (let i = 0; i < 30; i++) equipment.items.push(E.create(equipment));
  assert.equal(equipment.items.length, 30);
  assert.ok(equipment.items.every(item => Number.isInteger(E.score(item))));
  console.log("equipment: crypto-free Node fallback generates loot without combat RNG");
  await fs.mkdir(scratch, { recursive: true });
  await fs.mkdir(output, { recursive: true });
  const modeFilter = process.argv.find(arg => arg.startsWith("--mode="))?.slice("--mode=".length);
  const viewFilter = process.argv.find(arg => arg.startsWith("--view="))?.slice("--view=".length);
  const mapFilter = process.argv.find(arg => arg.startsWith("--map="))?.slice("--map=".length);
  const modes = ["classic", "energy"].filter(mode => !modeFilter || mode === modeFilter);
  const maps = ["server", "office"].filter(map => !mapFilter || map === mapFilter);
  const views = testCases.filter(([name]) => !viewFilter || name === viewFilter);
  assert.ok(maps.length && modes.length && views.length, "Select a known map, mode and viewport");
  const results = [];
  if (!process.argv.includes("--audio-only") && !process.argv.includes("--i18n-only")) results.push(await require("./sfx-numbers-check.cjs")({ root, scratch, Browser, openPage, gameUrl, writeArtifact }));
  if (!process.argv.includes("--audio-only") && !process.argv.includes("--i18n-only")) results.push(await require("./zoom-check.cjs")());
  if (!process.argv.includes("--audio-only") && !process.argv.includes("--i18n-only")) results.push(await require("./afk-check.cjs")());
  if (!process.argv.includes("--i18n-only")) results.push(await checkAudio({ root, scratch, Browser, openPage, writeArtifact }));
  if (process.argv.includes("--audio-only")) {
    process.exitCode = results.every(Boolean) ? 0 : 1;
    return;
  }
  for (const view of views) results.push(await checkLanguages(...view));
  if (!process.argv.includes("--i18n-only")) {
    for (const map of maps) {
      for (const mode of modes) {
        // Dense-fight speed samples should not compete with other test browsers.
        for (const view of views) results.push(await check(...view, mode, map));
      }
    }
  }
  process.exitCode = results.every(Boolean) ? 0 : 1;
}

module.exports = { Browser, openPage, gameUrl, scratch, output, writeArtifact };
if (require.main === module) main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

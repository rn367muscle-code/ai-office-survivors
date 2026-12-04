"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Browser, openPage, gameUrl, scratch } = require('./headless-check.cjs');
async function checkAfk() {
  await fs.mkdir(scratch, { recursive: true });
  const browser = new Browser(await fs.mkdtemp(path.join(scratch, 'afk-')));
  try {
    const { send, evaluate, eventually } = await openPage(browser, 1280, 800, false, 'en');
    await send('Page.navigate', { url: gameUrl });
    await eventually('window.testGame?.state === "title"');
    const result = await evaluate(`(() => {
      const g = testGame, A = AOS;
      g.step = () => {};
      g.resetSave(); g.ui.render();
      if (g.difficulty.id !== 'normal') throw Error('Default must be Normal');
      const result = { table: A.Difficulties, runs: [], selectors: {}, hit: {} };
      for (const lang of A.I18n.languages) {
        g.setLanguage(lang);
        result.selectors[lang] = [...document.querySelectorAll('[name="game-difficulty"]')].map(e => e.parentElement.textContent);
        if (result.selectors[lang].length !== 3) throw Error('Missing difficulty selector');
      }
      for (const map of Object.keys(A.Maps)) {
        for (const mode of Object.keys(A.Modes)) {
        for (const difficulty of Object.keys(A.Difficulties)) {
          for (const seed of [17, 91, 2026]) {
            g.toTitle(); g.resetSave(); g.save.tutorialSeen = true; g.ui.render();
            document.querySelector('[name="game-difficulty"][value="' + difficulty + '"]').click();
            document.querySelector('[name="game-map"][value="' + map + '"]').click();
            if (A.Save.load().settings.difficulty !== difficulty || A.Save.load().settings.map !== map) throw Error('Persistence');
            let rng = seed;
            const random = Math.random;
            Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);
            try {
              g.start(0, mode, map); g.draw();
              const start = { x: g.player.x, y: g.player.y };
              let rewards = 0, frames = 0;
              while (g.time < 120 && g.state !== 'gameover' && frames++ < 8000) {
                // Resolve modal rewards without selecting upgrades or granting healing.
                // Combat, weapons, loot, damage, and spawns run unchanged at 60 Hz.
                if (g.state === 'levelup') { rewards++; g.finishReward(); }
                g.animate(1/60); g.update(1/60);
              }
              if (g.player.x !== start.x || g.player.y !== start.y) throw Error('AFK moved');
              result.runs.push({ map, mode, difficulty, seed, death: g.state === 'gameover' ? +g.time.toFixed(2) : null,
                hp: +g.player.hp.toFixed(2), kills: g.kills, spawned: g.director.uid, rewards });
            } finally { Math.random = random; }
          }
        }
        }
      }
      result.multipliers = [];
      for (const id of Object.keys(A.Difficulties)) {
        g.toTitle(); g.resetSave(); g.setDifficulty(id); g.start(0, 'classic', 'office');
        A.Enemies.schedule(g, .1);
        const credit = g.director.credit;
        g.director.nextElite = 0; A.Enemies.schedule(g, 0);
        const elite = g.enemyPool.items.find(e => e.elite);
        const eliteHp = elite.maxHp / A.EnemyDefs[elite.type].hp / elite.mob.hp / 10;
        elite.x = 1000; elite.y = 0;
        A.Enemies.move(g, 1/60);
        const aggression = Math.hypot(elite.vx, elite.vy) / (92 * 1.09 * .23);
        Object.assign(elite, { type: 'popup', elite: false, x: 250, y: 0, cooldown: 3, windup: 0 });
        A.Enemies.move(g, 1/60);
        const attacks = (3 - elite.cooldown) * 60;
        elite.cooldown = 0; A.Enemies.move(g, 1/60);
        const shot = g.enemyBullets.items[0];
        const projectile = Math.hypot(shot.vx, shot.vy) / 132;
        g.time = 10; A.Enemies.schedule(g, 0);
        const unlock = g.director.pressure / 10;
        Object.assign(g.director, { nextElite: Infinity, nextSwarm: Infinity, nextPressure: Infinity, nextScanner: Infinity });
        for (let i = 0; i < 110; i++) A.Enemies.schedule(g, 1);
        const maxCount = g.enemyPool.items.length;
        g.setTime(300); A.Enemies.schedule(g, 0);
        const bossHp = g.boss.maxHp / A.EnemyDefs[g.boss.type].hp;
        g.settle();
        const reward = g.earned;
        const base = Math.floor(g.time / 3 + g.kills * .67) + g.bossKills * 105 + g.bonusPoints;
        result.multipliers.push({ id, credit, eliteHp, bossHp, reward, base, aggression, attacks, projectile, unlock, maxCount });
      }
      g.toTitle(); g.resetSave(); g.setDifficulty('normal'); g.start(0, 'classic', 'office');
      g.player.weapons = {}; g.player.stats.crit = 1;
      A.Enemies.schedule(g, 1);
      const e = g.enemyPool.items[0]; e.hp = e.maxHp = 10000; e.x = 100; e.y = 0;
      g.damage(e, 10, 'keyboard', 100);
      result.hit = { flash: e.hit, push: e.pushX, stop: g.hitStop, shake: g.shake };
      const ctx = g.ctx, translate = ctx.translate;
      const shakeSample = (enabled, reduced, systemReduced) => {
        let first;
        ctx.translate = function(x, y) { first ??= [x - g.width / 2, y - g.height / 2]; return translate.call(this, x, y); };
        const media = g.reduceMotion;
        try {
          g.settings.shake = enabled; g.settings.reduceShake = reduced;
          g.reduceMotion = { matches: systemReduced }; g.shake = 100; g.visualTime = .01; g.draw();
          return first;
        } finally { ctx.translate = translate; g.reduceMotion = media; }
      };
      result.shake = { full: shakeSample(true, false, false), reduced: shakeSample(true, true, false),
        off: shakeSample(false, false, false), system: shakeSample(true, false, true) };
      result.errors = A.I18n.missingKeys();
      return result;
    })()`);
    await fs.mkdir(path.join(scratch, '..', 'retune-test'), { recursive: true });
    await fs.writeFile(path.join(scratch, '..', 'retune-test', 'afk-runs.json'), JSON.stringify(result.runs, null, 2));
    for (const r of result.runs.filter(r => r.difficulty === 'normal')) {
      assert.ok(r.death >= 60 && r.death <= 100, 'Normal AFK 60–100s: ' + JSON.stringify(r));
    }
    for (const r of result.runs.filter(r => r.difficulty === 'hard')) {
      assert.ok(r.death >= 25 && r.death <= 50, 'Hard AFK 25–50s: ' + JSON.stringify(r));
    }
    for (const map of ['office', 'server', 'midnight']) {
      const median = id => result.runs.filter(r => r.map === map && r.mode === 'energy' && r.difficulty === id).map(r => r.death ?? 121).sort((a,b) => a-b)[1];
      assert.ok(median('hard') < median('normal') && median('normal') < median('easy'), map + ': difficulty ordering');
    }
    assert.ok(result.hit.push > 0 && result.hit.flash >= .07 && result.hit.stop > 0);
    assert.ok(result.shake.full.every(x => Math.abs(x) <= 6));
    result.shake.reduced.forEach((x, i) => assert.ok(Math.abs(x - result.shake.full[i] * .3) < 1e-8));
    assert.deepEqual(result.shake.off, [0, 0]);
    assert.deepEqual(result.shake.system, [0, 0]);
    for (const m of result.multipliers) {
      const d = result.table[m.id];
      assert.ok(Math.abs(m.credit - .21 * d.spawn) < 1e-8);
      assert.ok(Math.abs(m.eliteHp - d.eliteHp) < 1e-8);
      assert.ok(Math.abs(m.bossHp - d.bossHp) < 1e-8);
      for (const key of ['aggression', 'attacks', 'projectile', 'unlock']) assert.ok(Math.abs(m[key] - d[key]) < 1e-8, m.id + '/' + key);
      assert.equal(m.maxCount, Math.floor(290 * d.maxCount));
      assert.equal(m.reward, Math.floor(m.base * d.reward));
    }
    assert.deepEqual(browser.console, []);
    await evaluate(`testGame.toTitle(); testGame.resetSave(); testGame.setDifficulty('hard'); testGame.setMap('midnight')`);
    await send('Page.navigate', { url: gameUrl + '?afk-persistence=1' });
    await eventually('window.testGame?.state === "title" && testGame.map.id === "midnight" && testGame.difficulty.id === "hard"');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const title = await send('Page.captureScreenshot', { format: 'png' });
    await fs.mkdir(path.join(scratch, '..', 'upgrade-test'), { recursive: true });
    await fs.writeFile(path.join(scratch, '..', 'upgrade-test', 'midnight-prep.png'), Buffer.from(title.data, 'base64'));
    const stageReward = await evaluate(`(() => {
      const g = testGame; g.step = () => {}; g.start(0, 'classic', 'midnight');
      g.time = 30; g.kills = 5; g.settle();
      const earned = g.earned, bank = g.save.points;
      g.settle(); g.draw();
      return { earned, bank, repeated: g.save.points, record: g.save.records.midnight.classic.score };
    })()`);
    assert.equal(stageReward.earned, Math.floor((10 + Math.floor(5 * .67)) * 1.35 * 1.2));
    assert.equal(stageReward.bank, stageReward.repeated);
    assert.equal(stageReward.record, stageReward.earned);
    const floor = await send('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(scratch, '..', 'upgrade-test', 'midnight-floor.png'), Buffer.from(floor.data, 'base64'));
    assert.deepEqual(browser.console, []);
    result.stageReward = stageReward;
    result.console = browser.console;
    await fs.mkdir(path.join(scratch, '..', 'upgrade-test'), { recursive: true });
    await fs.writeFile(path.join(scratch, '..', 'upgrade-test', 'afk-report.json'), JSON.stringify(result, null, 2));
    console.log('AFK: ' + result.runs.map(r => r.map + '/' + r.mode + '/' + r.difficulty + '/' + r.seed + '=' + (r.death ?? '>120') + 's').join(', ') + '; zero console errors');
    return true;
  } finally { await browser.close(); }
}
module.exports = checkAfk;
if (require.main === module) checkAfk().catch(e => { console.error(e); process.exitCode = 1; });

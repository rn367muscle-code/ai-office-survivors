"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Browser, openPage, gameUrl, scratch, writeArtifact, output } = require('./headless-check.cjs');

async function checkZoom() {
  await fs.mkdir(scratch, { recursive: true });
  await fs.mkdir(output, { recursive: true });
  let browser = new Browser(await fs.mkdtemp(path.join(scratch, 'zoom-')));
  const report = { views: [], console: [] };
  try {
    for (const [width, height] of [[1280, 800], [390, 844], [844, 390]]) {
      if (report.views.length) {
        await browser.close();
        browser = new Browser(await fs.mkdtemp(path.join(scratch, 'zoom-')));
      }
      const { send, evaluate, eventually } = await openPage(browser, width, height, false, 'en');
      await send('Page.navigate', { url: gameUrl });
      await eventually('window.testGame?.state === "title"');
      const r = await evaluate(`(() => {
        const g = testGame, A = AOS, dt = 1/60;
        g.step = () => {}; g.resetSave(); g.start(0, 'classic', 'office');
        const start = __game.cameraZoom;
        g.player.invuln = Infinity; g.player.nextXp = Infinity;
        const step = () => { g.update(dt); if (g.state !== 'playing') throw Error('Unexpected modal'); };
        const original = { area: g.player.stats.area, weapons: structuredClone(g.player.weapons) };
        const weaponGrowth = Object.keys(A.WeaponDefs).map(id => {
          const sample = { weapons: { [id]: { level: 1, evolved: false } } };
          const base = A.Weapons.rangeFactor(sample);
          sample.weapons[id].level = 8; const upgraded = A.Weapons.rangeFactor(sample);
          sample.weapons[id] = { level: 1, evolved: true };
          return { id, base, upgraded, evolved: A.Weapons.rangeFactor(sample) };
        });
        const probes = [];
        for (const kind of ['level', 'range', 'area', 'weapon', 'evolution']) {
          g.cameraZoom = 1; g.player.level = 1; g.player.stats.range = 1;
          g.player.stats.area = original.area; g.player.weapons = structuredClone(original.weapons);
          if (kind === 'level') g.player.level = 21;
          if (kind === 'range') g.player.stats.range = 2;
          if (kind === 'area') g.player.stats.area *= 2;
          if (kind === 'weapon' || kind === 'evolution') {
            A.Upgrades.apply(g, { kind: 'weapon', id: 'pulse' });
            g.player.weapons.pulse.level = kind === 'weapon' ? 8 : 1;
            g.player.weapons.pulse.evolved = kind === 'evolution';
          }
          step(); const first = g.cameraZoom;
          step(); const second = g.cameraZoom;
          for (let i = 0; i < 300; i++) step();
          const settled = g.cameraZoom;
          g.player.level = 1; g.player.stats.range = 1; g.player.stats.area = original.area;
          g.player.weapons = structuredClone(original.weapons);
          step(); const returnFirst = g.cameraZoom;
          for (let i = 0; i < 300; i++) step();
          probes.push({ kind, first, second, settled, returnFirst, returned: g.cameraZoom });
        }
        g.player.stats.area = 100;
        for (let i = 0; i < 600; i++) step();
        const floor = g.cameraZoom;
        // Check exact damping and frame-rate independence in isolation.
        g.player.stats.area = original.area; g.player.level = 21;
        g.cameraZoom = 1; g.updateCameraZoom(dt); const exact = g.cameraZoom;
        g.cameraZoom = 1; for (let i = 0; i < 30; i++) g.updateCameraZoom(1/30); const hz30 = g.cameraZoom;
        g.cameraZoom = 1; for (let i = 0; i < 144; i++) g.updateCameraZoom(1/144); const hz144 = g.cameraZoom;
        g.cameraZoom = .75; g.shake = 6; g.settings.shake = true;
        g.settings.reduceShake = false; g.reduceMotion = { matches: false }; g.visualTime = .01;
        g.camera.x = 417; g.camera.y = -163;
        const point = { x: 673, y: -82 }, screen = g.worldToScreen(point.x, point.y);
        const back = g.screenToWorld(screen.x, screen.y);
        const scale = g.zoom, offset = g.cameraOffset();
        let worldMatrix, overlayMatrix, culledVisible = false;
        const player = A.Art.player, overlay = A.Art.overlay, enemy = A.Art.enemy;
        g.enemyPool.clear();
        const visible = g.enemyPool.use({ x: g.camera.x + g.width / (2*g.zoom) - 10, y: g.camera.y });
        A.Art.enemy = (ctx, e) => { if (e === visible) culledVisible = true; };
        A.Art.player = ctx => { const m = ctx.getTransform(); worldMatrix = [m.a, m.d]; };
        A.Art.overlay = ctx => { const m = ctx.getTransform(); overlayMatrix = [m.a, m.d]; };
        try { g.draw(); } finally { A.Art.player = player; A.Art.overlay = overlay; A.Art.enemy = enemy; }
        // Natural waves, elites and scripted swarm rings at the floor zoom.
        let spawned = 0, visibleSpawns = 0;
        for (let i = 0; i < 240; i++) {
          g.enemyPool.clear();
          Object.assign(g.director, { opening: false, credit: 3, nextElite: 0,
            nextSwarm: 0, nextBoss: Infinity, nextPressure: 0, nextScanner: 0 });
          A.Enemies.schedule(g, 0);
          for (const e of g.enemyPool.items) {
            const s = g.worldToScreen(e.x, e.y), radius = e.r * g.zoom;
            spawned++;
            if (s.x + radius >= 0 && s.x - radius <= g.width &&
                s.y + radius >= 0 && s.y - radius <= g.height) visibleSpawns++;
          }
        }
        g.start(0, 'classic', 'office'); const reset = g.cameraZoom;
        // Every character starts at 1 even when its base area differs.
        const characters = A.Characters.map((c, i) => {
          g.start(i, 'classic', 'office'); g.updateCameraZoom(1); return g.cameraZoom;
        });
        return { width: g.width, height: g.height, start, weaponGrowth, probes, floor, exact, hz30, hz144,
          point, back, scale, baseZoom: g.baseZoom, offset, worldMatrix, overlayMatrix,
          dpr: g.dpr, culledVisible, spawned, visibleSpawns, reset, characters };
      })()`);
      assert.equal(r.start, 1);
      for (const w of r.weaponGrowth) {
        assert.ok(Math.abs(w.base - 1) < 1e-12); assert.ok(w.upgraded > 1 && w.evolved > 1, JSON.stringify(w));
      }
      for (const p of r.probes) {
        assert.ok(p.first < 1 && p.first > p.second && p.second > p.settled && p.settled >= .75, JSON.stringify(p));
        assert.ok(p.returnFirst > p.settled && p.returnFirst < 1 && p.returned > .999999, JSON.stringify(p));
      }
      assert.ok(Math.abs(r.floor - .75) < 1e-10);
      assert.ok(Math.abs(r.exact - (1 - .08 * (1 - Math.exp(-3/60)))) < 1e-12);
      assert.ok(Math.abs(r.hz30 - r.hz144) < 1e-12);
      assert.ok(Math.abs(r.point.x - r.back.x) < 1e-10 && Math.abs(r.point.y - r.back.y) < 1e-10);
      assert.ok(Math.abs(r.scale - r.baseZoom * .75) < 1e-12);
      r.worldMatrix.forEach(v => assert.ok(Math.abs(v - r.scale * r.dpr) < 1e-6));
      r.overlayMatrix.forEach(v => assert.equal(v, r.dpr));
      assert.ok(r.culledVisible);
      assert.ok(r.spawned > 8000); assert.equal(r.visibleSpawns, 0);
      assert.ok(Math.abs(r.offset.x) <= 6 && Math.abs(r.offset.y) <= 6);
      assert.equal(r.reset, 1); assert.ok(r.characters.every(z => z === 1));
      report.views.push(r);
      report.console.push(...browser.console);
    }
    assert.deepEqual(report.console, []);
    console.log('zoom: 3 viewports; level/range/area/weapon/evolution damping and recovery, reset, bounds, transforms, culling, world-only scale, off-screen waves/elites/swarms; zero console/page errors');
    return true;
  } catch (error) { report.failure = error.stack; throw error; }
  finally { await browser.close(); await writeArtifact('zoom-report.json', JSON.stringify(report, null, 2)); }
}
module.exports = checkZoom;
if (require.main === module) checkZoom().catch(e => { console.error(e); process.exitCode = 1; });

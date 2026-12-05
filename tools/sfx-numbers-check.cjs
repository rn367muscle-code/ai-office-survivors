"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

async function audioClockCheck(root) {
  let context, nodes = 0;
  const starts = [], tones = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect() { return this; }, disconnect() {}, gain: param() });
  class Context {
    constructor() { context = this; this.currentTime = 0; this.state = 'running'; this.sampleRate = 48000; this.destination = node(); }
    createGain() { nodes++; return node(); }
    createDynamicsCompressor() { return Object.assign(node(), ...['threshold','knee','ratio','attack','release'].map(k => ({ [k]: param() }))); }
    createBuffer(channels, length) { nodes++; return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { nodes++; return Object.assign(node(), { start: at => starts.push(at), stop() {} }); }
    createOscillator() { nodes++; return Object.assign(node(), { frequency: param(), start: at => tones.push(at), stop() {} }); }
  }
  const math = Object.create(Math);
  math.random = () => { throw Error('Audio consumed gameplay RNG'); };
  const document = { hidden: false, addEventListener() {} };
  const box = { window: { AOS: {}, AudioContext: Context }, document, location: { protocol: 'file:' }, Math: math, performance: { now: () => 0 } };
  vm.runInNewContext(await fs.readFile(path.join(root, 'js/audio.js'), 'utf8'), box);
  const audio = box.window.AOS.Audio;
  audio.play('hit'); audio.play('level');
  assert.equal(nodes, 0, 'No audio nodes before unlock');
  audio.unlock();
  for (let i = 0; i < 100; i++) { context.currentTime = i / 1000; audio.play('hit', i % 2 ? 'crit' : 'light'); }
  assert.ok(audio.stats.hitPlayed >= 2 && audio.stats.hitPlayed <= 3);
  assert.equal(audio.stats.hitPlayed + audio.stats.hitDropped, 100);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i-1] >= .05, 'Hard 50ms floor');
  assert.ok(starts.every(at => starts.filter(other => other <= at && other + .055 > at).length <= 3));
  const beforeLevel = tones.length;
  context.currentTime = 1; audio.play('level'); audio.play('level');
  context.currentTime = 1.151; audio.play('level');
  assert.equal(audio.stats.levelPlayed, 2); assert.equal(tones.length - beforeLevel, 6);
  const quiet = () => {
    const before = JSON.stringify(audio.stats), count = nodes;
    context.currentTime += 1; audio.play('hit'); audio.play('level');
    assert.equal(JSON.stringify(audio.stats), before); assert.equal(nodes, count);
  };
  audio.update({ muted: true, sfx: 1, music: 0 }, 'gameover'); quiet();
  audio.update({ muted: false, sfx: 0, music: 0 }, 'gameover'); quiet();
  audio.update({ muted: false, sfx: 1, music: 0 }, 'gameover'); document.hidden = true; quiet();
  document.hidden = false; context.state = 'suspended'; quiet();
  return { ...audio.stats, starts };
}

module.exports = async function check({ root, scratch, Browser, openPage, gameUrl, writeArtifact }) {
  const report = { audio: await audioClockCheck(root), views: [] };
  for (const [name, w, h] of [['desktop',1280,720],['landscape',844,390]]) {
    const browser = new Browser(await fs.mkdtemp(path.join(scratch, 'sfx-numbers-')));
    try {
      const { send, evaluate, eventually } = await openPage(browser,w,h,w<1000,'zh-TW');
      await send('Page.navigate', { url: gameUrl });
      await eventually('window.testGame?.state === "title"');
      await evaluate(`testGame.start(0,'classic'); testGame.step = () => {}; testGame.setTime(75); testGame.tutorial = false`);
      // Let the opening UI transition and locally loaded art finish before capture.
      await evaluate('new Promise(resolve => setTimeout(resolve, 700))');
      const result = await evaluate(`(() => {
        const g = testGame;
        g.settings.numbers = true; g.numbers.clear(); g.player.weapons = {};
        for (let i=0;i<3;i++) { g.director.credit = 12; AOS.Enemies.schedule(g,0); }
        const e = g.enemyPool.items[0]; e.hp = e.maxHp = 1e9;
        g.player.stats.crit = 0;
        for (let i=0;i<120;i++) g.damage(e,100,'code');
        const normal = g.numbers.items.length;
        g.player.stats.crit = 1; g.damage(e,100,'code');
        const crit = g.numbers.items.length, color = g.numbers.items[0]?.color;
        const first = g.numbers.items[0];
        for(let i=0;i<120;i++) g.damage(e,100,'code');
        const capped = g.numbers.items.length, retained = g.numbers.items[0] === first;
        g.settings.numbers = false;
        const fillText = g.ctx.fillText; let hiddenDraws = 0;
        g.ctx.fillText = function(text,...args) { if (text === first.text) hiddenDraws++; return fillText.call(this,text,...args); };
        g.draw(); g.ctx.fillText = fillText;
        g.numbers.clear(); g.damage(e,100,'code');
        const off = g.numbers.items.length; g.settings.numbers = true;
        g.damage(e,100,'code'); const y = g.numbers.items[0].y; g.animate(.15);
        const floats = g.numbers.items[0].y < y, fades = g.numbers.items[0].life < g.numbers.items[0].maxLife;
        g.animate(1); const expired = g.numbers.items.length;
        // Freeze several real crits on enemies inside the camera for evidence.
        g.enemyPool.items.forEach((enemy,i) => {
          const angle = i * 2.39996, r = 55 + i*7;
          Object.assign(enemy,{x:g.player.x+Math.cos(angle)*r,y:g.player.y+Math.sin(angle)*r,hp:1e9,maxHp:1e9});
          if (i<7) g.damage(enemy,72+i*11,'code');
          enemy.hit = 0;
        });
        g.animate(.10); g.draw(); g.ui.update();
        return { normal,crit,color,capped,retained,off,hiddenDraws,floats,fades,expired,visible:g.numbers.items.length };
      })()`);
      assert.equal(result.normal,0); assert.equal(result.crit,1); assert.equal(result.color,'#ffdf45');
      assert.equal(result.capped,10); assert.equal(result.retained,true); assert.equal(result.off,0);
      assert.equal(result.hiddenDraws,0, 'Turning numbers off hides already-live text');
      assert.ok(result.floats && result.fades); assert.equal(result.expired,0); assert.ok(result.visible >= 3);
      const { data } = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      await writeArtifact(`crit-${name}-${w}x${h}.png`,Buffer.from(data,'base64'));
      assert.deepEqual(browser.console,[]); report.views.push({name,...result});
    } finally { await browser.close(); }
  }
  await writeArtifact('sfx-numbers-report.json',JSON.stringify(report,null,2));
  console.log('sfx/numbers: deterministic audio clock, mute/hidden/locked guards, crit-only pool cap/drop/reuse/fade; 2 screenshots passed');
  return true;
};
if(require.main === module) {
  const harness = require('./headless-check.cjs');
  Promise.all([fs.mkdir(harness.scratch,{recursive:true}),fs.mkdir(harness.output,{recursive:true})])
    .then(() => module.exports({root:path.resolve(__dirname,'..'),...harness}))
    .catch(e => { console.error(e); process.exitCode=1; });
}

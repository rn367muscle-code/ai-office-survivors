"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");

const prefix = "/ai-office-survivors/";
const assets = [
  "bgm/bgm_no_gravity", "bgm/bgm_out_of_the_orbit",
  "ui/ui_click", "ui/ui_hover", "ui/ui_back", "ui/ui_upgrade", "ui/ui_error",
  "glitch/glitch_hit_01", "glitch/glitch_hit_02", "glitch/glitch_hit_03", "glitch/glitch_elite_spawn",
  "glitch/glitch_player_hurt", "glitch/glitch_boss_alarm", "glitch/glitch_boss_down"
];
const mime = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".mp3": "audio/mpeg" };

function serve(root) {
  return http.createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const relative = pathname.slice(prefix.length) || "index.html";
    const type = mime[path.extname(relative)];
    if (!pathname.startsWith(prefix) || !type || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9]+$/.test(relative)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const bytes = await fs.readFile(path.join(root, relative));
      response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }).end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
}

// This probe runs in Chrome before the game's scripts. The app has no testing API for audio.
function instrumentAudio() {
  const fallback = new URLSearchParams(location.search).has("fallback");
  const probe = window.sampleProbe = { decoded: [], failed: [], starts: [], activeLoops: [], gains: [], tones: 0, compressors: 0 };
  const bytesByName = new WeakMap();
  const bufferNames = new WeakMap();
  const fetch = window.fetch;
  window.fetch = async function (url, ...options) {
    const name = String(url).split("/").at(-1);
    if (fallback && name === "ui_click.mp3") {
      probe.failed.push(name);
      return new Response(null, { status: 404 });
    }
    if (fallback && name === "ui_hover.mp3") {
      probe.failed.push(name);
      throw new TypeError("Simulated fetch failure");
    }
    const response = await fetch.call(this, url, ...options);
    const arrayBuffer = response.arrayBuffer.bind(response);
    response.arrayBuffer = async () => {
      const bytes = fallback && name === "bgm_no_gravity.mp3" ? new ArrayBuffer(8) : await arrayBuffer();
      bytesByName.set(bytes, name);
      return bytes;
    };
    return response;
  };
  const prototype = AudioContext.prototype;
  const decode = prototype.decodeAudioData;
  prototype.decodeAudioData = async function (bytes) {
    const name = bytesByName.get(bytes);
    try {
      const buffer = await decode.call(this, bytes);
      probe.decoded.push(name);
      bufferNames.set(buffer, name);
      return buffer;
    } catch (error) {
      probe.failed.push(name);
      throw error;
    }
  };
  for (const [method, key] of [["createOscillator", "tones"], ["createDynamicsCompressor", "compressors"]]) {
    const original = prototype[method];
    prototype[method] = function () { probe[key]++; return original.call(this); };
  }
  const createGain = prototype.createGain;
  prototype.createGain = function () {
    const node = createGain.call(this);
    if (probe.gains.length < 8) probe.gains.push(node.gain);
    return node;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const name = bufferNames.get(this.buffer);
    const event = { name, at: this.context.currentTime, rate: this.playbackRate.value };
    probe.starts.push(event);
    if (this.loop) {
      probe.activeLoops.push(name);
      this.addEventListener("ended", () => probe.activeLoops.splice(probe.activeLoops.indexOf(name), 1), { once: true });
    }
    return start.apply(this, args);
  };
}

module.exports = async function checkAudio({ root, scratch, Browser, openPage, writeArtifact }) {
  const server = serve(root);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = origin + prefix;
  const profile = await fs.mkdtemp(path.join(scratch, "chrome-audio-"));
  const browser = new Browser(profile);
  const report = { checks: [], console: browser.console, responses: [], failedRequests: [], externalRequests: [] };
  const { checks, responses, failedRequests, externalRequests } = report;
  let evaluate;
  browser.onEvent = ({ method, params }) => {
    if (method === "Network.requestWillBeSent" && /^https?:/.test(params.request.url) && !params.request.url.startsWith(url)) {
      externalRequests.push(params.request.url);
    }
    if (method === "Network.responseReceived" && /^https?:/.test(params.response.url)) {
      responses.push({ url: params.response.url, status: params.response.status });
    }
    if (method === "Network.loadingFailed") failedRequests.push(params);
  };

  try {
    const page = await openPage(browser, 1280, 800, false, "zh-TW");
    const { send, eventually } = page;
    evaluate = page.evaluate;
    await send("Network.setBlockedURLs", { urls: ["https://*"] });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${instrumentAudio})()` });
    const pointFor = selector => evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(selector)});
      button.scrollIntoView({ block: "nearest" });
      const r = button.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    const click = async selector => {
      const point = await pointFor(selector);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...point });
      }
    };
    const sound = async (name, action) => {
      const before = await evaluate("sampleProbe.starts.length");
      await action();
      await eventually(`sampleProbe.starts.slice(${before}).some(event => event.name === ${JSON.stringify(name + ".mp3")})`);
    };
    const startRun = (map, mode) => evaluate(`testGame.start(0, ${JSON.stringify(mode)}, ${JSON.stringify(map)});
      Object.assign(testGame.player, { weapons: {}, invuln: 60 });`);
    const trackIs = name => eventually(`sampleProbe.activeLoops.length === 1 && sampleProbe.activeLoops[0] === ${JSON.stringify(name + ".mp3")}`);
    const gain = (index, test) => eventually(`sampleProbe.gains[${index}]?.value ${test}`);

    await send("Page.navigate", { url });
    await eventually("window.testGame?.state === 'title'");
    assert.equal(await evaluate("sampleProbe.gains.length"), 0);
    assert.ok(!responses.some(entry => entry.url.endsWith(".mp3")));
    checks.push("audio-assets-wait-for-user-gesture");
    await click('.desk-nav [data-action="shop"]');
    await eventually(`sampleProbe.decoded.length === ${assets.length}`);
    assert.deepEqual((await evaluate("sampleProbe.decoded")).sort(), assets.map(name => name.split("/").at(-1) + ".mp3").sort());
    report.audioResponses = responses.filter(entry => entry.url.endsWith(".mp3"));
    assert.deepEqual(report.audioResponses.map(entry => [entry.url, entry.status]).sort(),
      assets.map(name => [url + "assets/audio/" + name + ".mp3", 200]).sort());
    assert.equal(await evaluate("sampleProbe.compressors"), 1);
    checks.push("14-http-200-responses-decode-once-with-sfx-compressor");

    await sound("ui_error", () => click('.shop-pane button:disabled'));
    await sound("ui_back", () => click('[data-action="close-page"]'));
    await sound("ui_click", () => click('.desk-nav [data-action="collection"]'));
    const tab = '[data-action="collection-tab"][data-value="enemies"]';
    const hoverPoint = await pointFor(tab);
    await wait(150);
    await sound("ui_hover", () => send("Input.dispatchMouseEvent", { type: "mouseMoved", ...hoverPoint }));
    await wait(150);
    await sound("ui_hover", () => evaluate(`document.querySelector(${JSON.stringify(tab)}).click()`));
    await click('[data-action="close-page"]');
    checks.push("button-click-hover-tab-close-and-disabled-purchase-use-ui-samples");

    for (const [map, track] of [["office", "bgm_no_gravity"], ["server", "bgm_out_of_the_orbit"]]) {
      for (const mode of ["classic", "energy"]) {
        await startRun(map, mode);
        await trackIs(track);
        const tones = await evaluate("sampleProbe.tones");
        await wait(300);
        assert.equal(await evaluate("sampleProbe.tones"), tones, "Synth music must stop while sample BGM plays");
        await evaluate("testGame.toTitle()");
        await eventually("sampleProbe.activeLoops.length === 0");
        checks.push(`sample-loop-in-${map}-${mode}-without-synth`);
      }
    }

    await startRun("office", "classic");
    await trackIs("bgm_no_gravity");
    const loopsBefore = await evaluate("sampleProbe.starts.filter(event => event.name.startsWith('bgm_')).length");
    await evaluate("testGame.pause()");
    await gain(6, "< 0.26");
    await sound("ui_back", () => click('[data-action="resume"]'));
    await gain(6, "> 0.98");
    for (const reward of ["level", "chest"]) {
      await evaluate(`testGame.openReward(${JSON.stringify(reward)})`);
      await gain(6, "< 0.26");
      await eventually(`testGame.canChooseReward() &&
        !document.querySelector('[data-action="choice"]')?.closest('[inert]')`);
      await sound("ui_upgrade", () => click('[data-action="choice"]'));
      await gain(6, "> 0.98");
    }
    assert.equal(await evaluate("sampleProbe.starts.filter(event => event.name.startsWith('bgm_')).length"), loopsBefore);
    checks.push("pause-level-up-and-chest-duck-and-resume-the-same-loop");

    await evaluate("testGame.changeSetting('music', 0)");
    await gain(2, "=== 0");
    await evaluate("testGame.changeSetting('music', 0.33)");
    await gain(2, "> 0.329 && sampleProbe.gains[2].value < 0.331");
    await evaluate("testGame.changeSetting('sfx', 0)");
    await gain(1, "=== 0");
    await evaluate("testGame.changeSetting('sfx', 1); testGame.changeSetting('muted', true)");
    await gain(0, "=== 0");
    assert.equal(await evaluate(`(() => {
      const before = sampleProbe.starts.length;
      AOS.Audio.play('click');
      AOS.Audio.play('hurt');
      return sampleProbe.starts.length - before;
    })()`), 0);
    await evaluate("testGame.changeSetting('muted', false)");
    await gain(0, "> 0.24");
    checks.push("master-mute-blocks-new-samples-and-music-and-sfx-sliders-control-their-buses");

    await evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));`);
    await gain(0, "=== 0");
    assert.equal(await evaluate("testGame.state"), "paused");
    await evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));");
    await gain(0, "> 0.24");
    await gain(6, "< 0.26");
    await evaluate("testGame.resume()");
    checks.push("hidden-tab-mutes-and-returns-to-ducked-pause");

    await sound("glitch_elite_spawn", () => evaluate(`testGame.director.nextElite = 0; AOS.Enemies.schedule(testGame, 0);`));
    const hitCount = await evaluate(`(() => {
      const before = sampleProbe.starts.length;
      const enemy = testGame.enemyPool.items.find(e => e.elite);
      for (let i = 0; i < 1000; i++) testGame.damage(enemy, 0.0001, 'code');
      return sampleProbe.starts.slice(before).filter(event => /^glitch_hit_0[1-3]\\.mp3$/.test(event.name));
    })()`);
    assert.equal(hitCount.length, 1);
    assert.ok(hitCount[0].rate >= 0.9 - 1e-6 && hitCount[0].rate <= 1.1 + 1e-6);
    await sound("glitch_boss_alarm", () => evaluate("testGame.setTime(300); AOS.Enemies.schedule(testGame, 0)"));
    await sound("glitch_boss_down", () => evaluate(`const boss = testGame.boss; boss.phase = 3; boss.phaseReady = 0;
      testGame.damage(boss, boss.maxHp * 100, 'code');`));
    await sound("glitch_player_hurt", () => evaluate("testGame.player.invuln = 0; testGame.hurt(Infinity)"));
    await eventually("testGame.state === 'gameover' && sampleProbe.activeLoops.length === 0");
    checks.push("hit-storm-is-throttled-and-elite-player-and-boss-events-trigger-glitch-samples");

    await startRun("office", "classic");
    await trackIs("bgm_no_gravity");
    await startRun("server", "classic");
    await trackIs("bgm_out_of_the_orbit");
    checks.push("game-over-and-restart-stop-the-old-loop");

    await send("Page.navigate", { url: url + "?fallback=1" });
    await eventually("location.search === '?fallback=1' && window.testGame?.state === 'title'");
    await click('.desk-nav [data-action="shop"]');
    await eventually("sampleProbe.decoded.length === 11 && sampleProbe.failed.length === 3");
    assert.deepEqual((await evaluate("sampleProbe.failed")).sort(), ["bgm_no_gravity.mp3", "ui_click.mp3", "ui_hover.mp3"]);
    await startRun("office", "classic");
    await gain(4, "> 0.98");
    assert.deepEqual(await evaluate(`(() => {
      const before = sampleProbe.tones;
      const starts = sampleProbe.starts.length;
      AOS.Audio.play('click');
      AOS.Audio.play('hover');
      return { tones: sampleProbe.tones - before, starts: sampleProbe.starts.length - starts, loops: sampleProbe.activeLoops.length };
    })()`), { tones: 2, starts: 0, loops: 0 });
    checks.push("missing-assets-failed-fetch-and-undecodable-bgm-use-synth-fallback");
    assert.deepEqual(failedRequests, []);
    assert.deepEqual(externalRequests, []);
    assert.ok(responses.every(entry => entry.status === 200));
    assert.deepEqual(browser.console, []);
    checks.push("no-console-errors-failed-requests-or-external-requests");
  } catch (error) {
    report.failure = error.stack;
    if (evaluate) {
      report.lastState = await evaluate(`({ state: window.testGame?.state, reward: window.testGame?.reward,
        decoded: window.sampleProbe?.decoded, recentSamples: window.sampleProbe?.starts.slice(-8) })`).catch(() => null);
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
    await writeArtifact("audio-report.json", JSON.stringify(report, null, 2) + "\n");
  }
  console.log("audio: " + (report.failure || `${checks.length} checks, ${report.audioResponses.length} MP3s decoded, ${failedRequests.length} failed requests, ${browser.console.length} console warnings/errors`));
  return !report.failure;
};

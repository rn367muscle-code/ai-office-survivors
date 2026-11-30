"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { setTimeout: wait } = require("node:timers/promises");

const root = path.resolve(__dirname, "..");
const scratch = path.join(root, "_codex", "tmp");
const output = path.join(root, "_codex", "test");
const gameUrl = pathToFileURL(path.join(root, "index.html")).href;
const chrome = process.argv[2];
const launchFlags = [
  "--headless", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
  "--disable-background-networking", "--disable-component-update", "--disable-sync",
  "--disable-crash-reporter", "--disable-client-side-phishing-detection", "--disable-default-apps",
  "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND", "--disable-gpu", "--mute-audio",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding"
];
if (process.argv.includes("--no-sandbox")) launchFlags.push("--no-sandbox");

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
    const entry = message.params;
    if (message.method === "Runtime.exceptionThrown") {
      this.console.push({ source: "exception", text: entry.exceptionDetails.exception?.description || entry.exceptionDetails.text });
    }
    if (message.method === "Runtime.consoleAPICalled" && ["assert", "error", "warning"].includes(entry.type)) {
      this.console.push({ source: entry.type, text: entry.args.map(arg => arg.value ?? arg.description).join(" ") });
    }
    if (message.method === "Log.entryAdded" && ["warning", "error"].includes(entry.entry.level)) {
      this.console.push({ source: entry.entry.source, text: entry.entry.text, url: entry.entry.url });
    }
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chrome timed out on " + method)), 15000);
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

async function check(name, width, height, mobile) {
  const profile = await fs.mkdtemp(path.join(scratch, "chrome-" + name + "-"));
  const browser = new Browser(profile);
  const checks = [];
  const report = { name, width, height, checks, console: browser.console };
  let evaluate;
  try {
    const { targetInfos } = await browser.send("Target.getTargets");
    const { sessionId } = await browser.send("Target.attachToTarget", {
      targetId: targetInfos.find(target => target.type === "page").targetId, flatten: true
    });
    const send = (method, params) => browser.send(method, params, sessionId);
    evaluate = async expression => {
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
      await send("Input.dispatchKeyEvent", { type: "keyDown", code, key: value });
      await send("Input.dispatchKeyEvent", { type: "keyUp", code, key: value });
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
      const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      await fs.writeFile(path.join(output, name + "-" + step + ".png"), Buffer.from(data, "base64"));
      checks.push(step);
    };
    const state = name => eventually("window.__game?.state === " + JSON.stringify(name));

    await send("Page.enable");
    await send("Log.enable");
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
    await send("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile, screenWidth: width, screenHeight: height,
      screenOrientation: { type: width < height ? "portraitPrimary" : "landscapePrimary", angle: width < height ? 0 : 90 }
    });
    if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // Expose the instance only in the test page, to arrange reproducible combat fixtures.
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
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
              Game = new Proxy(value, {construct(target,args) {
                return window.testGame = Reflect.construct(target,args);
              }});
            }
          });
        }
      });
    ` });
    if (!mobile) await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      const probe = window.testAudio = { targets: [], tones: 0 };
      const prototype = AudioContext.prototype;
      const createGain = prototype.createGain;
      const createOscillator = prototype.createOscillator;
      prototype.createGain = function () {
        const node = createGain.call(this);
        if (probe.targets.length < 6) {
          const index = probe.targets.push(node.gain.value) - 1;
          const setTarget = node.gain.setTargetAtTime.bind(node.gain);
          node.gain.setTargetAtTime = (value, time, ramp) => {
            probe.targets[index] = value;
            return setTarget(value, time, ramp);
          };
        }
        return node;
      };
      prototype.createOscillator = function () {
        probe.tones++;
        return createOscillator.call(this);
      };
    ` });
    await send("Page.navigate", { url: gameUrl });
    await state("title");
    await capture("01-title");
    assert.ok(await evaluate(`(() => {
      const stage = document.querySelector(".cast-stage").getBoundingClientRect();
      const art = document.querySelector(".cast-feature").getBoundingClientRect();
      const footer = document.querySelector(".title-footer").getBoundingClientRect();
      return art.height <= stage.height && footer.bottom <= innerHeight + 1;
    })()`), "Title preview and footer fit");
    await click('[data-action="select"][data-value="2"]');
    if (!mobile) await eventually("testAudio.targets[3] === 1 && testAudio.tones > 1");
    await capture("02-character");
    for (const [step, page] of [["03-shop", "shop"], ["04-collection", "collection"], ["05-settings", "settings"]]) {
      await click('.desk-nav [data-action="' + page + '"]');
      await capture(step);
      await key("Escape", "Escape");
      assert.equal(await evaluate("document.querySelectorAll('[role=dialog]').length"), 0);
    }
    await click('[data-action="select"][data-value="0"]');
    await click('[data-action="start"]');
    await state("playing");
    if (!mobile) {
      await eventually("testAudio.targets[3] === 0 && testAudio.targets[4] === 1");
      await evaluate("testGame.changeSetting('sfx', .25); testGame.changeSetting('music', .33)");
      await eventually("testAudio.targets[1] === .25 && testAudio.targets[2] === .33");
      await click('[data-action="mute"]');
      await eventually("testAudio.targets[0] === 0");
      await click('[data-action="mute"]');
      await eventually("testAudio.targets[0] === .25");
      assert.ok(await evaluate(`(() => {
        const before = testAudio.tones;
        for (let i = 0; i < 15; i++) for (const name of ["shoot", "hit", "die"]) AOS.Audio.play(name);
        return testAudio.tones - before <= 1;
      })()`), "Simultaneous combat effects are throttled");
    }
    await evaluate("__game.player.invuln = 60");
    if (mobile) {
      const point = { x: 72, y: height - 95, id: 1 };
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      const owner = await evaluate("testGame.joystick.id");
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point, { x: width - 64, y: height / 2, id: 2 }] });
      assert.ok(owner !== null && owner === await evaluate("testGame.joystick.id"));
      await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, x: 127 }] });
      await eventually("__game.player.x > 15");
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
      await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyD", key: "d" });
      await eventually("__game.player.x > 15");
      await send("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyD", key: "d" });
    }
    if (name !== "landscape") {
      // Let normal movement, waves, damage and pauses run for 30 actual game seconds.
      const deadline = Date.now() + 100000;
      while (Date.now() < deadline) {
        const current = await evaluate("({ time: testGame.time, state: __game.state })");
        assert.notEqual(current.state, "gameover", "Opening 30 seconds are survivable");
        if (current.state === "levelup") await key("Digit1", "1");
        if (current.time >= 30) break;
        await wait(175);
      }
      report.gameplay = await evaluate("({ seconds: testGame.time, enemies: __game.enemies, kills: testGame.kills, fps: __game.fps })");
      assert.ok(report.gameplay.seconds >= 30 && report.gameplay.enemies > 0 && report.gameplay.kills > 0);
    }
    // Freeze spontaneous drafts after the 30-second window so each scripted screen has one trigger.
    await evaluate("__game.player.xp = 0; __game.player.nextXp = Infinity");
    if (await evaluate("__game.state") === "levelup") await key("Digit1", "1");
    await capture("06-gameplay");
    await click('[data-action="pause"]');
    await state("paused");
    await capture("07-pause");
    await key("Escape", "Escape");
    await state("playing");
    await evaluate("__game.forceLevelUp(); __game.player.nextXp = Infinity");
    await state("levelup");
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
    assert.equal(await evaluate("testGame.choices.length"), 4);
    await key("Digit1", "1");
    assert.equal(await evaluate("__game.state"), "levelup", "Opening animation blocks premature choice");
    await wait(100);
    await capture("09a-chest-opening");
    await eventually("testGame.canChooseReward() && !document.querySelector('.chest-reveal')");
    await capture("09-four-choices");
    await click('[data-action="choice"][data-value="3"]');
    await state("playing");
    await evaluate("__game.setTime(298)");
    const clock = Date.now() + 12000;
    while (Date.now() < clock && await evaluate("testGame.time < 300 - 1e-7")) {
      if (await evaluate("__game.state") === "levelup") await key("Digit1", "1");
      await wait(80);
    }
    await eventually("testGame.boss?.type === 'blue' && testGame.time >= 300 - 1e-7");
    if (!mobile) {
      await eventually("testAudio.targets[4] === 0 && testAudio.targets[5] === 1");
      const tones = await evaluate("testAudio.tones");
      await eventually("testAudio.tones > " + tones);
      checks.push("synthesized-title-battle-boss-and-audio-settings");
    }
    await evaluate(`(() => {
      for (const id of Object.keys(AOS.WeaponDefs).slice(0, 6)) AOS.Upgrades.apply(testGame, { kind: "weapon", id });
      for (const id of Object.keys(AOS.Passives).slice(0, 6)) AOS.Upgrades.apply(testGame, { kind: "passive", id });
    })()`);
    await capture("10-boss");
    assert.ok(await evaluate(`(() => {
      const gear = document.querySelector(".hud-player").getBoundingClientRect();
      const bar = document.querySelector(".boss-health").getBoundingClientRect();
      return gear.bottom < bar.top || gear.right < bar.left || bar.right < gear.left;
    })()`), "Boss health does not cover full inventory");
    await evaluate("__game.player.invuln = 0; testGame.hurt(__game.player.maxHp * 2)");
    await state("gameover");
    await capture("11-gameover");
    await click('[data-action="restart"]');
    await eventually("__game.state === 'playing' && testGame.time < 5 && __game.player.level === 1");
    await capture("12-restart");
    await evaluate("__game.player.invuln = 30; __game.setTime(598)");
    await eventually("testGame.boss?.type === 'zombie' && testGame.time >= 600 - 1e-7");
    const replaced = await evaluate(`(() => {
      const id = testGame.boss.id;
      testGame.enemyBullets.use({ x: 1500, y: 1500, vx: 0, vy: 0, r: 6, life: 60, damage: 10, owner: id });
      __game.setTime(898);
      return id;
    })()`);
    await eventually("testGame.boss?.type === 'prod'");
    assert.ok(await evaluate("!testGame.enemyBullets.items.some(item => item.owner === " + replaced + ")"));
    checks.push("boss-replacement");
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
    const phases = await evaluate(`(() => {
      const game = testGame;
      const history = new Set();
      for (let i = 0; i < 600 && game.boss; i++) {
        const boss = game.boss;
        const previous = boss.attack;
        game.update(1 / 60);
        if (boss.attack > previous) history.add(boss.phase);
        game.damage(boss, boss.maxHp * 2, "code");
      }
      return [...history];
    })()`);
    assert.deepEqual(phases, [1, 2, 3]);
    await state("victory");
    await capture("13-victory");
    await click('[data-action="endless"]');
    await eventually("__game.state === 'playing' && testGame.endless");
    await send("Page.reload");
    await state("title");
    assert.ok(await evaluate("testGame.save.record.time >= 900 - 1e-7 && testGame.save.points > 0"));
    checks.push("endless-and-record");
    await send("Page.navigate", { url: gameUrl + "?autostart=1&char=2&debug=1" });
    await eventually("location.search.includes('autostart=1') && window.__game?.state === 'playing' && testGame.charIndex === 2 && !document.querySelector('.fps-meter').hidden");
    await evaluate("__game.grantMeta(500); __game.openShop()");
    await eventually("__game.state === 'title' && document.querySelector('.shop-pane') && testGame.save.points >= 500");
    checks.push("autostart-debug-and-shop-hooks");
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
    await evaluate("__game.start(0); testGame.openReward('chest'); testGame.pause()");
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
    const initialEnemies = await evaluate(`(() => {
      const game = testGame;
      const p = game.player;
      p.invuln = 10;
      p.nextXp = Infinity;
      __game.setTime(535);
      for (const id of ["pulse", "laser", "cloud", "coffee"]) {
        for (let lv = 0; lv < 5; lv++) AOS.Upgrades.apply(game, { kind: "weapon", id });
      }
      for (let i = 0; i < 38; i++) {
        game.director.credit = 2;
        AOS.Enemies.schedule(game, 0);
      }
      game.enemyPool.items.forEach((enemy, i) => {
        const angle = i * 2.39996;
        const distance = 68 + i * 3.5;
        enemy.x = p.x + Math.cos(angle) * distance;
        enemy.y = p.y + Math.sin(angle) * distance;
      });
      return game.enemyPool.items.length;
    })()`);
    assert.ok(initialEnemies >= 76);
    await wait(850);
    await capture("14-crowd");
    report.crowd = await evaluate("({ enemies: __game.enemies, fps: __game.fps })");
    report.crowd.initialEnemies = initialEnemies;
    assert.deepEqual(browser.console, [], "Browser console messages");
  } catch (error) {
    report.failure = error.stack;
    if (evaluate) {
      report.lastState = await evaluate(`window.testGame && ({
        state: testGame.state, time: testGame.time, reward: testGame.reward, level: testGame.player?.level
      })`).catch(() => null);
    }
  } finally {
    await browser.close();
    report.browserDiagnostics = browser.diagnostics.trim().split(/\r?\n/).filter(Boolean);
    await fs.writeFile(path.join(output, name + "-report.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(name + ": " + (report.failure || checks.length + " checks, " + browser.console.length + " console warnings/errors"));
  }
  return !report.failure;
}

async function main() {
  assert.ok(chrome, "Pass the Chrome executable path");
  await fs.mkdir(scratch, { recursive: true });
  await fs.mkdir(output, { recursive: true });
  const results = await Promise.all([
    check("desktop", 1280, 800, false),
    check("portrait", 390, 844, true),
    check("landscape", 844, 390, true)
  ]);
  process.exitCode = results.every(Boolean) ? 0 : 1;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

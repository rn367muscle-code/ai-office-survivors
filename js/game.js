(() => {
  "use strict";
  const A = window.AOS;
  const { clamp, TAU } = A;
  const STEPS = 1 / 60;
  const MAX_SUBSTEPS = 6;
  const SPEEDS = A.GameSpeeds;
  const EARLY_XP = [8, 12, 12, 13, 16];
  const CHEST_OPEN_MS = 670;
  const REWARD_REPEAT_MS = 275;
  const MOVEMENT = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]);
  const LOOT_PRIORITY = { gem: 0, coffee: 1, magnet: 2, supply: 3, chest: 4 };
  const MILESTONE_POINTS = 60;
  const MILESTONE_HEAL = 0.30;
  const MILESTONE_DAMAGE = 3;
  const MILESTONE_STACK_CAP = 5;

  class Game {
    constructor(canvas, root, languageOverride = null) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.save = A.Save.load();
      this.settings = this.save.settings;
      this.languageOverride = A.I18n.valid(languageOverride) ? languageOverride : null;
      this.browserLanguage = A.I18n.fromBrowser(window.navigator?.language);
      this.applyLanguage();
      this.enemyPool = new A.Pool(300);
      this.gems = new A.Pool(1100);
      this.effects = new A.Pool(260);
      this.numbers = new A.Pool(10);
      // Legacy RNG cadence only; these records are never rendered. The old
      // number jitter shared combat RNG, so removing its rolls changes replays.
      this.hitRngHistory = new A.Pool(72);
      this.flashes = [];
      this.grid = new A.Grid();
      this.keys = new Set();
      this.joystick = { id: null, x: 0, y: 0, dx: 0, dy: 0 };
      this.touchPointer = matchMedia("(any-pointer: coarse)");
      this.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
      this.camera = { x: 0, y: 0 };
      this.cameraZoom = 1;
      this.state = "title";
      this.runMode = null;
      this.runMap = null;
      this.runDifficulty = null;
      this.charIndex = 0;
      this.visualTime = 0;
      this.time = 0;
      this.energy = 0;
      this.kills = 0;
      this.earned = 0;
      this.fps = 60;
      this.qualityScale = 1;
      this.hitFlash = 0;
      this.shake = 0;
      this.dt = STEPS;
      this.debug = false;
      this.accumulator = 0;
      this.last = null;
      this.maxSubsteps = MAX_SUBSTEPS;
      this.logicSteps = 0;
      this.frameSteps = 0;
      this.stepCapHits = 0;
      this.capPressure = 0;
      this.pendingDiscoveries = new Map();
      this.nextSave = 0;
      this.frame = this.frame.bind(this);
      this.resize = this.resize.bind(this);
      this.resize();
      this.ui = A.UI.init(this, root);
      this.input();
      this.ui.render();
      A.Audio.update(this.settings, this.state, Boolean(this.boss));
    }

    run() {
      requestAnimationFrame(this.frame);
    }

    input() {
      const cancelMovement = () => {
        this.clearInput();
        if (this.state === "playing" || this.state === "levelup") this.pause();
      };
      window.addEventListener("resize", this.resize);
      window.addEventListener("orientationchange", this.resize);
      window.addEventListener("blur", cancelMovement);
      window.addEventListener("pagehide", () => this.flushSave());
      window.addEventListener("storage", event => {
        if (event.key !== A.Save.key && event.key !== null) return;
        this.syncSave(this.mergeDiscoveries(A.Save.load()));
        this.ui.render();
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          cancelMovement();
          this.flushSave();
        }
      });
      const unlock = event => { if (event.isTrusted) A.Audio.unlock(); };
      document.addEventListener("pointerdown", event => {
        if (event.pointerType === "mouse") unlock(event);
      }, { passive: true });
      for (const type of ["pointerup", "touchend", "click"]) {
        document.addEventListener(type, unlock, { capture: true, passive: true });
      }
      document.addEventListener("keydown", event => {
        if (event.isTrusted) A.Audio.unlock();
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const controlFocused = event.target instanceof HTMLElement && event.target.matches("input, select, textarea");
        if (MOVEMENT.has(event.code)) {
          if (controlFocused) return;
          if (this.state === "playing" || this.state === "levelup" || this.state === "paused") {
            if (this.state === "playing") event.preventDefault();
            this.keys.add(event.code);
          }
          return;
        }
        if (event.repeat) return;
        if (this.ui.key(event)) {
          event.preventDefault();
          return;
        }
        if (this.state === "levelup" && /^[1-4]$/.test(event.key)) {
          event.preventDefault();
          this.choose(Number(event.key) - 1);
        } else if (!controlFocused && event.code === "KeyF" && this.state === "playing") {
          event.preventDefault();
          this.cycleSpeed();
        } else if (!controlFocused && (event.code === "Escape" || event.code === "KeyP")) {
          if (event.code === "Escape" && (this.state === "gameover" || this.state === "victory")) this.sound("back");
          if (this.state === "playing" || this.state === "levelup") this.pause();
          else if (this.state === "paused") this.resume();
          else if (event.code === "Escape" && (this.state === "gameover" || this.state === "victory")) this.toTitle();
        }
      });
      document.addEventListener("keyup", event => this.keys.delete(event.code));
      const pad = this.joystick;
      this.canvas.addEventListener("pointerdown", event => {
        if (this.state !== "playing" || event.pointerType === "mouse" || pad.id !== null) return;
        const fixed = this.settings.joystick === "fixed";
        if (fixed && Math.hypot(event.clientX - this.padX, event.clientY - this.padY) > this.padRadius + 16) return;
        event.preventDefault();
        pad.id = event.pointerId;
        this.canvas.setPointerCapture(event.pointerId);
        pad.x = fixed ? this.padX : event.clientX;
        pad.y = fixed ? this.padY : event.clientY;
        pad.dx = 0;
        pad.dy = 0;
        if (fixed) this.movePad(event);
      }, { passive: false });
      this.canvas.addEventListener("pointermove", event => {
        if (event.pointerId !== pad.id) return;
        event.preventDefault();
        this.movePad(event);
      }, { passive: false });
      const releasePad = event => {
        if (event.pointerId === pad.id) this.resetPad();
      };
      this.canvas.addEventListener("pointerup", releasePad);
      this.canvas.addEventListener("pointercancel", releasePad);
      this.canvas.addEventListener("lostpointercapture", releasePad);
      this.canvas.addEventListener("contextmenu", event => event.preventDefault());
    }

    resetPad() {
      const pad = this.joystick;
      if (pad.id !== null && this.canvas.hasPointerCapture(pad.id)) this.canvas.releasePointerCapture(pad.id);
      pad.id = null;
      pad.dx = 0;
      pad.dy = 0;
    }

    clearInput() {
      this.keys.clear();
      this.resetPad();
    }

    movePad(event) {
      const pad = this.joystick;
      const dx = event.clientX - pad.x;
      const dy = event.clientY - pad.y;
      const length = Math.hypot(dx, dy);
      const strength = clamp((length - 5) / (this.padRadius - 5), 0, 1);
      const scale = length && strength / length;
      pad.dx = dx * scale;
      pad.dy = dy * scale;
    }

    resize() {
      this.width = Math.max(1, window.innerWidth);
      this.height = Math.max(1, window.innerHeight);
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.baseZoom = clamp(Math.min(this.width, this.height) / 760, 0.82, 1.22);
      this.padRadius = clamp(Math.min(this.width, this.height) * 0.13, 43, 63);
      const insets = getComputedStyle(document.documentElement);
      this.padX = this.padRadius + Math.max(24, parseFloat(insets.getPropertyValue("--safe-left")) + 10 || 0);
      this.padY = this.height - this.padRadius - Math.max(26, parseFloat(insets.getPropertyValue("--safe-bottom")) + 10 || 0);
      if (this.joystick.id !== null) this.resetPad();
    }

    // All world bounds and renderers consume the same live scale.
    get zoom() { return this.baseZoom * this.cameraZoom; }

    cameraOffset() {
      const jolt = this.settings.shake && !this.reduceMotion.matches ?
        Math.min(6, this.shake) * (this.settings.reduceShake ? 0.3 : 1) : 0;
      return { x: Math.sin(this.visualTime * 193) * jolt, y: Math.cos(this.visualTime * 155) * jolt };
    }

    worldToScreen(x, y) {
      const offset = this.cameraOffset();
      return { x: (x - this.camera.x) * this.zoom + this.width / 2 + offset.x,
        y: (y - this.camera.y) * this.zoom + this.height / 2 + offset.y };
    }

    // CSS canvas pixels, including the live shake offset (e.g. pointer aim).
    screenToWorld(x, y) {
      const offset = this.cameraOffset();
      return { x: (x - this.width / 2 - offset.x) / this.zoom + this.camera.x,
        y: (y - this.height / 2 - offset.y) / this.zoom + this.camera.y };
    }

    updateCameraZoom(dt) {
      const p = this.player;
      const areaFactor = Math.max(1, p.stats.area / this.cameraBaseArea);
      const rangeFactor = Math.max(1, p.stats.range ?? 1, A.Weapons.rangeFactor(p)) * areaFactor;
      const levelTerm = Math.max(0, p.level - 1) * 0.004;
      const target = clamp(1 - 0.08 * (rangeFactor - 1) - levelTerm, 0.75, 1);
      this.cameraZoom += (target - this.cameraZoom) * (1 - Math.exp(-dt * 3));
    }

    get mode() {
      return this.runMode ?? A.Modes[this.settings.mode] ?? A.Modes.energy;
    }

    get difficulty() { return this.runDifficulty ?? A.Difficulties[this.settings.difficulty] ?? A.Difficulties.normal; }

    setDifficulty(id) {
      if (this.state === "title" && Object.hasOwn(A.Difficulties, id)) {
        this.commitSave(save => { save.settings.difficulty = id; });
        this.runDifficulty = null;
        this.ui.render();
      }
      return this.difficulty.id;
    }

    get map() {
      return this.runMap ?? A.Maps[this.settings.map] ?? A.Maps.office;
    }

    setMode(id) {
      if (this.state === "title" && A.Modes[id] && this.settings.mode !== id) {
        this.commitSave(save => { save.settings.mode = id; });
        this.ui.render();
      }
      return this.mode.id;
    }

    setMap(id) {
      if (this.state === "title" && A.Maps[id] && this.settings.map !== id) {
        this.commitSave(save => { save.settings.map = id; });
        this.ui.render();
      }
      return this.map.id;
    }

    start(index = this.charIndex, modeId = this.mode.id, mapId = this.map.id) {
      const mode = A.Modes[modeId] ?? this.mode;
      const map = A.Maps[mapId] ?? this.map;
      if (this.player && this.state !== "title") this.settle();
      if (this.settings.mode !== mode.id || this.settings.map !== map.id) {
        this.commitSave(save => {
          save.settings.mode = mode.id;
          save.settings.map = map.id;
        });
      }
      this.runMode = mode;
      this.runMap = map;
      this.runDifficulty = A.Difficulties[this.settings.difficulty] ?? A.Difficulties.normal;
      this.charIndex = clamp(Number.isFinite(index) ? Math.floor(index) : 0, 0, A.Characters.length - 1);
      const character = A.Characters[this.charIndex];
      this.runPerks = { ...this.save.perks };
      this.runEquipment = A.Equipment.bonuses(this.save.equipment);
      this.equipmentDrops = [];
      this.equipmentRewarded = 0;
      this.clearInput();
      this.enemyPool.clear();
      this.gems.clear();
      this.effects.clear();
      this.numbers.clear();
      this.hitRngHistory.clear();
      this.flashes.length = 0;
      this.punchLock = 0;
      this.eliteStopLock = 0;
      this.grid.rebuild(this.enemyPool.items);
      this.camera.x = this.camera.y = 0;
      this.cameraZoom = 1;
      this.time = this.kills = this.earned = this.paidPoints = this.bonusPoints = this.bossKills = 0;
      this.energy = this.clearTime = this.capPressure = 0;
      this.shake = this.hitFlash = this.hitStop = this.hitStopLock = this.gemCombo = this.comboTime = 0;
      this.player = {
        x: 0, y: 0, r: 16, hp: 0, maxHp: 0, level: 1, xp: 0, nextXp: EARLY_XP[0],
        invuln: 0, face: 1, weapons: {}, passives: {}, stats: {}, moving: false, inventoryVersion: 0
      };
      this.weaponDamage = {};
      this.choices = [];
      this.reward = "";
      this.chestAnim = 0;
      this.rewardReadyAt = 0;
      this.resumeState = "playing";
      this.banned = new Set();
      this.tools = {
        revive: this.runPerks.revive || 0,
        reroll: this.runPerks.reroll || 0,
        skip: this.runPerks.skip || 0,
        banish: this.runPerks.banish || 0
      };
      this.endless = false;
      this.endlessMilestones = null;
      this.newRecord = false;
      this.announcement = null;
      this.boss = null;
      this.tutorial = !this.save.tutorialSeen;
      A.Weapons.init(this);
      A.Enemies.init(this);
      A.Upgrades.apply(this, { kind: "weapon", id: character.weapon });
      A.Upgrades.recalculate(this);
      this.cameraBaseArea = this.player.stats.area;
      this.sound("run-start", map.id);
      this.transition("playing");
    }

    transition(state) {
      this.state = state;
      this.accumulator = 0;
      this.last = null;
      this.resetPad();
      if (state === "title" || state === "gameover" || state === "victory") this.keys.clear();
      this.ui.render();
    }

    pause() {
      if (this.state !== "playing" && this.state !== "levelup") return;
      this.resumeState = this.state;
      this.transition("paused");
    }

    resume() {
      if (this.state !== "paused") return;
      this.sound("back");
      this.transition(this.resumeState || "playing");
    }

    toTitle() {
      if (this.player && this.state !== "title") this.settle();
      this.runDifficulty = null;
      this.runMode = null;
      this.runMap = null;
      this.transition("title");
    }

    continueEndless() {
      if (this.state !== "victory") return;
      this.endless = true;
      const { start, step, progress } = this.mode.endlessMilestones;
      // A late clear starts at the next future threshold on the mode's original schedule.
      const next = start + step * Math.max(1, 1 + Math.floor((progress(this) - start) / step));
      this.endlessMilestones = { count: 0, next, damagePercent: 0, notice: null };
      this.player.invuln = Math.max(this.player.invuln, 1.4);
      this.announce("run.endlessStarted", this.mode.endlessHintKey, 2.5);
      this.transition("playing");
    }

    get endlessMilestonePoints() {
      return (this.endlessMilestones?.count ?? 0) * MILESTONE_POINTS;
    }

    updateEndlessMilestones() {
      const milestones = this.endlessMilestones;
      const schedule = this.mode.endlessMilestones;
      const progress = schedule.progress(this);
      if (progress < milestones.next) return;

      const reached = 1 + Math.floor((progress - milestones.next) / schedule.step);
      milestones.count += reached;
      milestones.next += reached * schedule.step;
      milestones.damagePercent = MILESTONE_DAMAGE * Math.min(milestones.count, MILESTONE_STACK_CAP);
      const p = this.player;
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * MILESTONE_HEAL * reached);
      // A test jump across several thresholds shares one supply and celebration.
      milestones.notice = {
        until: this.time + 5, points: reached * MILESTONE_POINTS, healed: Math.round(p.hp - before),
        supplyDropped: Boolean(this.spawnLoot("supply", p.x + 40 * p.face, p.y))
      };
      this.sound("milestone");
      this.commitSave(save => {
        const record = save.records[this.map.id][this.mode.id];
        if (record.endlessMilestone >= milestones.count) return false;
        record.endlessMilestone = milestones.count;
        this.newRecord = true;
        return true;
      });
    }

    forceLevelUp() {
      if (this.state === "playing") this.openReward("level");
    }

    setTime(seconds) {
      if (!this.player || !Number.isFinite(seconds)) return;
      const next = Math.max(0, seconds);
      A.Enemies.jump(this, next);
      this.time = next;
    }

    get energyLoop() {
      return this.endless ? Math.floor(this.energy / A.Energy.full) : 0;
    }

    get energyPct() {
      return (this.energy - this.energyLoop * A.Energy.full) / A.Energy.perPercent;
    }

    setEnergy(pct) {
      this.mode.setEnergy?.(this, pct);
    }

    setSpeed(value) {
      this.changeSetting("speed", value);
      return this.settings.speed;
    }

    cycleSpeed() {
      return this.setSpeed(SPEEDS[(SPEEDS.indexOf(this.settings.speed) + 1) % SPEEDS.length]);
    }

    dismissTutorial() {
      this.tutorial = false;
      if (!this.save.tutorialSeen) this.commitSave(save => { save.tutorialSeen = true; });
      this.ui.update();
    }

    announce(titleKey, subtitleKey, duration = 2, titleParams, subtitleParams) {
      this.announcement = { titleKey, subtitleKey, titleParams, subtitleParams, until: performance.now() + duration * 1000 };
    }

    discover(group, id) {
      const list = this.save.seen[group];
      if (list && !list.includes(id)) {
        list.push(id);
        if (!this.pendingDiscoveries.has(group)) this.pendingDiscoveries.set(group, new Set());
        this.pendingDiscoveries.get(group).add(id);
      }
    }

    mergeDiscoveries(save) {
      for (const [group, ids] of this.pendingDiscoveries) {
        for (const id of ids) if (!save.seen[group].includes(id)) save.seen[group].push(id);
      }
      return save;
    }

    syncSave(save) {
      this.save = save;
      this.settings = save.settings;
      if (this.applyLanguage()) this.ui.render();
    }

    applyLanguage() {
      return A.I18n.setLanguage(this.languageOverride ?? this.settings.language ?? this.browserLanguage);
    }

    setLanguage(locale) {
      if (!A.I18n.valid(locale)) return false;
      this.languageOverride = null;
      this.commitSave(save => { save.settings.language = locale; });
      return true;
    }

    commitSave(change) {
      const save = this.mergeDiscoveries(A.Save.load(this.save));
      const applied = change(save);
      if (applied !== false || this.pendingDiscoveries.size) A.Save.write(save);
      this.pendingDiscoveries.clear();
      this.syncSave(save);
      return applied;
    }

    flushSave() {
      if (this.pendingDiscoveries.size) this.commitSave(() => {});
    }

    changeSetting(key, value) {
      if (!Object.prototype.hasOwnProperty.call(this.settings, key)) return;
      if (key === "language") {
        this.setLanguage(value);
        return;
      } else if (key === "music" || key === "sfx") {
        const volume = Number(value);
        if (!Number.isFinite(volume)) return;
        value = clamp(volume, 0, 1);
      } else if (key === "quality") {
        if (!["auto", "high", "low"].includes(value)) return;
      } else if (key === "joystick") {
        if (!["floating", "fixed"].includes(value)) return;
        this.resetPad();
      } else if (key === "speed") {
        if (!SPEEDS.includes(value) || value === this.settings.speed) return;
      } else if (key === "mode") {
        this.setMode(value);
        return;
      } else if (key === "map") {
        this.setMap(value);
        return;
      } else if (key === "difficulty") {
        this.setDifficulty(value);
        return;
      } else {
        value = Boolean(value);
      }
      this.commitSave(save => { save.settings[key] = value; });
      if (key === "speed") this.ui.update();
      A.Audio.update(this.settings, this.state, Boolean(this.boss));
    }

    grantMeta(amount) {
      if (Number.isFinite(amount) && amount > 0) {
        this.commitSave(save => { save.points = Math.min(Number.MAX_SAFE_INTEGER, save.points + Math.floor(amount)); });
        this.ui.render();
      }
      return this.save.points;
    }

    purchase(id) {
      const perk = A.Shop.find(item => item.id === id);
      if (!perk) return false;
      return this.commitSave(save => {
        const level = save.perks[id] || 0;
        const cost = perk.cost * (level + 1);
        if (level >= perk.max || save.points < cost) return false;
        save.points -= cost;
        save.perks[id] = level + 1;
        return true;
      });
    }

    unlock(index) {
      const character = A.Characters[index];
      if (!character) return false;
      return this.commitSave(save => {
        if (save.unlocked.includes(index) || save.points < character.cost) return false;
        save.points -= character.cost;
        save.unlocked.push(index);
        return true;
      });
    }

    resetSave() {
      this.pendingDiscoveries.clear();
      this.syncSave(A.Save.fresh());
      A.Save.write(this.save);
    }

    settle(won = false) {
      const mode = this.mode;
      const mapId = this.map.id;
      const points = Math.floor(this.time / 3 + this.kills * 0.67) + this.bossKills * 105 +
        this.bonusPoints + this.endlessMilestonePoints;
      this.earned = Math.max(this.earned, Math.floor(points * this.difficulty.reward * (this.map.reward ?? 1) * (1 + (this.runEquipment?.coins || 0))));
      const delta = this.earned - this.paidPoints;
      this.commitSave(save => {
        const dropped = A.Equipment.drops(this, save, won);
        if (delta > 0) {
          save.points = Math.min(Number.MAX_SAFE_INTEGER, save.points + delta);
          this.paidPoints = this.earned;
        }
        const record = save.records[mapId][mode.id];
        if (won) record.wins = Math.min(Number.MAX_SAFE_INTEGER, record.wins + 1);
        const scoreRecord = this.earned > record.score;
        if (scoreRecord) record.score = this.earned;
        const improved = mode.updateRecord(this, record) || scoreRecord;
        if (improved) this.newRecord = true;
        return improved || delta > 0 || won || dropped;
      });
    }

    sound(name, value) {
      A.Audio.play(name, value);
    }

    effect(kind, x, y, color, count = 8) {
      const total = Math.min(this.effects.free.length, Math.ceil(count * this.qualityScale));
      for (let i = 0; i < total; i++) {
        const a = Math.random() * TAU;
        const speed = 20 + Math.random() * (kind === "level" || kind === "boss" ? 245 : 155);
        const life = 0.21 + Math.random() * 0.4;
        this.effects.use({
          kind, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life, maxLife: life,
          color, size: 2 + Math.random() * (kind === "gem" ? 2.2 : 5.2)
        });
      }
    }

    damage(enemy, amount, weaponId, knockback = 0) {
      if (this.state !== "playing" || enemy.slot < 0 || enemy.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return 0;
      const p = this.player;
      const critical = Math.random() < p.stats.crit;
      const armor = enemy.armorHits > 0 ? enemy.variant : null;
      const milestoneDamage = 1 + (this.endlessMilestones?.damagePercent ?? 0) / 100;
      const mainBonus = weaponId === A.Characters[this.charIndex].weapon ? (this.runEquipment?.mainDamage || 0) : 0;
      const power = amount * p.stats.attack * (critical ? 1.75 : 1) * (armor?.damageTaken ?? 1) * milestoneDamage * (1 + mainBonus);
      const floor = enemy.boss ? A.Enemies.healthFloor(this, enemy) : 0;
      const nextHp = Math.max(floor, enemy.hp - power);
      const dealt = enemy.hp - nextHp;
      if (!dealt) return 0;
      enemy.hp = nextHp;
      const heavy = ["keyboard", "coffee", "pulse", "sticky"].includes(weaponId) || knockback >= 90;
      const dense = this.enemyPool.items.length > 120;
      // A bounded list keeps fresh hits readable without whitening the entire crowd.
      if (!enemy.boss && !enemy.elite) {
        for (let i = this.flashes.length - 1; i >= 0; i--) {
          const f = this.flashes[i];
          if (f.enemy.slot < 0 || f.enemy.id !== f.id || f.enemy.hit <= 0 || f.enemy === enemy) this.flashes.splice(i, 1);
        }
        const limit = dense ? 24 : 48;
        while (this.flashes.length >= limit) {
          const weak = this.flashes.findIndex(f => !f.enemy.hitStrong);
          const [old] = this.flashes.splice(weak < 0 ? 0 : weak, 1);
          old.enemy.hit = 0;
        }
        this.flashes.push({ enemy, id: enemy.id });
      }
      enemy.hit = enemy.boss || enemy.elite ? 0.10 : dense ? (critical || heavy ? 0.06 : 0.04) : (critical || heavy ? 0.10 : 0.075);
      enemy.hitStrong = critical || heavy;
      knockback = Math.max(knockback, heavy ? 90 : 26) * (critical ? 1.6 : 1);
      this.weaponDamage[weaponId] = (this.weaponDamage[weaponId] || 0) + dealt;
      if (knockback > 0) {
        const dx = enemy.x - p.x || 0.01;
        const dy = enemy.y - p.y;
        const scale = knockback * (enemy.boss ? 0.30 : enemy.elite ? 0.40 : enemy.type === "crash" ? 0.55 : 1) *
          (armor?.knockback ?? 1) / Math.max(1, Math.hypot(dx, dy));
        enemy.pushX += dx * scale;
        enemy.pushY += dy * scale;
      }
      if (armor && --enemy.armorHits === 0) this.effect("death", enemy.x, enemy.y, armor.color, 10);
      this.damageNumber(enemy, dealt, critical);
      if (this.punchLock <= 0) {
        this.shake = Math.max(this.shake, critical ? 3 : heavy ? 2.5 : 1.1);
        this.punchLock = heavy || critical ? 0.09 : 0.065;
      }
      if ((critical || heavy) && this.hitStopLock <= 0) {
        this.hitStop = Math.max(this.hitStop, 0.016);
        this.hitStopLock = dense ? 0.65 : 0.28;
      }
      if (enemy.hp > 0) {
        this.sound("hit", critical ? "crit" : heavy ? "heavy" : "light");
        return dealt;
      }
      const boss = enemy.boss;
      const type = enemy.type;
      const x = enemy.x;
      const y = enemy.y;
      const mode = this.mode;
      if (!enemy.fragment) {
        this.kills++;
        mode.onKill?.(this, type, boss, enemy.elite, enemy.variant?.energy);
      }
      const color = enemy.variant?.color ?? (enemy.fragment ? A.EnemyVariantDefs.split.color : A.EnemyDefs[type].color);
      this.effect(boss ? "boss" : "death", x, y, color, boss ? 65 : enemy.elite ? 21 : enemy.fragment ? 4 : 8);
      this.sound(boss ? "win" : "die");
      if (enemy.elite) {
        this.shake = Math.max(this.shake, 4.5);
        if (this.eliteStopLock <= 0) {
          this.hitStop = Math.max(this.hitStop, 0.032);
          this.hitStopLock = Math.max(this.hitStopLock, 0.65);
          this.eliteStopLock = 0.8;
        }
      }
      this.enemyPool.remove(enemy);
      A.Enemies.onDeath(this, enemy);
      if (boss) {
        A.Enemies.clearHazards(this, enemy.id);
        this.boss = null;
        this.bossKills++;
        this.commitSave(save => A.Equipment.drops(this, save, false));
        this.hitStop = 0.075;
        this.shake = 11;
        if (!this.endless && mode.isVictory(this, type)) {
          this.enemyBullets.clear();
          this.warnings.clear();
          this.clearTime = this.time;
          this.settle(true);
          this.transition("victory");
        } else {
          mode.announceDefeat(this, type);
        }
      }
      return dealt;
    }

    hurt(amount) {
      if (this.state !== "playing") return;
      const p = this.player;
      if (p.invuln > 0) return;
      p.hp = Math.max(0, p.hp - amount * this.difficulty.damage * (1 - (p.stats.defense || 0)) * (1 - A.Weapons.coffeeShield(p)));
      p.invuln = 0.70;
      this.hitFlash = 1;
      this.shake = 8;
      this.hitStop = 0.036;
      this.sound("hurt");
      this.effect("hurt", p.x, p.y, "#ff818a", 13);
      if (p.hp > 0) return;
      if (this.tools.revive > 0) {
        this.tools.revive--;
        p.hp = p.maxHp * 0.55;
        p.invuln = 2.4;
        this.announce("run.revive", "run.reviveHeal", 1.9);
        this.effect("revive", p.x, p.y, "#aefed1", 35);
        this.sound("revive");
        return;
      }
      this.settle();
      this.transition("gameover");
    }

    spawnLoot(type, x, y, value = 1) {
      if (!this.gems.free.length) {
        let oldest = null;
        for (const item of this.gems.items) {
          if (LOOT_PRIORITY[item.type] > LOOT_PRIORITY[type] || (item.pulled && type !== "chest" && type !== "supply")) continue;
          if (!oldest || LOOT_PRIORITY[item.type] < LOOT_PRIORITY[oldest.type] ||
              (item.type === oldest.type && item.born < oldest.born)) oldest = item;
        }
        if (oldest) this.gems.remove(oldest);
      }
      return this.gems.use({ type, x, y, value, born: this.time, pulled: false, pull: 0, seed: Math.random() * TAU });
    }

    collect(item) {
      const p = this.player;
      if (item.type === "gem") {
        const lateRamp = this.mode.xpRamp(this);
        const lateRunScale = 1 - 0.56 * clamp(lateRamp, 0, 1);
        const earlyScale = p.level <= EARLY_XP.length && this.time <= 60 ? 1.20 : 1;
        p.xp += item.value * p.stats.xp * lateRunScale * earlyScale;
        this.gemCombo = this.comboTime > 0 ? this.gemCombo + 1 : 1;
        this.comboTime = 0.85;
        this.sound("gem", this.gemCombo);
        this.effect("gem", item.x, item.y, item.value > 4 ? "#ffd679" : "#93e9dd", 3);
      } else if (item.type === "coffee" || item.type === "supply") {
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.20);
        this.effect("revive", p.x, p.y, "#abf4bc", 14);
        this.sound("revive");
      } else if (item.type === "magnet") {
        for (const gem of this.gems.items) {
          if (gem.type === "gem") gem.pulled = true;
        }
        this.effect("gem", p.x, p.y, "#bba8ff", 25);
        this.sound("chest");
      } else if (item.type === "chest") {
        this.openReward("chest");
      }
    }

    updateLoot(dt) {
      const p = this.player;
      const items = this.gems.items;
      const sweep = this.director.frame % 60 === 0;
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        const dx = p.x - item.x;
        const dy = p.y - item.y;
        const distance2 = dx * dx + dy * dy;
        const age = this.time - item.born;
        if (sweep && !item.pulled && age > 25 &&
            (distance2 > 1600 ** 2 || (age > 120 && item.type !== "chest"))) {
          this.gems.remove(item);
          continue;
        }
        const reach = item.type === "gem" ? p.stats.pickup : 25;
        if (!item.pulled && distance2 > reach * reach) continue;
        const distance = Math.sqrt(distance2);
        if (distance < 17 || item.type !== "gem") {
          this.gems.remove(item);
          this.collect(item);
          if (this.state !== "playing") return;
          continue;
        }
        item.pulled = true;
        item.pull = Math.min(720, item.pull + 1560 * dt);
        const step = Math.min(distance, Math.max(120, item.pull) * dt) / distance;
        item.x += dx * step;
        item.y += dy * step;
        if (this.qualityScale >= 0.6 && Math.random() < 0.11) {
          this.effect("gem", item.x, item.y, "#98e9d8", 1);
        }
      }
      this.checkLevel();
    }

    checkLevel(delay = 0) {
      if (this.player.xp < this.player.nextXp || this.state !== "playing") return;
      this.player.xp -= this.player.nextXp;
      this.openReward("level", delay);
    }

    openReward(reward, delay = 0) {
      if (this.state !== "playing") return;
      const p = this.player;
      this.reward = reward;
      const now = performance.now();
      this.chestAnim = reward === "chest" ? now : 0;
      this.rewardReadyAt = now + (reward === "chest" && !this.reduceMotion.matches ? CHEST_OPEN_MS : delay);
      if (reward === "level") {
        p.level++;
        p.nextXp = EARLY_XP[p.level - 1] ?? Math.floor(5 + p.level * 2.18 + p.level ** 1.36 * 0.30 + Math.max(0, p.level - 40) ** 1.35);
      }
      this.choices = A.Upgrades.roll(this);
      this.effect("level", p.x, p.y, reward === "chest" ? "#ffdf81" : "#a5f5d0", 35);
      this.sound(reward === "chest" ? "chest" : "level");
      this.transition("levelup");
    }

    canChooseReward() {
      return this.state === "levelup" && (performance.now() >= this.rewardReadyAt ||
        (this.reward === "chest" && this.reduceMotion.matches));
    }

    choose(index) {
      if (!this.canChooseReward() || !this.choices[index]) return false;
      A.Upgrades.apply(this, this.choices[index]);
      this.sound("upgrade");
      this.finishReward();
      return true;
    }

    finishReward() {
      this.choices = [];
      this.reward = "";
      this.chestAnim = this.rewardReadyAt = 0;
      this.transition("playing");
      this.checkLevel(REWARD_REPEAT_MS);
    }

    reroll() {
      if (!this.canChooseReward() || this.tools.reroll <= 0) return false;
      this.tools.reroll--;
      this.choices = A.Upgrades.roll(this, this.choices);
      this.ui.render();
      return true;
    }

    skip() {
      if (!this.canChooseReward() || this.tools.skip <= 0) return false;
      this.tools.skip--;
      this.finishReward();
      return true;
    }

    banish(index) {
      if (!this.canChooseReward() || this.tools.banish <= 0) return false;
      const choice = this.choices[index];
      if (!choice || !["weapon", "passive"].includes(choice.kind)) return false;
      this.tools.banish--;
      this.banned.add(choice.id);
      this.choices = A.Upgrades.roll(this);
      this.ui.render();
      return true;
    }

    update(dt) {
      if (this.state !== "playing") return;
      const p = this.player;
      const pad = this.joystick;
      this.time += dt;
      p.invuln = Math.max(0, p.invuln - dt);
      this.comboTime -= dt;
      const key = (a, b) => Number(this.keys.has(a) || this.keys.has(b));
      let dx = pad.dx + key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft");
      let dy = pad.dy + key("KeyS", "ArrowDown") - key("KeyW", "ArrowUp");
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      p.moving = length > 0.001;
      if (Math.abs(dx) > 0.015) p.face = dx < 0 ? -1 : 1;
      p.x += dx * p.stats.speed * dt;
      p.y += dy * p.stats.speed * dt;
      p.hp = Math.min(p.maxHp, p.hp + p.stats.regen * dt);
      if (this.tutorial && this.time >= 12) this.dismissTutorial();
      this.camera.x += (p.x - this.camera.x) * 0.105;
      this.camera.y += (p.y - this.camera.y) * 0.105;
      this.updateCameraZoom(dt);

      A.Enemies.schedule(this, dt);
      A.Enemies.move(this, dt);
      this.grid.rebuild(this.enemyPool.items);
      A.Weapons.update(this, dt);
      if (this.state !== "playing") return;
      if (this.endlessMilestones) this.updateEndlessMilestones();
      A.Enemies.hazards(this, dt);
      if (this.state !== "playing") return;
      this.updateLoot(dt);
    }

    damageNumber(enemy, dealt, critical) {
      this.preserveHitRng(enemy, critical);
      if (!critical || !this.settings.numbers || !this.numbers.free.length) return;
      // Fill the reusable pool object directly. Full pools drop new crits.
      const n = this.numbers.free[this.numbers.free.length - 1];
      n.x = enemy.x;
      n.y = enemy.y - enemy.r * 0.6;
      n.life = n.maxLife = 0.60;
      n.text = String(Math.max(1, Math.round(dealt)));
      n.color = "#ffdf45";
      n.crit = true;
      this.numbers.use(n);
    }

    preserveHitRng(enemy, critical) {
      const pool = this.hitRngHistory;
      if (!this.settings.numbers || (this.qualityScale <= 0.5 && !critical && pool.items.length >= 28)) return;
      let oldest = null;
      for (const hit of pool.items) {
        if (!oldest || hit.born < oldest.born) oldest = hit;
        if (hit.crit === critical && this.visualTime - hit.born < .08 &&
            Math.abs(hit.x - enemy.x) < 24 && Math.abs(hit.y - enemy.y) < 24) return;
      }
      // Preserve the prior roll and retention rules without spawning text or
      // evicting anything from the ten-object visible number pool.
      if (!pool.free.length) pool.remove(oldest);
      Math.random();
      const hit = pool.free[pool.free.length - 1];
      hit.x = enemy.x; hit.y = enemy.y; hit.born = this.visualTime;
      hit.crit = critical; hit.life = .52;
      pool.use(hit);
    }

    animate(dt) {
      this.visualTime += dt;
      this.hitStopLock = Math.max(0, (this.hitStopLock || 0) - dt);
      this.punchLock = Math.max(0, (this.punchLock || 0) - dt);
      this.eliteStopLock = Math.max(0, (this.eliteStopLock || 0) - dt);
      this.shake *= Math.exp(-dt * 11);
      this.hitFlash = Math.max(0, this.hitFlash - dt * 3.8);
      const effects = this.effects.items;
      const damping = Math.exp(-dt * 3.1);
      for (let i = effects.length - 1; i >= 0; i--) {
        const fx = effects[i];
        fx.life -= dt;
        if (fx.life <= 0) {
          this.effects.remove(fx);
          continue;
        }
        fx.x += fx.vx * dt;
        fx.y += fx.vy * dt;
        fx.vx *= damping;
        fx.vy *= damping;
      }
      const numbers = this.numbers.items;
      const history = this.hitRngHistory.items;
      for (let i = history.length - 1; i >= 0; i--) {
        history[i].life -= dt;
        if (history[i].life <= 0) this.hitRngHistory.remove(history[i]);
      }
      for (let i = numbers.length - 1; i >= 0; i--) {
        const n = numbers[i];
        n.life -= dt;
        n.y -= dt * (n.crit ? 54 : 37);
        if (n.life <= 0) this.numbers.remove(n);
      }
    }

    drawPad() {
      if (this.state !== "playing") return;
      const pad = this.joystick;
      const r = this.padRadius;
      const fixed = this.settings.joystick === "fixed" && this.touchPointer.matches;
      if (pad.id === null && !fixed) return;
      const x = pad.id === null ? this.padX : clamp(pad.x, r, this.width - r);
      const y = pad.id === null ? this.padY : clamp(pad.y, r, this.height - r);
      const c = this.ctx;
      c.save();
      c.globalAlpha = pad.id === null ? 0.42 : 0.83;
      c.lineWidth = 2;
      c.strokeStyle = "#89c3bd";
      c.fillStyle = "#263949dc";
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(x + pad.dx * r * 0.69, y + pad.dy * r * 0.69, r * 0.30, 0, TAU);
      c.fillStyle = "#a6efd3";
      c.fill();
      c.restore();
    }

    draw() {
      const ctx = this.ctx;
      const p = this.player;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (this.state === "title" || !p) {
        A.Art.title(ctx, this);
        return;
      }
      const { x, y } = this.camera;
      const offset = this.cameraOffset();
      ctx.fillStyle = "#132230";
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.save();
      ctx.translate(this.width * 0.5 + offset.x, this.height * 0.5 + offset.y);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-x, -y);
      const halfW = this.width / (this.zoom * 2) + 100;
      const halfH = this.height / (this.zoom * 2) + 100;
      A.Art.floor(ctx, this);
      if (this.map.id === "server") A.Enemies.drawBlackout(ctx, this, halfW, halfH);
      for (const item of this.gems.items) {
        if (Math.abs(item.x - x) < halfW && Math.abs(item.y - y) < halfH) A.Art.loot(ctx, item, this.visualTime);
      }
      A.Enemies.draw(ctx, this, halfW, halfH, false);
      A.Weapons.draw(ctx, this);
      let visibleEnemies = 0;
      for (const e of this.enemyPool.items) {
        if (Math.abs(e.x - x) < halfW && Math.abs(e.y - y) < halfH) visibleEnemies++;
      }
      for (const e of this.enemyPool.items) {
        if (Math.abs(e.x - x) < halfW && Math.abs(e.y - y) < halfH) A.Art.enemy(ctx, e, this.visualTime, visibleEnemies <= 120);
      }
      A.Art.effects(ctx, this, halfW, halfH);
      A.Art.player(ctx, p, this.charIndex, this.visualTime);
      A.Enemies.draw(ctx, this, halfW, halfH, true);
      ctx.restore();
      A.Art.overlay(ctx, this);
      this.drawPad();
    }

    frame(now) {
      const raw = this.last === null ? 0 : Math.max(0, (now - this.last) / 1000);
      this.last = now;
      this.frameSteps = 0;
      const playing = this.state === "playing";
      if (playing) {
        if (raw > 0) this.fps += (1 / Math.max(raw, 1 / 240) - this.fps) * 0.065;
        this.accumulator += raw * this.settings.speed;
        const available = Math.floor((this.accumulator + 1e-9) / STEPS);
        this.accumulator = Math.max(0, this.accumulator - available * STEPS);
        const capped = available >= MAX_SUBSTEPS;
        if (capped) this.stepCapHits++;
        this.capPressure += (Number(capped) - this.capPressure) * 0.12;
        if (this.settings.quality === "auto") {
          const target = clamp(Math.min((this.fps - 24) / 30, 1.15 - this.capPressure), 0.25, 1);
          this.qualityScale += (target - this.qualityScale) * 0.045;
        }
        for (let i = 0; i < Math.min(available, MAX_SUBSTEPS) && this.state === "playing"; i++) {
          this.step();
        }
      } else if (this.state === "title") {
        this.animate(Math.min(0.10, raw));
      }
      if (this.settings.quality !== "auto") this.qualityScale = this.settings.quality === "low" ? 0.34 : 1;
      this.draw();
      this.ui.update();
      A.Audio.update(this.settings, this.state, Boolean(this.boss));
      if (this.pendingDiscoveries.size && now >= this.nextSave) {
        this.flushSave();
        this.nextSave = now + 3300;
      }
      requestAnimationFrame(this.frame);
    }

    step() {
      if (this.hitStop > 0) {
        this.hitStop = Math.max(0, this.hitStop - STEPS);
      } else {
        this.logicSteps++;
        this.frameSteps++;
        this.update(STEPS);
      }
      this.animate(STEPS);
    }
  }

  A.Game = Game;
})();

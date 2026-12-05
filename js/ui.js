(() => {
  "use strict";

  const AOS = window.AOS = window.AOS || {};
  const { t, number: localNumber, list } = AOS.I18n;
  const number = (value, options = { maximumFractionDigits: 0 }) => localNumber(Number(value) || 0, options);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const copy = (key, params) => escape(t(key, params));
  const formatTime = value => {
    const s = Math.max(0, Math.floor((value || 0) + 1e-7));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  };
  const ratio = (value, max) => max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const displayedEnergy = (value = 0) => {
    // Keep the first few kills visible without rounding into an unreached milestone.
    const precision = value < 1 ? 100 : 10;
    return Math.floor(value * precision + 1e-9) / precision;
  };
  const formatEnergy = value => number(displayedEnergy(value), { maximumFractionDigits: 2 }) + "%";
  const speedLabel = value => number(value, { maximumFractionDigits: 1 }) + "×";
  const endlessRecordKey = "record.bestMilestone";
  const modeCopy = {
    classic: {
      description: "mode.classic.summary",
      tutorial: "mode.classic.tutorial",
      win: "result.classic.win",
      lose: "result.classic.lose",
      endlessLose: "result.classic.endlessLose"
    },
    energy: {
      description: "mode.energy.summary",
      tutorial: "mode.energy.tutorial",
      win: "result.energy.win",
      lose: "result.energy.lose",
      endlessLose: "result.energy.endlessLose"
    }
  };
  function recordStats(record, modeId, showEndless = false) {
    const stats = modeId === "energy"
      ? [["record.bestEnergy", formatEnergy(record.energy)], ["record.fastestClear", record.clearTime ? formatTime(record.clearTime) : copy("record.noClear")]]
      : [["record.bestTime", formatTime(record.time)], ["record.bestKills", number(record.kills)]];
    if (showEndless) stats.push([endlessRecordKey, number(record.endlessMilestone)]);
    stats.push(["record.wins", number(record.wins)]);
    return stats;
  }
  const collectionNames = { weapons: "item.weapon", passives: "item.passive", enemies: "codex.enemies", evolutions: "codex.evolutions" };
  const kindNames = { weapon: "item.weapon", passive: "item.passive", evolution: "item.evolution", coins: "item.points", heal: "item.heal" };
  const equipmentKey = key => "equipment." + key;
  const chestDuration = 670;

  function button(action, label, classes = "", attrs = "") {
    return '<button type="button" data-action="' + action + '" class="button ' + classes + '" ' + attrs + '>' + label + '</button>';
  }

  const valueAttr = value => 'data-value="' + escape(value) + '"';
  const tone = color => /^#[a-f0-9]{3,8}$/i.test(color || "") ? 'style="--tone:' + color + '"' : "";
  const art = (kind, id = "", className = "") => '<canvas aria-hidden="true" class="ui-art ' + className +
    '" data-art="' + kind + '" data-id="' + escape(id) + '"></canvas>';
  const langOptions = [
    ["zh-TW", "language.zh-TW"], ["en", "language.en"], ["ja", "language.ja"]
  ];
  const languageSelect = () => '<select data-setting="language">' + langOptions.map(([locale, key]) =>
    '<option value="' + locale + '" lang="' + locale + '"' + (locale === AOS.I18n.language ? ' selected' : '') + '>' +
    copy(key) + '</option>').join("") + '</select>';

  AOS.UI = {
    init(g, root) {
      let selected = Math.max(0, Math.min(AOS.Characters.length - 1, g.charIndex || 0));
      let page = "";
      let gearSelection = null; // UI only; never written to save.
      let collection = "weapons";
      let confirmReset = false;
      let banishing = false;
      let previousState = "";
      let viewState = "";
      let artCanvases = [];
      let artworkDirty = true;
      let nextArt = 0;
      let nextHud = 0;
      let gearPlayer;
      let gearVersion;
      let hudParts;
      let announcementKey = "";
      let titleScroll = 0;
      let pageTrigger = null;
      let lockedDraft = null;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

      root.innerHTML = '<div id="aos-hud" class="hud" hidden></div><div class="battle-notices"><div class="boss-notice" aria-hidden="true" hidden>' +
        '<div class="notice-icon"><span>!</span></div><div class="notice-copy"><span></span><strong></strong><small></small></div></div>' +
        '<div class="milestone-notice" role="status" aria-atomic="true" hidden><div class="notice-icon" aria-hidden="true">↑</div>' +
        '<div class="notice-copy"><strong></strong><small></small></div></div></div>' +
        '<div class="sr-only notice-live" role="status" aria-atomic="true"></div><div id="aos-screen">' +
        '<div class="screen-scrim" aria-hidden="true"></div><div class="screen-content"></div></div>';
      const hud = root.querySelector("#aos-hud");
      const gameScreen = root.querySelector(".screen-content");
      const banner = root.querySelector(".boss-notice");
      const bannerCopy = banner.querySelector(".notice-copy");
      const notice = root.querySelector(".notice-live");
      const milestoneBanner = root.querySelector(".milestone-notice");
      // Finish only the visual exit; gameplay owns the announcement deadline.
      banner.addEventListener("animationend", event => {
        if (event.target === banner && event.animationName === "alert-out" && banner.classList.contains("is-leaving")) {
          banner.hidden = true;
          banner.classList.remove("is-leaving");
        }
      });
      const milestoneTitle = milestoneBanner.querySelector("strong");
      const milestoneReward = milestoneBanner.querySelector("small");

      function unlocked(index) {
        const list = g.save.unlocked || [];
        return !AOS.Characters[index].cost || list.includes(index) || list[index] === true;
      }

      function muteButton() {
        const muted = g.settings.muted;
        const label = copy(muted ? "audio.unmute" : "audio.mute");
        return button("mute", '<span aria-hidden="true">' + (muted ? "🔇" : "🔊") + '</span>', "icon-button",
          'aria-label="' + label + '" title="' + label + '" aria-pressed="' + muted + '"');
      }

      function modeSelector() {
        return '<fieldset class="mode-selector"><legend>' + copy("title.mode") + '</legend><div class="mode-options">' +
          ["classic", "energy"].map(id => {
            const input = "game-mode-" + id;
            const checked = g.mode.id === id ? " checked" : "";
            return '<div class="mode-choice"><input type="radio" name="game-mode" id="' + input + '" value="' + id +
              '" data-action="mode" ' + valueAttr(id) + ' aria-labelledby="' + input + '-name" aria-describedby="' +
              input + '-desc"' + checked + '><label class="mode-option" for="' + input + '"><strong id="' + input +
              '-name">' + copy(AOS.Modes[id].nameKey) + '</strong><small id="' + input + '-desc">' + copy(modeCopy[id].description) +
              '</small></label></div>';
          }).join("") + '</div></fieldset>';
      }

      function mapSelector() {
        return '<fieldset class="map-selector"><legend>' + copy("title.map") + '</legend><div class="map-options">' +
          Object.values(AOS.Maps).map(({ id, nameKey }) => {
            const input = "game-map-" + id;
            const checked = g.map.id === id ? " checked" : "";
            return '<div class="map-choice"><input type="radio" name="game-map" id="' + input + '" value="' + id +
              '" data-action="map" ' + valueAttr(id) + checked + '><label class="map-option" for="' + input + '">' +
              art("map", id, "map-preview") + '<strong>' + copy(nameKey) + '</strong></label></div>';
          }).join("") + '</div></fieldset>';
      }

      function difficultySelector() {
        const names = { easy: "difficulty.easy", normal: "difficulty.normal", hard: "difficulty.hard" };
        const tips = { easy: "difficulty.easy.tip", normal: "difficulty.normal.tip", hard: "difficulty.hard.tip" };
        return '<fieldset class="difficulty-selector"><legend>' + copy("difficulty.label") + '</legend><div class="difficulty-options">' +
          Object.keys(AOS.Difficulties).map(id => '<label><input type="radio" name="game-difficulty" value="' + id + '"' +
            (g.difficulty.id === id ? ' checked' : '') + '>' + copy(names[id]) + '</label>').join("") +
          '</div><small>' + copy(tips[g.difficulty.id]) + '</small><small>' +
          copy(g.map.id === "midnight" ? "map.midnight.tip" : "difficulty.stageDefault") + '</small></fieldset>';
      }

      function title() {
        const character = AOS.Characters[selected];
        const weapon = AOS.WeaponDefs[character.weapon];
        const record = g.save.records[g.map.id][g.mode.id];
        const cast = AOS.Characters.map((member, index) => {
          const locked = !unlocked(index);
          const active = index === selected;
          return button("select", art("bot", index, "cast-mini") + '<span>' + copy(member.nameKey) + '</span>' +
            (locked ? '<small aria-hidden="true">🔒</small>' : ''), 'cast-pick' + (active ? ' chosen' : '') + (locked ? ' is-locked' : ''),
            valueAttr(index) + ' aria-pressed="' + active + '" aria-label="' +
            (locked ? copy("title.lockedCharacter", { name: t(member.nameKey) }) : copy(member.nameKey)) + '" ' + tone(member.color));
        }).join("");
        const cta = unlocked(selected)
          ? button("start", copy("title.start") + '<span aria-hidden="true">→</span>', "primary launch", 'data-default="true"')
          : button("shop", copy("title.unlockAtShop") + '<span aria-hidden="true">→</span>', "primary launch", 'data-default="true"');

        return '<div class="title-shell" ' + (page ? 'inert' : '') + '>' +
          '<header class="deskbar"><div class="desk-brand"><span class="desk-symbol" aria-hidden="true">▥</span><span>' + copy("title.intranet") + '</span></div>' +
          '<nav class="desk-nav" aria-label="' + copy("title.menu") + '">' +
          '<span class="credit-count" title="' + copy("title.pointsBalance", { points: g.save.points }) + '"><span aria-hidden="true">◆</span> <strong>' +
          number(g.save.points) + '</strong><span class="credit-word" aria-hidden="true"> ' + copy("item.points") +
          '</span><span class="sr-only">' + copy("item.points") + '</span></span>' +
          button("shop", copy("shop.title"), "flat") + button("equipment", copy("equipment.title"), "flat") + button("collection", copy("codex.title"), "flat") +
          button("settings", copy("settings.title"), "flat") + '</nav><label class="title-language">' +
          '<span class="sr-only">' + copy("language.label") + '</span>' + languageSelect() + '</label></header>' +
          '<main class="title-board">' +
          '<div class="brief">' +
          '<h1 class="sr-only">' + copy("app.title") + '</h1>' + art("logo", "", "title-logo") + '</div>' +
          '<section class="cast" aria-labelledby="cast-heading" ' + tone(character.color) +
          '><div class="cast-top"><h2 id="cast-heading">' + copy("title.character") + '</h2><span>' +
          copy("title.unlockedCount", { count: AOS.Characters.filter((_, i) => unlocked(i)).length, total: AOS.Characters.length }) + '</span></div>' +
          '<div class="cast-stage"><span class="stage-floor" aria-hidden="true"></span><span class="stage-beacon" aria-hidden="true"></span>' +
          art("bot", selected, "cast-feature") + '<span class="cast-role">' + copy(character.roleKey) + '</span></div>' +
          '<div class="cast-details"><h3>' + copy(character.nameKey) + '</h3><div class="starting-weapon">' +
          art("icon", character.weapon) + '<div><small>' + copy("title.startingWeapon") + '</small><strong>' + copy(weapon.nameKey) + '</strong></div></div>' +
          '<p>' + copy(character.traitKey) + '</p></div><div class="cast-roster">' + cast + '</div>' + difficultySelector() + '</section>' +
          '<div class="title-actions">' + mapSelector() + modeSelector() + cta + '<section class="record" aria-labelledby="title-record-heading">' +
          '<div class="record-heading"><h2 id="title-record-heading">' +
          copy("record.heading", { map: t(g.map.nameKey), mode: t(g.mode.nameKey) }) + '</h2>' +
          '<div class="record-score"><span>' + copy("record.bestScore") + '</span><strong>' + number(record.score) + '</strong></div></div>' +
          '<div class="record-stats">' + recordStats(record, g.mode.id, true)
            .map(([key, value]) => '<div' + (key === endlessRecordKey ? ' class="record-milestone"' : '') + '><span>' +
              copy(key) + '</span><strong>' + value + '</strong></div>').join("") +
          '</div></section></div>' +
          '</main><footer class="title-footer"><p>' + t("help.keyboard", { wasd: '<kbd>WASD</kbd>', arrows: '<kbd>' + copy("help.arrows") + '</kbd>' }) +
          ' <span aria-hidden="true">·</span> ' + copy("help.joystick") + ' <span aria-hidden="true">·</span> ' + copy("help.autoAttack") + '</p>' +
          muteButton() + '</footer></div>';
      }

      function pane(title, intro, contents, className = "") {
        return '<div class="shade"><section class="pane ' + className + '" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="pane-header"><div><h2 id="pane-title">' + title + '</h2>' + (intro ? '<p>' + intro + '</p>' : "") + '</div>' +
          button("close-page", '<span aria-hidden="true">×</span>', "icon-button", 'aria-label="' + copy("action.close") + '"') + '</div>' + contents + '</section></div>';
      }

      function equipmentStats(stats) {
        return Object.entries(stats).filter(([stat]) => Object.hasOwn(AOS.Equipment.STAT_DEFS, stat)).map(([stat, value]) => '<span>' + copy(equipmentKey(stat)) +
          ' <b>+' + equipmentValue(stat, value) + '</b></span>').join('');
      }

      function equipmentValue(stat, value) {
        const percent = AOS.Equipment.STAT_DEFS[stat].fmt === "percent";
        return number(value * (percent ? 100 : 1), { maximumFractionDigits: 1 }) + (percent ? '%' : '');
      }

      function equipmentCompare() {
        const E = AOS.Equipment, e = g.save.equipment, item = e.items.find(i => i.id === gearSelection);
        if (!item) return '<h3>' + copy("equipment.compare") + '</h3><p>' + copy("equipment.selectHint") + '</p>';
        const worn = e.items.find(i => i.id === e.equipped[item.slot] && i.slot === item.slot);
        const current = E.stats(worn), candidate = E.stats(item);
        const deltaText = (key, value) => '<b class="' + (value > .000001 ? 'delta-up' : value < -.000001 ? 'delta-down' : 'delta-equal') + '">' +
          (value > .000001 ? '↑ +' : value < -.000001 ? '↓ −' : '= ') + (key ? equipmentValue(key, Math.abs(value)) : number(Math.abs(value))) + '</b>';
        return '<h3>' + copy("equipment.compare") + ' · ' + copy(equipmentKey(item.slot)) + ' · Lv' + item.level + '</h3>' +
          '<p>' + copy("equipment.comparing") + ' ' + (worn ? copy(equipmentKey(worn.rarity)) + ' · Lv' + worn.level : copy("equipment.empty")) + '</p>' +
          '<div class="equipment-compare-row"><strong>' + copy("equipment.score", { score: E.score(item) }) + '</strong>' + deltaText(null, E.score(item) - E.score(worn)) + '</div>' +
          Object.keys(E.STAT_DEFS).filter(key => candidate[key] || current[key]).map(key => '<div class="equipment-compare-row"><span>' +
            copy(equipmentKey(key)) + ' <b>' + equipmentValue(key, candidate[key] || 0) + '</b></span>' + deltaText(key, (candidate[key] || 0) - (current[key] || 0)) + '</div>').join('');
      }

      function selectGear(event) {
        const card = event.target.closest('[data-gear-id]');
        if (!card || card.closest('[inert]')) return;
        const id = Number(card.dataset.gearId);
        const panel = root.querySelector('.equipment-compare');
        if (gearSelection !== id) {
          gearSelection = id;
          root.querySelectorAll('[data-gear-id]').forEach(el => el.classList.toggle('is-selected', Number(el.dataset.gearId) === id));
          if (panel) panel.innerHTML = equipmentCompare();
        }
        // Bring the comparison into view on a card tap; action buttons retain their position.
        if (panel && event.type === 'click' && !event.target.closest('button')) panel.scrollIntoView({ block: 'nearest' });
      }

      function equipmentCard(item, controls = false) {
        const E = AOS.Equipment, worn = g.save.equipment.equipped[item.slot] === item.id;
        const mainKey = E.slotDef(item.slot)?.main, main = {};
        const stats = E.stats(item);
        main[mainKey] = stats[mainKey]; delete stats[mainKey];
        const cost = E.upgradeCost(item);
        return '<article class="equipment-card rarity-' + item.rarity + (controls && gearSelection === item.id ? ' is-selected' : '') + '"' +
          (controls ? ' data-gear-id="' + item.id + '" tabindex="0" aria-label="' + copy("equipment.selectItem", { slot: t(equipmentKey(item.slot)), level: item.level }) + '"' : '') + '><div class="equipment-heading">' +
          art("icon", E.slotDef(item.slot)?.icon, "equipment-icon rarity-" + item.rarity) + '<h3>' + copy(equipmentKey(item.slot)) + ' · Lv' + item.level +
          '<small class="equipment-score">' + copy("equipment.score", { score: E.score(item) }) + '</small></h3></div><p>' + copy(equipmentKey(item.rarity)) + ' · ' + copy(equipmentKey(item.map)) +
          (controls && worn ? ' · <strong>' + copy("equipment.equipped") + '</strong>' : '') + '</p>' +
          '<div class="equipment-stats"><small>' + copy("equipment.main") + '</small>' + equipmentStats(main) +
          '<small>' + copy("equipment.sub") + '</small>' + equipmentStats(stats) + '</div>' +
          (item.sold ? '<p>' + copy("equipment.autoSold", { cost: E.sellValue(item) }) + '</p>' : '') +
          (controls ? '<div class="equipment-actions">' + button("gear-equip", copy(worn ? "equipment.unequip" : "equipment.equip"), "", valueAttr(item.id)) +
            button("gear-upgrade", copy(item.level >= 5 ? "equipment.max" : "equipment.upgrade", { cost }), "", valueAttr(item.id) +
              (item.level >= 5 || g.save.points < cost ? ' disabled' : '')) +
            button("gear-sell", copy("equipment.sell", { cost: E.sellValue(item) }), "flat", valueAttr(item.id)) + '</div>' : '') + '</article>';
      }

      function equipment() {
        const E = AOS.Equipment, e = g.save.equipment;
        const column = side => '<div class="equipment-slot-column">' + E.SLOT_DEFS.filter(s => s.side === side).sort((a,b) => a.order - b.order).map(def => {
          const item = e.items.find(i => i.id === e.equipped[def.id] && i.slot === def.id);
          return '<div class="equipment-slot ' + (item ? 'rarity-' + item.rarity : 'equipment-empty') + '">' +
            art("icon", def.icon, "equipment-icon" + (item ? " rarity-" + item.rarity : "")) + '<div><strong>' + copy(equipmentKey(def.id)) +
            '</strong><span>' + (item ? copy(equipmentKey(item.rarity)) + ' · Lv' + item.level : copy("equipment.empty")) +
            '</span><b>' + copy("equipment.score", { score: E.score(item) }) + '</b></div></div>';
        }).join('') + '</div>';
        const total = E.slots.reduce((sum, slot) => sum + E.score(e.items.find(i => i.id === e.equipped[slot] && i.slot === slot)), 0);
        return pane(copy("equipment.title"), copy("equipment.intro"), '<div class="pane-scroll equipment-scroll">' +
          '<p class="shop-balance">' + copy("equipment.capacity", { count: e.items.length, max: E.limit, coins: g.save.points }) + '</p>' +
          '<div class="equipment-overview"><div class="equipment-doll">' + column("left") + '<div class="equipment-portrait">' + art("bot", selected) +
          '<strong>' + copy(AOS.Characters[selected].nameKey) + '</strong></div>' + column("right") + '</div>' +
          '<aside class="equipment-compare" aria-live="polite">' + equipmentCompare() + '</aside></div>' +
          '<div class="equipment-summary"><strong>' + copy("equipment.totalScore", { score: total }) + ' · ' + copy("equipment.bonus") + '</strong>' +
          (equipmentStats(E.bonuses(e)) || copy("equipment.empty")) + '</div><p>' + copy("equipment.rules") + '</p>' +
          '<div class="equipment-actions">' + button("gear-best", copy("equipment.best"), "primary", !e.items.length ? 'disabled' : '') +
          button("gear-starter", copy(e.starterClaimed ? "equipment.claimed" : "equipment.starter"), "", e.starterClaimed || e.items.length > E.limit - E.slots.length ? 'disabled' : '') +
          E.slots.map(slot => button("gear-buy", copy("equipment.buy", { slot: t(equipmentKey(slot)) }), "", valueAttr(slot) + (e.items.length >= E.limit || g.save.points < 100 ? ' disabled' : ''))).join('') +
          '</div><div class="equipment-grid">' + e.items.map(item => equipmentCard(item, true)).join('') + '</div></div>', "wide equipment-pane");
      }

      function equipmentDrops() {
        return '<section class="equipment-drops"><h3>' + copy("equipment.drops") + '</h3>' +
          (g.equipmentDrops?.length ? '<div class="equipment-grid">' + g.equipmentDrops.map(item => equipmentCard(item)).join('') + '</div>' : '<p>' + copy("equipment.noDrops") + '</p>') + '</section>';
      }

      function shop() {
        const points = g.save.points || 0;
        const buy = (action, value, cost, complete, completeKey, label) =>
          button(action, complete ? copy(completeKey) : '<span>◆ ' + number(cost) + '</span>', "buy",
            valueAttr(value) + ' aria-label="' + (complete
              ? copy("shop.completedPurchase", { action: label, status: t(completeKey) })
              : copy("shop.cost", { action: label, cost })) + '"' +
            (complete || cost > points ? " disabled" : ""));
        const perks = AOS.Shop.map(perk => {
          const level = g.save.perks[perk.id] || 0;
          return '<li class="shop-row"><div><h3>' + copy(perk.nameKey) + ' <small>' + number(level) + ' / ' + number(perk.max) + '</small></h3><p>' +
            copy(perk.descriptionKey) + '</p></div>' +
            buy("purchase", perk.id, perk.cost * (level + 1), level >= perk.max, "shop.maxed", t("shop.upgrade", { name: t(perk.nameKey) })) + '</li>';
        }).join("");
        const members = AOS.Characters.map((character, index) => {
          if (!character.cost) return "";
          return '<li class="shop-row" ' + tone(character.color) + '>' + art("bot", index, "shop-character") +
            '<div><h3>' + copy(character.nameKey) + ' <small>' + copy(character.roleKey) + '</small></h3><p>' + copy(character.traitKey) + '</p></div>' +
            buy("unlock", index, character.cost, unlocked(index), "shop.unlocked", t("shop.unlock", { name: t(character.nameKey) })) + '</li>';
        }).join("");
        return pane(copy("shop.title"), copy("shop.intro"),
          '<div class="pane-scroll"><div class="shop-balance"><span aria-hidden="true">◆</span> ' +
          copy("shop.balance") + ' <strong>' + number(points) + '</strong></div>' +
          '<h3 class="section-title">' + copy("shop.characters") + '</h3><ul class="shop-list">' + members + '</ul>' +
          '<h3 class="section-title">' + copy("shop.permanent") + '</h3><ul class="shop-list">' + perks + '</ul></div>', "wide shop-pane");
      }


      function settings() {
        const s = g.settings;
        const language = '<label class="setting-row"><span>' + copy("language.label") + '</span>' + languageSelect() + '</label>';
        const sliders = [["sfx", "audio.sfxVolume"], ["music", "audio.musicVolume"]].map(([key, name]) => {
          const volume = Math.round(s[key] * 100);
          return '<label class="setting-row"><span>' + copy(name) + '</span><input type="range" min="0" max="100" value="' + volume +
            '" data-volume="' + key + '"><output>' + number(volume) + '%</output></label>';
        }).join("");
        const toggles = [
          ["muted", "audio.sfx", !s.muted], ["shake", "settings.shake", s.shake],
          ["reduceShake", "settings.reduceShake", s.reduceShake],
          ["numbers", "settings.damageNumbers", s.numbers], ["fps", "settings.fps", s.fps]
        ].map(([key, name, active]) => {
          return '<div class="setting-row"><span id="setting-' + key + '">' + copy(name) + '</span>' +
            button("toggle", '<span aria-hidden="true" class="switch"></span>' + copy(active ? "settings.on" : "settings.off"), "toggle",
              valueAttr(key) + ' role="switch" aria-checked="' + Boolean(active) + '" aria-labelledby="setting-' + key + '"') + '</div>';
        }).join("");
        const selects = [
          ["speed", "settings.speed", AOS.GameSpeeds.map(value => [value, speedLabel(value)])],
          ["quality", "settings.quality", [["auto", copy("settings.auto")], ["high", copy("settings.high")], ["low", copy("settings.low")]]],
          ["joystick", "settings.joystick", [["floating", copy("settings.floating")], ["fixed", copy("settings.fixed")]]]
        ].map(([key, name, options]) => '<label class="setting-row"><span>' + copy(name) + '</span><select data-setting="' + key + '">' +
          options.map(([value, label]) => '<option value="' + value + '"' + (s[key] === value ? ' selected' : '') + '>' + label + '</option>').join("") +
          '</select></label>').join("");
        let reset = "";
        if (g.state === "title") {
          reset = confirmReset
            ? '<div class="reset-panel"><p>' + copy("settings.resetQuestion") + '</p><div>' +
              button("cancel-reset", copy("action.cancel"), "flat") +
              button("confirm-reset", copy("settings.eraseSave"), "danger") + '</div></div>'
            : '<div class="reset-panel">' + button("ask-reset", copy("settings.resetSave"), "flat danger-text") + '</div>';
        }

        return pane(copy("settings.title"), "", '<div class="pane-scroll settings-list">' + language + sliders + selects + toggles + reset + '</div>', "settings-pane");
      }

      function catalog() {
        const registry = {
          weapons: AOS.WeaponDefs, passives: AOS.Passives, enemies: { ...AOS.EnemyDefs, ...AOS.EnemyVariantDefs }, evolutions: AOS.WeaponDefs
        };
        const discovered = g.save.seen[collection] || [];
        const entries = Object.entries(registry[collection]);
        const tabs = Object.entries(collectionNames).map(([id, nameKey]) =>
          button("collection-tab", copy(nameKey), "catalog-tab", valueAttr(id) + ' aria-pressed="' + (id === collection) + '"')).join("");
        let count = 0;
        const items = entries.map(([id, def]) => {
          const evolves = collection === "evolutions";
          const known = discovered.includes(id) || discovered.includes(def.id);
          if (known) count++;
          const title = copy(known ? (evolves ? def.evolutionKey : def.nameKey) : "codex.unknown");
          const description = known ? copy(evolves ? def.evolutionDescriptionKey : def.descriptionKey) : "";
          const recipe = known && def.passive ? copy("codex.recipe", { passive: t(AOS.Passives[def.passive].nameKey) }) : "";
          return '<li class="catalog-card' + (known ? ' known' : '') + '" ' + tone(def.color) + '>' +
            (known ? art("icon", id, "catalog-art") : '<span class="catalog-unknown" aria-hidden="true">?</span>') +
            '<div><h3>' + title + '</h3>' + (description ? '<p>' + description + '</p>' : '') +
            (recipe ? '<p class="evolution-hint">' + recipe + '</p>' : '') + '</div></li>';
        }).join("");
        const intro = collection === "enemies"
          ? copy("codex.enemyIntro", {
            classic: t(AOS.Modes.classic.nameKey), classicHelp: t(modeCopy.classic.tutorial),
            energy: t(AOS.Modes.energy.nameKey), energyHelp: t(modeCopy.energy.tutorial),
            switchHint: t("help.switchMode")
          })
          : "";
        return pane(copy("codex.title"), intro, '<nav class="catalog-tabs" aria-label="' + copy("codex.categories") + '">' + tabs + '</nav>' +
          '<div class="pane-scroll"><p class="discovery-count">' + copy("codex.discovered", { count, total: entries.length }) + '</p>' +
          '<ul class="catalog-grid">' + items + '</ul></div>', "wide catalog-pane");
      }

      function pauseView() {
        const energy = g.mode.id === "energy" ? " · " + copy("run.energyProgress", { percent: formatEnergy(g.energyPct) }) : "";
        return '<div class="shade"><section class="pane pause-pane" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="pause-mark" aria-hidden="true">Ⅱ</div><h2 id="pane-title">' + copy("action.pause") + '</h2><span class="pause-mode">' +
          copy(g.mode.nameKey) + '</span><p>' + copy("run.survived", { time: formatTime(g.time) }) + energy + '</p>' +
          (Object.keys(g.runEquipment || {}).length ? '<div class="equipment-summary"><strong>' + copy("equipment.bonus") + '</strong>' + equipmentStats(g.runEquipment) + '</div>' : '') +
          '<div class="vertical-actions">' + button("resume", copy("action.resume"), "primary", 'data-default="true"') +
          button("restart", copy("action.restart"), "flat") + button("settings", copy("settings.title"), "flat") +
          button("title", copy("action.backToTitle"), "flat") + '</div><div class="pause-audio">' +
          muteButton() + '<span>' + copy(g.settings.muted ? "audio.sfxOff" : "audio.sfxOn") + '</span><kbd>Esc</kbd></div></section></div>';
      }

      function choiceCard(choice, index) {
        const evolved = choice.kind === "evolution";
        const canBanish = choice.kind === "weapon" || choice.kind === "passive";
        const badge = evolved || !choice.level ? copy(kindNames[choice.kind]) : copy("run.levelNumber", { level: choice.level });
        const weapon = AOS.WeaponDefs[choice.id];
        const hint = choice.kind === "weapon" ? copy("draft.pairing", { passive: t(AOS.Passives[weapon.passive].nameKey) }) :
          choice.kind === "passive" ? escape(list(Object.keys(g.player.weapons)
            .filter(id => !g.player.weapons[id].evolved && AOS.WeaponDefs[id].passive === choice.id)
            .map(id => t("draft.canEvolve", { weapon: t(AOS.WeaponDefs[id].nameKey) })))) : "";
        return button("choice", '<span class="choice-card-top"><kbd>' + number(index + 1) + '</kbd>' +
          '<span>' + badge + '</span></span><span class="choice-icon">' +
          art("icon", choice.icon || choice.id, "choice-art") + '</span><span class="choice-copy">' +
          '<strong>' + copy(choice.nameKey) + '</strong><small>' + copy(choice.descriptionKey) + '</small>' +
          (hint ? '<span class="evolution-hint">' + hint + '</span>' : '') + '</span>', "choice-card" + (evolved ? " evolution" : ""),
          valueAttr(index) + ' ' + tone(choice.color) + (index === 0 ? ' data-default="true"' : '') +
          (banishing && !canBanish ? ' disabled' : ''));
      }

      function levelView() {
        const chest = g.reward === "chest";
        const elapsed = Math.max(0, performance.now() - g.chestAnim);
        const isLocked = !g.canChooseReward();
        const opening = chest && isLocked && !reduceMotion.matches && elapsed < chestDuration;
        const locked = isLocked ? " inert" : "";
        const tools = g.tools || {};
        const canBanish = g.choices.some(choice => choice.kind === "weapon" || choice.kind === "passive");
        const controls = [["reroll", "shop.reroll.name"], ["skip", "shop.skip.name"], ["banish", "shop.banish.name"]]
          .filter(([key]) => tools[key] > 0 || g.save.perks[key] > 0).map(([key, labelKey]) => {
          const uses = tools[key] || 0;
          const disabled = !uses || (key === "banish" && !canBanish);
          return button(key, copy(labelKey) + ' <span>' + number(uses) + '</span>', "flat draft-tool" + (key === "banish" && banishing ? " armed" : ""),
            'aria-label="' + copy("draft.remainingUses", { tool: t(labelKey), count: uses }) + '"' + (key === "banish" ? ' aria-pressed="' + banishing + '"' : "") +
            (disabled ? " disabled" : ""));
        }).join("");
        return '<div class="shade"><section class="pane wide draft-pane' + (chest ? ' chest-draft' : '') +
          (isLocked ? ' is-locked' : '') + (opening ? ' is-opening' : '') +
          '" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="pane-title">' +
          (opening ? '<div class="chest-reveal" aria-hidden="true" style="--elapsed:' + -elapsed + 'ms"><div class="chest-rays"></div>' +
            '<div class="chest-box"><span class="chest-core"></span><span class="chest-base"></span><span class="chest-lid"></span></div></div>' : "") +
          '<div class="draft-header"><span>' + (chest ? copy("draft.chest") : copy("draft.levelUp", { level: g.player.level })) +
          '</span><h2 id="pane-title">' + copy(banishing ? "draft.pickToBanish" : "draft.pick") + '</h2></div>' +
          '<div class="pane-scroll draft-scroll"' + locked + '><div class="choice-grid choices-' + g.choices.length + '">' + g.choices.map(choiceCard).join("") + '</div></div>' +
          (controls ? '<div class="draft-tools" aria-label="' + copy("draft.tools") + '"' + locked + '>' + controls + '</div>' : "") + '</section></div>';
      }

      function weaponsChart() {
        const totals = g.weaponDamage || {};
        const equipped = new Set([...Object.keys(g.player.weapons), ...Object.keys(totals)]);
        const entries = [...equipped].map(id => [id, totals[id] || 0]).sort((a, b) => b[1] - a[1]);
        if (entries.length === 0) return "";
        const top = entries[0][1];
        return '<section class="damage-section"><h3>' + copy("result.weaponDamage") + '</h3><ul class="damage-list">' + entries.map(([id, value]) => {
          const weapon = AOS.WeaponDefs[id];
          const evolved = g.player.weapons[id]?.evolved;
          const nameKey = weapon ? (evolved ? weapon.evolutionKey : weapon.nameKey) : "result.otherDamage";
          return '<li ' + tone(weapon?.color) + '><span>' + copy(nameKey) + '</span><span class="damage-track" aria-hidden="true"><i style="width:' +
            (100 * ratio(value, top)).toFixed(1) + '%"></i></span><strong>' + number(value) + '</strong></li>';
        }).join("") + '</ul></section>';
      }

      function resultView() {
        const won = g.state === "victory";
        const energy = g.mode.id === "energy";
        const record = g.save.records[g.map.id][g.mode.id];
        const stats = [[copy(won ? "result.clearTime" : "run.survivalTime"), formatTime(won ? g.clearTime : g.time)],
          [copy("run.level"), number(g.player.level)], [copy("run.kills"), number(g.kills)]];
        if (g.endless) stats.push([copy("result.milestones"), number(g.endlessMilestones?.count)], [copy("result.milestonePoints"), "+" + number(g.endlessMilestonePoints)]);
        stats.push([copy("result.pointsEarned"), "+" + number(g.earned)]);
        if (energy) {
          if (g.endless) stats.unshift([copy("run.overclockLoop", { round: g.energyLoop }), formatEnergy(g.energyPct)]);
          stats.unshift([copy("run.energy"), formatEnergy(g.endless ? 100 : g.energyPct)]);
        }
        const modeText = modeCopy[g.mode.id];
        const restoredKey = g.map.id === "midnight" ? "result.midnightRestored" : g.map.id === "server" ? "result.powerRestored" : "result.productionOnline";
        const message = won ? copy(modeText.win, { restored: t(restoredKey) }) : copy(g.endless ? modeText.endlessLose : modeText.lose);
        return '<div class="shade"><section class="pane wide result-pane ' + (won ? 'win-pane' : 'lose-pane') + '" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="result-header"><span class="result-symbol" aria-hidden="true">' + (won ? '✓' : '×') + '</span><h2 id="pane-title">' +
          copy(won ? "result.victory" : "result.gameOver") + '</h2><div class="result-run"><span class="result-map">' + copy(g.map.nameKey) +
          '</span><span class="result-mode">' + copy(g.mode.nameKey) + (g.endless ? ' · ' + copy("run.endless") : '') +
          '</span></div><p>' + message + '</p></div>' +
          '<div class="pane-scroll result-scroll"><div class="result-stats">' + stats.map(([name, value]) =>
            '<div><span>' + name + '</span><strong>' + value + '</strong></div>').join("") + '</div>' +
          '<div class="result-record' + (g.newRecord ? ' new-record' : '') + '"><strong>' + copy(g.newRecord ? "record.new" : "record.best") + '</strong>' +
          [...recordStats(record, g.mode.id, g.endless || record.endlessMilestone), ["record.bestScore", number(record.score)]]
            .map(([key, value]) => '<span>' + copy(key) + ' <b>' + value + '</b></span>').join("") +
          '</div>' + equipmentDrops() + weaponsChart() + '</div>' +
          '<div class="result-actions">' + (won ? button("endless", copy("action.continueEndless"), "primary", 'data-default="true"') :
            button("restart", copy("action.restart"), "primary", 'data-default="true"')) +
          button("title", copy("action.backToTitle"), "flat") + '</div></section></div>';
      }


      function hudLayout() {
        const energy = g.mode.id === "energy";
        const trackMax = energy ? 100 : g.mode.milestones.at(-1);
        const heading = copy(energy ? "run.energy" : "run.survivalTime");
        const milestones = g.mode.milestones.map((value, index) => {
          const type = g.map.bosses[index];
          const milestone = energy ? formatEnergy(value) : formatTime(value);
          const label = copy("hud.bossMilestone", { milestone, boss: t(AOS.EnemyDefs[type].nameKey) });
          return '<span class="hud-milestone ' + g.mode.id + '-tick" data-milestone="' + value + '" style="--milestone:' + (value / trackMax * 100) +
            '%" title="' + label + '">' + art("icon", type, "energy-boss-art") +
            '<small aria-hidden="true">' + milestone + '</small><span class="sr-only">' + label + '</span></span>';
        }).join("");
        const valueClass = energy ? "hud-energy-value" : "hud-time";
        const trackRole = energy ? ' role="progressbar" aria-label="' + copy("run.energy") + '" aria-valuemin="0" aria-valuemax="100"' : ' aria-hidden="true"';
        return '<div class="xp-track" role="progressbar" aria-label="' + copy("hud.xp") + '" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
          '<div class="hud-body"><div class="hud-player"><div class="hud-player-top"><strong class="hud-level"></strong><span class="hud-hp-number"></span></div>' +
          '<div class="hp-track" role="progressbar" aria-label="' + copy("hud.hp") + '" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
          '<div class="hud-gear" aria-label="' + copy("hud.gear") + '"></div></div>' +
          '<div class="hud-progress hud-' + g.mode.id + '" data-mode="' + g.mode.id + '"><div class="hud-progress-heading"><strong>' + heading +
          '</strong><strong class="' + valueClass + '"></strong></div><div class="hud-milestones"><div class="hud-track ' + g.mode.id + '-track"' +
          trackRole + '><i></i></div><div class="hud-ticks">' + milestones + '</div></div><div class="hud-run-stats">' +
          '<span class="hud-mode">' + copy(g.mode.nameKey) + '</span><span class="hud-endless" hidden></span>' +
          (energy ? '<span class="hud-time" aria-label="' + copy("run.survivalTime") + '"></span>' : '') +
          '<span class="hud-kills"></span><span class="hud-threat"></span></div>' +
          '<div class="hud-next-milestone" hidden><div><span>' + copy("hud.nextMilestone") + '</span><strong class="hud-milestone-target"></strong></div>' +
          '<div class="hud-track milestone-track" role="progressbar" aria-label="' + copy("hud.nextMilestoneAria") + '" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>' +
          '<div class="hud-threat-notices"><div class="hud-threat-toast" role="status" aria-atomic="true"></div>' +
          '<div class="hud-variant-toast" role="status" aria-atomic="true"></div></div></div><div class="hud-actions">' + muteButton() +
          button("pause", '<span aria-hidden="true">Ⅱ</span>', 'icon-button', 'title="' + copy("hud.pauseHint") + '" aria-label="' + copy("action.pause") + '"') +
          button("speed", speedLabel(g.settings.speed), "speed-button") +
          '<span class="fps-meter" hidden></span></div><div class="boss-health" hidden><div><strong></strong><span></span></div>' +
          '<div class="boss-track" role="progressbar" aria-label="' + copy("hud.bossHp") + '" aria-valuemin="0" aria-valuemax="100"><i></i></div></div></div>' +
          '<div class="tutorial-panel" hidden><div><strong>' + copy("help.move") + '</strong><small>' +
          copy("help.tutorial", { modeHelp: t(modeCopy[g.mode.id].tutorial), switchHint: t("help.switchMode") }) + '</small></div>' +
          button("tutorial", '<span aria-hidden="true">×</span>', 'icon-button', 'aria-label="' + copy("help.dismiss") + '"') + '</div>';
      }

      const setText = (element, value) => {
        if (element.textContent !== value) element.textContent = value;
      };
      const progress = (element, fill, percent = Math.round(fill * 100)) => {
        const value = String(percent);
        if (element.getAttribute("aria-valuenow") !== value) {
          element.setAttribute("aria-valuenow", value);
          element.firstElementChild.style.transform = "scaleX(" + fill.toFixed(5) + ")";
        }
      };

      function refreshModeHud(parts) {
        const energy = g.mode.id === "energy";
        const value = energy ? g.energyPct : g.time + 1e-7;
        const max = energy ? 100 : g.mode.milestones.at(-1);
        const track = parts["hud-track"];
        const fill = ratio(value, max);
        if (energy) {
          setText(parts["hud-energy-value"], formatEnergy(value));
          progress(track, fill, displayedEnergy(value));
        } else {
          const scale = "scaleX(" + fill.toFixed(4) + ")";
          if (track.firstElementChild.style.transform !== scale) track.firstElementChild.style.transform = scale;
        }
        for (const tick of parts.ticks) tick.classList.toggle("reached", value >= Number(tick.dataset.milestone));
        const endless = parts["hud-endless"];
        endless.hidden = !g.endless;
        if (g.endless) setText(endless, energy ? t("run.overclockLoop", { round: g.energyLoop }) : t("run.endless"));
        const milestones = g.endlessMilestones;
        parts["hud-next-milestone"].hidden = !milestones;
        if (!milestones) return;
        const { step, progress: measure } = g.mode.endlessMilestones;
        const target = energy
          ? formatEnergy((milestones.next % AOS.Energy.full || AOS.Energy.full) / AOS.Energy.perPercent)
          : formatTime(milestones.next);
        setText(parts["hud-milestone-target"], target);
        const fillNext = ratio(measure(g) - (milestones.next - step), step);
        progress(parts["milestone-track"], fillNext, Math.floor(fillNext * 100));
      }

      function refreshHud() {
        if (hud.hidden || !g.player) return;
        const player = g.player;
        const parts = hudParts;
        setText(parts["hud-level"], t("run.levelNumber", { level: player.level }));
        setText(parts["hud-hp-number"], number(Math.ceil(player.hp)) + " / " + number(Math.ceil(player.maxHp)));
        refreshModeHud(parts);
        setText(parts["hud-time"], formatTime(g.time));
        setText(parts["hud-kills"], t("hud.killCount", { count: g.kills }));
        const { mobTier, tierNoticeUntil, variantNotice, variantNoticeUntil } = g.director;
        const threat = t("hud.threat", { tier: mobTier.tier });
        setText(parts["hud-threat"], threat);
        setText(parts["hud-threat-toast"], g.state === "playing" && g.time < tierNoticeUntil ? threat : "");
        setText(parts["hud-variant-toast"], g.state === "playing" && variantNotice && g.time < variantNoticeUntil
          ? t("hud.newThreat", { name: t(variantNotice.nameKey) }) : "");
        const speed = parts["speed-button"];
        const speedText = speedLabel(g.settings.speed);
        if (speed.textContent !== speedText || !speed.hasAttribute("aria-label")) {
          setText(speed, speedText);
          speed.setAttribute("aria-label", t("hud.speedStatus", { speed: g.settings.speed }));
          speed.title = t("hud.speedHint");
        }
        progress(parts["xp-track"], ratio(player.xp, player.nextXp));
        progress(parts["hp-track"], ratio(player.hp, player.maxHp));

        if (player !== gearPlayer || player.inventoryVersion !== gearVersion) {
          gearPlayer = player;
          gearVersion = player.inventoryVersion;
          const gear = Object.entries(player.weapons).map(([id, weapon]) => [id, weapon.level, weapon.evolved, false])
            .concat(Object.entries(player.passives).map(([id, level]) => [id, level, false, true]));
          parts["hud-gear"].innerHTML = gear.map(([id, level, evolved, passive]) => {
            const def = passive ? AOS.Passives[id] : AOS.WeaponDefs[id];
            const label = copy("hud.gearLevel", { name: t(evolved ? def.evolutionKey : def.nameKey), level });
            return '<span class="gear-slot' + (evolved ? ' evolved' : '') + '" title="' + label + '" ' + tone(def.color) +
              '>' + art("icon", id, "gear-art") + '<b aria-hidden="true">' + number(level) + '</b><span class="sr-only">' + label + '</span></span>';
          }).join("");
          collectArt();
        }

        parts["tutorial-panel"].hidden = !g.tutorial || g.state !== "playing";
        const fps = parts["fps-meter"];
        fps.hidden = !g.settings.fps && !g.debug;
        if (!fps.hidden) setText(fps, t("hud.fps", { fps: number(g.fps) }));

        const hp = parts["boss-health"];
        hp.hidden = !g.boss;
        if (g.boss) {
          setText(hp.querySelector("strong"), t(AOS.EnemyDefs[g.boss.type]?.nameKey || "hud.boss"));
          setText(hp.querySelector("span"), g.boss.phase ? t("hud.phase", { phase: g.boss.phase }) : "");
          progress(parts["boss-track"], ratio(g.boss.hp, g.boss.maxHp));
        }
      }

      function collectArt() {
        artCanvases = Array.from(root.querySelectorAll("canvas[data-art]"));
        artworkDirty = true;
        nextArt = 0;
      }

      function paintArt(now) {
        const animateCast = g.state === "title" && !page && !reduceMotion.matches;
        if (!AOS.Art || now < nextArt || (!artworkDirty && !animateCast)) return;
        nextArt = now + 1000 / 30;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        for (const canvas of artCanvases) {
          const kind = canvas.dataset.art;
          const feature = canvas.classList.contains("cast-feature");
          const moving = animateCast && kind === "bot" && (feature || canvas.classList.contains("cast-mini"));
          if (!artworkDirty && !moving) continue;
          const w = canvas.clientWidth;
          const h = canvas.clientHeight;
          if (!w || !h) continue;
          const width = Math.max(1, Math.round(w * dpr));
          const height = Math.max(1, Math.round(h * dpr));
          if (canvas.width !== width) canvas.width = width;
          if (canvas.height !== height) canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);
          const unit = Math.min(w, h);
          const id = canvas.dataset.id;
          if (kind === "logo") AOS.Art.logo(ctx, w, h, now / 1000);
          if (kind === "bot") AOS.Art.bot(ctx, Number(id), w / 2, h * 0.48,
            unit * (feature ? 0.71 : 0.76), moving ? now / 1000 : 0);
          if (kind === "icon") AOS.Art.icon(ctx, id, w / 2, h / 2, unit * 0.86);
          if (kind === "map") AOS.Art.mapPreview(ctx, id, w, h);
        }
        artworkDirty = false;
      }

      function updateBanner(now) {
        const info = g.announcement;
        const visible = g.state === "playing" && info && info.until > now;
        if (!visible) {
          if (g.state !== "playing" || reduceMotion.matches) {
            banner.hidden = true;
            banner.classList.remove("is-leaving");
          } else if (!banner.hidden) {
            banner.classList.add("is-leaving");
          }
          if (announcementKey) notice.textContent = "";
          announcementKey = "";
          return;
        }
        // Measure after refreshHud so a newly visible boss bar is included.
        // Only active banners need this read; also follows wrapping and rotation.
        const hudBottom = hudParts["hud-body"].getBoundingClientRect().bottom;
        const top = Math.ceil(hudBottom - root.getBoundingClientRect().top + 8) + "px";
        if (root.style.getPropertyValue("--battle-notice-top") !== top) {
          root.style.setProperty("--battle-notice-top", top);
        }
        banner.classList.remove("is-leaving");
        banner.hidden = false;
        const stamp = info.until + "/" + info.titleKey + "/" + AOS.I18n.language;
        if (stamp === announcementKey) return;
        announcementKey = stamp;
        const bossIntro = info.subtitleKey === "boss.appearance" || info.subtitleKey === "boss.endlessAppearance";
        const title = t(info.titleKey, info.titleParams);
        const subtitle = info.subtitleKey ? t(info.subtitleKey, info.subtitleParams) : "";
        banner.classList.toggle("is-intro", bossIntro);
        setText(bannerCopy.querySelector("span"), t(bossIntro ? "boss.appearance" : "banner.alert"));
        setText(bannerCopy.querySelector("strong"), title);
        setText(bannerCopy.querySelector("small"), info.subtitleKey === "boss.appearance" ? "" : subtitle);
        banner.querySelector(".notice-icon span").textContent = bossIntro ? "!" : "·";
        setText(notice, subtitle ? t("banner.readout", { title, subtitle }) : title);
      }

      function updateMilestoneBanner() {
        const milestones = g.endlessMilestones;
        const reward = milestones?.notice;
        const visible = g.state === "playing" && reward && g.time < reward.until;
        milestoneBanner.hidden = !visible;
        if (!visible) return;
        setText(milestoneTitle, t("banner.endlessMilestone", { count: milestones.count }));
        const heal = reward.healed ? " · " + t("banner.milestoneHeal", { hp: reward.healed }) : "";
        const supply = reward.supplyDropped ? " · " + t("banner.milestoneSupply") : "";
        setText(milestoneReward, t("banner.milestoneReward", { points: reward.points, heal, damage: milestones.damagePercent, supply }));
      }

      function unlockDraft() {
        if (!lockedDraft || !g.canChooseReward()) return;
        lockedDraft.classList.remove("is-locked", "is-opening");
        lockedDraft.querySelector(".chest-reveal")?.remove();
        for (const element of lockedDraft.querySelectorAll("[inert]")) element.removeAttribute("inert");
        if (document.activeElement === lockedDraft) lockedDraft.querySelector("[data-default]")?.focus({ preventScroll: true });
        lockedDraft = null;
      }

      function update() {
        unlockDraft();
        const now = performance.now();
        if (now >= nextHud) {
          nextHud = now + 60;
          refreshHud();
          updateBanner(now);
          updateMilestoneBanner();
        }
        paintArt(now);
      }

      function render() {
        const focused = document.activeElement;
        const keepFocus = focused && root.contains(focused) ? focused.dataset : null;
        const oldScroll = gameScreen.querySelector(".pane-scroll")?.scrollTop || 0;
        const oldTitle = gameScreen.querySelector(".title-shell");
        if (oldTitle) titleScroll = oldTitle.scrollTop;
        if (previousState !== g.state) {
          if (g.state === "title") selected = g.charIndex >= 0 && unlocked(g.charIndex) ? g.charIndex : 0;
          page = "";
          pageTrigger = null;
          banishing = false;
          confirmReset = false;
        }
        const nextView = g.state + "/" + page;
        const showHud = g.state !== "title";
        if (showHud && (hud.hidden || hud.dataset.mode !== g.mode.id || hud.dataset.map !== g.map.id ||
            hud.dataset.language !== AOS.I18n.language)) {
          hud.innerHTML = hudLayout();
          hud.dataset.mode = g.mode.id;
          hud.dataset.map = g.map.id;
          hud.dataset.language = AOS.I18n.language;
          const names = ["hud-body", "hud-level", "hud-hp-number", "hud-endless", "hud-time", "hud-kills", "hud-energy-value", "hud-threat", "hud-threat-toast", "hud-variant-toast",
            "hud-next-milestone", "hud-milestone-target", "milestone-track", "xp-track", "hp-track", "hud-track", "speed-button",
            "hud-gear", "tutorial-panel", "fps-meter", "boss-health", "boss-track"];
          hudParts = Object.fromEntries(names.map(name => [name, hud.querySelector("." + name)]));
          hudParts.ticks = hud.querySelectorAll(".hud-milestone");
          gearPlayer = null;
        } else if (!showHud && !hud.hidden) {
          hud.textContent = "";
          hudParts = gearPlayer = null;
        }
        hud.hidden = !showHud;
        hud.inert = g.state !== "playing";
        if (showHud) {
          const mute = hud.querySelector('[data-action="mute"]');
          const muted = g.settings.muted;
          const label = t(muted ? "audio.unmute" : "audio.mute");
          mute.firstElementChild.textContent = muted ? "🔇" : "🔊";
          mute.setAttribute("aria-pressed", muted);
          mute.setAttribute("aria-label", label);
          mute.title = label;
        }

        let html = g.state === "title" ? title() : "";
        if (page === "shop") html += shop();
        else if (page === "equipment") html += equipment();
        else if (page === "settings") html += settings();
        else if (page === "collection") html += catalog();
        else if (g.state === "paused") html = pauseView();
        else if (g.state === "levelup") html = levelView();
        else if (g.state === "gameover" || g.state === "victory") html = resultView();
        gameScreen.innerHTML = html;
        root.classList.toggle("has-dialog", Boolean(page) || (g.state !== "title" && g.state !== "playing"));
        root.classList.toggle("left-title", previousState === "title" && g.state === "playing");
        gameScreen.classList.toggle("enter-view", nextView !== viewState);
        gameScreen.classList.toggle("enter-title", previousState !== g.state && g.state === "title");
        const newTitle = gameScreen.querySelector(".title-shell");
        if (newTitle) newTitle.scrollTop = titleScroll;

        const scroll = gameScreen.querySelector(".pane-scroll");
        if (scroll && nextView === viewState) scroll.scrollTop = oldScroll;
        const dialog = gameScreen.querySelector('[role="dialog"]');
        lockedDraft = dialog?.classList.contains("is-locked") ? dialog : null;
        let restored = false;
        if (dialog && (nextView !== viewState || lockedDraft)) {
          const target = lockedDraft ||
            dialog.querySelector("[data-default]:not(:disabled)") || dialog.querySelector("button:not(:disabled)");
          target?.focus({ preventScroll: true });
        } else if (keepFocus && (keepFocus.action || keepFocus.setting)) {
          const controls = Array.from(gameScreen.querySelectorAll('button:not(:disabled), input[type="radio"]:checked, select[data-setting]'));
          const same = controls.find(item => !item.closest("[inert]") && (keepFocus.setting
            ? item.dataset.setting === keepFocus.setting
            : item.dataset.action === keepFocus.action && (item.type === "radio" || item.dataset.value === keepFocus.value)));
          if (same) {
            same.focus({ preventScroll: true });
            restored = true;
          }
        }
        if (!restored && previousState && g.state === "title" && !page && nextView !== viewState) {
          gameScreen.querySelector('[data-default]')?.focus({ preventScroll: true });
        }

        previousState = g.state;
        viewState = nextView;
        collectArt();
        nextHud = 0;
        update();
      }


      function openShop() {
        if (g.state !== "title") g.toTitle();
        page = "shop";
        render();
      }

      function closePage() {
        g.sound("back");
        const destination = page;
        const trigger = pageTrigger;
        pageTrigger = null;
        confirmReset = false;
        page = "";
        render();
        gameScreen.querySelector(trigger || '[data-action="' + destination + '"]')?.focus({ preventScroll: true });
      }

      function choice(index) {
        if (!banishing) {
          g.choose(index);
          return;
        }
        if (!g.choices[index] || !["weapon", "passive"].includes(g.choices[index].kind)) return;
        banishing = false;
        g.banish(index);
        render();
      }

      const actions = {
        start: () => g.start(selected),
        select: value => { selected = Number(value); render(); },
        shop: openShop,
        equipment: () => { if (g.state !== "title") return; page = "equipment"; render(); },
        "gear-starter": () => { AOS.Equipment.act(g, "starter"); render(); },
        "gear-best": () => { AOS.Equipment.act(g, "best"); render(); },
        "gear-buy": value => { AOS.Equipment.act(g, "buy", value); render(); },
        "gear-equip": value => { AOS.Equipment.act(g, "equip", value); render(); },
        "gear-upgrade": value => { AOS.Equipment.act(g, "upgrade", value); render(); },
        "gear-sell": value => { AOS.Equipment.act(g, "sell", value); render(); },
        collection: () => { page = "collection"; render(); },
        settings: () => { page = "settings"; render(); },
        "close-page": closePage,
        pause: () => g.pause(),
        resume: () => g.resume(),
        restart: () => g.start(g.charIndex, g.mode.id),
        title: () => g.toTitle(),
        endless: () => g.continueEndless(),
        speed: () => { g.cycleSpeed(); refreshHud(); },
        mute: () => { g.changeSetting("muted", !g.settings.muted); render(); },
        toggle: value => { g.changeSetting(value, !g.settings[value]); render(); },
        choice: value => choice(Number(value)),
        reroll: () => { banishing = false; g.reroll(); render(); },
        skip: () => { banishing = false; g.skip(); },
        banish: () => { banishing = !banishing; render(); },
        tutorial: () => { g.dismissTutorial(); refreshHud(); },
        purchase: value => { g.sound(g.purchase(value) ? "click" : "error"); render(); },
        unlock: value => { g.sound(g.unlock(Number(value)) ? "click" : "error"); render(); },
        "collection-tab": value => { collection = value; render(); },
        "ask-reset": () => { confirmReset = true; render(); gameScreen.querySelector('[data-action="cancel-reset"]')?.focus(); },
        "cancel-reset": () => { g.sound("back"); confirmReset = false; render(); gameScreen.querySelector('[data-action="ask-reset"]')?.focus(); },
        "confirm-reset": () => { g.resetSave(); selected = 0; confirmReset = false; render(); gameScreen.querySelector('[data-action="ask-reset"]')?.focus(); }
      };

      root.addEventListener("click", event => {
        selectGear(event);
        const control = event.target.closest("button[data-action]");
        if (!control || control.disabled || control.closest("[inert]")) return;
        const action = actions[control.dataset.action];
        if (!action) return;
        if (["shop", "equipment", "collection", "settings"].includes(control.dataset.action)) {
          pageTrigger = control.classList.contains("launch") ? ".launch" : '[data-action="' + control.dataset.action + '"]';
        }
        g.sound("click", control.dataset.action);
        action(control.dataset.value);
      });

      root.addEventListener("pointerover", event => { if (event.pointerType === "mouse") selectGear(event); });
      root.addEventListener("focusin", selectGear);

      root.addEventListener("input", event => {
        const slider = event.target;
        if (!slider.dataset.volume) return;
        const volume = Number(slider.value);
        g.changeSetting(slider.dataset.volume, volume / 100);
        slider.parentElement.querySelector("output").value = number(volume) + "%";
      });

      root.addEventListener("change", event => {
        const select = event.target;
        if (select.name === "game-difficulty") { g.setDifficulty(select.value); return; }
        if (select.matches("select[data-setting], input[name='game-mode'], input[name='game-map']")) g.sound("hover");
        if (select.name === "game-mode") {
          g.setMode(select.value);
          return;
        }
        if (select.name === "game-map") {
          g.setMap(select.value);
          return;
        }
        const key = select.dataset.setting;
        if (key === "language") {
          g.setLanguage(select.value);
        } else if (key === "speed") {
          g.setSpeed(Number(select.value));
          refreshHud();
        } else if (key) g.changeSetting(key, select.value);
      });

      window.addEventListener("resize", () => { artworkDirty = true; nextArt = 0; });
      reduceMotion.addEventListener?.("change", () => { artworkDirty = true; });

      function key(event) {
        unlockDraft();
        const interactive = event.target instanceof HTMLElement &&
          ["BUTTON", "INPUT", "SELECT"].includes(event.target.tagName);
        if (page && event.key === "Escape") {
          event.preventDefault();
          if (confirmReset) actions["cancel-reset"]();
          else closePage();
          return true;
        }
        if (g.state === "levelup" && lockedDraft &&
            (["Enter", "Tab"].includes(event.key) || /^[1-4]$/.test(event.key))) return true;
        if (g.state === "levelup" && banishing && /^[1-4]$/.test(event.key)) {
          event.preventDefault();
          choice(Number(event.key) - 1);
          return true;
        }
        if (g.state === "levelup" && banishing && event.key === "Escape") {
          event.preventDefault();
          g.sound("back");
          banishing = false;
          render();
          return true;
        }
        if (event.key === "Tab") {
          const dialog = gameScreen.querySelector('[role="dialog"]');
          if (!dialog) return false;
          const focusable = Array.from(dialog.querySelectorAll('button:not(:disabled), input, select'));
          const boundary = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
          if (!dialog.contains(document.activeElement) || document.activeElement === boundary) {
            event.preventDefault();
            const next = event.shiftKey ? focusable[focusable.length - 1] : focusable[0];
            next?.focus();
            return true;
          }
        }
        if (event.key === "Enter" && !interactive && !page && g.state !== "playing") {
          const target = gameScreen.querySelector('[data-default]');
          if (target) {
            event.preventDefault();
            target.click();
            return true;
          }
        }
        return false;
      }

      return { render, update, openShop, key };
    }
  };
})();


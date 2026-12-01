(() => {
  "use strict";

  const AOS = window.AOS = window.AOS || {};
  const integer = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 });
  const number = n => integer.format(Number(n) || 0);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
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
  const formatEnergy = value => displayedEnergy(value) + "%";
  const speedLabel = value => value + "×";
  const modeSwitchHint = "回到標題畫面可切換遊戲模式。";
  const endlessRecordLabel = "最高無盡里程碑";
  const scoreRecordLabel = "最高單局點數";
  const modeCopy = {
    classic: {
      description: "15 分鐘生存挑戰",
      tutorial: "頭目在 5:00、10:00、15:00 登場。",
      win: "已擊倒 15:00 登場的最終頭目，",
      lose: "值班結束。下次再挑戰最終頭目。",
      endlessLose: "無盡值班結束。下次再挑戰下一位頭目。"
    },
    energy: {
      description: "擊倒敵人，累積能量",
      tutorial: "擊倒敵人累積能量，達到 30%、60%、90% 時頭目登場。",
      win: "除錯能量已達 100%，",
      lose: "值班結束。下次再累積能量挑戰頭目。",
      endlessLose: "超頻值班結束。下次再挑戰下一輪頭目。"
    }
  };
  function recordStats(record, modeId, showEndless = false) {
    const stats = modeId === "energy"
      ? [["最高除錯能量", formatEnergy(record.energy)], ["最快通關", record.clearTime ? formatTime(record.clearTime) : "尚未通關"]]
      : [["最久存活", formatTime(record.time)], ["最多擊倒", number(record.kills)]];
    if (showEndless) stats.push([endlessRecordLabel, number(record.endlessMilestone)]);
    stats.push(["勝場", number(record.wins)]);
    return stats;
  }
  const collectionNames = { weapons: "武器", passives: "被動強化", enemies: "敵人", evolutions: "武器進化" };
  const kindNames = { weapon: "武器", passive: "被動強化", evolution: "進化！", coins: "算力點數", heal: "回復生命" };
  const chestDuration = 670;

  function button(action, label, classes = "", attrs = "") {
    return '<button type="button" data-action="' + action + '" class="button ' + classes + '" ' + attrs + '>' + label + '</button>';
  }

  const valueAttr = value => 'data-value="' + escape(value) + '"';
  const tone = color => /^#[a-f0-9]{3,8}$/i.test(color || "") ? 'style="--tone:' + color + '"' : "";
  const art = (kind, id = "", className = "") => '<canvas aria-hidden="true" class="ui-art ' + className +
    '" data-art="' + kind + '" data-id="' + escape(id) + '"></canvas>';

  AOS.UI = {
    init(g, root) {
      let selected = Math.max(0, Math.min(AOS.Characters.length - 1, g.charIndex || 0));
      let page = "";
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
      const milestoneTitle = milestoneBanner.querySelector("strong");
      const milestoneReward = milestoneBanner.querySelector("small");

      function unlocked(index) {
        const list = g.save.unlocked || [];
        return !AOS.Characters[index].cost || list.includes(index) || list[index] === true;
      }

      function muteButton() {
        const muted = g.settings.muted;
        const label = muted ? "開啟音效" : "關閉音效";
        return button("mute", '<span aria-hidden="true">' + (muted ? "🔇" : "🔊") + '</span>', "icon-button",
          'aria-label="' + label + '" title="' + label + '" aria-pressed="' + muted + '"');
      }

      function modeSelector() {
        return '<fieldset class="mode-selector"><legend>遊戲模式</legend><div class="mode-options">' +
          ["classic", "energy"].map(id => {
            const input = "game-mode-" + id;
            const checked = g.mode.id === id ? " checked" : "";
            return '<div class="mode-choice"><input type="radio" name="game-mode" id="' + input + '" value="' + id +
              '" data-action="mode" ' + valueAttr(id) + ' aria-labelledby="' + input + '-name" aria-describedby="' +
              input + '-desc"' + checked + '><label class="mode-option" for="' + input + '"><strong id="' + input +
              '-name">' + AOS.Modes[id].name + '</strong><small id="' + input + '-desc">' + modeCopy[id].description +
              '</small></label></div>';
          }).join("") + '</div></fieldset>';
      }

      function mapSelector() {
        return '<fieldset class="map-selector"><legend>選擇地圖</legend><div class="map-options">' +
          Object.values(AOS.Maps).map(({ id, name }) => {
            const input = "game-map-" + id;
            const checked = g.map.id === id ? " checked" : "";
            return '<div class="map-choice"><input type="radio" name="game-map" id="' + input + '" value="' + id +
              '" data-action="map" ' + valueAttr(id) + checked + '><label class="map-option" for="' + input + '">' +
              art("map", id, "map-preview") + '<strong>' + escape(name) + '</strong></label></div>';
          }).join("") + '</div></fieldset>';
      }

      function title() {
        const character = AOS.Characters[selected];
        const weapon = AOS.WeaponDefs[character.weapon];
        const record = g.save.records[g.map.id][g.mode.id];
        const cast = AOS.Characters.map((member, index) => {
          const locked = !unlocked(index);
          const active = index === selected;
          return button("select", art("bot", index, "cast-mini") + '<span>' + escape(member.name) + '</span>' +
            (locked ? '<small aria-hidden="true">🔒</small>' : ''), 'cast-pick' + (active ? ' chosen' : '') + (locked ? ' is-locked' : ''),
            valueAttr(index) + ' aria-pressed="' + active + '" aria-label="' + escape(member.name + (locked ? "，尚未解鎖" : "")) + '" ' + tone(member.color));
        }).join("");
        const cta = unlocked(selected)
          ? button("start", '開始遊戲<span aria-hidden="true">→</span>', "primary launch", 'data-default="true"')
          : button("shop", '前往商店解鎖<span aria-hidden="true">→</span>', "primary launch", 'data-default="true"');

        return '<div class="title-shell" ' + (page ? 'inert' : '') + '>' +
          '<header class="deskbar"><div class="desk-brand"><span class="desk-symbol" aria-hidden="true">▥</span><span>辦公室內網</span></div>' +
          '<nav class="desk-nav" aria-label="主選單">' +
          '<span class="credit-count" title="算力點數 ' + number(g.save.points) + '"><span aria-hidden="true">◆</span> <strong>' +
          number(g.save.points) + '</strong><span class="credit-word" aria-hidden="true"> 算力點數</span><span class="sr-only">算力點數</span></span>' +
          button("shop", "升級商店", "flat") + button("collection", "圖鑑", "flat") + button("settings", "設定", "flat") + '</nav></header>' +
          '<main class="title-board">' +
          '<div class="brief">' +
          '<h1 class="sr-only">AI 辦公室求生記</h1>' + art("logo", "", "title-logo") + '</div>' +
          '<section class="cast" aria-label="選擇角色" ' + tone(character.color) + '><div class="cast-top"><h2>選擇角色</h2><span>' +
          AOS.Characters.filter((_, i) => unlocked(i)).length + ' / ' + AOS.Characters.length + ' 已解鎖</span></div>' +
          '<div class="cast-stage"><span class="stage-floor" aria-hidden="true"></span><span class="stage-beacon" aria-hidden="true"></span>' +
          art("bot", selected, "cast-feature") + '<span class="cast-role">' + escape(character.role) + '</span></div>' +
          '<div class="cast-details"><h3>' + escape(character.name) + '</h3><div class="starting-weapon">' +
          art("icon", character.weapon) + '<div><small>起始武器</small><strong>' + escape(weapon.name) + '</strong></div></div>' +
          '<p>' + escape(character.trait) + '</p></div><div class="cast-roster">' + cast + '</div></section>' +
          '<div class="title-actions">' + mapSelector() + modeSelector() + cta + '<section class="record" aria-labelledby="title-record-heading">' +
          '<div class="record-heading"><h2 id="title-record-heading">' + escape(g.map.name) + ' · ' + g.mode.name + '最高紀錄</h2>' +
          '<div class="record-score"><span>' + scoreRecordLabel + '</span><strong>' + number(record.score) + '</strong></div></div>' +
          '<div class="record-stats">' + recordStats(record, g.mode.id, true)
            .map(([name, value]) => '<div' + (name === endlessRecordLabel ? ' class="record-milestone"' : '') + '><span>' +
              name + '</span><strong>' + value + '</strong></div>').join("") +
          '</div></section></div>' +
          '</main><footer class="title-footer"><p><kbd>WASD</kbd> 或 <kbd>方向鍵</kbd> 移動 <span aria-hidden="true">·</span> 手機拖曳搖桿 <span aria-hidden="true">·</span> 武器自動攻擊</p>' +
          muteButton() + '</footer></div>';
      }

      function pane(title, intro, contents, className = "") {
        return '<div class="shade"><section class="pane ' + className + '" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="pane-header"><div><h2 id="pane-title">' + title + '</h2>' + (intro ? '<p>' + intro + '</p>' : "") + '</div>' +
          button("close-page", '<span aria-hidden="true">×</span>', "icon-button", 'aria-label="關閉"') + '</div>' + contents + '</section></div>';
      }

      function shop() {
        const points = g.save.points || 0;
        const buy = (action, value, cost, complete, completeLabel, label) =>
          button(action, complete ? completeLabel : '<span>◆ ' + number(cost) + '</span>', "buy",
            valueAttr(value) + ' aria-label="' + escape(complete ? label + "，" + completeLabel : label + "，需 " + number(cost) + " 算力點數") + '"' +
            (complete || cost > points ? " disabled" : ""));
        const perks = AOS.Shop.map(perk => {
          const level = g.save.perks[perk.id] || 0;
          return '<li class="shop-row"><div><h3>' + escape(perk.name) + ' <small>' + level + ' / ' + perk.max + '</small></h3><p>' +
            escape(perk.description) + '</p></div>' +
            buy("purchase", perk.id, perk.cost * (level + 1), level >= perk.max, "已升滿", "升級" + perk.name) + '</li>';
        }).join("");
        const members = AOS.Characters.map((character, index) => {
          if (!character.cost) return "";
          return '<li class="shop-row" ' + tone(character.color) + '>' + art("bot", index, "shop-character") +
            '<div><h3>' + escape(character.name) + ' <small>' + escape(character.role) + '</small></h3><p>' + escape(character.trait) + '</p></div>' +
            buy("unlock", index, character.cost, unlocked(index), "已解鎖", "解鎖" + character.name) + '</li>';
        }).join("");
        return pane("升級商店", "購買永久升級，讓下一次值班更有把握。",
          '<div class="pane-scroll"><div class="shop-balance"><span aria-hidden="true">◆</span> 可用算力點數 <strong>' + number(points) + '</strong></div>' +
          '<h3 class="section-title">解鎖角色</h3><ul class="shop-list">' + members + '</ul>' +
          '<h3 class="section-title">永久升級</h3><ul class="shop-list">' + perks + '</ul></div>', "wide shop-pane");
      }


      function settings() {
        const s = g.settings;
        const sliders = [["sfx", "音效音量"], ["music", "音樂音量"]].map(([key, name]) => {
          const volume = Math.round(s[key] * 100);
          return '<label class="setting-row"><span>' + name + '</span><input type="range" min="0" max="100" value="' + volume +
            '" data-volume="' + key + '"><output>' + volume + '%</output></label>';
        }).join("");
        const toggles = [["muted", "音效", !s.muted], ["shake", "畫面震動", s.shake], ["numbers", "傷害數字", s.numbers], ["fps", "顯示 FPS", s.fps]].map(([key, name, active]) => {
          return '<div class="setting-row"><span id="setting-' + key + '">' + name + '</span>' +
            button("toggle", '<span aria-hidden="true" class="switch"></span>' + (active ? '開' : '關'), "toggle",
              valueAttr(key) + ' role="switch" aria-checked="' + Boolean(active) + '" aria-labelledby="setting-' + key + '"') + '</div>';
        }).join("");
        const selects = [
          ["speed", "遊戲速度（F）", AOS.GameSpeeds.map(value => [value, speedLabel(value)])],
          ["quality", "畫質", [["auto", "自動"], ["high", "高"], ["low", "低"]]],
          ["joystick", "搖桿位置", [["floating", "浮動"], ["fixed", "固定"]]]
        ].map(([key, name, options]) => '<label class="setting-row"><span>' + name + '</span><select data-setting="' + key + '">' +
          options.map(([value, label]) => '<option value="' + value + '"' + (s[key] === value ? ' selected' : '') + '>' + label + '</option>').join("") +
          '</select></label>').join("");
        let reset = "";
        if (g.state === "title") {
          reset = confirmReset
            ? '<div class="reset-panel"><p>要清除最高紀錄、算力點數、圖鑑與所有設定嗎？</p><div>' +
              button("cancel-reset", "取消", "flat") + button("confirm-reset", "清除存檔", "danger") + '</div></div>'
            : '<div class="reset-panel">' + button("ask-reset", "重設存檔", "flat danger-text") + '</div>';
        }

        return pane("設定", "", '<div class="pane-scroll settings-list">' + sliders + selects + toggles + reset + '</div>', "settings-pane");
      }

      function catalog() {
        const registry = {
          weapons: AOS.WeaponDefs, passives: AOS.Passives, enemies: { ...AOS.EnemyDefs, ...AOS.EnemyVariantDefs }, evolutions: AOS.WeaponDefs
        };
        const discovered = g.save.seen[collection] || [];
        const entries = Object.entries(registry[collection]);
        const tabs = Object.entries(collectionNames).map(([id, name]) =>
          button("collection-tab", name, "catalog-tab", valueAttr(id) + ' aria-pressed="' + (id === collection) + '"')).join("");
        let count = 0;
        const items = entries.map(([id, def]) => {
          const evolves = collection === "evolutions";
          const known = discovered.includes(id) || discovered.includes(def.id) || (evolves && discovered.includes(def.evolution));
          if (known) count++;
          const title = known ? (evolves ? def.evolution : def.name) : "未發現";
          const description = known ? (evolves ? def.evolutionDescription : def.description) : "";
          const recipe = known && def.passive ? "武器達等級 8 ＋ " + AOS.Passives[def.passive].name : "";
          return '<li class="catalog-card' + (known ? ' known' : '') + '" ' + tone(def.color) + '>' +
            (known ? art("icon", id, "catalog-art") : '<span class="catalog-unknown" aria-hidden="true">?</span>') +
            '<div><h3>' + escape(title) + '</h3>' + (description ? '<p>' + escape(description) + '</p>' : '') +
            (recipe ? '<p class="evolution-hint">' + escape(recipe) + '</p>' : '') + '</div></li>';
        }).join("");
        const intro = collection === "enemies"
          ? AOS.Modes.classic.name + '的' + modeCopy.classic.tutorial +
            '在' + AOS.Modes.energy.name + '中，' + modeCopy.energy.tutorial + '兩張地圖各有三位專屬頭目。威脅等級 4 起，波次會出現強化變種。' + modeSwitchHint
          : "";
        return pane("圖鑑", intro, '<nav class="catalog-tabs" aria-label="圖鑑分類">' + tabs + '</nav>' +
          '<div class="pane-scroll"><p class="discovery-count">已發現 ' + count + ' / ' + entries.length + '</p>' +
          '<ul class="catalog-grid">' + items + '</ul></div>', "wide catalog-pane");
      }

      function pauseView() {
        const energy = g.mode.id === "energy" ? " · 除錯能量 " + formatEnergy(g.energyPct) : "";
        return '<div class="shade"><section class="pane pause-pane" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="pause-mark" aria-hidden="true">Ⅱ</div><h2 id="pane-title">暫停</h2><span class="pause-mode">' +
          g.mode.name + '</span><p>存活 ' + formatTime(g.time) + energy + '</p>' +
          '<div class="vertical-actions">' + button("resume", "繼續", "primary", 'data-default="true"') +
          button("restart", "重新開始", "flat") + button("settings", "設定", "flat") +
          button("title", "回到標題", "flat") + '</div><div class="pause-audio">' +
          muteButton() + '<span>音效 ' + (g.settings.muted ? "關" : "開") + '</span><kbd>Esc</kbd></div></section></div>';
      }

      function choiceCard(choice, index) {
        const evolved = choice.kind === "evolution";
        const canBanish = choice.kind === "weapon" || choice.kind === "passive";
        const badge = evolved || !choice.level ? kindNames[choice.kind] : "等級 " + choice.level;
        const weapon = AOS.WeaponDefs[choice.id];
        const hint = choice.kind === "weapon" ? "進化搭配 " + AOS.Passives[weapon.passive].name :
          choice.kind === "passive" ? Object.keys(g.player.weapons)
            .filter(id => !g.player.weapons[id].evolved && AOS.WeaponDefs[id].passive === choice.id)
            .map(id => AOS.WeaponDefs[id].name + "可進化").join("、") : "";
        return button("choice", '<span class="choice-card-top"><kbd>' + (index + 1) + '</kbd>' +
          '<span>' + escape(badge) + '</span></span><span class="choice-icon">' +
          art("icon", choice.icon || choice.id, "choice-art") + '</span><span class="choice-copy">' +
          '<strong>' + escape(choice.name) + '</strong><small>' + escape(choice.description) + '</small>' +
          (hint ? '<span class="evolution-hint">' + escape(hint) + '</span>' : '') + '</span>', "choice-card" + (evolved ? " evolution" : ""),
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
        const controls = [["reroll", "重抽"], ["skip", "跳過"], ["banish", "封印"]].filter(([key]) => tools[key] > 0 || g.save.perks[key] > 0).map(([key, label]) => {
          const uses = tools[key] || 0;
          const disabled = !uses || (key === "banish" && !canBanish);
          return button(key, label + ' <span>' + uses + '</span>', "flat draft-tool" + (key === "banish" && banishing ? " armed" : ""),
            'aria-label="' + label + '（剩餘 ' + uses + ' 次）"' + (key === "banish" ? ' aria-pressed="' + banishing + '"' : "") +
            (disabled ? " disabled" : ""));
        }).join("");
        return '<div class="shade"><section class="pane wide draft-pane' + (chest ? ' chest-draft' : '') +
          (isLocked ? ' is-locked' : '') + (opening ? ' is-opening' : '') +
          '" role="dialog" tabindex="-1" aria-modal="true" aria-labelledby="pane-title">' +
          (opening ? '<div class="chest-reveal" aria-hidden="true" style="--elapsed:' + -elapsed + 'ms"><div class="chest-rays"></div>' +
            '<div class="chest-box"><span class="chest-core"></span><span class="chest-base"></span><span class="chest-lid"></span></div></div>' : "") +
          '<div class="draft-header"><span>' + (chest ? "拾獲寶箱" : '等級 ' + g.player.level + ' · 升級') + '</span><h2 id="pane-title">' +
          (banishing ? "選擇要封印的項目" : "選擇一項強化") + '</h2></div>' +
          '<div class="pane-scroll draft-scroll"' + locked + '><div class="choice-grid choices-' + g.choices.length + '">' + g.choices.map(choiceCard).join("") + '</div></div>' +
          (controls ? '<div class="draft-tools" aria-label="調整強化選項"' + locked + '>' + controls + '</div>' : "") + '</section></div>';
      }

      function weaponsChart() {
        const totals = g.weaponDamage || {};
        const equipped = new Set([...Object.keys(g.player.weapons), ...Object.keys(totals)]);
        const entries = [...equipped].map(id => [id, totals[id] || 0]).sort((a, b) => b[1] - a[1]);
        if (entries.length === 0) return "";
        const top = entries[0][1];
        return '<section class="damage-section"><h3>武器傷害</h3><ul class="damage-list">' + entries.map(([id, value]) => {
          const weapon = AOS.WeaponDefs[id];
          const evolved = g.player.weapons[id]?.evolved;
          const name = weapon ? (evolved ? weapon.evolution : weapon.name) : "其他傷害";
          return '<li ' + tone(weapon?.color) + '><span>' + escape(name) + '</span><span class="damage-track" aria-hidden="true"><i style="width:' +
            (100 * ratio(value, top)).toFixed(1) + '%"></i></span><strong>' + number(value) + '</strong></li>';
        }).join("") + '</ul></section>';
      }

      function resultView() {
        const won = g.state === "victory";
        const energy = g.mode.id === "energy";
        const record = g.save.records[g.map.id][g.mode.id];
        const stats = [[won ? "通關時間" : "存活時間", formatTime(won ? g.clearTime : g.time)],
          ["等級", g.player.level], ["擊倒數", number(g.kills)]];
        if (g.endless) stats.push(["達成里程碑", number(g.endlessMilestones?.count)], ["里程碑點數", "+" + number(g.endlessMilestonePoints)]);
        stats.push(["獲得算力點數", "+" + number(g.earned)]);
        if (energy) {
          if (g.endless) stats.unshift(["超頻第 " + g.energyLoop + " 輪", formatEnergy(g.energyPct)]);
          stats.unshift(["除錯能量", formatEnergy(g.endless ? 100 : g.energyPct)]);
        }
        const copy = modeCopy[g.mode.id];
        const restored = g.map.id === "server" ? "機房恢復供電！" : "生產環境重新上線！";
        const message = won ? copy.win + restored : g.endless ? copy.endlessLose : copy.lose;
        return '<div class="shade"><section class="pane wide result-pane ' + (won ? 'win-pane' : 'lose-pane') + '" role="dialog" aria-modal="true" aria-labelledby="pane-title">' +
          '<div class="result-header"><span class="result-symbol" aria-hidden="true">' + (won ? '✓' : '×') + '</span><h2 id="pane-title">' +
          (won ? "勝利" : "系統崩潰") + '</h2><div class="result-run"><span class="result-map">' + escape(g.map.name) +
          '</span><span class="result-mode">' + g.mode.name + (g.endless ? ' · 無盡模式' : '') +
          '</span></div><p>' + message + '</p></div>' +
          '<div class="pane-scroll result-scroll"><div class="result-stats">' + stats.map(([name, value]) =>
            '<div><span>' + name + '</span><strong>' + value + '</strong></div>').join("") + '</div>' +
          '<div class="result-record' + (g.newRecord ? ' new-record' : '') + '"><strong>' + (g.newRecord ? "新紀錄！" : "最高紀錄") + '</strong>' +
          [...recordStats(record, g.mode.id, g.endless || record.endlessMilestone), [scoreRecordLabel, number(record.score)]]
            .map(([name, value]) => '<span>' + name + ' <b>' + value + '</b></span>').join("") +
          '</div>' + weaponsChart() + '</div>' +
          '<div class="result-actions">' + (won ? button("endless", "繼續無盡模式", "primary", 'data-default="true"') :
            button("restart", "重新開始", "primary", 'data-default="true"')) + button("title", "回到標題", "flat") + '</div></section></div>';
      }


      function hudLayout() {
        const energy = g.mode.id === "energy";
        const trackMax = energy ? 100 : g.mode.milestones.at(-1);
        const heading = energy ? "除錯能量" : "存活時間";
        const milestones = g.mode.milestones.map((value, index) => {
          const type = g.map.bosses[index];
          const milestone = energy ? formatEnergy(value) : formatTime(value);
          const label = milestone + " " + AOS.EnemyDefs[type].name;
          return '<span class="hud-milestone ' + g.mode.id + '-tick" data-milestone="' + value + '" style="--milestone:' + (value / trackMax * 100) +
            '%" title="' + escape(label) + '">' + art("icon", type, "energy-boss-art") +
            '<small aria-hidden="true">' + milestone + '</small><span class="sr-only">' + escape(label) + '</span></span>';
        }).join("");
        const valueClass = energy ? "hud-energy-value" : "hud-time";
        const trackRole = energy ? ' role="progressbar" aria-label="除錯能量" aria-valuemin="0" aria-valuemax="100"' : ' aria-hidden="true"';
        return '<div class="xp-track" role="progressbar" aria-label="經驗值" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
          '<div class="hud-body"><div class="hud-player"><div class="hud-player-top"><strong class="hud-level"></strong><span class="hud-hp-number"></span></div>' +
          '<div class="hp-track" role="progressbar" aria-label="生命值" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
          '<div class="hud-gear" aria-label="已獲得的武器和被動強化"></div></div>' +
          '<div class="hud-progress hud-' + g.mode.id + '" data-mode="' + g.mode.id + '"><div class="hud-progress-heading"><strong>' + heading +
          '</strong><strong class="' + valueClass + '"></strong></div><div class="hud-milestones"><div class="hud-track ' + g.mode.id + '-track"' +
          trackRole + '><i></i></div><div class="hud-ticks">' + milestones + '</div></div><div class="hud-run-stats">' +
          '<span class="hud-mode">' + g.mode.name + '</span><span class="hud-endless" hidden></span>' +
          (energy ? '<span class="hud-time" aria-label="存活時間"></span>' : '') +
          '<span class="hud-kills"></span><span class="hud-threat"></span></div>' +
          '<div class="hud-next-milestone" hidden><div><span>下個里程碑</span><strong class="hud-milestone-target"></strong></div>' +
          '<div class="hud-track milestone-track" role="progressbar" aria-label="下一個無盡里程碑" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>' +
          '<div class="hud-threat-notices"><div class="hud-threat-toast" role="status" aria-atomic="true"></div>' +
          '<div class="hud-variant-toast" role="status" aria-atomic="true"></div></div></div><div class="hud-actions">' + muteButton() +
          button("pause", '<span aria-hidden="true">Ⅱ</span>', 'icon-button', 'title="暫停（Esc／P）" aria-label="暫停"') +
          button("speed", speedLabel(g.settings.speed), "speed-button") +
          '<span class="fps-meter" hidden></span></div><div class="boss-health" hidden><div><strong></strong><span></span></div>' +
          '<div class="boss-track" role="progressbar" aria-label="頭目生命值" aria-valuemin="0" aria-valuemax="100"><i></i></div></div></div>' +
          '<div class="tutorial-panel" hidden><div><strong>拖曳搖桿或按方向鍵移動</strong><small>武器會自動攻擊。靠近資料晶片即可吸取經驗。' +
          modeCopy[g.mode.id].tutorial + modeSwitchHint + '</small></div>' +
          button("tutorial", '<span aria-hidden="true">×</span>', 'icon-button', 'aria-label="關閉操作提示"') + '</div>';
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
        if (g.endless) setText(endless, energy ? "超頻第 " + g.energyLoop + " 輪" : "無盡模式");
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
        setText(parts["hud-level"], "等級 " + player.level);
        setText(parts["hud-hp-number"], Math.ceil(player.hp) + " / " + Math.ceil(player.maxHp));
        refreshModeHud(parts);
        setText(parts["hud-time"], formatTime(g.time));
        setText(parts["hud-kills"], "擊倒 " + number(g.kills));
        const { mobTier, tierNoticeUntil, variantNotice, variantNoticeUntil } = g.director;
        const threat = "威脅等級 " + mobTier.tier;
        setText(parts["hud-threat"], threat);
        setText(parts["hud-threat-toast"], g.state === "playing" && g.time < tierNoticeUntil ? threat : "");
        setText(parts["hud-variant-toast"], g.state === "playing" && variantNotice && g.time < variantNoticeUntil ? "新威脅：" + variantNotice.name : "");
        const speed = parts["speed-button"];
        const speedText = speedLabel(g.settings.speed);
        if (speed.textContent !== speedText || !speed.hasAttribute("aria-label")) {
          setText(speed, speedText);
          speed.setAttribute("aria-label", "目前速度 " + g.settings.speed + " 倍，切換遊戲速度（F）");
          speed.title = "切換遊戲速度（F）";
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
            const label = (evolved ? def.evolution : def.name) + " 等級 " + level;
            return '<span class="gear-slot' + (evolved ? ' evolved' : '') + '" title="' + escape(label) + '" ' + tone(def.color) +
              '>' + art("icon", id, "gear-art") + '<b aria-hidden="true">' + level + '</b><span class="sr-only">' + escape(label) + '</span></span>';
          }).join("");
          collectArt();
        }

        parts["tutorial-panel"].hidden = !g.tutorial || g.state !== "playing";
        const fps = parts["fps-meter"];
        fps.hidden = !g.settings.fps && !g.debug;
        if (!fps.hidden) setText(fps, number(g.fps) + " FPS");

        const hp = parts["boss-health"];
        hp.hidden = !g.boss;
        if (g.boss) {
          setText(hp.querySelector("strong"), AOS.EnemyDefs[g.boss.type]?.name || "頭目");
          setText(hp.querySelector("span"), g.boss.phase ? "階段 " + g.boss.phase : "");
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
        banner.hidden = !visible;
        if (!visible) {
          if (announcementKey) notice.textContent = "";
          announcementKey = "";
          return;
        }
        const stamp = info.until + "/" + info.title;
        if (stamp === announcementKey) return;
        announcementKey = stamp;
        const bossIntro = info.subtitle?.includes("頭目出現");
        banner.classList.toggle("is-intro", Boolean(bossIntro));
        setText(bannerCopy.querySelector("span"), bossIntro ? "頭目出現" : "戰況警示");
        setText(bannerCopy.querySelector("strong"), info.title);
        setText(bannerCopy.querySelector("small"), bossIntro && info.subtitle === "頭目出現" ? "" : info.subtitle || "");
        banner.querySelector(".notice-icon span").textContent = bossIntro ? "!" : "·";
        setText(notice, [info.title, info.subtitle].filter(Boolean).join("。"));
      }

      function updateMilestoneBanner() {
        const milestones = g.endlessMilestones;
        const reward = milestones?.notice;
        const visible = g.state === "playing" && reward && g.time < reward.until;
        milestoneBanner.hidden = !visible;
        if (!visible) return;
        setText(milestoneTitle, "無盡里程碑 " + number(milestones.count));
        const heal = reward.healed ? " · 回復 " + number(reward.healed) + " HP" : "";
        setText(milestoneReward, "算力 +" + number(reward.points) + heal + " · 傷害 +" +
          milestones.damagePercent + "%" + (reward.supplyDropped ? " · 補給咖啡已掉落" : ""));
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
        const keepFocus = focused && root.contains(focused) ? [focused.dataset.action, focused.dataset.value] : null;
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
        if (showHud && (hud.hidden || hud.dataset.mode !== g.mode.id || hud.dataset.map !== g.map.id)) {
          hud.innerHTML = hudLayout();
          hud.dataset.mode = g.mode.id;
          hud.dataset.map = g.map.id;
          const names = ["hud-level", "hud-hp-number", "hud-endless", "hud-time", "hud-kills", "hud-energy-value", "hud-threat", "hud-threat-toast", "hud-variant-toast",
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
          const label = muted ? "開啟音效" : "關閉音效";
          mute.firstElementChild.textContent = muted ? "🔇" : "🔊";
          mute.setAttribute("aria-pressed", muted);
          mute.setAttribute("aria-label", label);
          mute.title = label;
        }

        let html = g.state === "title" ? title() : "";
        if (page === "shop") html += shop();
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
        } else if (keepFocus && keepFocus[0]) {
          const controls = Array.from(gameScreen.querySelectorAll('button:not(:disabled), input[type="radio"]:checked'));
          const same = controls.find(item => item.dataset.action === keepFocus[0] &&
            (item.type === "radio" || item.dataset.value === keepFocus[1]) && !item.closest("[inert]"));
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
        purchase: value => { g.purchase(value); render(); },
        unlock: value => { g.unlock(Number(value)); render(); },
        "collection-tab": value => { collection = value; render(); },
        "ask-reset": () => { confirmReset = true; render(); gameScreen.querySelector('[data-action="cancel-reset"]')?.focus(); },
        "cancel-reset": () => { confirmReset = false; render(); gameScreen.querySelector('[data-action="ask-reset"]')?.focus(); },
        "confirm-reset": () => { g.resetSave(); selected = 0; confirmReset = false; render(); gameScreen.querySelector('[data-action="ask-reset"]')?.focus(); }
      };

      root.addEventListener("click", event => {
        const control = event.target.closest("button[data-action]");
        if (!control || control.disabled || control.closest("[inert]")) return;
        const action = actions[control.dataset.action];
        if (!action) return;
        if (["shop", "collection", "settings"].includes(control.dataset.action)) {
          pageTrigger = control.classList.contains("launch") ? ".launch" : '[data-action="' + control.dataset.action + '"]';
        }
        g.sound("click");
        action(control.dataset.value);
      });

      root.addEventListener("input", event => {
        const slider = event.target;
        if (!slider.dataset.volume) return;
        const volume = Number(slider.value);
        g.changeSetting(slider.dataset.volume, volume / 100);
        slider.parentElement.querySelector("output").value = volume + "%";
      });

      root.addEventListener("change", event => {
        const select = event.target;
        if (select.name === "game-mode") {
          g.sound("click");
          g.setMode(select.value);
          return;
        }
        if (select.name === "game-map") {
          g.sound("click");
          g.setMap(select.value);
          return;
        }
        const key = select.dataset.setting;
        if (key === "speed") {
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


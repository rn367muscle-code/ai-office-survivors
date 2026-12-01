(() => {
  "use strict";

  const AOS = window.AOS;
  const MAX_SLOTS = 6;
  const MAX_PASSIVE = 5;
  const MAX_WEAPON = 8;

  const passive = (name, description, step, color) => ({ name, description, step, color });
  const passives = {
    mech: passive("機械鍵盤", "提高武器的攻擊頻率。", "攻擊頻率 +7%", "#8ceeff"),
    screen: passive("大螢幕", "擴大武器的攻擊範圍。", "攻擊範圍 +10%", "#a6b6ff"),
    network: passive("高速網路", "提高移動速度。", "移動速度 +7%", "#70e9b6"),
    backup: passive("雲端備份", "增加最大生命值，並持續回血。", "最大生命 +15，每秒回復 +0.32", "#ff9abd"),
    mouse: passive("磁吸滑鼠", "從更遠的地方吸取資料晶片。", "拾取範圍 +20", "#d4aaff"),
    overtime: passive("加班模式", "提高所有武器傷害。", "攻擊力 +11%", "#ffc46f"),
    fan: passive("散熱風扇", "縮短武器攻擊之間的等待時間。", "武器冷卻 −5.5%", "#aee5fa"),
    cache: passive("高速快取", "獲得額外經驗，延長場地型武器的作用時間。", "經驗 +8%，效果持續時間 +6%", "#96f4cb"),
    focus: passive("專注模式", "提高暴擊機率。", "暴擊率 +4.5 個百分點", "#ffdc82")
  };

  const characters = [
    { name: "小摳", role: "程式代理人", weapon: "code", trait: "攻擊力 +10%", color: "#74c8ff", cost: 0 },
    { name: "曉晴", role: "行政助理", weapon: "coffee", trait: "最大生命 +20，每秒回復 0.55", color: "#ff91c2", cost: 0 },
    { name: "阿米", role: "設計助理", weapon: "sticky", trait: "攻擊範圍 +12%", color: "#ffcf71", cost: 0 },
    { name: "皮皮", role: "像素美術", weapon: "cloud", trait: "暴擊率 +9 個百分點", color: "#aa97ff", cost: 180 },
    { name: "小管", role: "專案經理", weapon: "drone", trait: "攻擊頻率 +13%", color: "#80e3b7", cost: 300 }
  ];

  function recalculate(g) {
    const p = g.player;
    const levels = p.passives;
    const perks = g.runPerks || g.save.perks;
    const c = g.charIndex;
    const lv = id => levels[id] || 0;
    const bought = id => perks[id] || 0;
    const oldMax = p.maxHp || 0;
    p.maxHp = 100 + 15 * lv("backup") + 10 * bought("hp") + (c === 1 ? 20 : 0);
    p.hp = Math.min(p.maxHp, Math.max(0, (p.hp ?? oldMax) + p.maxHp - oldMax));
    p.stats = {
      speed: 230 * (1 + .07 * lv("network") + .04 * bought("speed")),
      attack: 1 + .11 * lv("overtime") + .05 * bought("attack") + (c === 0 ? .10 : 0),
      haste: (1 + .07 * lv("mech") + (c === 4 ? .13 : 0)) / (1 - .055 * lv("fan")),
      area: 1 + .10 * lv("screen") + (c === 2 ? .12 : 0),
      pickup: 86 + 20 * lv("mouse") + 10 * bought("pickup"),
      regen: .32 * lv("backup") + (c === 1 ? .55 : 0),
      xp: 1 + .08 * lv("cache") + .05 * bought("xp"),
      crit: .05 + .045 * lv("focus") + (c === 3 ? .09 : 0),
      duration: 1 + .06 * lv("cache")
    };
  }

  function card(kind, id, name, description, level, color, icon = id) {
    return { kind, id, name, description, level, color, icon };
  }

  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const swap = Math.floor(Math.random() * (i + 1));
      [items[i], items[swap]] = [items[swap], items[i]];
    }
    return items;
  }

  function roll(g, exclude = []) {
    const weapons = g.player.weapons;
    const ownedPassives = g.player.passives;
    const hasWeaponSlot = Object.keys(weapons).length < MAX_SLOTS;
    const hasPassiveSlot = Object.keys(ownedPassives).length < MAX_SLOTS;
    const ignored = new Set(Array.from(exclude, item => typeof item === "object" ? item.id : item));
    const evolutionCards = [];
    const ownedCards = [];
    const newCards = [];

    for (const def of Object.values(AOS.WeaponDefs)) {
      if (g.banned.has(def.id)) continue;
      const weapon = weapons[def.id];
      if (weapon?.level === MAX_WEAPON && !weapon.evolved && ownedPassives[def.passive]) {
        evolutionCards.push(card("evolution", def.id, def.evolution, def.evolutionDescription, 8, "#ffe18b"));
      }
      if (weapon?.level === MAX_WEAPON || (!weapon && !hasWeaponSlot)) continue;
      const level = (weapon?.level || 0) + 1;
      const choice = card("weapon", def.id, def.name, def.levels[level - 1], level, def.color);
      (weapon ? ownedCards : newCards).push(choice);
    }

    for (const [id, def] of Object.entries(passives)) {
      const oldLevel = ownedPassives[id] || 0;
      if (g.banned.has(id) || oldLevel === MAX_PASSIVE || (!oldLevel && !hasPassiveSlot)) continue;
      const choice = card("passive", id, def.name, def.step, oldLevel + 1, def.color);
      (oldLevel ? ownedCards : newCards).push(choice);
    }

    const fresh = items => items.filter(choice => !ignored.has(choice.id));
    const chest = g.reward === "chest";
    const count = chest ? 4 : 3;
    const evolutions = shuffle(evolutionCards);
    const firstEvolution = fresh(evolutions)[0] || evolutions[0];
    const draft = firstEvolution ? [firstEvolution] : [];
    const owned = shuffle(ownedCards);
    const added = shuffle(newCards);
    const freshOwned = fresh(owned);
    const freshAdded = fresh(added);
    const opening = !chest && g.player.level <= 5;
    const favorites = opening ? [
      freshOwned.find(choice => choice.kind === "weapon"),
      freshAdded.find(choice => choice.kind === "weapon")
    ].filter(Boolean) : [...freshOwned.slice(0, chest ? 2 : 1), ...freshAdded.slice(0, 1)];
    const random = shuffle([...freshOwned, ...freshAdded]);
    const ordered = [...favorites, ...random, ...evolutions, ...owned, ...added];
    for (const choice of ordered) {
      if (draft.length >= count) break;
      if (!draft.some(shown => shown.id === choice.id)) draft.push(choice);
    }

    if (draft.length < count) {
      draft.push(card("coins", "coins", "算力點數", "結算時額外獲得 12 點算力點數。", 0, "#ffe18b"));
    }
    if (draft.length < count) {
      draft.push(card("heal", "heal", "咖啡補給", "回復 35% 最大生命值。", 0, "#adf4c9", "coffee"));
    }
    return draft;
  }

  function apply(g, choice) {
    const p = g.player;
    switch (choice.kind) {
      case "weapon": {
        const current = p.weapons[choice.id];
        if (current) {
          current.level = Math.min(MAX_WEAPON, current.level + 1);
          current.cd = Math.min(current.cd, .26);
        } else {
          p.weapons[choice.id] = { level: 1, evolved: false, cd: .18, angle: 0 };
        }
        p.inventoryVersion++;
        g.discover("weapons", choice.id);
        break;
      }
      case "passive":
        p.passives[choice.id] = Math.min(MAX_PASSIVE, (p.passives[choice.id] || 0) + 1);
        p.inventoryVersion++;
        recalculate(g);
        g.discover("passives", choice.id);
        break;
      case "evolution": {
        const current = p.weapons[choice.id];
        current.evolved = true;
        current.cd = .1;
        p.inventoryVersion++;
        g.discover("evolutions", choice.id);
        g.effect("level", p.x, p.y, "#ffe18b", 26);
        break;
      }
      case "coins":
        g.bonusPoints += 12;
        break;
      case "heal":
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * .35);
        g.effect("heal", p.x, p.y, "#adf4c9", 12);
        break;
    }
  }

  for (const [id, def] of Object.entries(passives)) def.id = id;
  AOS.Characters = characters;
  AOS.Passives = passives;
  AOS.Upgrades = { apply, recalculate, roll };
})();

(() => {
  "use strict";

  const AOS = window.AOS;
  const MAX_SLOTS = 6;
  const MAX_PASSIVE = 5;
  const MAX_WEAPON = 8;

  const passive = (nameKey, descriptionKey, stepKey, color) => ({ nameKey, descriptionKey, stepKey, color });
  const passives = {
    mech: passive("passive.mech.name", "passive.mech.description", "passive.mech.step", "#8ceeff"),
    screen: passive("passive.screen.name", "passive.screen.description", "passive.screen.step", "#a6b6ff"),
    network: passive("passive.network.name", "passive.network.description", "passive.network.step", "#70e9b6"),
    backup: passive("passive.backup.name", "passive.backup.description", "passive.backup.step", "#ff9abd"),
    mouse: passive("passive.mouse.name", "passive.mouse.description", "passive.mouse.step", "#d4aaff"),
    overtime: passive("passive.overtime.name", "passive.overtime.description", "passive.overtime.step", "#ffc46f"),
    fan: passive("passive.fan.name", "passive.fan.description", "passive.fan.step", "#aee5fa"),
    cache: passive("passive.cache.name", "passive.cache.description", "passive.cache.step", "#96f4cb"),
    focus: passive("passive.focus.name", "passive.focus.description", "passive.focus.step", "#ffdc82")
  };

  const characters = [
    { nameKey: "character.ko.name", roleKey: "character.ko.role", weapon: "code",
      traitKey: "character.ko.trait", color: "#74c8ff", cost: 0 },
    { nameKey: "character.xiaoqing.name", roleKey: "character.xiaoqing.role", weapon: "coffee",
      traitKey: "character.xiaoqing.trait", color: "#ff91c2", cost: 0 },
    { nameKey: "character.ami.name", roleKey: "character.ami.role", weapon: "sticky",
      traitKey: "character.ami.trait", color: "#ffcf71", cost: 0 },
    { nameKey: "character.pipi.name", roleKey: "character.pipi.role", weapon: "cloud",
      traitKey: "character.pipi.trait", color: "#aa97ff", cost: 180 },
    { nameKey: "character.guan.name", roleKey: "character.guan.role", weapon: "drone",
      traitKey: "character.guan.trait", color: "#80e3b7", cost: 300 }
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
    const gear = g.runEquipment || {};
    p.maxHp += gear.hp || 0;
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
    p.stats.haste *= 1 + (gear.haste || 0);
    p.stats.speed *= 1 + (gear.speed || 0);
    p.stats.pickup *= 1 + (gear.pickup || 0);
    p.stats.xp *= 1 + (gear.xp || 0);
    p.stats.crit = Math.min(1, p.stats.crit + (gear.crit || 0));
    p.stats.defense = Math.min(.6, gear.defense || 0);
  }

  function card(kind, id, nameKey, descriptionKey, level, color, icon = id) {
    return { kind, id, nameKey, descriptionKey, level, color, icon };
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
        evolutionCards.push(card("evolution", def.id, def.evolutionKey, def.evolutionDescriptionKey, 8, "#ffe18b"));
      }
      if (weapon?.level === MAX_WEAPON || (!weapon && !hasWeaponSlot)) continue;
      const level = (weapon?.level || 0) + 1;
      const choice = card("weapon", def.id, def.nameKey, def.levelKeys[level - 1], level, def.color);
      (weapon ? ownedCards : newCards).push(choice);
    }

    for (const [id, def] of Object.entries(passives)) {
      const oldLevel = ownedPassives[id] || 0;
      if (g.banned.has(id) || oldLevel === MAX_PASSIVE || (!oldLevel && !hasPassiveSlot)) continue;
      const choice = card("passive", id, def.nameKey, def.stepKey, oldLevel + 1, def.color);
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
      draft.push(card("coins", "coins", "reward.coins.name", "reward.coins.description", 0, "#ffe18b"));
    }
    if (draft.length < count) {
      draft.push(card("heal", "heal", "reward.heal.name", "reward.heal.description", 0, "#adf4c9", "coffee"));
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

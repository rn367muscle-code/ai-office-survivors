(() => {
  "use strict";

  const AOS = window.AOS;
  const TAU = Math.PI * 2;
  const GLOW = "#ffdf88";

  function weapon(id, nameKey, color, passive, evolutionKey, evolutionDescriptionKey, levelKeys) {
    return { id, nameKey, descriptionKey: levelKeys[0], color, passive, evolutionKey, evolutionDescriptionKey, levelKeys };
  }

  const defs = {
    code: weapon("code", "weapon.code.name", "#61dfff", "mech", "weapon.code.evolution",
      "weapon.code.evolutionDescription", [
        "weapon.code.base", "weapon.code.damage",
        "weapon.code.extraMissile", "weapon.code.pierce",
        "weapon.code.faster", "weapon.code.extraMissile",
        "weapon.code.larger", "weapon.code.max"
      ]),
    coffee: weapon("coffee", "weapon.coffee.name", "#ffa4c7", "backup", "weapon.coffee.evolution",
      "weapon.coffee.evolutionDescription", [
        "weapon.coffee.base", "weapon.coffee.faster",
        "weapon.coffee.extraCup", "weapon.coffee.larger",
        "weapon.coffee.orbit", "weapon.coffee.extraCup",
        "weapon.coffee.stronger", "weapon.coffee.max"
      ]),
    sticky: weapon("sticky", "weapon.sticky.name", "#ffd879", "screen", "weapon.sticky.evolution",
      "weapon.sticky.evolutionDescription", [
        "weapon.sticky.base", "weapon.sticky.damage",
        "weapon.sticky.extraNote", "weapon.sticky.range",
        "weapon.sticky.faster", "weapon.sticky.extraNote",
        "weapon.sticky.larger", "weapon.sticky.max"
      ]),
    pulse: weapon("pulse", "weapon.pulse.name", "#79f3d9", "fan", "weapon.pulse.evolution",
      "weapon.pulse.evolutionDescription", [
        "weapon.pulse.base", "weapon.pulse.stronger",
        "weapon.pulse.knockback", "weapon.pulse.faster",
        "weapon.pulse.range", "weapon.pulse.damage",
        "weapon.pulse.frequent", "weapon.pulse.max"
      ]),
    firewall: weapon("firewall", "weapon.firewall.name", "#ff9272", "overtime", "weapon.firewall.evolution",
      "weapon.firewall.evolutionDescription", [
        "weapon.firewall.base", "weapon.firewall.damage",
        "weapon.firewall.larger", "weapon.firewall.longer",
        "weapon.firewall.extraTile", "weapon.firewall.stronger",
        "weapon.firewall.faster", "weapon.firewall.max"
      ]),
    laser: weapon("laser", "weapon.laser.name", "#e5aaff", "network", "weapon.laser.evolution",
      "weapon.laser.evolutionDescription", [
        "weapon.laser.base", "weapon.laser.rangeDamage",
        "weapon.laser.extraTarget", "weapon.laser.range",
        "weapon.laser.extraFaster", "weapon.laser.damage",
        "weapon.laser.extraTarget", "weapon.laser.max"
      ]),
    cloud: weapon("cloud", "weapon.cloud.name", "#aab0ff", "cache", "weapon.cloud.evolution",
      "weapon.cloud.evolutionDescription", [
        "weapon.cloud.base", "weapon.cloud.damage",
        "weapon.cloud.area", "weapon.cloud.extraBolt",
        "weapon.cloud.faster", "weapon.cloud.stronger",
        "weapon.cloud.extraBolt", "weapon.cloud.max"
      ]),
    merge: weapon("merge", "weapon.merge.name", "#ffac99", "overtime", "weapon.merge.evolution",
      "weapon.merge.evolutionDescription", [
        "weapon.merge.base", "weapon.merge.damage",
        "weapon.merge.area", "weapon.merge.linger",
        "weapon.merge.extraMine", "weapon.merge.stronger",
        "weapon.merge.faster", "weapon.merge.max"
      ]),
    keyboard: weapon("keyboard", "weapon.keyboard.name", "#78d8ff", "mech", "weapon.keyboard.evolution",
      "weapon.keyboard.evolutionDescription", [
        "weapon.keyboard.base", "weapon.keyboard.damage",
        "weapon.keyboard.extraCaps", "weapon.keyboard.range",
        "weapon.keyboard.faster", "weapon.keyboard.extraCaps",
        "weapon.keyboard.pierce", "weapon.keyboard.max"
      ]),
    drone: weapon("drone", "weapon.drone.name", "#9ef2b6", "fan", "weapon.drone.evolution",
      "weapon.drone.evolutionDescription", [
        "weapon.drone.base", "weapon.drone.rangeDamage",
        "weapon.drone.extraDrone", "weapon.drone.orbit",
        "weapon.drone.faster", "weapon.drone.extraDrone",
        "weapon.drone.pierce", "weapon.drone.max"
      ]),
    recycle: weapon("recycle", "weapon.recycle.name", "#baabff", "focus", "weapon.recycle.evolution",
      "weapon.recycle.evolutionDescription", [
        "weapon.recycle.base", "weapon.recycle.area",
        "weapon.recycle.stronger", "weapon.recycle.longer",
        "weapon.recycle.faster", "weapon.recycle.collapse",
        "weapon.recycle.pull", "weapon.recycle.max"
      ])
  };

  function init(g) {
    g.arsenal = {
      shots: new AOS.Pool(560),
      targets: [],
      nearby: [],
      chained: new Set()
    };
  }

  function nearest(g, x, y, radius, exclude) {
    const nearby = g.arsenal.nearby;
    g.grid.query(x, y, radius, nearby);
    let best = null;
    let bestSq = radius * radius;
    for (const enemy of nearby) {
      if (enemy.hp <= 0 || exclude?.has(enemy.id)) continue;
      const dSq = (enemy.x - x) ** 2 + (enemy.y - y) ** 2;
      if (dSq < bestSq) {
        best = enemy;
        bestSq = dSq;
      }
    }
    return best;
  }

  function direction(p, target) {
    return target ? Math.atan2(target.y - p.y, target.x - p.x) : p.face < 0 ? Math.PI : 0;
  }

  function shot(g, type, id, x, y, radius, life, power, evolved) {
    const item = g.arsenal.shots.use({
      type, id, x, y, ox: x, oy: y, prevX: x, prevY: y, r: radius, life, total: life,
      power, evolved, age: 0, timer: 0, angle: 0, vx: 0, vy: 0, pierce: 0, knock: 0, count: 0, countedReturn: false,
      seed: Math.random() * TAU
    });
    if (!item) return null;
    if (item.hitIds) item.hitIds.clear();
    else item.hitIds = new Set();
    return item;
  }

  function bolt(g, id, x, y, angle, speed, radius, life, power, pierce, evolved) {
    const item = shot(g, "bolt", id, x, y, radius, life, power, evolved);
    if (!item) return;
    item.angle = angle;
    item.vx = Math.cos(angle) * speed;
    item.vy = Math.sin(angle) * speed;
    item.pierce = pierce;
    item.knock = id === "keyboard" ? 65 : 30;
  }

  function radiusHits(g, item, radius, once = false) {
    const targets = g.arsenal.targets;
    g.grid.query(item.x, item.y, radius + 65, targets);
    for (const enemy of targets) {
      if (enemy.slot < 0 || enemy.hp <= 0 || (once && item.hitIds.has(enemy.id))) continue;
      const bound = radius + enemy.r;
      if ((enemy.x - item.x) ** 2 + (enemy.y - item.y) ** 2 > bound * bound) continue;
      if (once) item.hitIds.add(enemy.id);
      g.damage(enemy, item.power, item.id, item.knock);
      if (g.state !== "playing") return;
    }
  }

  function projectileHits(g, item, budgeted) {
    const dx = item.x - item.prevX;
    const dy = item.y - item.prevY;
    const distanceSq = dx * dx + dy * dy;
    const targets = g.arsenal.targets;
    g.grid.query(item.x, item.y, Math.sqrt(distanceSq) + item.r + 65, targets);
    for (const enemy of targets) {
      if (enemy.hp <= 0 || item.hitIds.has(enemy.id)) continue;
      const amount = distanceSq > 0
        ? Math.max(0, Math.min(1, ((enemy.x - item.prevX) * dx + (enemy.y - item.prevY) * dy) / distanceSq))
        : 0;
      const ex = enemy.x - (item.prevX + dx * amount);
      const ey = enemy.y - (item.prevY + dy * amount);
      if (ex * ex + ey * ey > (item.r + enemy.r) ** 2) continue;
      item.hitIds.add(enemy.id);
      g.damage(enemy, item.power, item.id, item.knock);
      if (budgeted && --item.pierce < 0) return false;
      if (g.state !== "playing") break;
    }
    return true;
  }

  function code(g, p, w, n, evolved) {
    const target = nearest(g, p.x, p.y, 625);
    if (!target) return .14;
    const heading = direction(p, target);
    const count = evolved ? 5 : 1 + (n >= 3) + (n >= 6);
    const radius = (evolved ? 13 : n >= 7 ? 7.5 : 6) * p.stats.area;
    const speed = n >= 7 ? 650 : 540;
    for (let i = 0; i < count; i++) {
      const angle = heading + (i - (count - 1) / 2) * (evolved ? .15 : .17);
      bolt(g, "code", p.x, p.y - 2, angle, speed, radius, 1.18, evolved ? 51 : 23 + n * 4,
        evolved ? 6 : (n >= 4) + (n >= 8), evolved);
    }
    g.sound("shoot");
    return evolved ? .38 : .94 - n * .038;
  }

  function coffeeRadius(p, n, evolved) {
    return (evolved ? 75 : 59 + n * 1.4) * p.stats.area;
  }

  function coffeeCount(n, evolved) {
    return evolved ? 6 : 1 + (n >= 3) + (n >= 6) + (n >= 8);
  }

  function coffee(g, p, w, n, evolved, dt) {
    const orbit = coffeeRadius(p, n, evolved);
    const count = coffeeCount(n, evolved);
    const cup = (evolved ? 25 : 18 + n * .55) * p.stats.area;
    w.angle = (w.angle + dt * (evolved ? 4.8 : 3.5 + n * .15) * Math.sqrt(p.stats.haste)) % TAU;
    w.healCd = (w.healCd || 0) - dt;
    const targets = g.arsenal.targets;
    for (let i = 0; i < count; i++) {
      const angle = w.angle + i * TAU / count;
      const x = p.x + Math.cos(angle) * orbit;
      const y = p.y + Math.sin(angle) * orbit;
      g.grid.query(x, y, cup + 65, targets);
      for (const enemy of targets) {
        if (enemy.hp <= 0 || (enemy.coffeeId === enemy.id && enemy.coffeeUntil > g.time)) continue;
        if ((enemy.x - x) ** 2 + (enemy.y - y) ** 2 > (enemy.r + cup) ** 2) continue;
        enemy.coffeeId = enemy.id;
        enemy.coffeeUntil = g.time + (evolved ? .24 : .33) / Math.sqrt(p.stats.haste);
        const amount = g.damage(enemy, evolved ? 45 : 25 + n * 3.5, "coffee", 58);
        if (amount > 0 && evolved && w.healCd <= 0 && p.hp < p.maxHp) {
          w.healCd = .9;
          p.hp = Math.min(p.maxHp, p.hp + 2.8);
          g.effect("heal", p.x, p.y, "#ffb4cc", 5);
        }
        if (g.state !== "playing") return;
      }
    }
  }

  function sticky(g, p, w, n, evolved) {
    const target = nearest(g, p.x, p.y, 500);
    if (!target) return .18;
    const count = evolved ? 5 : 1 + (n >= 3) + (n >= 6);
    const heading = direction(p, target);
    for (let i = 0; i < count; i++) {
      const angle = heading + (evolved ? i * TAU / count : (i - (count - 1) / 2) * .47);
      const item = shot(g, "sticky", "sticky", p.x, p.y, (evolved ? 16 : 9 + .5 * n) * p.stats.area,
        evolved ? 1.9 : 1.35 + n * .04, evolved ? 63 : 23 + n * 3.9, evolved);
      if (!item) break;
      item.angle = angle;
      item.count = (evolved ? 294 : 148 + n * 13) * p.stats.area;
      item.knock = 40;
    }
    g.sound("shoot");
    return evolved ? .8 : 1.38 - n * .055;
  }

  function pulse(g, p, w, n, evolved) {
    const radius = (evolved ? 380 : 89 + n * 12) * p.stats.area;
    if (!nearest(g, p.x, p.y, radius + 60)) return .25;
    const item = shot(g, "pulse", "pulse", p.x, p.y, radius, evolved ? .78 : .53,
      evolved ? 92 : 26 + n * 6.5, evolved);
    if (item) item.knock = evolved ? 170 : 96 + n * 8;
    if (evolved) {
      const repeat = shot(g, "pulse", "pulse", p.x, p.y, radius * .92, 1.02, 33, true);
      if (repeat) {
        repeat.timer = .28;
        repeat.knock = 95;
      }
    }
    g.sound("shoot");
    return evolved ? 2.12 : 2.12 - n * .094;
  }

  function firewall(g, p, w, n, evolved) {
    if (evolved) {
      const aura = shot(g, "fire", "firewall", p.x, p.y, 106 * p.stats.area, 1, 47, true);
      if (!aura) return .2;
      aura.knock = 14;
      return Infinity;
    }
    const radius = (48 + n * 4) * p.stats.area;
    const life = (2.6 + n * .23) * p.stats.duration;
    shot(g, "fire", "firewall", p.x, p.y, radius, life, 7 + n * 1.35, false);
    if (n >= 5) {
      const nearby = nearest(g, p.x, p.y, 325);
      if (nearby && (nearby.x - p.x) ** 2 + (nearby.y - p.y) ** 2 > radius * radius) {
        shot(g, "fire", "firewall", nearby.x, nearby.y, radius * .78, life * .7, 7 + n * 1.35, false);
      }
    }
    return 1.45 - n * .067;
  }

  function laser(g, p, w, n, evolved) {
    let target = nearest(g, p.x, p.y, (evolved ? 510 : 252 + n * 13) * p.stats.area);
    if (!target) return .18;
    const remaining = evolved ? 32 : 2 + (n >= 3) + (n >= 5) + (n >= 7);
    const distance = (evolved ? 270 : 95 + n * 8) * p.stats.area;
    const used = g.arsenal.chained;
    used.clear();
    let x = p.x;
    let y = p.y - 7;
    for (let i = 0; target && i < remaining; i++) {
      const beam = shot(g, "beam", "laser", target.x, target.y, 0, evolved ? .33 : .20, 0, evolved);
      if (beam) {
        beam.ox = x;
        beam.oy = y;
        beam.count = i;
      }
      used.add(target.id);
      x = target.x;
      y = target.y;
      g.damage(target, evolved ? 72 : (25 + n * 4) * (1 - i * .10), "laser", 30);
      if (g.state !== "playing") break;
      target = nearest(g, x, y, distance, used);
    }
    g.sound("shoot");
    return evolved ? .75 : 1.42 - n * .055;
  }

  function cloud(g, p, w, n, evolved) {
    const range = 410 + n * 19;
    const count = evolved ? 4 : 1 + (n >= 4) + (n >= 7);
    const interval = evolved ? 1.36 : 1.92 - n * .075;
    const used = g.arsenal.chained;
    used.clear();
    for (let i = 0; i < count; i++) {
      const target = nearest(g, p.x, p.y, range, used);
      if (!target) return i === 0 ? .21 : interval;
      used.add(target.id);
      const delay = .34 + i * .105;
      const item = shot(g, "cloud", "cloud", target.x, target.y, (evolved ? 106 : 54 + n * 5) * p.stats.area,
        delay + (evolved ? 1.18 : .36), evolved ? 82 : 41 + n * 6, evolved);
      if (item) {
        item.timer = delay;
        item.count = evolved ? 3 : 1;
        item.knock = 72;
      }
    }
    return interval;
  }

  function merge(g, p, w, n, evolved) {
    const heading = direction(p, nearest(g, p.x, p.y, 235));
    const count = evolved || n >= 5 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const angle = heading + (i ? Math.PI : 0);
      const item = shot(g, "mine", "merge", p.x + Math.cos(angle) * 22, p.y + Math.sin(angle) * 22,
        (evolved ? 121 : 62 + n * 4.8) * p.stats.area, (7 + n * .5) * p.stats.duration,
        evolved ? 118 : 41 + n * 7, evolved);
      if (item) {
        item.timer = .35;
        item.count = 0;
        item.knock = 142;
      }
    }
    return evolved ? 1.12 : 1.94 - n * .08;
  }

  function keyboard(g, p, w, n, evolved) {
    const target = nearest(g, p.x, p.y, 360 * p.stats.area);
    if (!target) return .16;
    const heading = direction(p, target);
    const rows = evolved ? 4 : 1;
    const count = evolved ? 4 : 3 + (n >= 3) * 2 + (n >= 6) * 2;
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < count; i++) {
        const angle = heading + row * TAU / rows + (i - (count - 1) / 2) * .145;
        bolt(g, "keyboard", p.x, p.y, angle, 480 + n * 17, (evolved ? 8 : 5) * p.stats.area,
          (.39 + n * .019) * Math.sqrt(p.stats.area), evolved ? 28 : 10 + n * 2.8,
          evolved ? 3 : (n >= 7 ? 1 : 0), evolved);
      }
    }
    g.sound("shoot");
    return evolved ? .51 : 1.17 - n * .045;
  }

  function droneRadius(p, n, evolved) {
    return (evolved ? 77 : 47 + 2.9 * n) * p.stats.area;
  }

  function droneCount(n, evolved) {
    return evolved ? 4 : 1 + (n >= 3) + (n >= 6);
  }

  function drone(g, p, w, n, evolved) {
    const orbit = droneRadius(p, n, evolved);
    const count = droneCount(n, evolved);
    let fired = false;
    for (let i = 0; i < count; i++) {
      const angle = w.angle + i * TAU / count;
      const x = p.x + Math.cos(angle) * orbit;
      const y = p.y + Math.sin(angle) * orbit;
      const target = nearest(g, x, y, 410 + n * 11);
      if (!target) continue;
      const heading = Math.atan2(target.y - y, target.x - x);
      const power = evolved ? 34 : 16 + 3.1 * n;
      bolt(g, "drone", x, y, heading, 625, 5.5, .84, power, n >= 7 ? 1 : 0, evolved);
      if (evolved) bolt(g, "drone", x, y, heading + .13, 585, 5.5, .88, power, 3, true);
      fired = true;
    }
    if (fired) g.sound("shoot");
    return fired ? evolved ? .43 : 1 - n * .05 : .16;
  }

  function recycle(g, p, w, n, evolved) {
    const nearestEnemy = nearest(g, p.x, p.y, 385);
    if (!nearestEnemy) return .2;
    const radius = (evolved ? 168 : 72 + n * 7) * p.stats.area;
    const life = (evolved ? 2.65 : 1.6 + n * .11) * p.stats.duration;
    const item = shot(g, "vortex", "recycle", nearestEnemy.x, nearestEnemy.y, radius, life,
      evolved ? 30 : 8 + n * 2.7, evolved);
    if (item) item.count = evolved ? 350 : 100 + n * 19;
    g.sound("shoot");
    return evolved ? 2.12 : 3.35 - n * .12;
  }

  const casts = { code, sticky, pulse, firewall, laser, cloud, merge, keyboard, drone, recycle };

  function updateShot(g, item, dt) {
    item.age += dt;
    item.life -= dt;
    switch (item.type) {
      case "bolt":
        item.prevX = item.x;
        item.prevY = item.y;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        return item.life > 0 && projectileHits(g, item, true);
      case "sticky": {
        if (item.life <= 0) return false;
        const progress = item.age / item.total;
        if (progress >= .5 && !item.countedReturn) {
          item.hitIds.clear();
          item.countedReturn = true;
        }
        item.prevX = item.x;
        item.prevY = item.y;
        const radius = Math.sin(progress * Math.PI) * item.count;
        const angle = item.angle + (item.evolved ? TAU * progress : .23 * Math.sin(progress * TAU));
        const follow = Math.max(0, progress * 2 - 1);
        item.x = item.ox + (g.player.x - item.ox) * follow + Math.cos(angle) * radius;
        item.y = item.oy + (g.player.y - item.oy) * follow + Math.sin(angle) * radius;
        return projectileHits(g, item, false);
      }
      case "pulse": {
        const progress = Math.max(0, (item.age - item.timer) / (item.total - item.timer));
        if (progress > 0) radiusHits(g, item, Math.min(1, progress) * item.r, true);
        return item.life > 0;
      }
      case "fire":
        if (item.evolved) {
          item.life = 1;
          item.x = g.player.x;
          item.y = g.player.y;
          item.r = 106 * g.player.stats.area;
        }
        item.timer -= dt;
        if (item.timer <= 0) {
          item.timer += item.evolved ? .25 : .36;
          radiusHits(g, item, item.r);
        }
        return item.life > 0;
      case "cloud":
        if (item.count > 0 && item.age >= item.timer) {
          radiusHits(g, item, item.r);
          if (item.count === 3) item.power *= .33;
          item.count--;
          item.timer += .37;
          if (item.count === 2 || !item.evolved) {
            g.effect("spark", item.x, item.y, "#bdb4ff", 7);
            g.sound("shoot");
          }
        }
        return item.life > 0;
      case "mine":
        if (item.count === 0 && item.age >= item.timer && (item.life <= 0 || nearest(g, item.x, item.y, 39))) {
          item.count = item.evolved ? 3 : 1;
          item.life = item.evolved ? .68 : .28;
          item.timer = 0;
        }
        if (item.count > 0) {
          item.timer -= dt;
          if (item.timer <= 0) {
            radiusHits(g, item, item.r);
            g.effect("spark", item.x, item.y, "#ffac99", 10);
            g.sound("shoot");
            item.type = "blast";
            item.timer = .22;
            item.power *= .36;
            item.count--;
          }
        }
        return item.life > 0;
      case "blast":
        item.timer -= dt;
        if (item.count > 0 && item.timer <= 0) {
          item.count--;
          item.timer = .22;
          radiusHits(g, item, item.r * (item.count ? .78 : 1.08));
        }
        return item.life > 0;
      case "vortex":
        if (item.life <= 0) {
          item.type = "collapse";
          item.life = item.total = .43;
          item.knock = 175;
          item.power *= item.evolved ? 4.7 : 3.6;
          radiusHits(g, item, item.r);
          g.effect("burst", item.x, item.y, "#cbaaff", 14);
          return true;
        }
        item.timer -= dt;
        if (item.timer <= 0) {
          item.timer += .26;
          radiusHits(g, item, item.r * .53);
        }
        vortexPull(g, item, dt);
        return true;
      default:
        return item.life > 0;
    }
  }

  function vortexPull(g, item, dt) {
    const targets = g.arsenal.targets;
    g.grid.query(item.x, item.y, item.r + 65, targets);
    for (const enemy of targets) {
      if (enemy.hp <= 0 || enemy.boss) continue;
      const dx = item.x - enemy.x;
      const dy = item.y - enemy.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > item.r ** 2 || dSq < 4) continue;
      const d = Math.sqrt(dSq);
      const shift = Math.min(d - 1, item.count * dt * (1 - d / item.r * .72)) / d;
      enemy.pullX += dx * shift;
      enemy.pullY += dy * shift;
    }
  }

  function update(g, dt) {
    const p = g.player;
    for (const id in p.weapons) {
      const w = p.weapons[id];
      if (id === "coffee") {
        coffee(g, p, w, w.level, w.evolved, dt);
      } else {
        if (id === "drone") w.angle = (w.angle + dt * (w.evolved ? 2.7 : 1.8)) % TAU;
        w.cd -= dt;
        if (w.cd <= 0) w.cd = casts[id](g, p, w, w.level, w.evolved) / p.stats.haste;
      }
      if (g.state !== "playing") return;
    }

    const pool = g.arsenal.shots;
    for (let i = pool.items.length - 1; i >= 0; i--) {
      const item = pool.items[i];
      if (!updateShot(g, item, dt)) pool.remove(item);
      if (g.state !== "playing") return;
    }
  }


  function disk(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
  }

  function polygon(ctx, x, y, r, sides, start) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const angle = start + i * TAU / sides;
      const pointX = x + Math.cos(angle) * r;
      const pointY = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(pointX, pointY);
      else ctx.lineTo(pointX, pointY);
    }
    ctx.closePath();
  }

  function halo(ctx, x, y, r, color, opacity, wide = 3) {
    ctx.globalAlpha = opacity * .34;
    ctx.strokeStyle = color;
    ctx.lineWidth = wide * 3;
    disk(ctx, x, y, r);
    ctx.stroke();
    ctx.globalAlpha = opacity;
    ctx.lineWidth = wide;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function trail(ctx, item, color, x, y, wide) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = .17;
    ctx.lineWidth = wide * 2.5;
    ctx.beginPath();
    ctx.moveTo(item.x, item.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = .68;
    ctx.lineWidth = wide;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawBolt(ctx, item) {
    const color = item.evolved ? GLOW : defs[item.id].color;
    const r = item.r;
    const trailLength = item.evolved ? .078 : .043;
    trail(ctx, item, color, item.x - item.vx * trailLength, item.y - item.vy * trailLength, r * .43);
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle);
    if (item.id === "drone") {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.78, r * .57, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#f4fff9";
      ctx.fillRect(-r, -r * .12, r * 2, r * .24);
    } else if (item.id === "keyboard") {
      ctx.fillStyle = color;
      ctx.strokeStyle = "#19283c";
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-r, -r, 2 * r, 2 * r, 2);
      else ctx.rect(-r, -r, 2 * r, 2 * r);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#1c4058";
      ctx.beginPath();
      ctx.moveTo(-r * .42, 0);
      ctx.lineTo(r * .42, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = item.evolved ? "#fff0a1" : "#defaff";
      ctx.strokeStyle = item.evolved ? "#694527" : "#154e77";
      ctx.lineWidth = Math.max(1.45, r * .16);
      polygon(ctx, 0, 0, r * 1.45, 6, 0);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = item.evolved ? "#a36a31" : "#27638e";
      const side = r * .58;
      ctx.beginPath();
      ctx.moveTo(-side * .4, -side);
      ctx.lineTo(-side, -side);
      ctx.lineTo(-side * 1.28, 0);
      ctx.lineTo(-side, side);
      ctx.lineTo(-side * .4, side);
      ctx.moveTo(side * .4, -side);
      ctx.lineTo(side, -side);
      ctx.lineTo(side * 1.28, 0);
      ctx.lineTo(side, side);
      ctx.lineTo(side * .4, side);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSticky(ctx, item) {
    const tailX = item.x + (item.prevX - item.x) * 5;
    const tailY = item.y + (item.prevY - item.y) * 5;
    trail(ctx, item, item.evolved ? "#ff7bb6" : "#ffd160", tailX, tailY, item.r * .5);
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle + item.age * 10);
    const r = item.r;
    ctx.fillStyle = item.evolved ? "#ffa8c8" : "#ffdb77";
    ctx.strokeStyle = "#6d4b35";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-r, -r);
    ctx.lineTo(r, -r);
    ctx.lineTo(r, r * .38);
    ctx.lineTo(r * .38, r);
    ctx.lineTo(-r, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = item.evolved ? "#ffe1ee" : "#fff1ae";
    ctx.beginPath();
    ctx.moveTo(r, r * .38);
    ctx.lineTo(r * .38, r);
    ctx.lineTo(r * .38, r * .38);
    ctx.fill();
    ctx.strokeStyle = "#9d6545";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-r * .53, -r * .25);
    ctx.lineTo(r * .52, -r * .25);
    ctx.moveTo(-r * .53, r * .24);
    ctx.lineTo(r * .1, r * .24);
    ctx.stroke();
    ctx.restore();
  }

  function drawPulse(ctx, item) {
    const progress = (item.age - item.timer) / (item.total - item.timer);
    if (progress <= 0 || progress > 1) return;
    const r = Math.max(1, progress * item.r);
    halo(ctx, item.x, item.y, r, item.evolved ? "#abffb5" : "#73f4dc", 1 - progress, item.evolved ? 5 : 3.5);
    if (!item.evolved) return;
    ctx.globalAlpha = (1 - progress) * .48;
    ctx.strokeStyle = "#78e4ff";
    ctx.lineWidth = 2;
    const step = Math.max(14, r * .075);
    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8 + item.age * .5;
      const x = item.x + Math.cos(angle) * r;
      const y = item.y + Math.sin(angle) * r;
      ctx.beginPath();
      ctx.moveTo(x, y - step);
      ctx.lineTo(x, y);
      ctx.lineTo(x + step, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawFire(ctx, item) {
    const age = item.age;
    const r = item.r;
    const opacity = item.evolved ? .63 : Math.min(1, item.life) * .66;
    ctx.globalAlpha = opacity * .2;
    ctx.fillStyle = "#ff825f";
    if (item.evolved) {
      disk(ctx, item.x, item.y, r);
    } else {
      polygon(ctx, item.x, item.y, r, 4, Math.PI / 4);
    }
    ctx.fill();
    if (item.evolved) {
      halo(ctx, item.x, item.y, r, "#ffbe78", .26 + Math.sin(age * 7) * .10, 3.5);
    }
    ctx.globalAlpha = opacity;
    const count = item.evolved ? 12 : 4;
    for (let i = 0; i < count; i++) {
      const angle = i * TAU / count + item.seed + (item.evolved ? age * .5 : 0);
      const offset = r * (item.evolved ? .94 : .41 + (i % 2) * .23);
      const x = item.x + Math.cos(angle) * offset;
      const y = item.y + Math.sin(angle) * offset;
      const h = 9 + 6 * (1 + Math.sin(age * 12 + i * 3));
      ctx.fillStyle = i % 3 === 0 ? "#ffe090" : "#ff8f69";
      ctx.beginPath();
      ctx.moveTo(x - h * .3, y + 5);
      ctx.quadraticCurveTo(x - h * .6, y - h * .2, x + h * .06, y - h);
      ctx.quadraticCurveTo(x + h * .08, y - h * .35, x + h * .29, y - h * .44);
      ctx.quadraticCurveTo(x + h * .56, y, x + h * .3, y + 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const laserColors = ["#9fffe3", "#8ad9ff", "#e4abff", "#ffcc98"];
  function drawBeam(ctx, item) {
    const progress = item.life / item.total;
    const color = item.evolved ? laserColors[item.count % laserColors.length] : defs.laser.color;
    const dx = item.x - item.ox;
    const dy = item.y - item.oy;
    const length = Math.hypot(dx, dy) || 1;
    const jitter = Math.sin(item.seed + item.age * 32) * (item.evolved ? 11 : 6);
    ctx.beginPath();
    ctx.moveTo(item.ox, item.oy);
    ctx.lineTo(item.ox + dx * .32 - dy / length * jitter, item.oy + dy * .32 + dx / length * jitter);
    ctx.lineTo(item.ox + dx * .68 + dy / length * jitter, item.oy + dy * .68 - dx / length * jitter);
    ctx.lineTo(item.x, item.y);
    ctx.globalAlpha = progress * .28;
    ctx.strokeStyle = color;
    ctx.lineWidth = item.evolved ? 15 : 10;
    ctx.stroke();
    ctx.globalAlpha = progress * .83;
    ctx.lineWidth = item.evolved ? 5 : 3;
    ctx.stroke();
    ctx.globalAlpha = progress;
    ctx.strokeStyle = "#fff2ff";
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function lightning(ctx, item, offset = 0) {
    const { x, y, seed } = item;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(seed) * 44 + offset, y - 190);
    ctx.lineTo(x - 26 + offset, y - 132);
    ctx.lineTo(x + Math.cos(seed) * 24, y - 78);
    ctx.lineTo(x - 15, y - 37);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function drawCloud(ctx, item) {
    const initial = item.count === (item.evolved ? 3 : 1);
    if (initial) {
      const brightness = Math.min(1, item.age / item.timer);
      halo(ctx, item.x, item.y, item.r, "#adadff", .35 + brightness * .45, 2);
      ctx.strokeStyle = "#dcddff";
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = .35 + brightness * .35;
      const distance = item.r * (.55 - .38 * brightness);
      ctx.beginPath();
      ctx.moveTo(item.x - distance, item.y);
      ctx.lineTo(item.x + distance, item.y);
      ctx.moveTo(item.x, item.y - distance);
      ctx.lineTo(item.x, item.y + distance);
      ctx.stroke();
    } else {
      const burst = Math.max(0, 1 - (item.age - (item.timer - .37)) / .23);
      ctx.globalAlpha = item.evolved ? .13 : burst * .24;
      ctx.fillStyle = "#a69dff";
      disk(ctx, item.x, item.y, item.r);
      ctx.fill();
      if (item.evolved && burst < .7) {
        halo(ctx, item.x, item.y, item.r * (.82 + Math.sin(item.age * 9) * .12), "#b791ff", .33, 2.2);
      }
      if (burst > 0) {
        ctx.globalAlpha = burst * .29;
        ctx.strokeStyle = "#b98dff";
        ctx.lineWidth = item.evolved ? 19 : 14;
        lightning(ctx, item);
        ctx.globalAlpha = burst;
        ctx.strokeStyle = item.evolved ? "#f3deff" : "#e5f1ff";
        ctx.lineWidth = 3.4;
        lightning(ctx, item);
        if (item.evolved) {
          ctx.globalAlpha *= .59;
          ctx.lineWidth = 2;
          lightning(ctx, item, 43);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMine(ctx, item) {
    const { x, y } = item;
    const armed = item.age >= item.timer;
    const brightness = armed ? .59 + Math.sin(item.age * (item.evolved ? 9 : 6)) * .2 : .23;
    halo(ctx, x, y, 22, item.evolved ? "#ffcc7b" : "#ff9d8d", brightness, 1.7);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#272137";
    ctx.strokeStyle = item.evolved ? "#ffd281" : "#ffab9f";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-9, -9, 18, 18, 3);
    else ctx.rect(-9, -9, 18, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = armed ? "#fff6bc" : "#7988ad";
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
  }

  function drawBlast(ctx, item) {
    const growth = Math.min(1, 1 - item.timer / .22);
    if (growth <= 0) return;
    const alpha = 1 - growth;
    const r = item.r * (.27 + growth * .73);
    ctx.fillStyle = item.evolved ? "#ffcb88" : "#ff9177";
    ctx.globalAlpha = alpha * .36;
    polygon(ctx, item.x, item.y, r, 8, item.seed);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#ffdcb0";
    ctx.lineWidth = item.evolved ? 4 : 2.7;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawVortex(ctx, item) {
    const r = item.r * Math.min(1, item.age * 4);
    if (r < 1) return;
    ctx.globalAlpha = .24;
    ctx.fillStyle = "#21113c";
    disk(ctx, item.x, item.y, r);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const start = item.age * (2 + .45 * i) + i * TAU / 3;
      ctx.globalAlpha = .37 + i * .1;
      ctx.strokeStyle = i === 0 ? "#8764d9" : i === 1 ? "#cbabff" : "#ff9bf2";
      ctx.lineWidth = item.evolved ? 3.7 : 2.3;
      ctx.beginPath();
      for (let j = 0; j < 18; j++) {
        const a = start + j * .18;
        const distance = r * (.23 + j / 18 * .77);
        const x = item.x + Math.cos(a) * distance;
        const y = item.y + Math.sin(a) * distance;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = .9;
    ctx.fillStyle = "#130d2a";
    disk(ctx, item.x, item.y, Math.max(1, r * .2));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawCollapse(ctx, item) {
    const progress = item.life / item.total;
    const radius = item.r * (1.23 - progress * .75);
    halo(ctx, item.x, item.y, radius, "#dcb7ff", progress, item.evolved ? 9 : 5);
    ctx.globalAlpha = progress * .65;
    ctx.fillStyle = "#fff0ff";
    disk(ctx, item.x, item.y, Math.max(1, item.r * .29 * progress));
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const renders = {
    bolt: drawBolt, sticky: drawSticky, pulse: drawPulse, fire: drawFire, beam: drawBeam,
    cloud: drawCloud, mine: drawMine, blast: drawBlast, vortex: drawVortex, collapse: drawCollapse
  };

  function drawCoffee(ctx, g, p, w) {
    const { level, evolved } = w;
    const count = coffeeCount(level, evolved);
    const orbit = coffeeRadius(p, level, evolved);
    const size = (evolved ? 46 : 32 + level * 1.1) * p.stats.area;
    halo(ctx, p.x, p.y, orbit, evolved ? "#a9f6d4" : "#9cdfe8", evolved ? .43 : .24, 1.5);
    for (let i = 0; i < count; i++) {
      const angle = w.angle + i * TAU / count;
      const x = p.x + Math.cos(angle) * orbit;
      const y = p.y + Math.sin(angle) * orbit;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(.28 * Math.sin(angle));
      if (evolved) {
        ctx.strokeStyle = "#ffd49a";
        ctx.lineWidth = 2;
        ctx.globalAlpha = .7;
        ctx.beginPath();
        ctx.moveTo(0, -size * .56);
        ctx.quadraticCurveTo(-size * .2, -size * .68, 0, -size * .88);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      AOS.Art.icon(ctx, "coffee", 0, 0, size);
      ctx.restore();
    }
  }

  function drawDrones(ctx, g, p, w) {
    const { level, evolved } = w;
    const count = droneCount(level, evolved);
    const orbit = droneRadius(p, level, evolved);
    if (evolved) halo(ctx, p.x, p.y, orbit, "#8df5c9", .34, 1.5);
    for (let i = 0; i < count; i++) {
      const angle = w.angle + i * TAU / count;
      const x = p.x + Math.cos(angle) * orbit;
      const y = p.y + Math.sin(angle) * orbit;
      if (evolved) {
        ctx.globalAlpha = .46;
        ctx.strokeStyle = "#77dfb9";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      AOS.Art.icon(ctx, "drone", x, y, evolved ? 33 : 23);
    }
  }

  function draw(ctx, g) {
    const p = g.player;
    const { x, y } = g.camera;
    const halfW = g.width / 2 / g.zoom;
    const halfH = g.height / 2 / g.zoom;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const item of g.arsenal.shots.items) {
      const padding = item.r + (item.type === "beam" ? Math.hypot(item.x - item.ox, item.y - item.oy) : 100);
      if (Math.abs(item.x - x) > halfW + padding || Math.abs(item.y - y) > halfH + padding) continue;
      renders[item.type](ctx, item);
    }
    if (p.weapons.coffee) drawCoffee(ctx, g, p, p.weapons.coffee);
    if (p.weapons.drone) drawDrones(ctx, g, p, p.weapons.drone);
    ctx.restore();
  }

  // Linear reach / AoE radius relative to each weapon at level 1.
  // stats.area is already a radius multiplier in combat, not square units.
  function rangeFactor(p) {
    let factor = 1;
    for (const [id, w] of Object.entries(p.weapons)) {
      const n = w.level, e = w.evolved;
      const reach = {
        code: (e ? 13 : n >= 7 ? 7.5 : 6) / 6,
        coffee: (e ? 100 : 77 + n * 1.95) / 78.95,
        sticky: (e ? 294 : 148 + n * 13) / 161,
        pulse: (e ? 380 : 89 + n * 12) / 101,
        firewall: (e ? 106 : 48 + n * 4) / 52,
        laser: Math.max((e ? 510 : 252 + n * 13) / 265, (e ? 270 : 95 + n * 8) / 103),
        cloud: Math.max((410 + n * 19) / 429, (e ? 106 : 54 + n * 5) / 59),
        merge: (e ? 121 : 62 + n * 4.8) / 66.8,
        keyboard: Math.max((480 + n * 17) * (.39 + n * .019) / (497 * .409), (e ? 8 : 5) / 5),
        drone: Math.max((e ? 77 : 47 + n * 2.9) / 49.9, (410 + n * 11) / 421),
        recycle: (e ? 168 : 72 + n * 7) / 79
      };
      factor = Math.max(factor, reach[id] ?? 1);
    }
    return factor;
  }

  AOS.WeaponDefs = defs;
  AOS.Weapons = { init, update, draw, rangeFactor };
})();

(function (AOS) {
  'use strict';

  const INK = '#152035';
  const PALE = '#eff8ff';
  const TAU = Math.PI * 2;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const BOT = [
    ['#86b2ff', '#4068c9', '#dcf3ff', '#4cddff'],
    ['#ffaccb', '#c35b90', '#fff2f8', '#ff87ba'],
    ['#ffd68b', '#bb763f', '#fff3cc', '#ffad65'],
    ['#a7edcc', '#579e90', '#e9fff6', '#7ffff0'],
    ['#c0aeff', '#7869c8', '#f3eaff', '#f4c5ff'],
  ];
  const ENEMY_COLOR = {
    bug: '#ff8499', ghost: '#82dbc4', syntax: '#ff765d', leak: '#b2e978',
    leakling: '#b2e978', loop: '#d4a4ff', popup: '#8babff', spam: '#f8bb72',
    crash: '#f281a8', mortar: '#ff9b53', scanner: '#70e3ff', blue: '#74a2ff', zombie: '#b4f6a1', prod: '#ff946f',
  };
  const ICON_COLOR = {
    code: '#8dbbff', coffee: '#ffc490', sticky: '#f9de83', pulse: '#94f4d0', firewall: '#ff977b',
    laser: '#fc92d0', cloud: '#b6bfff', merge: '#ffb183', keyboard: '#83edc5', drone: '#bba2ff',
    recycle: '#93dfc4', mech: '#8fb3ff', screen: '#9ed7ff', network: '#a1efc1',
    backup: '#b5a7ff', mouse: '#a4eedd', overtime: '#ff9d92', fan: '#a0dcff',
    cache: '#ffc281', focus: '#ffaed7', heal: '#ffb9c5', coins: '#ffe08b',
    chest: '#ffdb8c', magnet: '#c4affe', laptop: '#9ed7ff', badge: '#c4b6ff', mug: '#f5d8b4', headset: '#b6bfff', slippers: '#83edc5',
  };

  function finish(ctx, fill, line, width = 1.45) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function box(ctx, x, y, w, h, radius, fill, line, width) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    finish(ctx, fill, line, width);
  }

  function oval(ctx, x, y, rx, ry, fill, line, width) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    finish(ctx, fill, line, width);
  }

  function path(ctx, points, fill, line, width) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    if (fill) ctx.closePath();
    finish(ctx, fill, line, width);
  }

  function trace(ctx, points, line, width) {
    path(ctx, points, null, line, width);
  }

  function spark(ctx, x, y, r, color) {
    const inner = r * .23;
    path(ctx, [x, y-r, x+inner, y-inner, x+r, y, x+inner, y+inner,
      x, y+r, x-inner, y+inner, x-r, y, x-inner, y-inner], color);
  }

  function label(ctx, text, x, y, size, color) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `900 ${size}px ${AOS.I18n.font}`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function smile(ctx, x, y, width, color, sad = false) {
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.quadraticCurveTo(x, y + (sad ? -width : width) * 1.8, x + width, y);
    finish(ctx, null, color, 1.1);
  }

  function buildCache(draw, extent = 24, density = 3) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = extent * 2 * density;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(density, 0, 0, density, canvas.width / 2, canvas.height / 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    draw(ctx);
    return { canvas, extent };
  }

  function stamp(ctx, sprite, x = 0, y = 0) {
    const e = sprite.extent;
    ctx.drawImage(sprite.canvas, x - e, y - e, e * 2, e * 2);
  }

  function drawBot(ctx, index, blink) {
    const [light, dark, face, accent] = BOT[index] || BOT[0];
    box(ctx, -8, 8, 16, 6, 2.3, dark, INK);
    box(ctx, -9.5, 12, 7, 4.2, 1.5, light, INK);
    box(ctx, 2.5, 12, 7, 4.2, 1.5, light, INK);
    box(ctx, -15, 2, 6, 7, 2.5, dark, INK);
    box(ctx, 9, 2, 6, 7, 2.5, dark, INK);

    if (index === 0) {
      trace(ctx, [1,-10, 1,-15, 5,-18], INK, 2);
      oval(ctx, 5, -18, 2.3, 2.3, accent, INK);
      box(ctx, -13, -11.2, 26, 23.3, 5, dark, INK, 1.8);
      box(ctx, -12.4, -11.5, 24.8, 19.4, 5, light, INK, 1.55);
      box(ctx, -9.1, -8.4, 18.2, 12.9, 3.2, '#263f65', INK, 1.2);
      box(ctx, -7.6, -7.2, 15.2, 10.3, 2.4, face);
      oval(ctx, 7, 6.1, 1.2, .7, accent);
    } else if (index === 1) {
      oval(ctx, 0, -.8, 13, 13, dark, INK, 1.8);
      oval(ctx, 0, -2.3, 12.4, 11.1, light, INK, 1.5);
      oval(ctx, 0, -.6, 9.2, 6.1, face, INK, 1.2);
      ctx.beginPath();
      ctx.ellipse(0, -.7, 12.8, 12.7, 0, Math.PI, TAU);
      finish(ctx, null, INK, 2.5);
      box(ctx, -14.3, -1.5, 5, 8, 2, accent, INK);
      box(ctx, 9.3, -1.5, 5, 8, 2, accent, INK);
      trace(ctx, [12,5, 10,8.4, 5.8,8.4], INK, 1.3);
      oval(ctx, 5.5, 8.4, 1.65, 1.05, accent, INK, .9);
    } else if (index === 2) {
      box(ctx, -12.5, -8, 25, 20.8, 7, dark, INK, 1.8);
      box(ctx, -12, -8.5, 23.9, 17.2, 6.6, light, INK, 1.4);
      box(ctx, -9, -5.5, 18, 11.3, 4.7, face, INK, 1.15);
      ctx.save();
      ctx.rotate(-.19);
      oval(ctx, -.5, -9.7, 14, 4.7, '#8b6fd0', INK, 1.5);
      oval(ctx, -1.5, -12, 12.2, 5, '#bd9afa', INK, 1.55);
      trace(ctx, [-1,-15, -2,-18], INK, 1.35);
      oval(ctx, 6.6, -11.6, 2.1, 1.9, '#ffe88f', INK, .85);
      ctx.restore();
    } else if (index === 3) {
      box(ctx, -12, -10, 24, 22, 4, dark, INK, 1.65);
      path(ctx, [-12,-6,-12,-9,-8,-9,-8,-13,7,-13,7,-10,11,-10,11,-6,13,-6,13,6,9,6,9,9,-9,9,-9,6,-13,6,-13,-6], light, INK, 1.55);
      box(ctx, -9, -6.7, 18, 11.6, 2, face, INK, 1.1);
      box(ctx, -9, 6.5, 3.2, 2, .6, dark);
      box(ctx, 6, 6.5, 3.2, 2, .6, dark);
      spark(ctx, 8.3, -10.1, 4, '#fff188');
    } else {
      box(ctx, -12, -11, 24, 24, 5, dark, INK, 1.8);
      box(ctx, -12, -11.8, 24, 19.7, 5, light, INK, 1.6);
      box(ctx, -8.5, -8, 17, 12.2, 3.2, face, INK, 1.1);
      box(ctx, -5, -14.6, 10, 4.4, 2, '#e3cafc', INK);
      box(ctx, -3.6, 8.6, 7.2, 2.9, 1, accent, INK, .8);
      trace(ctx, [-6,-2,-2.6,-2,-.8,-.3,.8,-.3,2.6,-2,6,-2], dark, 1);
      box(ctx, -7, -3.5, 5.5, 3.7, 1.1, null, INK, 1.2);
      box(ctx, 1.5, -3.5, 5.5, 3.7, 1.1, null, INK, 1.2);
    }
    if (blink) {
      trace(ctx, [-5,-.8,-2.5,-.8], INK, 1);
      trace(ctx, [2.5,-.8,5,-.8], INK, 1);
    } else {
      oval(ctx, -3.9, -1.5, 1.1, 1.65, INK);
      oval(ctx, 3.9, -1.5, 1.1, 1.65, INK);
    }
    smile(ctx, 0, .9, 1.65, INK);
    oval(ctx, -6.7, 1.65, 1.2, .55, accent);
    oval(ctx, 6.7, 1.65, 1.2, .55, accent);
  }

  const botCache = new Map();
  const playerRims = new Map();

  function bot(ctx, index, x, y, size, t = 0, highlighted = false) {
    const tick = t * 1.2 + index * .61;
    const blink = tick % 4.3 > 4.16;
    const key = index * 2 + Number(blink);
    let sprite = botCache.get(key);
    if (!sprite) {
      sprite = buildCache(c => drawBot(c, index, blink), 23, 5);
      botCache.set(key, sprite);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 32, size / 32);
    oval(ctx, 0, 15.6, 12.8, 3.1, 'rgba(8,14,25,.52)');
    const bounce = t * 3.8 + index * 1.9;
    ctx.translate(0, Math.sin(bounce) * 1.5);
    if (t > 0) ctx.rotate(Math.cos(bounce) * .022);
    if (highlighted) {
      let rim = playerRims.get(index);
      if (!rim) {
        const mask = buildCache(c => {
          stamp(c, sprite);
          c.globalCompositeOperation = 'source-in';
          c.fillStyle = '#dbfaff';
          c.fillRect(-23, -23, 46, 46);
        }, 23, 4);
        rim = buildCache(c => {
          for (let i = 0; i < 8; i++) {
            const angle = i * TAU / 8;
            stamp(c, mask, Math.cos(angle) * 1.15, Math.sin(angle) * 1.15);
          }
        }, 25, 4);
        playerRims.set(index, rim);
      }
      stamp(ctx, rim);
    }
    stamp(ctx, sprite);
    ctx.restore();
  }

  function player(ctx, p, index, t) {
    const radius = p.r * 1.42;
    const feet = p.y + p.r * .53;
    const protectedNow = p.invuln > 0;
    ctx.save();
    ctx.lineJoin = 'round';
    oval(ctx, p.x, feet, radius, radius * .48, '#0a1626d4', '#0b1426', 4);
    oval(ctx, p.x, feet, radius, radius * .48, null, protectedNow ? '#ffe29c' : '#aaf5ff', 2);
    bot(ctx, index, p.x, p.y - 4, p.r * 2.56, t * (p.moving ? 1.55 : 1), true);
    if (protectedNow) {
      const pulse = reducedMotion?.matches ? .7 : .58 + Math.sin(t * 19) * .27;
      ctx.globalAlpha = pulse;
      oval(ctx, p.x, p.y - 2, radius * 1.05, radius * 1.05, null, '#fff0af', 1.8);
      ctx.globalAlpha = 1;
    }
    const marker = p.y - p.r * 1.89 - 4;
    path(ctx, [p.x - 6.5, marker - 4.8, p.x + 6.5, marker - 4.8, p.x, marker + 2.3],
      '#defeff', '#0b1426', 2.1);
    ctx.restore();
    const width = Math.max(24, p.r * 2.45);
    const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
    const left = p.x - width / 2;
    const y = p.y + p.r * 1.27;
    box(ctx, left - 1, y, width + 2, 5.2, 2.2, '#182236', '#070c16', 1.1);
    if (ratio > 0) box(ctx, left, y + 1, width * ratio, 3.1, 1.5, ratio < .32 ? '#ff8a9f' : '#94ebbd');
  }

  function angryEyes(ctx, color = INK, y = -2) {
    trace(ctx, [-7,y-1.7,-2.8,y], color, 1.5);
    trace(ctx, [7,y-1.7,2.8,y], color, 1.5);
    oval(ctx, -4.5, y+.9, 1.3, 1.55, color);
    oval(ctx, 4.5, y+.9, 1.3, 1.55, color);
  }

  function enemyBody(ctx, type) {
    if (AOS.ServerBossArt.drawBody(ctx, type)) return;
    // Integer-aligned pixel silhouettes also feed the shared white hit-flash cache.
    if (type === 'deadline') {
      ctx.fillStyle = '#322342'; ctx.fillRect(-13,-18,26,33); ctx.fillRect(-17,-12,34,23);
      ctx.fillStyle = '#d88755'; ctx.fillRect(-11,-16,22,29); ctx.fillRect(-15,-10,30,19);
      ctx.fillStyle = '#ffe4a1'; ctx.fillRect(-10,-11,20,20);
      ctx.fillStyle = '#44334b';
      for (const [x,y] of [[-1,-10],[7,-2],[-1,6],[-9,-2]]) ctx.fillRect(x,y,3,3);
      ctx.fillRect(-1,-8,2,9); ctx.fillRect(0,-1,7,2);
      ctx.fillStyle = '#ff647c'; ctx.fillRect(-3,-21,6,4); ctx.fillRect(-8,11,5,6); ctx.fillRect(4,11,5,6);
      ctx.fillStyle = '#fff6d9'; ctx.fillRect(-12,-14,5,3);
      return;
    }
    if (type === 'overtime') {
      ctx.fillStyle = '#34223c'; ctx.fillRect(-12,-18,24,35); ctx.fillRect(-20,-3,8,13); ctx.fillRect(12,-3,8,13);
      ctx.fillStyle = '#bc639c'; ctx.fillRect(-10,-16,20,31);
      ctx.fillStyle = '#fff0d9';
      for (let i=0;i<4;i++) ctx.fillRect(-9+i%2*2,-15+i*7,17,6);
      ctx.fillRect(-20,-6,7,13); ctx.fillRect(14,-6,7,13);
      ctx.fillStyle = '#a6528c'; for (let i=0;i<4;i++) ctx.fillRect(-6,-13+i*7,10,1);
      ctx.fillStyle = '#301f42'; ctx.fillRect(-7,-4,5,5); ctx.fillRect(3,-4,5,5);
      ctx.fillStyle = '#ff637e'; ctx.fillRect(-6,-3,3,2); ctx.fillRect(4,-3,3,2);
      ctx.fillStyle = '#663c70'; ctx.fillRect(-9,16,6,4); ctx.fillRect(4,16,6,4);
      return;
    }
    if (type === 'burnout') {
      ctx.fillStyle = '#302345'; ctx.fillRect(-8,-20,16,5); ctx.fillRect(-13,-15,26,20); ctx.fillRect(-17,5,34,10);
      ctx.fillStyle = '#70609f'; ctx.fillRect(-10,-14,20,21); ctx.fillRect(-14,7,28,6);
      ctx.fillStyle = '#ad9aff'; ctx.fillRect(-17,12,7,7); ctx.fillRect(-6,12,7,5); ctx.fillRect(7,12,10,8);
      ctx.fillStyle = '#171c38'; ctx.fillRect(-8,-11,16,12);
      ctx.fillStyle = '#a8f5ed'; ctx.fillRect(-6,-7,4,2); ctx.fillRect(3,-7,4,2);
      ctx.fillStyle = '#f0d5ff'; ctx.fillRect(-3,-1,6,2); ctx.fillRect(-21,0,5,8); ctx.fillRect(17,-3,5,8);
      ctx.fillStyle = '#dfb4ff'; ctx.fillRect(-6,-17,12,2);
      return;
    }
    const c = ENEMY_COLOR[type] || ENEMY_COLOR.bug;
    switch (type) {
      case 'bug':
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.scale(side, 1);
          const legs = [7,-6,13,-9,15,-13, 10,0,15,0,18,3, 9,5,14,8,15,12];
          for (let i = 0; i < legs.length; i += 6) {
            const leg = legs.slice(i, i + 6);
            trace(ctx, leg, INK, 4);
            trace(ctx, leg, '#ed9aaa', 1.9);
          }
          ctx.restore();
        }
        oval(ctx, 0, 2.8, 11.2, 10.2, '#a84768', INK, 2);
        oval(ctx, 0, 1.2, 10.5, 9.4, c, INK, 1.55);
        trace(ctx, [0,0,0,9], '#b95773', 1.4);
        oval(ctx, -5.2, 3.5, 2.1, 1.9, '#ffced9');
        oval(ctx, 5.2, 5.1, 1.55, 1.25, '#ffced9');
        oval(ctx, 0, -5.9, 8.4, 6.1, '#ffb1ae', INK, 1.55);
        angryEyes(ctx, INK, -5.1);
        break;
      case 'ghost':
        ctx.beginPath();
        ctx.moveTo(-13, 10);
        ctx.bezierCurveTo(-13,1,-13,-14,-1,-15);
        ctx.bezierCurveTo(10,-16,15,-7,14,2);
        ctx.quadraticCurveTo(14,8,19,8);
        ctx.quadraticCurveTo(15,14,9,10);
        ctx.quadraticCurveTo(5,17,0,12);
        ctx.quadraticCurveTo(-4,8,-7,13);
        ctx.quadraticCurveTo(-11,15,-13,10);
        ctx.closePath();
        finish(ctx, c, INK, 1.7);
        oval(ctx, -4.2, -4.7, 2, 3, INK);
        oval(ctx, 4.2, -4.7, 2, 3, INK);
        label(ctx, '404', 0, 4.5, 6.6, '#27475a');
        trace(ctx, [-8,-7,-5,-10,-2,-10], '#d9fff0', 1.25);
        break;
      case 'syntax':
        box(ctx, -8, -9, 16, 18, 4, '#562a4a', INK);
        for (const f of [-1, 1]) {
          ctx.save();
          ctx.scale(f, 1);
          ctx.beginPath();
          ctx.moveTo(-4,-12);
          ctx.lineTo(-7,-12);
          ctx.quadraticCurveTo(-11,-12,-11,-7);
          ctx.lineTo(-11,-4);
          ctx.quadraticCurveTo(-11,-1,-15,0);
          ctx.quadraticCurveTo(-11,1,-11,4);
          ctx.lineTo(-11,7);
          ctx.quadraticCurveTo(-11,12,-7,12);
          ctx.lineTo(-4,12);
          finish(ctx, null, INK, 7);
          finish(ctx, null, c, 4.7);
          ctx.restore();
        }
        angryEyes(ctx, '#fff1e6');
        trace(ctx, [-3,4,3,4], '#fff1e6', 1.1);
        break;
      case 'leak':
      case 'leakling':
        ctx.beginPath();
        ctx.moveTo(-15,7);
        ctx.bezierCurveTo(-15,-.4,-2,-4,0,-15);
        ctx.bezierCurveTo(9,-11,6,-4,12,1);
        ctx.quadraticCurveTo(19,9,13,12);
        ctx.quadraticCurveTo(8,16,1,13);
        ctx.quadraticCurveTo(-12,17,-15,7);
        ctx.closePath();
        finish(ctx, c, INK, 1.8);
        oval(ctx, -5.7, -5.5, 2.7, 1.4, '#efffd7');
        oval(ctx, 7.8, 6.7, 3, 1.6, '#77ab64');
        oval(ctx, -5, 2.6, 1.65, 2.2, INK);
        oval(ctx, 4, 2.6, 1.65, 2.2, INK);
        smile(ctx, -.5, 6, 1.5, INK);
        if (type === 'leak') oval(ctx, 12.3, -7.6, 2.6, 3.2, '#e4f8a0', INK, 1.1);
        break;
      case 'loop':
        ctx.beginPath();
        ctx.arc(0, 0, 11.2, .86, TAU + .20);
        finish(ctx, null, INK, 8);
        finish(ctx, null, c, 5);
        path(ctx, [16.2, 4, 6.6, 8.3, 7.6, .2], '#efd5ff', INK, 1.5);
        ctx.beginPath();
        ctx.arc(-.5, 0, 5.2, .1, TAU - .5, true);
        finish(ctx, null, '#efcbff', 1.8);
        spark(ctx, -5.2, -7.5, 2.5, PALE);
        break;
      case 'popup':
        box(ctx, -12.5, -13.7, 23.5, 19, 3.1, '#6985bd', INK, 1.7);
        box(ctx, -14.5, -10, 29, 22, 3.5, '#819df0', INK, 1.7);
        box(ctx, -12.7, -7.9, 25.4, 17.5, 2.1, '#d8e2fa');
        box(ctx, -12.7, -7.9, 25.4, 5.2, 1.5, '#4c61a2');
        trace(ctx, [9.8,-7, 11.8,-4.8], '#ffe4ec', 1);
        trace(ctx, [11.8,-7, 9.8,-4.8], '#ffe4ec', 1);
        path(ctx, [-.5,-1.9, .8,-1.9, .5,3.2,-.2,3.2], '#b24c68');
        oval(ctx, .15, 5.2, 1, 1, '#b24c68');
        trace(ctx, [-17,1,-20,1], '#e6b1f7', 1.3);
        trace(ctx, [17,1,20,1], '#e6b1f7', 1.3);
        break;
      case 'spam':
        path(ctx, [-17,-5,-9,-5,-10,-1,-17,0,-13,4,-8,4,-7,9,-16,9,-12,5,-18,3], '#f1a476', INK, 1.5);
        box(ctx, -11.5, -8.5, 26, 19, 3.1, c, INK, 1.65);
        path(ctx, [-10,-7.1,1.5,2.8,13,-7.1], '#fff1c5');
        trace(ctx, [-9.5,-6,1.5,3,12,-6], '#ad614e', 1.5);
        oval(ctx, 8.4, -5.8, 4.7, 4.7, '#ff8ca3', INK, 1.3);
        trace(ctx, [8.4,-8.2,8.4,-5.9], INK, 1.2);
        oval(ctx, 8.4, -4.2, .58, .58, INK);
        break;
      case 'crash':
        path(ctx, [0,-15,16,8,12,12,-12,12,-16,8], '#865180', INK, 2.1);
        path(ctx, [0,-12,13,7,10,9,-10,9,-13,7], c, INK, 1.5);
        path(ctx, [1,-8,-5,1,-.5,1,-3,7,5,-2,.5,-2], '#fff1ed', '#633753', .8);
        break;
      case 'mortar':
        box(ctx, -17, 4, 10, 10, 3, '#3c3850', INK, 1.6);
        box(ctx, 7, 4, 10, 10, 3, '#3c3850', INK, 1.6);
        box(ctx, -14, -4, 28, 16, 4, c, INK, 1.8);
        box(ctx, -9, 2, 18, 6.5, 2, '#694356', INK, 1.3);
        trace(ctx, [-6, 5.2, -.8, 5.2], '#ffe5b2', 1.3);
        oval(ctx, 4.5, 5.2, 1.4, 1.4, '#fff4ca');
        path(ctx, [-7, -5, -1, -15, 9, -10, 5, -1], '#e7784c', INK, 1.7);
        oval(ctx, 4, -13.4, 6.2, 3.6, '#ffd198', INK, 1.7);
        oval(ctx, 4, -13.4, 3.4, 1.7, '#552e43');
        trace(ctx, [-14, 7.3, -14, 11.4], '#b68488', 1.2);
        trace(ctx, [14, 7.3, 14, 11.4], '#b68488', 1.2);
        break;
      case 'scanner':
        path(ctx, [-15, -6, -9, -13, 9, -13, 15, -6, 10, 9, -10, 9], '#37799b', INK, 1.7);
        path(ctx, [-11, 3, -16, 12, -9, 12, -4, 5], c, INK, 1.6);
        path(ctx, [11, 3, 16, 12, 9, 12, 4, 5], c, INK, 1.6);
        box(ctx, -12, -7.7, 24, 11, 3, '#202941', INK, 1.8);
        trace(ctx, [-8, -2, 8, -2], c, 2.5);
        oval(ctx, 0, -2, 3.8, 3.8, '#ddfaff', '#29708f', 1.2);
        break;
      case 'blue':
        box(ctx, -8.5, 9, 17, 6, 2.5, '#4162b3', INK);
        box(ctx, -13, 12, 26, 4, 1.8, c, INK);
        box(ctx, -16, -12, 32, 24, 4, '#4e70c3', INK, 2.1);
        box(ctx, -15.5, -13, 31, 22, 4, c, INK, 1.7);
        box(ctx, -12.8, -10.4, 25.6, 15.6, 2.1, '#234fab', INK, 1.25);
        for (let i = -8; i < 4; i += 3) trace(ctx, [-11.7,i,11.7,i], '#3a67b8', .55);
        oval(ctx, -3.7,-4.9,1.35,1.65,PALE);
        oval(ctx, 3.7,-4.9,1.35,1.65,PALE);
        smile(ctx, 0, .2, 3.1, PALE, true);
        trace(ctx, [-10.9,2.7,-7.8,2.7], '#9ce2ff', .95);
        trace(ctx, [-5.9,2.7,-2.9,2.7], '#9ce2ff', .95);
        oval(ctx, 10.8, 7.4, 1.35, .8, '#ff9cb4');
        break;
      case 'zombie':
        for (let i = -10; i <= 10; i += 5) {
          trace(ctx, [i,-12,i,-16], '#bce3a5', 2.3);
          trace(ctx, [i,12,i,16], '#bce3a5', 2.3);
          trace(ctx, [-12,i,-16,i], '#bce3a5', 2.3);
          trace(ctx, [12,i,16,i], '#bce3a5', 2.3);
        }
        box(ctx, -14, -13, 28, 27, 4, '#689c76', INK, 2);
        box(ctx, -12, -11, 24, 22, 3, '#355f57', INK, 1.5);
        box(ctx, -9, -9, 18, 16, 5, c, INK, 1.3);
        box(ctx, -5, 4, 10, 5, 1, c, INK, 1.1);
        oval(ctx, -4.3, -2.1, 2.7, 2.8, '#365355');
        oval(ctx, 4.3, -2.1, 2.7, 2.8, '#365355');
        path(ctx, [0,.6,-1.6,3.2,1.6,3.2], '#365355');
        trace(ctx, [-2.3,5.8,-2.3,8.9], '#365355', 1);
        trace(ctx, [2.3,5.8,2.3,8.9], '#365355', 1);
        path(ctx, [-8,-10,-9,-16,-4,-13,0,-19,4,-13,9,-16,8,-10], '#ffe398', INK, 1.45);
        break;
      case 'prod':
        box(ctx, -13.3, -7.8, 26.6, 21.5, 3, '#75506c', INK, 1.85);
        box(ctx, -10.8, -.5, 21.6, 9.6, 1.9, '#3c394f', INK, 1.25);
        oval(ctx, -7.1, 5.9, 1.1, 1.1, c);
        trace(ctx, [-4,5.9,7,5.9], '#886c8b', 1);
        ctx.beginPath();
        ctx.moveTo(-13, 0);
        ctx.bezierCurveTo(-12,-8,-13,-13,-6,-16);
        ctx.quadraticCurveTo(-8,-11,-3,-11);
        ctx.quadraticCurveTo(3,-15,1,-20);
        ctx.quadraticCurveTo(10,-16,10,-7);
        ctx.quadraticCurveTo(13,-9,12,-12);
        ctx.bezierCurveTo(19,-2,10,5,0,5);
        ctx.quadraticCurveTo(-10,5,-13,0);
        ctx.closePath();
        finish(ctx, c, INK, 1.85);
        ctx.beginPath();
        ctx.moveTo(-6,2);
        ctx.quadraticCurveTo(-8,-2,-2,-7);
        ctx.quadraticCurveTo(-2,-3,1,-2);
        ctx.quadraticCurveTo(5,-4,5,-8);
        ctx.quadraticCurveTo(12,1,5,3);
        ctx.closePath();
        finish(ctx, '#ffe7a0');
        angryEyes(ctx, '#593848', -.9);
        break;
    }
  }

  const enemyCache = new Map();
  const variantCache = new Map();

  function variantSprite(id) {
    let sprite = variantCache.get(id);
    if (sprite) return sprite;
    sprite = buildCache(ctx => {
      switch (id) {
        case 'armor':
          path(ctx, [-11,-16,11,-16,16,-8,14,-3,9,-8,-9,-8,-14,-3,-16,-8], '#bceaff', INK, 1.65);
          path(ctx, [-16,-6,-10,-4,-9,8,-12,13,-17,8], '#7aaed5', '#dff7ff', 1.6);
          path(ctx, [16,-6,10,-4,9,8,12,13,17,8], '#7aaed5', '#dff7ff', 1.6);
          trace(ctx, [-8,-12,8,-12], '#f4fdff', 2);
          break;
        case 'armor-broken':
          path(ctx, [-16,2,-12,4,-10,11,-14,11,-17,7], '#7aaed5', INK, 1.4);
          path(ctx, [16,2,12,4,10,11,14,11,17,7], '#7aaed5', INK, 1.4);
          break;
        case 'dash':
          path(ctx, [-22,-10,-8,-16,8,-14,2,-9,-8,-9,-22,-6], '#ff805a', INK, 1.3);
          path(ctx, [-23,8,-9,3,-5,5,-10,10,-23,12], '#ff8155', INK, 1.3);
          trace(ctx, [-16,-8,-7,-12,3,-12], '#ffe298', 1.9);
          trace(ctx, [-17,8,-10,6], '#ffe298', 1.65);
          break;
        case 'split':
          path(ctx, [-16,-12,-10,-14,-12,-7,-16,-4,-20,-6], '#f3a7ff', INK, 1.4);
          path(ctx, [14,3,20,5,17,11,10,14,11,8], '#ed8ae9', INK, 1.4);
          trace(ctx, [2,-15,-5,-5,4,-2,-4,6,0,14], '#351a4b', 5.2);
          trace(ctx, [2,-15,-5,-5,4,-2,-4,6,0,14], '#fac1ff', 2.5);
          break;
        case 'fragment':
          path(ctx, [-9,-7,-2,-11,9,-6,11,2,3,11,-8,7,-12,0], '#b95be2', '#ffe0ff', 1.8);
          path(ctx, [-5,-4,3,-7,1,-1,-3,3], '#ffe3ff');
          trace(ctx, [4,3,6,1], '#351a4b', 2.2);
          break;
        case 'burst':
          trace(ctx, [-9,-6,-12,-14,0,-19,12,-14,9,-6], '#342550', 4.5);
          trace(ctx, [-9,-6,-12,-14,0,-19,12,-14,9,-6], '#f9e677', 2.3);
          oval(ctx, -12,-14,3.4,3.4,'#fff0a0',INK,1.35);
          oval(ctx, 12,-14,3.4,3.4,'#fff0a0',INK,1.35);
          oval(ctx, 0,-19,2.8,2.8,'#fff6c9',INK,1.2);
          break;
      }
    }, 25, 3);
    variantCache.set(id, sprite);
    return sprite;
  }

  function enemy(ctx, e, t, shadow = true) {
    let sprites = enemyCache.get(e.type);
    if (!sprites) {
      const density = e.boss ? 6 : 3;
      const original = buildCache(c => enemyBody(c, e.type), 23, density);
      const flash = buildCache(c => {
        stamp(c, original);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = '#fff8ee';
        c.fillRect(-23,-23,46,46);
      }, 23, density);
      const elite = e.boss ? null : buildCache(c => {
        stamp(c, flash);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = '#ffe090';
        c.fillRect(-23,-23,46,46);
      }, 23, density);
      const rim = elite ? buildCache(c => {
        for (let i = 0; i < 8; i++) {
          const angle = i * TAU / 8;
          stamp(c, elite, Math.cos(angle) * 1.25, Math.sin(angle) * 1.25);
        }
      }, 24, density) : null;
      sprites = { original, flash, rim };
      enemyCache.set(e.type, sprites);
    }
    const scale = e.r / (e.boss ? 15 : 12);
    const swing = Math.sin(t * (e.boss ? 3.3 : 6.4) + (Number(e.id) || 0) * .83);
    const hit = e.hit > 0 ? (e.hitStrong ? 1 : .90) : 0;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (shadow || e.boss || e.elite) oval(ctx, 0, e.r * .73, e.r, e.r * .34, 'rgba(4,9,18,.5)');
    if (e.elite && !e.boss) {
      const barWidth = Math.max(26, e.r * 1.8);
      const barX = -barWidth / 2;
      const barY = -e.r * 1.47 - 7;
      oval(ctx, 0, e.r * .59, e.r * 1.32, e.r * .56, '#76551975', '#ffd77d', 2.5);
      oval(ctx, 0, e.r * .59, e.r * 1.48, e.r * .7, null, '#ffd77d66', 1.8);
      ctx.fillStyle = '#1b1525';
      ctx.fillRect(barX - 1, barY - 1, barWidth + 2, 5);
      ctx.fillStyle = '#ffe08a';
      ctx.fillRect(barX, barY, barWidth * Math.max(0, e.hp / e.maxHp), 3);
    } else if (e.boss) {
      const ring = ENEMY_COLOR[e.type] || AOS.EnemyDefs[e.type].color;
      ctx.globalAlpha = .45 + swing * .1;
      oval(ctx, 0, e.r * .58, e.r * 1.16, e.r * .55, null, ring, 1.5);
      ctx.globalAlpha = .13;
      oval(ctx, 0, e.r * .58, e.r * 1.29, e.r * .65, null, ring, 3);
      ctx.globalAlpha = 1;
    }
    const squash = swing * .04 - hit * .13;
    ctx.translate(0, swing * (e.type === 'ghost' ? 3.8 : e.r * .075));
    ctx.scale(scale * (1 - squash), scale * (1 + squash));
    if (e.variant) ctx.save();
    if (e.type === 'loop') ctx.rotate(t * 3.3 + Number(e.id || 0));
    else if (e.type === 'bug' || e.type === 'spam') ctx.rotate(swing * .11);
    if (e.elite && sprites.rim) {
      ctx.globalAlpha = .65 + swing * .14;
      stamp(ctx, sprites.rim);
      ctx.globalAlpha = 1;
    }
    if (e.fragment) stamp(ctx, variantSprite('fragment'));
    else stamp(ctx, sprites.original);
    if (hit > 0) {
      ctx.globalAlpha = hit;
      stamp(ctx, sprites.flash);
      ctx.globalAlpha = 1;
    }
    if (e.variant) {
      ctx.restore();
      const id = e.variant.id;
      if (id === 'dash' && (e.rush > 0 || e.windup > 0)) ctx.rotate(e.aim);
      stamp(ctx, variantSprite(id === 'armor' && !e.armorHits ? 'armor-broken' : id));
    }
    if (e.elite && !e.boss) spark(ctx, 11.5, -11.5, 3 + swing * .55, '#ffe38f');
    ctx.restore();
  }

  function cup(ctx, color) {
    box(ctx, 2.5,-2.5,5.7,6.7,2.2,null,INK,2.6);
    box(ctx, 2.5,-2.5,5.7,6.7,2.2,null,color,1.1);
    box(ctx, -7,-3.5,11.5,9.8,2.3,color,INK,1.2);
    oval(ctx, -1.25,-3.2,5.55,1.85,'#ffead5',INK,1);
    oval(ctx, -1.1,-3.2,3.6,.8,'#99566a');
    trace(ctx, [-3.6,-5.8,-4.1,-7.6,-3.1,-9], '#f4e9ee', 1);
    trace(ctx, [.2,-6.1,-.15,-7.6,.65,-8.5], '#f4e9ee', 1);
  }

  function drawIcon(ctx, id) {
    const color = ICON_COLOR[id] || ENEMY_COLOR[id] || '#cddcff';
    if (AOS.EnemyVariantDefs?.[id]) {
      ctx.scale(.61, .61);
      enemyBody(ctx, 'bug');
      stamp(ctx, variantSprite(id));
      return;
    }
    if (AOS.EnemyDefs?.[id]) {
      ctx.scale(.63, .63);
      enemyBody(ctx, id);
      return;
    }
    switch (id) {
      case 'code':
        box(ctx,-10,-7.5,20,15,4,color,INK,1.35);
        label(ctx,'{ }',0,-.4,13,INK);
        break;
      case 'coffee':
        cup(ctx,color);
        break;
      case 'headset':
        ctx.beginPath(); ctx.arc(0,-1,7.5,Math.PI,0); finish(ctx,null,color,3);
        box(ctx,-9,-2,5,9,2,color,INK,1.2);
        box(ctx,4,-2,5,9,2,color,INK,1.2);
        trace(ctx,[7,6,5,9,1,9],PALE,1.3);
        oval(ctx,0,9,1.5,1,PALE,INK,.7);
        break;
      case 'slippers':
        for (const x of [-8,1]) {
          box(ctx,x,-8,7,17,3,color,INK,1.2);
          box(ctx,x+.6,-4,5.8,6,2,'#456884',INK,.8);
          trace(ctx,[x+1,5,x+6,5],PALE,1);
        }
        break;
      case 'laptop':
        box(ctx,-8.5,-8,17,12,1.8,color,INK,1.3);
        box(ctx,-6.6,-6,13.2,8,1,'#456884');
        trace(ctx,[-4.5,-4,1,-4],PALE,.9);
        path(ctx,[-8.5,4,8.5,4,11,8,-11,8],color,INK,1.3);
        trace(ctx,[-3,6,3,6],INK,.9);
        break;
      case 'badge':
        trace(ctx,[-5,-10,0,-3,5,-10],color,2);
        box(ctx,-7,-3,14,13,1.8,color,INK,1.3);
        box(ctx,-2,-4,4,2,1,PALE,INK,.8);
        oval(ctx,-2,1,1.8,1.8,PALE,INK,.8);
        trace(ctx,[-4.5,5,0,5],INK,1.2);
        trace(ctx,[2,1,4.5,1],INK,.9);
        trace(ctx,[2,4,4.5,4],INK,.9);
        break;
      case 'mug':
        oval(ctx,6,0,4,4.5,color,INK,1.3);
        oval(ctx,6,0,2,2.5,'#152438',INK,.8);
        box(ctx,-8,-6,13,14,2.5,color,INK,1.3);
        oval(ctx,-1.5,-6,6.5,2.2,PALE,INK,1.1);
        oval(ctx,-1.5,-6,4.7,1.1,'#775440');
        trace(ctx,[-5,-2,-5,4],PALE,1.4);
        break;
      case 'sticky':
        path(ctx,[-7,-8,7,-8,7,3,2.4,8,-7,8],color,INK,1.15);
        path(ctx,[2.4,8,2.4,3,7,3],'#db9c57',INK,.75);
        trace(ctx,[-4,-3,4,-3],INK,1.2);
        trace(ctx,[-4,.4,2,.4],INK,1.2);
        break;
      case 'pulse':
        oval(ctx,0,0,8.3,8.3,null,color,1.55);
        oval(ctx,0,0,5.7,5.7,null,color,.85);
        trace(ctx,[-8,1,-4,1,-1,-3,1.9,3.8,4.8,.1,8,.1],PALE,1.35);
        break;
      case 'firewall':
        box(ctx,-8.7,-5.8,17.4,12.5,2.7,color,INK,1.35);
        trace(ctx,[-7.7,-1.4,7.7,-1.4],INK,1);
        trace(ctx,[-7.7,2.5,7.7,2.5],INK,1);
        trace(ctx,[-1.8,-5.8,-1.8,-1.4],INK,1);
        trace(ctx,[3,-1.4,3,2.5],INK,1);
        trace(ctx,[-3,2.5,-3,6.7],INK,1);
        spark(ctx,5.8,-6,4,'#ffecac');
        break;
      case 'laser':
        ctx.rotate(-.63);
        box(ctx,-9,-2.8,10.8,5.6,1.9,color,INK,1.2);
        trace(ctx,[2.5,0,10,0],'#fff2ff',1.5);
        trace(ctx,[5.2,-3.7,9.7,-3.7],color,.85);
        trace(ctx,[5.2,3.7,9.7,3.7],color,.85);
        break;
      case 'cloud':
      case 'backup':
        ctx.beginPath();
        ctx.moveTo(-5,5.4);
        ctx.bezierCurveTo(-12,5.4,-12,-3.5,-5.9,-3.9);
        ctx.bezierCurveTo(-5.1,-10.7,5,-10.7,5.8,-3.9);
        ctx.bezierCurveTo(12,-4,12,5.4,6,5.4);
        ctx.closePath();
        finish(ctx,color,INK,1.2);
        if (id === 'cloud') path(ctx,[0,-1.2,3,-1.2,1.5,3.2,4.7,3.2,-1.7,10,-.4,5.6,-3.2,5.6], '#fff0a9', INK, .8);
        else trace(ctx,[-3,1,0,-2.6,3,1,0,-2.6,0,5.4],INK,1.35);
        break;
      case 'merge':
        box(ctx,-8.6,-8.6,17.2,17.2,4.1,color,INK,1.35);
        trace(ctx,[-3.5,4.5,-3.5,-4.9,-3.5,-.9,3.5,-.9,3.5,-4.4],INK,1.4);
        oval(ctx,-3.5,4.5,1.4,1.4,PALE,INK,.75);
        oval(ctx,-3.5,-4.9,1.4,1.4,PALE,INK,.75);
        oval(ctx,3.5,-4.4,1.4,1.4,PALE,INK,.75);
        break;
      case 'keyboard':
      case 'mech':
        box(ctx,-10,-5.5,20,11,3,color,INK,1.2);
        for (let j = -2.4; j <= 1.1; j += 3.5) {
          for (let i = -7.5; i < 7; i += 3.2) box(ctx,i,j,2.2,1.45,.4,INK);
        }
        box(ctx,-4.8,3.8,9.6,1.15,.4,INK);
        break;
      case 'drone':
        trace(ctx,[-8.5,-6,-7,1,7,1,8.5,-6],color,2);
        oval(ctx,-7.5,-6,4.1,1.35,PALE,INK,.75);
        oval(ctx,7.5,-6,4.1,1.35,PALE,INK,.75);
        box(ctx,-7,-3.4,14,9.2,3,color,INK,1.25);
        oval(ctx,0,1.7,3.25,2,INK);
        oval(ctx,0,1.7,1.45,.87,PALE);
        break;
      case 'recycle':
        path(ctx,[-7,-4,7,-4,5.6,8,-5.6,8],color,INK,1.3);
        box(ctx,-8.1,-6.5,16.2,3,1.2,'#ccfff0',INK,1.15);
        box(ctx,-3.1,-8.7,6.2,2.9,1,color,INK,1.08);
        trace(ctx,[-2.2,-.8,-1.8,5],INK,1.15);
        trace(ctx,[2.2,-.8,1.8,5],INK,1.15);
        break;
      case 'screen':
        box(ctx,-9,-7,18,12,2,color,INK,1.15);
        box(ctx,-7.2,-5.3,14.4,8,1.1,'#456884');
        trace(ctx,[0,5,0,8,-4,8,4,8],color,1.4);
        break;
      case 'network':
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0,6.2,4 + i*3.2, -2.35, -.79);
          finish(ctx,null,color,1.6);
        }
        oval(ctx,0,6.2,1.65,1.65,PALE);
        break;
      case 'mouse':
        box(ctx,-5.7,-9,11.4,17.7,5.5,color,INK,1.25);
        trace(ctx,[-5,-2.8,5,-2.8,0,-2.8,0,-8.1],INK,.85);
        box(ctx,-.85,-6.4,1.7,3.3,.8,'#476d85');
        break;
      case 'overtime':
        path(ctx,[-1.4,-9.1,5,-9.1,1.7,-2,7.1,-2,-3.6,9.2,-1.7,2.2,-6.7,2.2],color,INK,1.2);
        break;
      case 'fan':
        box(ctx,-9,-9,18,18,4,color,INK,1.2);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          oval(ctx,1.7,-3.3,3.2,1.7,'#547396');
        }
        oval(ctx,0,0,1.8,1.8,PALE,INK,.75);
        break;
      case 'cache':
        box(ctx,-7.8,-6.6,15.6,12.9,2.3,color,INK,1.25);
        for (let i = -5; i <= 5; i += 3.3) {
          trace(ctx,[i,-9,i,-6.6],color,1);
          trace(ctx,[i,6.7,i,9],color,1);
        }
        box(ctx,-4.8,-3.9,9.6,7.7,1.3,'#805b72');
        spark(ctx,0,0,3.7,PALE);
        break;
      case 'focus':
        oval(ctx,0,0,8.7,8.7,null,color,1.8);
        oval(ctx,0,0,5.1,5.1,null,color,.7);
        trace(ctx,[-10,0,-6.5,0],PALE,1.25);
        trace(ctx,[10,0,6.5,0],PALE,1.25);
        trace(ctx,[0,10,0,6.5],PALE,1.25);
        trace(ctx,[0,-10,0,-6.5],PALE,1.25);
        oval(ctx,0,0,1.8,1.8,PALE);
        break;
      case 'heal':
        box(ctx,-7.5,-7.5,15,15,4,color,INK,1.2);
        trace(ctx,[-4.4,0,4.4,0],INK,2.9);
        trace(ctx,[0,-4.4,0,4.4],INK,2.9);
        break;
      case 'coins':
        oval(ctx,0,0,8.3,8.3,color,INK,1.4);
        oval(ctx,0,0,5.9,5.9,null,'#bb8851',1.1);
        spark(ctx,0,0,4.4,'#fff3c9');
        break;
      case 'chest':
        box(ctx,-10,-6,20,14,3.2,'#ba7f66',INK,1.15);
        box(ctx,-10,-7,20,7.8,3.3,color,INK,1.15);
        box(ctx,-2.4,-1,4.8,5.2,1.4,'#fff3c6',INK,1.05);
        trace(ctx,[0,.6,0,2],INK,1);
        break;
      case 'magnet':
        ctx.beginPath();
        ctx.moveTo(-6,-6.8);
        ctx.lineTo(-6,1);
        ctx.quadraticCurveTo(-6,7.3,0,7.3);
        ctx.quadraticCurveTo(6,7.3,6,1);
        ctx.lineTo(6,-6.8);
        finish(ctx,null,color,4);
        trace(ctx,[-6,-6.8,-6,-3.7],PALE,3.2);
        trace(ctx,[6,-6.8,6,-3.7],PALE,3.2);
        break;
      default:
        spark(ctx,0,0,9,color);
    }
  }

  const iconCache = new Map();

  function icon(ctx, id, x, y, size) {
    let sprite = iconCache.get(id);
    if (!sprite) {
      sprite = buildCache(c => drawIcon(c, id), 16, 4);
      iconCache.set(id, sprite);
    }
    const extent = sprite.extent * size / 24;
    ctx.drawImage(sprite.canvas, x - extent, y - extent, extent * 2, extent * 2);
  }

  const gemCache = new Map();
  const GEM_COLORS = ['#7cccf6','#a5f4c7','#e4b0ff'];

  function loot(ctx, item, t) {
    const phase = t * 4 + (item.x + item.y) * .08;
    if (item.type === 'gem') {
      const rank = item.value >= 8 ? 2 : item.value >= 3 ? 1 : 0;
      let image = gemCache.get(rank);
      if (!image) {
        image = buildCache(c => {
          const r = 5 + rank * 1.15;
          path(c, [0,-r,r*.83,-r*.43,r*.64,r*.58,0,r,-r*.64,r*.58,-r*.83,-r*.43], GEM_COLORS[rank], '#172b43',1.2);
          path(c, [0,-r,r*.83,-r*.43,0,.3,-r*.83,-r*.43], PALE);
          trace(c, [0,.3,0,r-1], '#e5fbff',.55);
        }, 12, 3);
        gemCache.set(rank,image);
      }
      const y = item.y + Math.sin(phase) * 1.2;
      if (item.pulled || item.pull) {
        ctx.save();
        ctx.globalAlpha = .5 + Math.sin(phase) * .3;
        spark(ctx, item.x - 4, y + 3, 3 + rank, GEM_COLORS[rank]);
        ctx.restore();
      }
      const glint = Math.cos(phase * .7);
      if (glint > .93) spark(ctx, item.x + 4, y - 4, 3 * (glint - .93) / .07, PALE);
      stamp(ctx, image, item.x, y);
      return;
    }
    const y = item.y + Math.sin(phase) * 2.5;
    const chest = item.type === 'chest';
    const supply = item.type === 'supply';
    const radius = chest || supply ? 14 : 11;
    oval(ctx,item.x,y,radius+4,radius+4,chest ? 'rgba(255,195,107,.14)' : supply ? 'rgba(123,244,208,.2)' : 'rgba(180,183,255,.16)');
    oval(ctx,item.x,y,radius,radius,'#29364e',chest ? '#f6cc8f' : supply ? '#85f0c7' : '#b8c8f9',1.2);
    icon(ctx,supply ? 'coffee' : item.type,item.x,y,chest || supply ? 24 : 20);
    spark(ctx,item.x + radius*.8,y - radius*.8,Math.max(.2,Math.sin(phase)) * 4,'#ffeccc');
  }

  let carpet;
  let props;

  function tilePattern(ctx) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 144;
    const c = tile.getContext('2d');
    c.fillStyle = '#172233';
    c.fillRect(0,0,144,144);
    c.fillStyle = '#1a2638';
    c.fillRect(0,0,72,72);
    c.fillRect(72,72,72,72);
    c.strokeStyle = '#223149';
    c.strokeRect(.5,.5,71,71);
    c.strokeRect(72.5,72.5,71,71);
    c.fillStyle = '#243246';
    for (let y = 5; y < 144; y += 14) {
      for (let x = 6; x < 144; x += 14) {
        if ((x * 11 + y * 7) % 23 < 8) c.fillRect(x,y,1,1);
      }
    }
    return ctx.createPattern(tile,'repeat');
  }

  function desk(ctx) {
    box(ctx,-36,-18,77,41,6,'rgba(3,8,17,.39)');
    box(ctx,-39,-20,78,37,5,'#252e45','#101b2d',1.9);
    box(ctx,-38,-20,76,32,4,'#36445b','#212c42',1.3);
    trace(ctx,[-34,-16,-24,-16], '#43536a', 1.15);
    box(ctx,-19,-15,29,17,2.4,'#203042','#172538',1);
    box(ctx,-17,-13,25,12,1.5,'#3b5970');
    trace(ctx,[-14,-9,-5,-9,-2,-10,4,-10],'#688a9c',.75);
    trace(ctx,[-14,-6,-8,-6],'#719bae',.75);
    box(ctx,-6,2,4,4,1,'#27374c');
    box(ctx,-13,5,18,2.7,1,'#27374c');
    box(ctx,15,-11,16,9,1.5,'#576476','#2a3649',1);
    trace(ctx,[18,-8,28,-8], '#798492',1);
    trace(ctx,[18,-5,25,-5], '#798492',1);
    oval(ctx,25,5,3.3,2.3,'#64778a','#26334a',1);
    box(ctx,-16,19,28,18,6,'#2d3e54','#142033',1.4);
    box(ctx,-17,29,30,8,4,'#3a5064','#142033',1.2);
  }

  function plant(ctx) {
    oval(ctx,3,8,16,8,'rgba(4,10,19,.38)');
    oval(ctx,0,5,11.5,10,'#4a4555','#172536',1.55);
    oval(ctx,0,1.4,11.5,7.5,'#5b5262','#223047',1.55);
    oval(ctx,0,1.4,8.5,4.9,'#30394b','#253142',.9);
    trace(ctx,[0,2,2,-9,0,-19],'#529782',1.5);
    path(ctx,[1,-5,-10,-5,-15,-13,-6,-12], '#3e7e76','#213e49',1);
    path(ctx,[1,-8,6,-13,16,-15,12,-7], '#4f8e7d','#213e49',1);
    path(ctx,[1,-13,-6,-19,-5,-25,2,-23,6,-18], '#529a84','#213e49',1);
    path(ctx,[0,1,-8,-1,-10,-6,-4,-5], '#5a9b90','#253e4a',1);
  }

  function spill(ctx) {
    box(ctx,-15,-10,26,18,2.5,'#3d5061','#27354a',1.1);
    box(ctx,-9,-14,25,18,2.5,'#4d6172','#2b3b4d',1.05);
    for (let y = -10; y < 3; y += 3) trace(ctx,[-5,y,9,y], '#6e8497', .7);
    oval(ctx,-17,10,7,4,'#28394b');
    oval(ctx,-21,10,2.7,2.1,'#303e4f');
  }

  function officeFloor(ctx, g) {
    const hw = g.width / g.zoom / 2 + 40;
    const hh = g.height / g.zoom / 2 + 40;
    const left = g.camera.x - hw;
    const top = g.camera.y - hh;
    carpet ||= tilePattern(ctx);
    ctx.fillStyle = carpet || '#172233';
    ctx.fillRect(left,top,hw*2,hh*2);
    props ||= [buildCache(desk,44,2), buildCache(plant,29,2), buildCache(spill,28,2)];
    const tile = 238;
    const x0 = Math.floor((left-46)/tile);
    const y0 = Math.floor((top-46)/tile);
    for (let y = y0; y * tile < top + hh*2 + 60; y++) {
      for (let x = x0; x * tile < left + hw*2 + 60; x++) {
        const seed = ((Math.imul(x,374761393) ^ Math.imul(y,668265263)) * 7) >>> 0;
        const kind = seed % 7;
        if (kind > 3 || (x === 0 && y === 0)) continue;
        const prop = props[kind >= 2 ? kind - 1 : 0];
        const px = x*tile + 64 + (seed >>> 7)%112;
        const py = y*tile + 50 + (seed >>> 14)%100;
        stamp(ctx,prop,px,py);
      }
    }
  }

  const floors = { office: officeFloor, midnight: AOS.MidnightFloor.draw, server: AOS.ServerFloor.draw };

  function floor(ctx, g) {
    floors[g.map.id](ctx, g);
  }

  function mapPreview(ctx, id, width, height) {
    if (width < 1 || height < 1) return;
    if (id === 'midnight') { AOS.MidnightFloor.preview(ctx, width, height); return; }
    if (id === 'server') {
      AOS.ServerFloor.preview(ctx, width, height);
      return;
    }
    ctx.save();
    ctx.translate(width / 2, height / 2);
    const scale = Math.max(width / 230, height / 110);
    ctx.scale(scale, scale);
    ctx.fillStyle = tilePattern(ctx) || '#172233';
    ctx.fillRect(-width / scale / 2, -height / scale / 2, width / scale, height / scale);
    ctx.translate(-53, -21);
    desk(ctx);
    ctx.translate(114, 32);
    desk(ctx);
    ctx.translate(-49, -22);
    plant(ctx);
    ctx.restore();
  }

  function effects(ctx, g, halfW, halfH) {
    const { x, y } = g.camera;
    ctx.save();
    ctx.lineCap = 'round';
    let add = false;
    for (const p of g.effects.items) {
      if (Math.abs(p.x - x) > halfW || Math.abs(p.y - y) > halfH) continue;
      const fraction = Math.max(0,p.life/p.maxLife);
      const alpha = Math.min(1, fraction*1.8);
      const size = p.size * (.4 + fraction*.6);
      if (size <= 0 || alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      const glow = p.kind === 'gem' || p.kind === 'level' || p.kind === 'revive';
      const useAdd = glow && g.qualityScale > .55;
      if (useAdd !== add) {
        add = useAdd;
        ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';
      }
      if (glow) {
        spark(ctx,p.x,p.y,size*1.15,p.color);
      } else if (p.kind === 'death' || p.kind === 'boss') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x-size*.5,p.y-size*.5,size,size*.85);
      } else {
        trace(ctx,[p.x-p.vx*.022,p.y-p.vy*.022,p.x,p.y],p.color,size*.78);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (g.settings.numbers) for (const n of g.numbers.items) {
      if (Math.abs(n.x - x) > halfW || Math.abs(n.y - y) > halfH) continue;
      const fraction = Math.max(0,n.life/n.maxLife);
      ctx.globalAlpha = Math.min(1, fraction * 2.4);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${n.crit ? 19 : 12}px ${AOS.I18n.font}`;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#162236';
      ctx.lineWidth = n.crit ? 3.1 : 2.5;
      ctx.strokeText(n.text,n.x,n.y);
      ctx.fillStyle = n.color || PALE;
      ctx.fillText(n.text,n.x,n.y);
    }
    ctx.restore();
  }

  let vignette;
  let vignetteKey;

  function overlay(ctx, g) {
    const p = g.player;
    if (!p) return;
    const danger = p.hp / p.maxHp <= .32;
    const flash = g.hitFlash || 0;
    if (!danger && flash <= 0) return;
    const w = g.width;
    const h = g.height;
    const key = `${w},${h}`;
    if (key !== vignetteKey) {
      vignetteKey = key;
      const radius = Math.hypot(w,h)/2;
      vignette = ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.22,w/2,h/2,radius);
      vignette.addColorStop(0,'rgba(134,30,70,0)');
      vignette.addColorStop(.62,'rgba(190,47,74,.15)');
      vignette.addColorStop(1,'rgba(221,45,74,.66)');
    }
    ctx.save();
    const throb = danger ? .52 + Math.sin((g.visualTime ?? g.time)*5.8)*.23 : 0;
    ctx.globalAlpha = Math.min(1, throb + flash*.58);
    ctx.fillStyle = vignette;
    ctx.fillRect(0,0,w,h);
    ctx.restore();
  }

  let titleBackdrop;
  let titleOffice;
  let titleDesks;
  let titleKey;

  function titleLayer(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width + 48);
    canvas.height = Math.ceil(height + 48);
    const ctx = canvas.getContext('2d');
    ctx.translate(24, 24);
    draw(ctx);
    return canvas;
  }

  function officeWall(ctx, width, height) {
    const sill = height * .68;
    const top = height * .17;
    const windowWidth = Math.max(98, width / 6.6);
    ctx.fillStyle = '#213956';
    ctx.fillRect(-24, top, width + 48, sill - top);
    for (let i = -2; i < Math.ceil(width / 32) + 2; i++) {
      const tower = 22 + ((i + 9) * 133 % 121);
      const x = i * 32;
      ctx.fillStyle = i % 3 === 0 ? '#263f61' : '#172a46';
      ctx.fillRect(x, sill - tower, 25, tower);
      ctx.fillStyle = '#456380';
      for (let y = sill - tower + 9; y < sill - 7; y += 11) {
        if ((i + Math.round(y)) % 4 !== 0) ctx.fillRect(x + 5, y, 3, 2);
        if ((i * 3 + Math.round(y)) % 5 === 0) ctx.fillRect(x + 13, y, 5, 2);
      }
    }
    for (let x = -25; x < width + 25; x += windowWidth) {
      ctx.fillStyle = '#0f192b';
      ctx.fillRect(x, top, 7, sill - top);
      ctx.fillStyle = '#5c7e9e';
      ctx.fillRect(x + 7, top, 1, sill - top);
      trace(ctx, [x + 12, top + 6, x + windowWidth * .62, sill - 7], '#3a5374', 1.1);
    }
    ctx.fillStyle = '#101b2b';
    ctx.fillRect(-24, sill - 1, width + 48, 8);
    ctx.fillStyle = '#5b7594';
    ctx.fillRect(-24, sill - 2, width + 48, 1);
  }

  function officeDesks(ctx, width, height) {
    const floor = height * .77;
    const scale = Math.max(.63, Math.min(1.45, height / 650));
    const step = Math.max(138, width / 5);
    const chair = '#172641';
    trace(ctx, [-24, floor + 42 * scale, width + 24, floor + 42 * scale], '#314765', 1);
    for (let i = -1; i <= Math.ceil(width / step); i++) {
      const x = (i + .58) * step;
      ctx.save();
      ctx.translate(x, floor + Math.sin(i * 2.6) * 13);
      ctx.scale(scale, scale);
      box(ctx, -57, -1, 114, 12, 3, '#30435e', '#0d182b', 2);
      box(ctx, -51, 11, 7, 48, 2, chair);
      box(ctx, 44, 11, 7, 48, 2, chair);
      box(ctx, -18, -37, 38, 26, 3, '#141e32', '#344a6c', 2);
      box(ctx, -14, -33, 30, 18, 2, i % 2 ? '#2b4d62' : '#364866');
      trace(ctx, [-9,-27,3,-27, 7,-24, 11,-24], '#7194a8', 1.25);
      box(ctx, -3, -11, 8, 8, 1, '#263750');
      trace(ctx, [-9,-2,11,-2], '#47607d', 2.5);
      if (i % 2 === 0) {
        ctx.translate(41, -13);
        ctx.scale(.68, .68);
        plant(ctx);
      }
      ctx.restore();
    }
  }

  function title(ctx, g) {
    const { width, height } = g;
    const now = reducedMotion?.matches ? 0 : performance.now() * .001;
    const key = `${width},${height}`;
    if (key !== titleKey) {
      titleKey = key;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.ceil(width));
      canvas.height = Math.max(1,Math.ceil(height));
      const c = canvas.getContext('2d');
      const panel = c.createLinearGradient(0,0,width,height);
      panel.addColorStop(0,'#111b2a');
      panel.addColorStop(.55,'#16243b');
      panel.addColorStop(1,'#171c32');
      c.fillStyle = panel;
      c.fillRect(0,0,width,height);
      const light = c.createRadialGradient(width*.74,height*.28,0,width*.74,height*.28,width*.73 + height*.14);
      light.addColorStop(0,'rgba(98,100,172,.22)');
      light.addColorStop(.59,'rgba(67,118,159,.08)');
      light.addColorStop(1,'rgba(43,79,116,0)');
      c.fillStyle = light;
      c.fillRect(0,0,width,height);
      c.strokeStyle = 'rgba(133,165,219,.077)';
      c.lineWidth = 1;
      c.beginPath();
      const cell = Math.max(25,Math.min(52, Math.floor(Math.min(width,height)/14)));
      for (let x = .5; x < width; x+=cell) {
        c.moveTo(x,0);
        c.lineTo(x,height);
      }
      for (let y = .5; y < height; y+=cell) {
        c.moveTo(0,y);
        c.lineTo(width,y);
      }
      c.stroke();
      c.beginPath();
      c.strokeStyle = 'rgba(154,185,244,.15)';
      for (let x = .5; x < width; x+=cell) {
        for (let y = .5; y < height; y+=cell) {
          if (Math.round((x+y)/cell) % 4 === 0) {
            c.moveTo(x-2.5,y);
            c.lineTo(x+2.5,y);
            c.moveTo(x,y-2.5);
            c.lineTo(x,y+2.5);
          }
        }
      }
      c.stroke();
      titleBackdrop = canvas;
      titleOffice = titleLayer(width, height, c => officeWall(c, width, height));
      titleDesks = titleLayer(width, height, c => officeDesks(c, width, height));
    }
    ctx.drawImage(titleBackdrop,0,0);
    ctx.save();
    const drift = Math.sin(now * .22);
    ctx.globalAlpha = .35;
    ctx.drawImage(titleOffice, -24 + drift * 6, -24);
    ctx.globalAlpha = .62;
    ctx.drawImage(titleDesks, -24 + drift * 18, -24 + Math.cos(now * .27) * 3);
    for (let i = 0; i < 15; i++) {
      const x = ((i * 197.63 + 71) % 997)/997 * width;
      const y = ((i * 127.22 + 53) % 577)/577 * height;
      ctx.globalAlpha = .19 + Math.sin(now * 1.45 + i * 1.6)*.13;
      spark(ctx,x,y + Math.sin(now*.44 + i)*9,i%4===0 ? 5 : 2.6,i%3===0 ? '#e8adff' : '#93d4fc');
    }
    ctx.restore();
  }

  function logo(ctx, width, height) {
    if (width <= 2 || height < 1) return;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const { t, font } = AOS.I18n;
    const first = t('canvas.titleLine1');
    const second = t('canvas.titleLine2');
    let size = Math.min(width / 4.9, height * .50);
    ctx.font = `900 ${size}px ${font}`;
    const longest = Math.max(ctx.measureText(first).width, ctx.measureText(second).width);
    if (longest > width - 2) {
      size *= (width - 2) / longest;
      ctx.font = `900 ${size}px ${font}`;
    }
    const top = Math.max(1, (height - size * 1.85) / 2);
    let y = top + size * .84;
    ctx.fillStyle = '#f1f7ff';
    ctx.fillText(first, 1, y);
    y += size * .97;
    const gradient = ctx.createLinearGradient(0,0,size*3.1,0);
    gradient.addColorStop(0,'#99f2ce');
    gradient.addColorStop(.49,'#a5e6ff');
    gradient.addColorStop(1,'#b9a8ff');
    ctx.fillStyle = gradient;
    ctx.fillText(second, 1, y);
    ctx.restore();
  }

  AOS.Art = { floor, player, enemy, loot, effects, overlay, title, bot, icon, logo, mapPreview };
})(window.AOS);

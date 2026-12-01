(() => {
  "use strict";
  const A = window.AOS;
  const width = 640;
  const height = 480;
  const columns = [92, 190, 450, 548];
  const rows = [116, 364];
  const contexts = new WeakMap();
  let tiles;

  function tile(density, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width * density;
    canvas.height = height * density;
    const ctx = canvas.getContext("2d");
    ctx.scale(density, density);
    draw(ctx);
    return canvas;
  }

  function vent(ctx, x, y) {
    ctx.fillStyle = "#0a171f";
    ctx.fillRect(x - 23, y - 20, 46, 40);
    ctx.strokeStyle = "#2b4651";
    ctx.strokeRect(x - 22.5, y - 19.5, 45, 39);
    ctx.fillStyle = "#243944";
    for (let slot = -14; slot <= 14; slot += 4) ctx.fillRect(x - 18, y + slot, 36, 1.5);
  }

  function rack(ctx, x, y, reverse) {
    ctx.save();
    ctx.translate(x, y);
    if (reverse) ctx.scale(-1, 1);
    ctx.fillStyle = "#081016";
    ctx.fillRect(-29, -54, 69, 120);
    ctx.fillStyle = "#1b303a";
    ctx.fillRect(-33, -61, 63, 116);
    ctx.strokeStyle = "#09151d";
    ctx.lineWidth = 3;
    ctx.strokeRect(-32, -60, 62, 115);
    ctx.fillStyle = "#38505a";
    ctx.fillRect(-30, -58, 57, 3);
    ctx.fillRect(-30, -55, 3, 101);
    ctx.fillStyle = "#102029";
    ctx.fillRect(22, -55, 6, 107);
    ctx.fillRect(-26, -50, 45, 96);
    for (let unit = -45; unit <= 32; unit += 15) {
      ctx.fillStyle = "#293e47";
      ctx.fillRect(-23, unit, 40, 11);
      ctx.fillStyle = "#14242d";
      ctx.fillRect(-20, unit + 3, 19, 4);
      ctx.fillRect(1, unit + 3, 4, 4);
      ctx.fillStyle = "#376775";
      ctx.fillRect(-20, unit + 1, 18, 1);
      ctx.fillStyle = "#256453";
      ctx.fillRect(9, unit + 4, 2, 3);
      ctx.fillStyle = "#286477";
      ctx.fillRect(13, unit + 4, 2, 3);
    }
    ctx.fillStyle = "#47616b";
    ctx.fillRect(-22, 48, 12, 2);
    ctx.fillRect(-6, 48, 4, 2);
    ctx.restore();
  }

  function floorTile(ctx) {
    ctx.fillStyle = "#102029";
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 60) {
      for (let x = 0; x < width; x += 64) {
        ctx.fillStyle = (x / 64 + y / 60) % 2 ? "#12242e" : "#132630";
        ctx.fillRect(x + 1, y + 1, 63, 59);
        ctx.fillStyle = "#1a313b";
        ctx.fillRect(x + 2, y + 2, 59, 1);
        ctx.fillRect(x + 3, y + 4, 1, 1);
      }
    }
    ctx.fillStyle = "#10222b";
    ctx.fillRect(282, 0, 76, height);
    for (const x of [278, 361]) {
      ctx.fillStyle = "#2c474e";
      ctx.fillRect(x, 0, 2, height);
      ctx.fillStyle = "#365759";
      for (let y = 11; y < height; y += 40) ctx.fillRect(x, y, 2, 11);
    }
    for (const y of [3, 236]) {
      ctx.fillStyle = "#0b1922";
      ctx.fillRect(0, y, width, 10);
      ctx.fillStyle = "#263941";
      ctx.fillRect(0, y + 1, width, 1);
      ctx.fillStyle = "#2c4545";
      ctx.fillRect(0, y + 4, width, 2);
      ctx.fillStyle = "#26384c";
      ctx.fillRect(0, y + 7, width, 1);
      ctx.fillStyle = "#304650";
      for (let x = 0; x < width; x += 32) ctx.fillRect(x, y, 3, 10);
    }
    for (const y of rows) {
      for (const [i, x] of columns.entries()) rack(ctx, x, y, i >= 2);
      for (const x of [38, 320, 602]) vent(ctx, x, y);
    }
    ctx.fillStyle = "#38504d";
    for (const x of [247, 390]) {
      for (const y of [57, 177, 305, 425]) {
        ctx.fillRect(x, y, 2, 13);
        ctx.fillRect(x - 3, y + 5, 8, 2);
      }
    }
  }

  function leds(ctx, phase) {
    for (const [row, y] of rows.entries()) {
      for (const [column, x] of columns.entries()) {
        const side = column < 2 ? 1 : -1;
        for (let unit = 0; unit < 6; unit++) {
          const bank = (row + column * 2 + unit) % 4;
          const top = y - 41 + unit * 15;
          const green = x + side * 10 - 1;
          const cyan = x + side * 14 - 1;
          ctx.fillStyle = "#6ac8a5";
          ctx.fillRect(green, top, 2, 3);
          ctx.fillStyle = bank === phase ? "#81d7e7" : "#3e8394";
          ctx.fillRect(cyan, top, 2, 3);
        }
      }
    }
  }

  function getTiles() {
    tiles ??= { floor: tile(2, floorTile), leds: Array.from({ length: 4 }, (_, phase) => tile(1, ctx => leds(ctx, phase))) };
    return tiles;
  }

  function patterns(ctx) {
    let cached = contexts.get(ctx);
    if (!cached) {
      const { floor, leds: signals } = getTiles();
      const floorPattern = ctx.createPattern(floor, "repeat");
      floorPattern.setTransform(new DOMMatrix().scaleSelf(0.5));
      cached = { floor: floorPattern, leds: signals.map(canvas => ctx.createPattern(canvas, "repeat")) };
      contexts.set(ctx, cached);
    }
    return cached;
  }

  function draw(ctx, g) {
    const halfW = g.width / (2 * g.zoom) + 40;
    const halfH = g.height / (2 * g.zoom) + 40;
    const left = g.camera.x - halfW + width / 2;
    const top = g.camera.y - halfH + height / 2;
    const art = patterns(ctx);
    const phase = g.reduceMotion.matches ? 0 : Math.floor(g.time * 2) % art.leds.length;
    ctx.save();
    ctx.translate(-width / 2, -height / 2);
    ctx.fillStyle = art.floor;
    ctx.fillRect(left, top, halfW * 2, halfH * 2);
    ctx.fillStyle = art.leds[phase];
    ctx.fillRect(left, top, halfW * 2, halfH * 2);
    ctx.restore();
  }

  function preview(ctx, w, h) {
    const art = getTiles();
    const scale = Math.max(w / 540, h / 290);
    const sourceWidth = w / scale;
    const sourceHeight = h / scale;
    const x = (width - sourceWidth) / 2;
    const y = 116 - sourceHeight / 2;
    const top = Math.max(0, y);
    ctx.drawImage(art.floor, x * 2, top * 2, sourceWidth * 2, sourceHeight * 2, 0, 0, w, h);
    ctx.drawImage(art.leds[0], x, top, sourceWidth, sourceHeight, 0, 0, w, h);
  }

  A.ServerFloor = { draw, preview };
})();

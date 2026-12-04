(() => {
  "use strict";
  const A = window.AOS;
  function draw(ctx, g) {
    const w = g.width / g.zoom + 160, h = g.height / g.zoom + 160;
    const left = g.camera.x - w / 2, top = g.camera.y - h / 2;
    ctx.fillStyle = "#090e22";
    ctx.fillRect(left, top, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#1a2642";
    for (let x = Math.floor(left / 80) * 80; x < left + w; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + h); ctx.stroke();
    }
    for (let y = Math.floor(top / 80) * 80; y < top + h; y += 80) {
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + w, y); ctx.stroke();
    }
    for (let y = Math.floor(top / 270) * 270; y < top + h + 90; y += 270) {
      for (let x = Math.floor(left / 300) * 300; x < left + w + 90; x += 300) {
        const color = (Math.floor(x / 300) + Math.floor(y / 270)) % 2 ? "#9465f3" : "#36d9de";
        const glow = ctx.createRadialGradient(x + 45, y + 20, 2, x + 45, y + 20, 105);
        glow.addColorStop(0, color + "36"); glow.addColorStop(1, color + "00");
        ctx.fillStyle = glow; ctx.fillRect(x - 60, y - 85, 210, 210);
        ctx.fillStyle = "#162039"; ctx.fillRect(x, y, 94, 42);
        ctx.strokeStyle = color + "80"; ctx.strokeRect(x, y, 94, 42);
        ctx.fillStyle = "#080e1c"; ctx.fillRect(x + 28, y + 6, 32, 20);
        ctx.fillStyle = color + "9a"; ctx.fillRect(x + 31, y + 9, 26, 13);
        ctx.fillStyle = "#8c91ab"; ctx.fillRect(x + 9, y + 18, 3, 16);
        ctx.fillStyle = "#ffe6a3"; ctx.fillRect(x + 3, y + 14, 16, 5);
        ctx.fillStyle = "#27314b"; ctx.fillRect(x + 33, y + 48, 30, 17);
      }
    }
  }
  A.MidnightFloor = { draw, preview(ctx, width, height) {
    ctx.save(); ctx.translate(width / 2, height / 2); ctx.scale(.55, .55);
    draw(ctx, { width: width / .55, height: height / .55, zoom: 1, camera: { x: 0, y: 0 } }); ctx.restore();
  } };
})();

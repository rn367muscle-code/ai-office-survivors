(() => {
  "use strict";
  const A = window.AOS;
  const ink = "#101024";

  function shape(ctx, points, fill, edge, width = 1.35) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.lineWidth = width;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  }

  function disc(ctx, x, y, r, fill, edge, width = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, A.TAU);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.lineWidth = width;
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
  }

  function rect(ctx, x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  }

  function cabinet(ctx) {
    shape(ctx, [-12, -17, 11, -17, 17, -12, 17, 13, 12, 18, -13, 18, -18, 12, -18, -12], "#49203c", ink, 1.8);
    shape(ctx, [-12, -17, 11, -17, 16, -12, 9, -10, -16, -11], "#893d46", "#f5a26f");
    shape(ctx, [-13, -10, 10, -10, 13, -7, 13, 12, 9, 15, -11, 15, -14, 11], "#2f2031", "#ffb478", 1.1);
    rect(ctx, -10, -14, 15, 2, "#ef885c");
    rect(ctx, 6, -14, 4, 2, "#fff2a4");
    for (const x of [-14, 10]) {
      for (let i = 0; i < 4; i++) rect(ctx, x, -5 + i * 4, 4, 1.25, i < 2 ? "#ff9059" : "#9f4855");
    }
    disc(ctx, -1, 1.5, 9.5, "#6c304b", "#130f22", 1.5);
    disc(ctx, -1, 1.5, 6.5, "#f16a43", "#ffac65", 1.5);
    shape(ctx, [-1, -3.5, 1, 0.3, 4.2, 1.5, 1, 3, -1, 6.4, -2.6, 3, -5.8, 1.5, -2.6, 0.1], "#fff1b7");
    rect(ctx, -10, 13, 18, 0.9, "#f7a774");
  }

  function router(ctx) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      shape(ctx, [6, -4, 12, -12, 12, -16, 15, -16, 15, -10, 13, -4, 17, -1, 19, 6, 16, 11, 11, 8, 9, 3], "#40366e", "#a996f3");
      shape(ctx, [12, -16, 13.5, -19, 15, -16, 13.5, -13.5], "#f7e7ff", "#d1a5ff", 1.05);
      rect(ctx, 14, 2, 2.4, 2.6, "#e4ccff");
      rect(ctx, 15.3, 5.4, 1.8, 1.2, "#8e85ff");
      ctx.restore();
    }
    shape(ctx, [-13, -2, -8, -9, 8, -9, 13, -2, 11, 9, 5, 13, -5, 13, -11, 9], "#252a61", ink, 1.8);
    shape(ctx, [-12, 0, -6, -8, 5, -8, 12, 0, 8, 7, -7, 7], "#6350aa", "#bda6ff");
    shape(ctx, [-7, -1, 0, -6, 7, -1, 4, 4.7, -4, 4.7], "#181838", "#e5cfff");
    shape(ctx, [-3.1, 1, 0, -2.5, 3.1, 1, 0, 2.8], "#ffeaff");
    for (let x = -4; x <= 4; x += 4) rect(ctx, x - 1, 8.5, 2, 1.7, "#b9fffa");
  }

  function breaker(ctx) {
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(i * A.TAU / 3);
      shape(ctx, [-5, -11, -6, -16, -3, -19, 3, -19, 6, -16, 5, -11], "#534461", ink, 1.55);
      rect(ctx, -3, -17, 6, 2, i === 0 ? "#ff7c71" : "#ffca7e");
      ctx.restore();
    }
    shape(ctx, [-13, -11, -8, -15, 8, -15, 13, -11, 17, -4, 15, 9, 9, 15, -9, 15, -15, 9, -17, -4], "#302a48", ink, 1.9);
    disc(ctx, 0, 0, 12.8, "#4b2d4c", "#f58c89", 1.55);
    disc(ctx, 0, 0, 9.9, "#251d3b", "#a65780", 1.25);
    shape(ctx, [1.5, -8, -5.8, 1.4, -0.8, 1.4, -2, 8.8, 6.2, -1.6, 1.4, -1.6], "#fff0c4", "#ff947c", 1.3);
    rect(ctx, -14, -1.3, 3.1, 2.6, "#ff948c");
    rect(ctx, 10.9, -1.3, 3.1, 2.6, "#ff948c");
  }

  function packet(ctx) {
    shape(ctx, [-10, -5, -5, -9, 7, -7, 11, -2, 8, 6, 2, 9, -9, 5], "#7860dc", ink, 1.8);
    shape(ctx, [-8, -4, -4, -7, 4, -5, 0, -1, -7, 2], "#c7b6ff", "#f5e9ff");
    shape(ctx, [2, 2, 7, -3, 8, 0, 5, 5], "#b5fff0");
  }

  const bodies = { __proto__: null, heat: cabinet, router, blackout: breaker, packet };
  A.ServerBossArt = {
    drawBody(ctx, type) {
      if (!bodies[type]) return false;
      bodies[type](ctx);
      return true;
    }
  };
})();

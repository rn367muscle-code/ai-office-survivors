(() => {
  "use strict";
  const A = window.AOS;
  const game = new A.Game(document.getElementById("world"), document.getElementById("ui"));
  window.__game = {
    get state() { return game.state; },
    get player() { return game.player; },
    get enemies() { return game.enemyPool.items.length; },
    get fps() { return game.fps; },
    start(charIndex = 0) { game.start(charIndex); },
    forceLevelUp() { game.forceLevelUp(); },
    setTime(seconds) { game.setTime(seconds); },
    grantMeta(amount) { return game.grantMeta(amount); },
    openShop() { game.ui.openShop(); }
  };

  const query = new URLSearchParams(location.search);
  if (query.get("debug") === "1") game.debug = true;
  if (query.get("autostart") === "1") game.start(Number(query.get("char") || 0));
  game.run();
})();

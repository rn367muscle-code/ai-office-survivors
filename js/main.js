(() => {
  "use strict";
  const A = window.AOS;
  const query = new URLSearchParams(location.search);
  if (query.get("debug") === "1") A.I18n.trackMissing();
  const game = new A.Game(document.getElementById("world"), document.getElementById("ui"), query.get("lang"));
  window.__game = {
    get state() { return game.state; },
    get player() { return game.player; },
    get enemies() { return game.enemyPool.items.length; },
    get fps() { return game.fps; },
    get cameraZoom() { return game.cameraZoom; },
    get mode() { return game.mode.id; },
    get map() { return game.map.id; },
    get difficulty() { return game.difficulty.id; },
    get language() { return A.I18n.language; },
    get energyPct() { return game.energyPct; },
    get energyLoop() { return game.energyLoop; },
    get speed() { return game.settings.speed; },
    get logicSteps() { return game.logicSteps; },
    get frameSteps() { return game.frameSteps; },
    get stepCapHits() { return game.stepCapHits; },
    get maxSubsteps() { return game.maxSubsteps; },
    start(charIndex = 0, mode, map) { game.start(charIndex, mode, map); },
    setMode(mode) { return game.setMode(mode); },
    setMap(map) { return game.setMap(map); },
    setDifficulty(id) { return game.setDifficulty(id); },
    setLanguage(locale) { return game.setLanguage(locale); },
    forceLevelUp() { game.forceLevelUp(); },
    setTime(seconds) { game.setTime(seconds); },
    setEnergy(pct) { return game.setEnergy(pct); },
    setSpeed(value) { return game.setSpeed(value); },
    grantMeta(amount) { return game.grantMeta(amount); },
    openShop() { game.ui.openShop(); }
  };

  const requestedMode = query.get("mode");
  const mode = Object.hasOwn(A.Modes, requestedMode) ? requestedMode : undefined;
  const map = query.get("map");
  if (Object.hasOwn(A.Maps, map)) game.setMap(map);
  if (query.get("debug") === "1") game.debug = true;
  if (query.get("autostart") === "1" || mode) game.start(Number(query.get("char") || 0), mode);
  game.run();
})();

# Task: build "AI 辦公室求生記" — a browser survivors-like (Vampire Survivors style) game

Work ONLY inside the current directory (D:\GAME\survivors-web). Never write anything to C:. Do not install anything (no npm, no global packages, no CDN). No network use.

## Hard constraints
- Plain HTML + CSS + vanilla JavaScript + Canvas 2D. No build step, no modules that need a server: use classic <script src> tags (NOT type="module") so double-clicking index.html works offline via file://.
- No external assets: all sprites drawn procedurally on canvas (cute, rounded, chunky outlines), all sound via Web Audio API synthesis.
- All UI text in Traditional Chinese, Taiwanese wording (例: 開始遊戲、暫停、繼續、重新開始、最高紀錄、等級、升級、選擇一項強化、音效 開/關、存活時間、擊倒數).
- Target 60 fps: object pooling for enemies, projectiles, XP gems, damage numbers, particles. Use a spatial grid (uniform hash) for collisions. Fixed-timestep update (e.g. 1/60 s with accumulator, clamp big dt). Device-pixel-ratio aware canvas, capped at DPR 2.
- Responsive: fills the window in portrait and landscape; camera follows player in a large (or infinite) world; UI scales with min(width,height). Handle resize and orientationchange.
- Pause automatically on visibilitychange (tab hidden) and on window blur; show a pause overlay. Manual pause button (top-right) + Esc/P key.
- Must work on phone: touch-action none on canvas, prevent scroll/zoom (viewport meta with user-scalable=no), floating virtual joystick (appears where the thumb touches on the left/any half of screen, knob clamped, analog). Desktop: WASD + arrow keys (normalized diagonal). Weapons auto-fire, no aim needed.
- Audio context must be created/resumed on first user gesture. Mute toggle button (🔊/🔇) persisted in localStorage.
- Zero console errors / warnings in the game code. Wrap localStorage in try/catch (file:// and private mode).

## Theme: "AI Agent Office" survival
The player is a cute office AI bot (pick from 3 at title screen, each with a different starting weapon & small stat bonus):
1. 小摳 (Codex bot, blue, monitor-head with face) — starts with 程式碼飛彈.
2. 曉晴 (secretary bot, pink, round with headset) — starts with 咖啡護盾.
3. 阿米 (designer bot, yellow, with beret) — starts with 便利貼迴旋鏢.
Enemies are bugs and errors, drawn procedurally, with simple bobbing/squash animation and a hit flash:
- 小蟲 Bug (small, fast-ish, weak), 404 幽靈 (floats, medium), 語法錯誤 SyntaxError (red brace-shaped tank, slow, tanky), 記憶體洩漏 Memory Leak (blob that splits into 2 small ones on death), 無限迴圈 (spirals toward player), 彈出視窗 Popup (stops at range and shoots slow projectiles, from minute 3).
- BOSS at 5:00: 「藍色當機畫面」Blue Screen boss — big blue monitor with :( face, lots of HP, phases: chases, then periodically fires radial ring of projectiles and summons bugs. Boss HP bar at top with its name. Defeating it shows a 勝利 screen ("你撐過了第一次當機!") with stats and option to 繼續無盡模式 (keep playing, spawns keep escalating, another boss every 5 min stronger) or 回到標題.
Floor: subtle office carpet grid / tile pattern with occasional desks/plants as decoration (non-colliding is fine).

## Core loop
- Escalating waves driven by a spawn director: spawn rate & enemy mix by elapsed time (0-1 min bugs; 1-2 add 404; 2-3 add SyntaxError + MemoryLeak; 3+ add loops & popups; occasional "swarm" events like a ring of bugs closing in at 2:00 and 4:00). Enemy HP scales gently with time. Cap active enemies (~300) for performance.
- Enemies drop XP gems (資料晶片, colors by value); gems are magnet-pulled when within pickup radius; level-up XP curve grows. Occasional drop: 咖啡 (heal 20%), 磁鐵 (pulls all gems), rare.
- On level up: pause, show 3 random upgrade cards (weapon new/level-up or passive), keyboard 1/2/3 or click/tap. Cards show icon (drawn), name, level, short description in zh-TW. If everything maxed, offer 金幣/回血.
- HUD: HP bar under/near player + top bar, XP bar across top, level, timer mm:ss, kill count, owned weapon/passive icons with levels.
- Player has brief i-frames after hit, damage numbers pop up, screen shake small on hit, particles on enemy death.
- Game over screen: 系統崩潰 — 存活時間、等級、擊倒數、最高紀錄 (new record highlight), buttons 重新開始 / 回到標題. High score (best survival time + kills) in localStorage, shown on title.

## Weapons (max level 8 each; max 6 weapons, 6 passives)
1. 程式碼飛彈 Code Missile — fires `{}` bolts at nearest enemy; levels add count/damage/pierce.
2. 咖啡護盾 Coffee Orbit — coffee cups orbiting player, damage on contact; levels add cups/radius/speed.
3. 便利貼迴旋鏢 Sticky Boomerang — thrown out and returns, pierces.
4. 除錯光波 Debug Pulse — periodic expanding ring AoE around player with knockback.
5. 防火牆 Firewall — leaves burning tiles/zones along the path or drops a firewall patch at random enemy, damage over time.
6. 雷射指標 Laser Pointer — sweeping beam / chain lightning ("Ctrl+Z 連鎖") that bounces between enemies.
## Passives (max level 5)
- 機械鍵盤 (攻速 +), 大螢幕 (範圍 +), 高速網路 (移動速度 +), 雲端備份 (最大 HP + & 回血), 磁吸滑鼠 (拾取範圍 +), 加班模式 (傷害 +), 散熱風扇 (冷卻 -).
## Evolutions (weapon at max level + matching passive owned → next chest/level-up offers the evolution card, shown with gold border "進化!")
- 程式碼飛彈 + 機械鍵盤 → 全端轟炸 (huge rapid multi-shot)
- 咖啡護盾 + 雲端備份 → 無限續杯 (bigger cups, heals on hit sometimes)
- 便利貼迴旋鏢 + 大螢幕 → 看板風暴 (many boomerangs spiral)
- 除錯光波 + 散熱風扇 → 全域重構 (screen-wide pulse)
- 防火牆 + 加班模式 → 零信任防護 (permanent fire aura)
- 雷射指標 + 高速網路 → 光纖網路 (chain hits all nearby, more bounces)

## Sound (Web Audio, synthesized, short, quiet; master gain ~0.25)
shoot (rate-limited so it isn't noisy), enemy hit, enemy die, gem pickup (pitch rising with combo), level up jingle, player hurt, boss warning siren, boss defeated fanfare, button click. Mute toggle.

## Screens
Title (logo "AI 辦公室求生記" drawn with canvas text + bots bobbing, character select cards, 開始遊戲 button, best record, 操作說明: 電腦 WASD/方向鍵、手機 拖曳搖桿、自動攻擊), gameplay, level-up, pause (繼續 / 重新開始 / 回到標題 / 音效), game over, victory. Buttons large enough for thumbs (≥44 px). DOM overlays for menus are fine (styled nicely, rounded, office-tech palette), canvas for the game.

## Testing hooks (important, used by automated screenshots)
Expose `window.__game` with: `state` (string: 'title'|'playing'|'levelup'|'paused'|'gameover'|'victory'), `start(charIndex)`, `forceLevelUp()` (opens the level-up screen immediately), `setTime(seconds)` (jump the clock, e.g. to 299 to test boss), `player`, `enemies` count getter, and `fps` (smoothed). Also support URL query `?autostart=1&char=0` to skip title, and `?debug=1` to show an fps counter.

## Files (suggested)
index.html, style.css, js/ (e.g. util.js, audio.js, input.js, sprites.js, entities.js, weapons.js, upgrades.js, spawner.js, ui.js, game.js, main.js) loaded with ordered classic script tags, sharing a single global namespace object (e.g. window.AOS). Also write:
- 企劃書.md (zh-TW): 概念、核心循環、操作、角色、敵人、武器/被動/進化清單、波次設計、BOSS、未來點子.
- README.md (zh-TW): how to play on PC (double-click index.html, or `python -m http.server 8000 --bind 127.0.0.1` then open http://127.0.0.1:8000), and on phone: explain it can be served over LAN with `python -m http.server 8000 --bind 0.0.0.0` and opening http://<PC 的區網 IP>:8000 on the phone on the same Wi-Fi, noting Windows firewall may ask for permission (must be approved by the owner; not done by default). Controls, file structure, high score storage, how to reset record.

## Acceptance
- Opening index.html via file:// shows the title with no console errors; starting a game runs; enemies spawn and escalate; leveling works; boss appears at 5:00; game over & restart work; high score persists.
- Run `node --check` on every js file if node is available on PATH (it may be at C:\Users\User\Documents\音樂\tools\node; reading/running it is OK, but do not write there). Fix any syntax errors.
- Keep code readable, commented sparingly. Polish matters: juicy feedback, nice colors, smooth.
When finished, reply with a short summary: files, features, anything not done.

# ===== SCOPE UPGRADE (overrides anything smaller above) =====
Goal is MAXIMUM quality and polish — this should feel like a real, juicy indie survivors-like, not a prototype. Spend the effort.

## Use sub-agents for parallel work
You have multi-agent / sub-agent tools. Work like a lead engineer:
1. First, YOU write the architecture yourself: index.html script order, the global namespace `window.AOS`, core data structures (pools, spatial grid, entity shapes), the event/hook API between modules, and a short `docs/ARCHITECTURE.md` contract. Commit to it.
2. Then spawn sub-agents in parallel for clearly separate modules, each owning distinct files (no two agents edit the same file), e.g.: (a) sprites/art + floor + VFX/particles/screen effects; (b) weapons + evolutions; (c) enemies + spawn director + bosses; (d) UI/menus/HUD/meta shop/settings/i18n strings; (e) audio (synth SFX + simple procedural background music loop). Give each the contract.
3. Integrate, then run node --check on all files and fix. Then do a self-review pass (or a reviewer sub-agent) for bugs, perf, mobile issues, and fix them.

## Expanded content
- Characters: 4-5 playable bots (add e.g. 皮皮 Pixel 美術機器人, 小管 PM 機器人) each with a unique starting weapon and passive trait; some unlocked via the meta shop.
- Weapons: at least 10 (the 6 above + e.g. 雲端閃電 Cloud Strike, 合併衝突 Merge Conflict mines, 鍵盤連打 Keyboard Spray shotgun, 自動化無人機 Auto-Drone that orbits & shoots, 回收桶 Recycle Bin black-hole pull). Every weapon max Lv8 with meaningful per-level changes.
- Passives: at least 9.
- Evolutions: one per weapon (10+), each visually distinct and spectacular. Evolution offered via treasure chests (寶箱 dropped by elites/boss) when requirements met, with a chest-opening animation.
- Enemies: at least 8 normal types + elite variants (bigger, glowing outline, drop chests) + 2-3 bosses with multiple phases and telegraphed attacks (warning markers before AoE): 5:00 藍色當機畫面 (3 phases), 10:00 殭屍程序 Zombie Process swarm-king, 15:00 最終大魔王 「生產環境爆炸」 Prod Fire. Win condition: survive 15:00 / beat final boss → victory; then optional endless.
- Juice: hit-stop on big hits, screen shake (setting to reduce), damage numbers with crits, death particles, gem sparkle trails, level-up burst, low-HP vignette, boss intro banner, smooth camera, enemy knockback & squash, weapon trails, slight bloom-ish glow via additive blending. Keep 60 fps on mid phones: quality setting auto-lowers particles if fps drops.
- Meta progression: currency 「算力點數」 earned per run (kills, time, boss). 升級商店 on title with permanent upgrades (最大 HP, 攻擊力, 移動速度, 拾取範圍, 經驗加成, 復活次數, 重抽次數 reroll, 跳過 skip, 封印 banish), character unlocks. Level-up screen supports 重抽/跳過/封印 if owned. All saved in localStorage (versioned save object with migration + reset button with confirm).
- Settings: 音效音量, 音樂音量, 畫面震動 開/關, 傷害數字 開/關, 畫質 (自動/高/低), 搖桿位置 (浮動/固定), 顯示 FPS. Persisted.
- Collection / 圖鑑 screen: weapons, passives, enemies seen, evolutions discovered.
- Stats on game over/victory: damage per weapon (bar list), time, kills, level, 算力點數 earned.
- Tutorial hint on first run (short overlay).
- Accessibility: readable font sizes, high-contrast HUD, works with mouse click on all buttons, keyboard navigation for level-up (1/2/3/4) and menus (Enter/Esc).
- Keep the testing hooks (window.__game with state/start/forceLevelUp/setTime/player/enemies/fps; ?autostart=1&char=0; ?debug=1). Add `__game.grantMeta(n)` and `__game.openShop()` for tests.
Still: no external assets, no installs, no network, classic scripts, file:// must work, nothing outside D:\GAME\survivors-web. Update 企劃書.md and README.md to match the final game.
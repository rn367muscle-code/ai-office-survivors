# Revision pass (rev1) for 「AI 辦公室求生記」 — three changes requested by the owner

Context: read docs/ARCHITECTURE.md (incl. both 審查紀錄), TODO.md, README.md, 企劃書.md, and the code. Start from current master. Hard rules (unchanged): only write inside D:\GAME\survivors-web (Chrome profiles/temp/test output under _codex\), NEVER write anything to C:, no installs, no network, classic <script> tags, file:// must keep working, all UI text Traditional Chinese (Taiwanese wording). Do not touch _serve\ (a LAN server is serving this folder live). Use sub-agents in parallel where it helps (disjoint file ownership), then integrate and review.

## 1. New win condition: 除錯能量 (kill accumulation) replaces the 15:00 timer victory
- Every kill adds 除錯能量. Normal enemies give small amounts scaled by enemy tier (e.g. bug < ghost < syntax tank), elites give a big chunk (~10–15× normal), bosses give a large chunk. Make it data-driven (one table) and easy to tune.
- Progress is shown as 0–100%. Milestones (use exactly these unless a strong reason, and document final numbers):
  - 30% → boss 1 藍色當機畫面 spawns
  - 60% → boss 2 殭屍程序 spawns
  - 90% → final boss 生產環境爆炸 spawns; energy gain from normal kills is heavily reduced while the final boss lives, and defeating the final boss fills the bar to 100% → 勝利.
  - Wave intensity / enemy mix progresses with energy % (not time), with a soft time-based floor so idling never stalls the game completely.
  - Tune so an average player reaches 100% in roughly 9–12 minutes (verify with the existing seeded replay tooling, tools/replay-check.cjs, and report the distribution).
- Endless mode after victory still works: energy keeps accumulating into further "overclock" loops with stronger repeat bosses (reuse existing endless logic, re-keyed to energy).
- HUD: a clear, prominent 除錯能量 progress bar with percentage and milestone ticks (boss icons at 30/60/90) — readable on phone portrait. Elapsed time stays as a secondary stat only. Victory, game-over, stats, tutorial hint, collection text, README, 企劃書, ARCHITECTURE all updated to describe 除錯能量 instead of surviving 15 minutes. Records: keep best time but add best 除錯能量 % / fastest clear time; migrate the save (version bump with migration, no data loss).

## 2. Faster early game (TODO.md item 1)
- The first minute must feel exciting fast: more enemies sooner (first wave within ~2 s, denser first 60 s), first level-up within ~10–15 s, quicker XP curve for levels 1–5, early gems slightly more valuable, and the first level-up choices streamlined (e.g. prefer offering new weapons / clear upgrades, fewer filler cards early). Keep the later curve's pass-2 balance intact (late level-ups after the midpoint should still be rarer). Report before/after numbers: time to first level-up, level at 1:00 and 2:00, kills at 1:00.

## 3. Game speed toggle 1x / 1.5x / 2x (TODO.md item 2)
- HUD button (thumb-friendly ≥44 px, both desktop and mobile; cycles 1x → 1.5x → 2x → 1x, shows current speed), keyboard shortcut (e.g. F or Tab-free key; document it), persisted in settings, also listed in the settings screen.
- MUST use fixed-timestep sub-stepping: logic always advances in fixed steps (1/60 s); speed multiplies the accumulator input, so 1.5x/2x run more fixed logic steps per rendered frame; render Canvas once per frame. Cap sub-steps per frame (max 4–8 incl. speed; drop excess time beyond the cap rather than spiraling) and if the cap is hit repeatedly let auto-quality reduce particles. Do NOT multiply dt for logic. Timers, spawns, cooldowns, hit-stop, i-frames, collisions, projectiles all stay exact per step. Pause/level-up/chest/visibility-pause must freeze regardless of speed. Audio/BGM tempo need not change; SFX rate limiting should still prevent noise at 2x.

## 4. Verification & hygiene
- Update TODO.md: mark both items done with a one-line note each.
- Update tools/headless-check (and replay tooling) so tests cover: 除錯能量 gain on kill, boss spawn at 30/60/90% (add test hooks like `__game.setEnergy(pct)` and `__game.setSpeed(x)`; keep existing hooks such as setTime working sensibly), victory at 100% after final boss, early pacing (first level-up time), speed toggle at 1.5x and 2x actually running more logic steps per frame (expose a counter) with no tunneling (e.g. a projectile/enemy collision test at 2x), and fps ~60 at 2x on desktop and phone viewports. Remove/replace assertions about 15:00 victory.
- Run: node --check on all JS (Node at "C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe", execute only), and `powershell -File tools\headless-check.ps1 -Node "<that node>" -NoChromeSandbox` at 1280x800, 390x844 and 844x390: must be 0 console errors/warnings. Refresh _codex/test screenshots.
- Append 「審查紀錄 第三輪（除錯能量／前期節奏／加速）」 to docs/ARCHITECTURE.md with the final numbers.
Reply with: exact energy table + milestones, pacing before/after numbers, speed implementation summary (step size, cap), test results (checks, errors, fps), remaining issues.
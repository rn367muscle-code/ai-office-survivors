# Revision pass (rev2) for 「AI 辦公室求生記」 — dual mode

Context: current master (58f5449) has the rev1 除錯能量 mode (see docs/ARCHITECTURE.md 審查紀錄 第三輪). The original time-based mode's balance is in commit 9804624 — use `git show 9804624:js/enemies.js` etc. (read-only git commands are fine) to recover its exact time-based spawn director, boss timing (5:00 / 10:00 / 15:00), XP/gem curves and 15:00 victory logic. Hard rules (unchanged): only write inside D:\GAME\survivors-web-run9 (Chrome profiles/temp/test output under _codex\), NEVER write anything to C:, no installs, no network, classic <script> tags, file:// works, all UI Traditional Chinese (Taiwanese wording). Do not touch _serve\ (a LAN server serves this folder live). Use sub-agents in parallel where it helps (disjoint file ownership), then integrate and review.

## Goal: two selectable modes
Add a clean mode selector on the title / character-select start screen (segmented control or two cards, thumb-friendly ≥44 px, keyboard accessible, remembered in settings/save):
- (A) 經典時間制 — restore the original 15-minute survival mode exactly as balanced in 9804624: time-driven waves, bosses at 5:00 藍色當機畫面 / 10:00 殭屍程序 / 15:00 生產環境爆炸, victory at 15:00 / final boss per the original rules, then optional endless mode (boss every 5 min, stronger). Keep 9804624's late-game balance (XP flattening after 8:00, weapon tuning) for this mode.
- (B) 除錯能量制（擊殺累積） — the current rev1 mode unchanged (energy table, 30/60/90% bosses, final boss fills to 100%, endless overclock loops).
- Both modes keep the rev1 faster early pacing (first wave within ~0.5 s, denser first minute, quicker levels 1–5, streamlined early cards) and the fixed-step 1×/1.5×/2× speed toggle (1/60 s steps, sub-step cap, render once per frame).
- Implement as a clean mode/ruleset abstraction (e.g. a MODES table with director, milestone and victory functions) rather than scattered if-statements; shared code stays shared.
- HUD: classic mode shows the timer prominently with boss milestone markers at 5/10/15 min; energy mode shows the 除錯能量 bar (as rev1). Show the current mode name small in the HUD and pause menu.
- Victory / game over / stats screens name the mode and show mode-relevant stats. Records are tracked per mode (classic: best survival time, kills; energy: best %, fastest clear). Save version bump with migration (no data loss; existing rev1 records go to energy mode, older time records to classic).
- Tutorial hint, collection text, README, 企劃書, docs/ARCHITECTURE describe both modes and how to switch.
- Test hooks: add `__game.setMode('classic'|'energy')` / `__game.start(charIndex, mode)` and keep setTime / setEnergy / setSpeed / forceLevelUp / grantMeta / openShop working; URL `?mode=classic|energy` for autostart.

## Verification
- Update tools/headless-check and tools/replay-check to cover BOTH modes at 1280x800, 390x844, 844x390: classic boss at 5:00/10:00/15:00 + victory at 15:00 + endless; energy bosses at 30/60/90% + 100% victory; early pacing in both; speed toggle 1.5×/2× in both (more logic steps per frame, no tunneling); mode selector persists; save migration. Must be 0 console errors/warnings and ~60 fps (incl. 2× dense battle) in every viewport.
- Run node --check on all JS/CJS (Node: "C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe", execute only) and `powershell -File tools\headless-check.ps1 -Node "<that node>" -NoChromeSandbox`. Run replay-check for both modes and compare classic-mode numbers against 9804624's (report: clear time, late level-ups, top DPS share).
- Append 「審查紀錄 第四輪（雙模式）」 to docs/ARCHITECTURE.md. Refresh _codex/test screenshots (include the mode selector and each mode's HUD).
Reply with: files changed, how to switch modes, per-mode test results (checks, errors, fps), classic-vs-9804624 balance comparison, remaining issues.

## RESUME NOTE (run9) — read first
- You are working in a separate git worktree: D:\GAME\survivors-web-run9 (branch run9-dualmode). Write ONLY inside this folder. Never write to C:. The original folder D:\GAME\survivors-web is live — do not touch it (reading `git show <commit>:path` is fine).
- A previous attempt (run8) was cut off by a usage limit. Its partial work is already here: js/modes.js (MODES abstraction, energy table), edits to index.html, enemies/game/main/save/ui, style.css, tools/headless-check.cjs and tools/replay-check.cjs, README, ARCHITECTURE. Review it, keep what is good, and finish everything in this brief.
- Known failure: tools/headless-check times out in all 3 viewports waiting for `.mode-selector input[name="game-mode"]:checked` — the title-screen mode selector is not rendered/wired yet. Fix it.
- Extra requirement: bring the median time to the FIRST level-up back to ≤ 9 seconds in BOTH modes (rev1 made it ~10.15 s), without losing the denser first minute. Report the measured median per mode.
- Mode choice must persist in the save; `?mode=classic|energy` (with `?autostart=1&char=N`) skips straight in.
- Final report: files changed, how to switch modes, per-mode test results (checks, errors, fps incl. 2× dense), first level-up per mode, classic vs 9804624 balance comparison, remaining issues.
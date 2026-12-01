# Item 1 of 4 — tiered mob scaling (「AI 辦公室求生記」)

You are in a separate git worktree: D:\GAME\survivors-web-work (branch item1-mob-scaling, from master 92e73d5). Write ONLY inside this folder. NEVER write to C:. Do not touch D:\GAME\survivors-web (live LAN server). Read docs/ARCHITECTURE.md (all 審查紀錄), js/modes.js, js/enemies.js first. Rules as always: no installs, no network, classic scripts, file:// works, UI in Traditional Chinese (Taiwanese wording). Sub-agents allowed where parallel work helps.

## Goal
Add clear, stepped (tiered) scaling for NORMAL and ELITE mobs so mid/late waves feel noticeably more dangerous instead of flat:
- 經典時間制: tiers keyed to elapsed time (e.g. every ~2–2.5 min a new tier up to 15:00, continuing in endless).
- 除錯能量制: tiers keyed to 除錯能量 % (e.g. every 15% plus a step at each boss milestone), continuing per endless overclock loop.
- Each tier scales mob max HP, contact/projectile damage and an "intensity" factor (spawn density/rate, maybe slight move speed, elite chance) with sensible caps. Implement as one data-driven table per mode in js/modes.js or js/enemies.js (one clear function e.g. mobTier(game) → {tier, hp, dmg, speed, spawn, elite}); no scattered magic numbers.
- Make tier changes readable to the player: a short HUD banner/toast when a new tier begins (e.g. 「威脅等級 3」) and a small tier indicator in the HUD; zh-TW.
- CRITICAL: BOSS stats must remain EXACTLY as they are now (HP, damage, speed, attack patterns, phase thresholds, endless-loop boss scaling, energy rewards). Bosses must not receive the new mob multipliers. Add an automated assertion in tools/headless-check (or replay-check) that snapshots each boss's spawn stats in both modes (incl. first endless repeat) and compares them against the values produced by master 92e73d5 (you may compute the baseline by reading `git show 92e73d5:js/...` or by a baseline run) — they must be identical.
- Both modes must stay winnable and fun: use tools/replay-check.cjs to run the standard replay set (3 seeds × 5 characters, plus the slow-reaction variant) for both modes and keep clear rate high (target ≥ 90% standard, ≥ 75% slow) with deaths happening mostly late. Report clear rate, median clear time, median deaths/HP-lost by tier, and first level-up median (must stay ≤ 9 s).

## Verification
- node --check all JS/CJS (Node: "C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe", execute only).
- powershell -File tools\headless-check.ps1 -Node "<node>" -NoChromeSandbox : both modes × 1280x800 / 390x844 / 844x390, 0 console errors/warnings, ~60 fps incl. 2× dense battle with late-tier mobs. Add checks: tier advances at the right time/energy, mob HP/damage multipliers applied, boss stats unchanged.
- Update README, 企劃書, docs/ARCHITECTURE.md (append 「審查紀錄 第五輪（小怪分級強化）」 with the exact tier tables and replay numbers).
Reply with: exact tier tables/formula per mode, files changed, boss-unchanged evidence, test results (checks/errors/fps per mode & viewport), replay results per mode, remaining issues.
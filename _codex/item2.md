# Item 2 of 4 — enhanced late-wave mob variants (「AI 辦公室求生記」)

You are in a separate git worktree: D:\GAME\survivors-web-work (branch item2-mob-variants, from master 8fe8ac4, which already contains Item 1 threat levels). Write ONLY inside this folder. NEVER write to C:. Do not touch D:\GAME\survivors-web (live LAN server). Read docs/ARCHITECTURE.md (all 審查紀錄, especially 第五輪 threat levels), js/modes.js, js/enemies.js, js/sprites.js first. Rules as always: no installs, no network, classic scripts, file:// works, procedurally drawn sprites only, UI in Traditional Chinese (Taiwanese wording). Sub-agents allowed where parallel work helps (e.g. sprites vs behaviour vs tests).

## Goal
From threat level 4+ (both modes, continuing and growing in endless), introduce distinct ENHANCED variants of existing office-bug mobs. Add at least 4 variants, e.g.:
- 裝甲 (armored/shielded): damage-reduction shell that breaks after N hits, strong knockback resistance; metallic plate outline.
- 超頻 (overclocked/charging): telegraphed dash/charge bursts; red-orange speed streak aura.
- 分裂 (splitting): on death splits into 2–3 small fast fragments (fragments give little/no extra XP, capped to avoid swarms); cracked/glitch look.
- 連射 (burst-shot): fires short telegraphed 3-bullet bursts; antenna/ring glow.
(Variants of your choice are fine if clearly better, e.g. a 毒資料 death-hazard puddle.)
Requirements:
- Each variant must be readable instantly in a dense crowd at phone size: distinct color/aura/shape/outline in js/sprites.js (pre-rendered/cached, no per-frame heavy gradients), plus telegraphs for dashes/shots/hazards (fairness).
- Behaviours implemented in js/enemies.js with pooled objects; data-driven variant table (appearance level, weight per tier, HP/dmg/xp/energy multipliers, behaviour params). Variant spawn chance rises with threat level; cap concurrent variants for performance.
- Variants stack on top of Item 1 threat-level multipliers; elites may also be variants if sensible.
- 除錯能量制: define their energy value cleanly (split fragments must not be an energy farm). XP/drops balanced.
- If there is an enemy collection/codex/圖鑑 or tips screen, add entries; add a short first-encounter toast (e.g. 「新威脅：裝甲 Bug」) at most once per variant per run.
- CRITICAL: BOSS stats must remain EXACTLY as at 92e73d5/8fe8ac4. Bosses never become variants; boss-spawned minions keep current behaviour unless already normal mobs. The existing replay-check boss snapshot assertion against 92e73d5 must still pass 6/6 per mode.
- Both modes remain winnable and fun: tools/replay-check.cjs --mode=both (standard and --casual): clear rate target ≥ 90% standard, ≥ 75% casual; first level-up median ≤ 9 s; report damage taken by tier and how many variants were met/killed per run. Make the replay bot handle new behaviours without cheating.

## Verification
- node --check all JS/CJS (Node: "C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe", execute only).
- powershell -File tools\headless-check.ps1 -Node "<node>" -NoChromeSandbox : both modes × 1280x800 / 390x844 / 844x390, 0 console errors/warnings, ~60 fps incl. a 2× dense late fight full of variants (splits/bullets). Add checks: each variant spawns at the right tier, its behaviour triggers (armor reduces damage then breaks, dash happens, split creates capped fragments, burst fires), energy/XP values, bosses unchanged. Save screenshots of variants in _codex/test/item2-*.png.
- Update README, 企劃書, docs/ARCHITECTURE.md (append 「審查紀錄 第六輪（強化變種小怪）」 with variant table and numbers).
Reply with: variant list (appearance tier, visuals, behaviour, stats/energy), files changed, boss-unchanged evidence, test results (checks/errors/fps per mode & viewport), replay results per mode, remaining issues.
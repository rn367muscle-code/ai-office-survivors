# Pass 5 — resume & finish (難度與反站樁)

Git worktree D:\GAME\survivors-web-work, branch wip-pass5-difficulty (commit 0011a4a). The previous pass (prompt _codex/pass5.md — read it first, it is the full spec) was cut off by the usage limit mid-tuning. Review `git diff master` to see what is done. Write ONLY inside this folder; NEVER write to C:; do not touch D:\GAME\survivors-web. Same rules. Sub-agents allowed for parallel tuning sweeps / tests / docs.

State when cut off (from its logs in _codex/tmp/pass5-*.log):
- AFK/stand-still bot on master already died (median 150 s, some energy runs ~345 s) — yet the owner could stand still in classic after 2 min and not die. The replay AFK bot probably picks upgrades poorly. 
- In the WIP, AFK died at median ~22 s (min 11 s): FAR TOO FAST / unfair.
- Active standard bot still cleared 15/15 in office classic and energy: too easy.

## Finish
1. Retune so that:
   - Stand-still is punished at a fair, readable pace: in 經典時間制 a stand-still player should typically die between ~1:45 and ~4:00 (median ≈ 2:30–3:00), never before ~60 s; in 除錯能量制 similar. Early 0:00–1:00 must stay gentle/fun (first level-up median ≤ 9 s).
   - Add a realistic "stand-still WITH good upgrades" scenario (--afk-smart: never moves but picks level-ups with the best-scoring upgrade policy the active bot uses, incl. evolutions/meta upgrades as a mid-progress save would have) that reproduces the owner's complaint on master (survives too long) and dies on the new build by ~4:00 in classic. Keep the plain --afk too. Report both, before (master 99fbd26 numbers) vs after.
   - Active standard bot clear rate ≈ 60–85% per map × mode; casual ≈ 30–60%. All attacks telegraphed and dodgeable; bot may dodge honestly.
   - Elites tankier with aura/HP bar/attack, denser hordes, new anti-AFK pressure enemies from ~1:30–2:00, tier-1 damage ≥ 1.0 (as per spec). 60 fps at 1×/1.5×/2× on both maps.
2. Bosses: prefer untouched; if changed, update office/server snapshot baselines and document exactly.
3. Tests: headless-check assertions per spec (both maps × both modes × 3 viewports, 0 console errors/warnings, 60 fps dense late swarm), replay-check scenarios --afk and --afk-smart reported in summaries. node --check all.
4. Docs: README, 企劃書, docs/ARCHITECTURE.md append 「審查紀錄 第九輪（難度與反站樁）」 with before→after tables (spawn, elite, damage, new enemies, AFK death times, clear rates).
5. Run final: powershell -File tools\headless-check.ps1 -Node "C:\Program Files\WindowsApps\OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0\app\resources\cua_node\bin\node.exe" -NoChromeSandbox ; node tools\replay-check.cjs pass5-standard.json --mode=both --map=both ; ... pass5-casual.json --mode=both --map=both --casual ; ... pass5-afk.json --afk ... ; ... pass5-afk-smart.json --afk-smart ...
Reply with: change summary with exact before→after numbers, new enemies, boss status, AFK & AFK-smart results, standard/casual results per map×mode, browser checks per map×mode×viewport, remaining issues.
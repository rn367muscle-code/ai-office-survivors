# Polish pass 2 for 「AI 辦公室求生記」

Read _codex/brief.md (spec) and the 「審查紀錄」 in docs/ARCHITECTURE.md (pass 1). Same hard rules as before: only write inside D:\GAME\survivors-web (Chrome profiles/temp/test output under _codex\), nothing on C:, no installs, no network, classic scripts, file:// works, Traditional Chinese (Taiwanese wording).

Goals of this pass (use parallel sub-agents with disjoint file ownership where it helps):
1. Balance: address the pass-1 notes (late-game level-up cards too dense; 跨區雷暴 overperforming). Use the existing seeded replay/stress tooling to compare weapon DPS shares across several seeds and characters; aim for no weapon/evolution > ~35% share on average and a run that is tense but winnable around 15:00 for an average player. Record before/after numbers in docs/ARCHITECTURE.md.
2. Juice & art: a fresh critical look at the screenshots in _codex/test: improve visual clarity and charm — enemy silhouettes distinct at small size, player always readable over crowds, bullet/AoE colors distinct from enemies, nicer title screen (animated bots, parallax office background), polished level-up cards and chest animation, boss intro banner, smooth transitions between screens. Keep 60 fps.
3. Audio: make sure SFX are pleasant and not fatiguing (rate limiting, slight pitch variation), and the procedural BGM has title / battle / boss variants with volume settings respected.
4. Fresh-eyes bug hunt: one reviewer sub-agent reads all code cold looking for crashes, state-machine holes (pause during level-up, boss dying while chest open, restart mid-animation, double-tap), and save corruption. Fix what it finds.
5. Re-run tools/headless-check.ps1 (update it if needed) at 1280x800, 390x844 and 844x390 with zero console errors/warnings; refresh _codex/test screenshots. Update README.md / 企劃書.md / ARCHITECTURE.md (append 「審查紀錄 第二輪」).
Reply with: changes made, balance numbers before/after, check results, remaining issues.
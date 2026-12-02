# Task audio1: add sample-based audio layer (CC0 assets) to AI 辦公室求生記

Project root: D:\GAME\survivors-web (this directory). Branch master, baseline commit 316eb8d. Do NOT write anything to C: (TEMP/TMP already point at _codex\tmp). Do not touch other folders.

## Assets (already present, do not re-download, do not rename/move)
assets/audio/bgm/bgm_no_gravity.mp3, bgm_out_of_the_orbit.mp3   (synthwave, ~160 s each, loopable gameplay BGM)
assets/audio/ui/ui_click.mp3 (confirm/click), ui_hover.mp3 (hover/tab switch), ui_back.mp3 (back/cancel/close), ui_upgrade.mp3 (upgrade/level-up choice picked), ui_error.mp3 (not enough coins / disabled / error)
assets/audio/glitch/glitch_hit_01..03.mp3 (very short, enemy hurt variants), glitch_elite_spawn.mp3 (armored/overclocked/elite variant spawn), glitch_player_hurt.mp3, glitch_boss_alarm.mp3 (boss appears / warning), glitch_boss_down.mp3 (boss defeated)
assets/audio/CREDITS_CC0.txt (keep as is)

## HARD RULES
1. ZERO visual changes. Do not edit sprites.js, server-floor.js, server-boss-art.js, and do not change any drawing/rendering/canvas/layout/CSS code anywhere. index.html and style.css must stay untouched unless absolutely required (prefer not).
2. Audio layer lives in js/audio.js. Elsewhere (ui.js, game.js, enemies.js, weapons.js, main.js) you may only add minimal one-line audio trigger calls (e.g. AOS.audio.play("...")/ existing API) at existing event points. No gameplay/balance/logic changes.
3. Gameplay determinism must not change: the audio layer must NOT consume the game's seeded RNG (use its own Math.random or a counter for variant choice). tools/replay-check.cjs results must stay identical to baseline 316eb8d.
4. Keep the existing synth system, mute toggle, master/sfx/music volume settings, and save format. Samples are an enhancement: if a file fails to load/decode (or fetch is unavailable, e.g. file://), silently fall back to the existing synth sound/music for that cue. No console errors or unhandled promise rejections in any case.

## Required behaviour
- Read js/audio.js, js/ui.js, js/game.js, js/enemies.js first and preserve the existing public API used by callers.
- Use the existing AudioContext (created in unlock() on first user gesture). Lazily fetch + decodeAudioData all samples once after unlock (small files; BGM may be streamed via a single HTMLAudioElement routed through createMediaElementSource into the music bus OR decoded buffer, your choice; must respect the music volume + mute). Cache buffers.
- BGM: during active gameplay ("playing" state, both maps, both modes) loop a sample track (pick per run, alternate the two tracks, or map office->no_gravity, server->out_of_the_orbit). Replace the synth gameplay music while the sample BGM is loaded; keep synth for title/menu or use a quiet sample bed (your call, but no double music). Pause/level-up/chest screens: duck (lower) smoothly; title & game over: fade out/stop; resume cleanly on restart/continue. Respect mute and music volume immediately. Tab hidden -> no blasting when returning.
- UI SFX: all button clicks -> ui_click; hover/tab/selector switches (map/mode/language/character selectors, shop tabs) -> ui_hover (throttled, and hover only on pointer devices); back/close/cancel/resume -> ui_back; upgrade card / chest reward picked -> ui_upgrade; failed purchase/disabled -> ui_error. Prefer one delegated listener / existing click sound hook rather than editing many buttons.
- Glitch SFX: enemy hurt -> random glitch_hit_0X with rate limit (global cooldown ~60-90 ms, max ~3-4 simultaneous voices, slight random playbackRate 0.9-1.1, low gain) so dense hordes never clip; elite / armored / overclocked variant spawn -> glitch_elite_spawn (throttled ~0.5 s); player takes damage -> glitch_player_hurt (throttled); boss appears / boss warning -> glitch_boss_alarm; boss killed -> glitch_boss_down. Route all through the sfx bus with a DynamicsCompressor/limiter before destination to avoid distortion.
- No new external network requests other than same-origin assets/audio/*. Paths must be relative (site is served under /ai-office-survivors/ on GitHub Pages).

## Verification (must run and pass before you finish)
- node tools/headless-check.cjs via tools/headless-check.ps1 (use the same way previous passes did; Node at C:\Users\User\Documents\音樂\tools\node if not on PATH; Chrome default path). Must be 0 console errors, 0 failed requests (including audio files: all 14 audio files must load with 200 when served over http), all checks pass.
- node tools/replay-check.cjs -> identical results to baseline.
- node tools/i18n-check.cjs -> pass.
- If the headless check has a way, add a few checks that: sample buffers decoded count == 14 after unlock, BGM sample is playing in gameplay, muted => no sample audio, missing-file fallback works (e.g. temporarily point to a bogus URL in-page) without console errors. Keep added test code inside tools/.
- git diff --stat must show NO changes in sprites.js, server-floor.js, server-boss-art.js, style.css.
Do NOT commit and do NOT push; leave changes in the working tree. Finish with a short summary: files changed, how each cue is wired, check counts and results.
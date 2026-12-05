# Equipment extension points

`js/equipment.js` exports `SLOT_DEFS`, `STAT_DEFS`, `SET_DEFS` and helpers through `AOS.Equipment`.

- Add a slot: add one `SLOT_DEFS` entry (`id`, `main`, `icon`, `side`, `order`), its `equipment.<id>` translations in all three languages, and a procedural icon in `sprites.js`. Creation, starter packs, buying, drops, equipment bonuses, equip-best and the UI derive from that entry. `slots` is a live getter.
- Add a stat: add a `STAT_DEFS` key with positive `base`, `gsWeight` and `fmt` (`number` or `percent`), and translations. The office pool includes it automatically; other map pools can opt in. Stats, GS, sums and comparisons iterate the maps. A new combat effect still needs a consumer in gameplay code.
- Add an item field: give it a defensive default in normalization and creation, preserve it through save round trips, and add migration tests. Keep JSON-compatible data only.
- Reserved fields: `enhance` is an integer (default 0, capped at 100); stats multiply by `1 + enhance * 0.1`. `sockets` defaults to `[]`, `setId` to `null`, and free-form `ext` to `{}`. Sockets and ext are preserved without interpretation; there is no enhancement/socket UI yet.
- Add a set: assign items a `setId` and add `SET_DEFS[id] = members => ({statKey: bonus})`. The hook receives the equipped members of that set and can check thresholds. Empty sets have no effect. Unknown/nonfinite returned stats are ignored.

GS is the rounded sum of normalized stat values times stat weights times 20. Equip-best chooses highest GS per slot, then highest rarity, then lowest ID, in one save transaction. Compare selection is UI-only.

Save v9 uses the existing normalization migration for v8 and all older supported saves. Existing items, equipped IDs, starter flag, nextId, currency, records and settings are retained; optional fields receive defaults. Unknown saved substat keys remain in the item but contribute no stats or bonuses until registered. Existing four-piece starter claims remain claimed; new starter claims contain all configured slots. Loot uses its own crypto/xorshift source, never combat Math.random.

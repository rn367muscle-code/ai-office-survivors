# 遊戲模組契約

所有檔案經由 `index.html` 的傳統 script 依序載入。各模組只掛載自己的 API 到 `window.AOS`。只有 `main.js` 會啟動遊戲。畫布 `#world` 覆蓋視窗，DOM 介面細節由 `#ui` 承載。無網路、外部素材、建置或安裝需求。

## 執行與資料

- `Game` 擁有狀態、存檔、輸入及畫布。`main.js` 定義 `window.__game`。每個 1/60 秒的戰鬥更新依序計時、移動玩家、生成及移動敵人、重建格網、更新武器、處理敵方碰撞與拾取。每個畫面把經過時間乘上速度後存入累加器，最多消耗六個固定子步並繪製一次。保留零頭，捨棄超過上限的完整子步。命中停頓也消耗固定子步，期間跳過戰鬥更新。暫停、升級、寶箱與離開視窗時會凍結戰鬥並清空累加器。反覆達到上限會降低自動畫質的粒子量。
- `AOS.Pool(capacity)` 提供 `use(initialFields)`（池滿傳回 null）、`items` 活動陣列、`remove(entity)`、`clear()`。單位死亡立即移除，刪除會交換活動陣列的尾項。走訪可刪除的陣列用逆序，或先複製目標清單。超出視窗的世界座標允許為負數。
- `g.grid` 為空間格網。`g.grid.query(x,y,r,out)` 清空 out，再填入附近格子裡仍持有原入格 ID 的存活敵人。呼叫端自行做精確半徑判定，巢狀查詢使用各自的 out。分裂後的子敵人於下一步加入，黑洞位移也於重建格網前套用。
- `g.player` 包含 `x,y,r,hp,maxHp,level,xp,nextXp,weapons,passives,stats,invuln,face`。武器是以 ID 當鍵的物件，每項為 `{level,evolved,cd,angle}`，各武器可附加欄位。被動是 `{[id]: level}`。 `stats` 含 `speed,attack,haste,area,pickup,regen,xp,crit,duration`，其中 haste 為攻擊頻率倍率，area、attack、xp、duration 為倍率，pickup 為世界距離，crit 為機率。 `g.charIndex` 為 0–4。
- `g.time` 為戰鬥秒數，`g.dt` 固定為 1/60。除錯能量制的 `g.energy` 以整數儲存累積能量，10,000 單位為 1 個百分點。`g.energyPct` 為本輪進度，`g.energyLoop` 於主線為 0，進入無盡後自 1 起算。`g.camera` 含世界中心座標 x/y，`g.width / g.height` 為 CSS 像素，`g.zoom` 為世界至 CSS 像素的比例。`g.enemyPool.items` 及 `g.gems.items` 是敵人與拾取物。敵人共用欄位 `id,type,x,y,r,hp,maxHp,hit,elite,boss,face`。拾取物有 `x,y,value,type`，type 為 gem / coffee / magnet / chest。
- 共用 `g.damage(enemy,amount,weaponId,knockback=0)` 回傳實際傷害。 `g.hurt(amount)` 套用受傷。 `g.spawnLoot(type,x,y,value=1)` 產生拾取物。 `g.effect(kind,x,y,color,count=8)`、`g.sound(name,value)`、`g.discover(group,id)`、`g.announce(title,subtitle,duration)` 處理回饋。敵人防護與擊殺由 Game 收尾。
- `g.effects` / `g.numbers` 各為池。粒子欄位 `kind,x,y,vx,vy,life,maxLife,color,size`，飄字 `x,y,life,maxLife,text,color,crit`。 `g.settings` 為目前生效設定。 `g.state` 為 title/playing/levelup/paused/gameover/victory。

## 渲染與武器

- `AOS.Art` 提供 `floor(ctx,g)`、`player(ctx,p,charIndex,t)`、`enemy(ctx,e,t)`、`loot(ctx,item,t)`、`effects(ctx,g,halfW,halfH)`、`overlay(ctx,g)`、`title(ctx,g)`。前五項已套用世界轉換，overlay/title 使用 CSS 像素。 `bot(ctx,index,x,y,size,t)`、`icon(ctx,id,x,y,size)` 使用中心座標且供 UI 呼叫。主角在敵人、粒子與飄字之後繪製，敵彈和危險區描邊則顯示在最上層。Canvas 繪製不修改實體狀態。
- `AOS.WeaponDefs` 為物件，鍵依序為 `code,coffee,sticky,pulse,firewall,laser,cloud,merge,keyboard,drone,recycle`。每筆 `{id,name,description,color,passive,evolution,evolutionDescription,levels}`，levels 為從第一級到第八級的說明陣列。每把武器使用獨立的機制，共享投射物與視效池。
- `AOS.Weapons.init(g)` 初始化池，`update(g,dt)` 每幀執行，`draw(ctx,g)` 在世界座標、畫完地板之後執行。主程式敵人渲染於武器之上。武器自行管理發射物與接觸間隔，禁止使用 UI 或更動遊戲狀態。
- `AOS.Passives` 紀錄 `mech,screen,network,backup,mouse,overtime,fan,cache,focus` 的介面說明與數值。 `AOS.Upgrades` 提供角色資料 `AOS.Characters`、產生候選、套用選擇、重算數值。
- `AOS.Modes` 依 ID 提供 `classic` 與 `energy` 規則。規則處理波次、頭目門檻、擊倒後進度、後段晶片經驗與結算紀錄。`g.mode` 為目前規則。`AOS.Energy` 定義能量制各敵種的能量、菁英倍率與最終頭目在場時的折減。能量制的波次進度取累積能量和時間下限的較高者。
- `AOS.Enemies` 擁有普通種、菁英、頭目、敵方投射物、預警更新與繪製。`schedule(g,dt)` 套用當局規則，重用生成、淘汰與召喚流程。`draw(ctx,g,halfW,halfH,foreground)` 分兩個圖層，區域填色在角色下方，預警描邊與敵彈在角色和視效上方。頭目招式以頭目 ID 標記，撤離或擊倒時由 `clearHazards(g,owner)` 清理。`healthFloor(g,e)` 保留階段血量門檻，直到該階段第一個招式完成。`AOS.EnemyDefs` 提供 UI 欄位 `{id,name,description,color}`。死亡回呼 `onDeath(g,enemy)` 於池移除後同步讀取掉落資料。

## 介面、存檔與控制

- `AOS.UI.init(g,root)` 回傳 `{render(),update(),openShop(),key(event)}`。render 在狀態變化時執行，update 用於 HUD、計數與動畫。UI 呼叫 Game 方法 `setMode(id), start, pause, resume, toTitle, choose(index), reroll, skip, banish(index), continueEndless, changeSetting(key,value), purchase(id), unlock(index), resetSave, dismissTutorial, sound`。Enter/Esc 導覽由 UI.key 消化，成功時回 true。主程式負責遊戲鍵、單獨處理 Esc/P 暫停、1–4 選卡以及觸控。 `banish(index)` 移除本局候選並扣一次封印。UI 可先切換挑選封印模式。
- `g.choices` 為 `{kind,id,name,description,level,color,icon}` 陣列。kind 為 weapon / passive / evolution / heal / coins。 `g.reward` 為 level / chest。 `g.tools` 含 reroll, skip, banish 剩餘次數。開箱起點 `g.chestAnim` 與可操作時間 `g.rewardReadyAt` 使用 performance.now() 時基，介面和獎勵操作共用 `g.canChooseReward()`。暫停可由 playing 或 levelup 進入，`g.resumeState` 紀錄返回的畫面。
- `AOS.Characters` 陣列每筆 `{name,role,weapon,trait,color,cost}`。 `AOS.Shop` 陣列每筆 `{id,name,description,max,cost}`，cost 為第一級成本，再乘（已擁有等級 + 1）。
- `g.save` v4 結構 `{version,points,records:{classic:{time,kills},energy:{time,kills,energy,clearTime}},perks,unlocked,seen,settings,tutorialSeen}`。模式各自儲存最久存活秒數與最多擊倒。除錯能量制另記最高百分比與最快通關的戰鬥秒數，`clearTime: 0` 表示尚無通關紀錄。讀取時將 v1／v2 紀錄歸入 `classic`，v3 紀錄歸入 `energy`，下一次儲存寫入 v4。商店點數、能力、解鎖、圖鑑與教學進度由兩個模式共用。
- `settings` 鍵為 `muted,sfx,music,shake,numbers,quality,joystick,fps,speed,mode`。音量範圍 0–1，quality 可為 auto/high/low，joystick 可為 floating/fixed，speed 可為 1、1.5 或 2，mode 可為 classic/energy，其餘為布林。標題和選角畫面由 `g.setMode(id)` 保存模式，沒有偏好時預選除錯能量制。
- `g.kills`、`g.earned`、`g.weaponDamage`（武器 ID 對應傷害）、`g.newRecord`、`g.endless`、`g.fps`、`g.boss`、`g.announcement`（title/subtitle/until，until 為 performance.now() 時基）及 `g.tutorial` 供 UI 讀取。
- `AOS.Audio` 提供 `unlock()`、`play(name,value)`、`update(settings,state,bossActive)`，音效 ID 為 click, shoot, hit, die, gem, level, hurt, warning, win, chest, revive。
- `window.__game` 公開測試入口，支援 `file://` 以及網址查詢參數。`setMode(id)` 可在標題畫面選定模式，`start(charIndex, mode)` 可指定模式開局，省略模式時沿用設定。`?mode=classic`、`?mode=energy` 直接開局，可加上 `&char=0` 至 `&char=4`。`?autostart=1` 依設定的模式開局。`setTime(seconds)` 調戰鬥時間。`setEnergy(pct)` 調能量制的本輪能量，頭目於下一次固定更新登場。`setSpeed(value)` 設定加速倍率。`forceLevelUp()`、`grantMeta(amount)`、`openShop()` 可測強化、點數和商店。`logicSteps`、`frameSteps` 分別記錄累計與最近一幀的戰鬥更新次數，`stepCapHits` 計算達到上限的幀數。測試可直接試用角色，正常標題選單遵循商店解鎖規則。

## 審查紀錄

依 `_codex/brief.md` 的擴充規格，審查規格可達性、15 分鐘玩法、效能與穩健性、手機與介面。以下位置以修正前版本為準。合計 5 項高、12 項中、4 項低優先問題。

| 優先 | 修正前位置 | 發現與修正 |
| --- | --- | --- |
| 高 | `js/enemies.js:121`、`:366` | 舊頭目會拖延後續頭目，跳時也可能召出上一個頭目。時間到就換場，跳時對準當前或下一個週期。 |
| 高 | `js/enemies.js:205`、`js/game.js:351` | 高輸出配置可跳過整個攻擊階段。每階段保留一次預警與招式的時間。 |
| 高 | `js/game.js:389`、`js/enemies.js:360`、`js/util.js:86` | 記憶體洩漏分裂會使舊格網指向重用後的個體。下一步才生成子敵人，格網用入格 ID 過濾重用。 |
| 高 | `js/game.js:432` | 滿池時特殊掉落可能擋住新寶箱。淘汰過期或遠離玩家的掉落，寶箱可回收低優先拾取物的空間。 |
| 高 | `js/game.js:65` | 觸控音訊只容許按下時解鎖。增加可信任的放開與點按事件。 |
| 中 | `js/game.js:391`、`:660`、`js/enemies.js:220` | 蓄力提示與頭目位置脫節，敵彈會被戰鬥視效遮蔽，頭目消失後危險物仍有效。提示跟隨頭目，警示與敵彈上移圖層，並依來源清理。 |
| 中 | `js/enemies.js:241`、`:256` | 彈出視窗與垃圾訊息缺少清楚的瞄準與衝刺預警。加入提前鎖定的方向線。 |
| 中 | `js/ui.js:172`、`:195` | 進化搭配只在規格文件可查。加入圖鑑與強化卡提示，便於在被動六格用滿前規劃。 |
| 中 | `js/weapons.js:493` | 黑洞位移會使同一步的格網過時。把位移交給下一步移動流程。 |
| 中 | `js/game.js:338`、`:367`、`:676`、`js/sprites.js:757` | 池滿仍產生資料，極低幀率不觸發降級，畫面外視效仍繪製。先檢查容量，納入慢幀並裁切視效與敵彈。 |
| 中 | `js/audio.js:85` | 每幀重送音量變動。改為目標改變才更新，播放完成即拆除聲音節點。 |
| 中 | `js/game.js:198` | 升級或暫停會清除仍按住的移動鍵。切換畫面保留按鍵，失焦、離場或新局時清除。 |
| 中 | `js/game.js:94`、`:616` | 固定搖桿會捕捉遠端觸碰，且未避開安全區。以搖桿附近為啟動範圍，支援安全區與混合輸入。 |
| 中 | `js/ui.js:388`、`:449` | 重繪標題頁會重設捲動，關閉選單可能回錯焦點。保留捲動並返回實際開啟選單的按鈕。 |
| 中 | `style.css:460`、`:489` | 手機的頭目血條可與滿裝備欄重疊，短橫向警示可遮住玩家。血條由 HUD 版面排放，短橫向提示移至下方。 |
| 中 | `js/ui.js:209` | 寶箱動畫尚未完成就能選卡。動畫期間暫停卡片操作，減少動態效果的偏好可直接選卡。 |
| 中 | `js/game.js:498`、`js/weapons.js:180`、`:226`、`:290` | 後段升級過密，光波的攻擊範圍隨螢幕變動，初期咖啡護盾偏弱且跨區雷暴輸出偏高。調整 40 級後曲線、固定世界半徑基準、微調兩款武器。 |
| 低 | `js/game.js:187`、`:237` | 首次教學有機會整局占用畫面。12 秒後收起並記住完成狀態。 |
| 低 | `style.css:408`、`js/ui.js:252` | 窄螢幕結算數字容易擠在一起，新紀錄辨識度不足。使用兩欄並加上醒目的紀錄標記。 |
| 低 | `js/ui.js:284` | HUD 定時尋找 DOM 並重算裝備清單。快取節點，由裝備變更版本更新清單。 |
| 低 | `js/weapons.js:59` | 無人機進化說明寫成光束。改為與投射物行為相符的雙重光彈。 |

### 驗收

- `tools/headless-check.ps1` 使用 Chrome 本機除錯管道開啟 `file://`，截圖與報告存於 `_codex/test/`。1280×800 與 390×844 各跑足 30 秒遊戲時間，再測強制升級、四卡寶箱、`setTime(298)`、失敗及重開。844×390 加測同一組畫面。測試在隔離存檔內設置生命保護與指定頭目傷害，以固定流程和截圖時點。
- 驗收另覆蓋浮動搖桿多指操作與固定搖桿、滿裝備頭目血條、10:00／15:00 換場、最終頭目三階段、無盡銜接、紀錄持久化及公開測試入口。Windows 啟動 Chrome 的系統診斷另外記錄在報告，頁面 Console 的警告與錯誤為 0。
- 30 分鐘邏輯壓力測試執行 108,001 次固定更新，檢查物件池索引、重用後的格網、滿池寶箱、舊存檔與格式損壞回退。測試配置使用滿級武器及生命保護，資料見 `_codex/test/stress-report.json`。iOS Safari 的音訊與中階手機實際幀率仍待實機量測。
- 固定種子下，以三個初始角色跑手機尺寸，再以小摳跑桌面尺寸，四局均於 15:11–15:13 勝利。12 次頭目戰皆觸發完整三階段，結算等級 83–92。樣本仍有 95–111 次升級或寶箱選擇，跨區雷暴在四局中三局傷害最高。節奏與武器相對強度仍待更多種子和人工試玩確認。

## 審查紀錄 第二輪

### 平衡重播

以相同的 3 個種子 × 5 個角色在 390 × 844 重播前後版本，各 15 局。測試使用空存檔、啟用傷害，依固定規則選卡，每 200 毫秒重新評估移動方向。原始基準保留，另用同一版程式重跑以補記 8:00 後的升級資料。

| 指標 | 調整前 | 調整後 |
| --- | ---: | ---: |
| 8:00 後升級卡／局 | 32.73 | 20.13（−38.5%） |
| 10:00 後升級卡／局 | 22.40 | 12.27（−45.2%） |
| 8:00 後升級及寶箱選卡／局 | 42.60 | 30.27 |
| 通關 | 15／15 | 15／15 |
| 通關時間 | 15:09.85–15:41.45 | 15:10.37–15:28.82 |
| 結算等級 | 78–95 | 68–80 |
| 跨區雷暴平均傷害占比（有進化的局） | 20.62%（7 局） | 20.14%（10 局） |
| 跨區雷暴單局最高 | 35.28% | 27.10% |
| 全域重構平均傷害占比（有進化的局） | 49.07%（10 局） | 26.82%（9 局） |
| 全域重構單局最高 | 70.15% | 40.02% |

8:00–10:00 的晶片經驗倍率由 100% 線性降到 44%。跨區雷暴收小落雷範圍、延長間隔並降低餘震傷害。全域重構縮小半徑，調低起始與重複命中的傷害並延長冷卻。在同樣取得跨區雷暴的 7 局，平均占比從 20.62% 降到 19.53%。皮皮的 3 局平均從 28.23% 降到 22.12%。

以有造成傷害的局計算平均值，調整後最高的武器家族為雷射指標（含進化，34.56%），最高的個別進化為光纖網路（32.96%）。個別配置仍會集中輸出，例如看板風暴單局最高 50.63%。傷害按各局實際扣除的生命值計算。進化階段依命中當下的武器狀態歸類，進化前尚在場的投射物可能計入進化階段。

把移動評估間隔拉長到 600 毫秒、縮短敵彈感知距離後，15 局有 11 局勝利。通關時間為 15:09.80–15:43.28，4 局於 1:19–2:36 結束。這組自動操作用來觀察反應變慢時的難度，玩家在第 15 分鐘的壓力與容錯仍待試玩。

| 報告 | 重跑指令 |
| --- | --- |
| [基準補測](../_codex/test/replay-before-8min.json) | `node tools/replay-check.cjs replay-before-8min.json --revision=3b02292` |
| [調整後固定重播](../_codex/test/replay-after.json) | `node tools/replay-check.cjs replay-after.json` |
| [慢反應重播](../_codex/test/replay-casual-after.json) | `node tools/replay-check.cjs replay-casual-after.json --casual` |

### 美術、音訊與狀態修正

- 保留第一輪後新增的敵人剪影和主角描邊。敵彈改用暖色亮芯圓彈，蓄力和危險區用虛線，主角畫在粒子與飄字上方。標題加入快取的窗景和桌面視差，選角預覽與角色列以 30 Hz 更新。強化卡、開箱、頭目提示及選單切換更新，並支援減少動態效果。
- Web Audio 保留每類及全體戰鬥音效的播放間隔與細微音高變化。遊戲迴圈傳入頭目狀態，切換標題、戰鬥及頭目三段配樂。音效與音樂獨立調整，靜音使用主音量。
- 冷審查重現經驗溢出後連點連續選卡、過期分頁離開時覆寫存檔，以及直接呼叫傷害可穿過開箱暫停。連續升級加上 275 毫秒輸入保護，開箱與暫停停止戰鬥更新，恢復時保留當下選項和動畫時序。重開會清除未選獎勵。存檔更新先讀取目前資料，再套用這次的點數、設定、消費或新增圖鑑條目。離開閒置分頁時，只有待保存的圖鑑變更會寫入。
- 30 分鐘固定步長壓力測試完成 108,001 次更新，經過六次頭目出場，累計擊倒 17,246、等級 89。拾取物／敵人／武器實體峰值為 1,100／60／62。物件池索引、格網重用、滿池寶箱、舊版及異常存檔、DPR 與安全區測試通過。結果見 [壓力測試](../_codex/test/stress-report.json)。

### 瀏覽器驗收

`tools/headless-check.ps1` 以隔離的 Chrome 設定檔從 `file://` 開啟遊戲。此 Windows 測試環境阻止 GPU 子行程啟動，使用既有的 `-NoChromeSandbox` 選項重跑。Chrome 行程的系統診斷獨立列在報告中。各尺寸刷新 15 張截圖，包含掀蓋動畫與密集戰場。

| 尺寸 | 通過 | 頁面 Console 錯誤／警告 | 開局 FPS | 密集戰場 FPS |
| --- | ---: | ---: | ---: | ---: |
| [1280 × 800](../_codex/test/desktop-report.json) | 25 | 0／0 | 60.00 | 60.01 |
| [390 × 844](../_codex/test/portrait-report.json) | 24 | 0／0 | 60.01 | 60.00 |
| [844 × 390](../_codex/test/landscape-report.json) | 24 | 0／0 | — | 60.00 |

桌面和直向尺寸各跑 30 秒正常戰鬥。密集場景以 76 名敵人開場，取樣時在場 52–54 名。新增驗收涵蓋選卡暫停、連續升級防連點、頭目戰開箱凍結與恢復、開箱途中重開、減少動態效果、兩個分頁的點數與音量保存，以及 Web Audio 的三段配樂切換、音量、靜音和戰鬥音效限速。所有遊戲與 Node 測試腳本均通過語法檢查。手機尺寸使用桌面 Chrome 模擬，中階手機實際幀率及 iOS Safari 音訊仍待實機測試。

## 審查紀錄 第三輪（除錯能量／前期節奏／加速）

### 能量與波次

| 敵人 | 普通擊倒（百分點） | 菁英擊倒（百分點） | 最終頭目在場時的普通擊倒（百分點） |
| --- | ---: | ---: | ---: |
| 小蟲 | 0.014 | 0.168 | 0.0021 |
| 404 幽靈 | 0.022 | 0.264 | 0.0033 |
| 語法錯誤 | 0.040 | 0.480 | 0.0060 |
| 記憶體洩漏 | 0.030 | 0.360 | 0.0045 |
| 小洩漏 | 0.014 | — | 0.0021 |
| 無限迴圈 | 0.028 | 0.336 | 0.0042 |
| 彈出視窗 | 0.034 | 0.408 | 0.0051 |
| 垃圾訊息 | 0.040 | 0.480 | 0.0060 |
| 無回應程式 | 0.052 | 0.624 | 0.0078 |

| 門檻 | 頭目 | 擊倒獎勵 |
| ---: | --- | --- |
| 30% | 藍色當機畫面 | +4 個百分點 |
| 60% | 殭屍程序 | +6 個百分點 |
| 90% | 生產環境爆炸 | 補滿本輪剩餘能量至 100% |

菁英是同種普通敵人的 12 倍，最終頭目在場時保留全額。小洩漏由分裂或頭目召喚產生，普通波次沒有小洩漏菁英。擊倒最終頭目前，本輪能量上限為 99.99%。主線首次充滿進入勝利，後續每次充滿就開始下一輪超頻。無盡頭目依出場順序提高生命值，沿用三階段招式。

波次進度下限為每戰鬥秒 +0.04 個百分點，最高 22%。敵種組合於波次進度 0／3／9／19／44／66% 調整，基本生成率依序為每秒 2.10／2.52／3.06／3.55／4.30／4.95 名，另依波次進度加壓至最多每秒 13 名。首個敵人在 0.483 秒生成，0.65 秒再加入四隻小蟲。首個菁英預定 55 秒出現。前五級所需經驗為 12／12／12／13／16，前一分鐘內在這五級拾取的晶片經驗是 1.2 倍。升到第 2–5 級的選卡優先提供現有武器升級和新武器。後段經驗沿 42%–64% 除錯能量或 8:00–10:00 戰鬥時間，取降幅較大者，最終保留 44%。第 40 級後的經驗曲線沿用第二輪。

### 固定種子重播

以相同的三個種子及五個角色各跑 15 局，390 × 844，空存檔且玩家會受傷。標準重播每 200 毫秒評估移動，慢反應重播每 600 毫秒評估並縮短敵彈感知距離。時間以遊戲內戰鬥秒數計。前後段升級頻率以原版 7:30 和第三輪 50% 除錯能量為分界，統計勝利局的每分鐘升級次數。

| 標準重播 | 第二輪基準 | 第三輪 |
| --- | ---: | ---: |
| 首次升級中位數（範圍） | 8.98 秒（6.30–12.83） | 10.15 秒（9.37–12.62） |
| 1:00 平均等級 | 6.80 | 8.00 |
| 2:00 平均等級 | 12.87 | 13.33 |
| 1:00 平均擊倒數 | 89.73 | 123.07 |
| 前半／後半每分鐘平均升級 | 6.90／2.90 | 5.87／3.33 |
| 通關 | 15／15 | 15／15 |

| 第三輪通關樣本 | 最快 | 第 25 百分位 | 中位數 | 第 75 百分位 | 最慢 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 標準 15／15 | 10:36.77 | 10:46.41 | 10:52.63 | 10:59.33 | 11:13.05 |
| 慢反應 15／15 | 10:30.48 | 10:43.76 | 10:54.42 | 11:05.00 | 11:33.50 |

慢反應基準為 11／15 通關。第三輪 30 場勝局均親自擊倒三名頭目。慢反應樣本的首升範圍為 8.47–16.02 秒，有一局超過 15 秒。此分布來自自動操作。

| 報告 | 重跑指令 |
| --- | --- |
| [標準基準](../_codex/test/replay-rev1-before.json) | `node tools/replay-check.cjs replay-rev1-before.json --revision=b58124e` |
| [標準重播](../_codex/test/replay-rev1-after.json) | `node tools/replay-check.cjs replay-rev1-after.json` |
| [慢反應基準](../_codex/test/replay-rev1-casual-before.json) | `node tools/replay-check.cjs replay-rev1-casual-before.json --revision=b58124e --casual` |
| [慢反應重播](../_codex/test/replay-rev1-casual-after.json) | `node tools/replay-check.cjs replay-rev1-casual-after.json --casual` |

### 瀏覽器驗收

以 `tools/headless-check.ps1 -Node <既有 Node 路徑> -NoChromeSandbox` 從 `file://` 測試三種尺寸。每個尺寸更新 15 張截圖。測試沿用離線的 Chrome 設定檔及暫存目錄，頁面 Console 與 Chrome 行程的 Windows 診斷分開記錄。

| 視窗尺寸 | 通過 | 頁面 Console 錯誤／警告 | 自然首升 | 2× FPS | 2× 密集戰場 FPS |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1280 × 800](../_codex/test/desktop-report.json) | 37 | 0／0 | 12.00 秒 | 60.00 | 59.98 |
| [390 × 844](../_codex/test/portrait-report.json) | 36 | 0／0 | 10.35 秒 | 60.00 | 60.01 |
| [844 × 390](../_codex/test/landscape-report.json) | 36 | 0／0 | 10.35 秒 | 60.00 | 59.99 |

1×、1.5×、2× 的平均更新步數分別約為每幀 1、1.5、2，三檔均使用固定 1/60 秒並每幀繪製一次。測試涵蓋六步上限與超額時間捨棄、連續達上限觸發自動畫質降低、2× 投射物碰撞、暫停／升級／寶箱／切頁凍結、實際擊倒能量、30%／60%／90% 換場、100% 勝利、無盡頭目、舊存檔遷移與速度保存。遊戲及 Node 測試的 12 支 JavaScript 均通過 `node --check`。兩種手機尺寸以桌面 Chrome 模擬，實機效能及 iOS Safari 音訊仍待量測。

## 審查紀錄 第四輪（雙模式）

### 玩法與切換

標題的選角畫面可點按模式卡，也可用 Tab 聚焦，以方向鍵切換。選擇會立即儲存。每局使用開局時選定的規則，可從暫停選單或結算返回標題切換。HUD 和暫停畫面顯示模式，結算與標題紀錄依模式更新。

| 項目 | 經典時間制 | 除錯能量制 |
| --- | --- | --- |
| 波次 | 隨戰鬥時間推進 | 依累積能量與時間下限推進 |
| 藍色當機畫面／殭屍程序／生產環境爆炸 | 5:00／10:00／15:00 | 30%／60%／90% |
| 勝利 | 擊倒 15:00 的最終頭目 | 擊倒最終頭目並補滿能量至 100% |
| 無盡 | 每隔 5 分鐘出現更強的頭目 | 每輪重新累積能量並迎戰更強的頭目 |
| 紀錄 | 最久存活、最多擊倒 | 最高能量、最快通關、最久存活、最多擊倒 |

兩種模式共用提早生成的首波、開局四隻小蟲、首次選卡的武器優先、前五級經驗與 1×／1.5×／2× 固定步長。經典時間制把首分鐘基本生成率調為每秒 2.10 名，60 秒後沿用 `9804624` 的時間波次表。菁英、包圍、敵人生命成長、8:00–10:00 的晶片經驗衰減與武器數值也沿用該版。除錯能量制沿用第三輪的能量表、波次與後段經驗規則。

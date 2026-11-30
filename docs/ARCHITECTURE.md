# 遊戲模組契約

所有檔案經由 `index.html` 的傳統 script 依序載入。各模組只掛載自己的 API 到 `window.AOS`。只有 `main.js` 會啟動遊戲。畫布 `#world` 覆蓋視窗，DOM 介面細節由 `#ui` 承載。無網路、外部素材、建置或安裝需求。

## 執行與資料

- `Game` 擁有狀態、存檔、固定步長（秒）、輸入及畫布，並定義 `window.__game`。模組以方法呼叫交換事件，依賴在啟動後解析。流程為計時、輸入移動、敵人行為、更新格網、武器更新、碰撞與拾取。
- `AOS.Pool(capacity)` 提供 `use(initialFields)`（池滿傳回 null）、`items` 活動陣列、`remove(entity)`、`clear()`。單位死亡立即移除，刪除會交換活動陣列的尾項。走訪可刪除的陣列用逆序，或先複製目標清單。超出視窗的世界座標允許為負數。
- `g.grid` 為空間格網。 `g.grid.query(x,y,r,out)` 會清空 out，再填入附近格子裡的存活敵人。呼叫端自行做精確半徑判定，巢狀查詢用不同的 out。
- `g.player` 包含 `x,y,r,hp,maxHp,level,xp,nextXp,weapons,passives,stats,invuln,face`。武器是以 ID 當鍵的物件，每項為 `{level,evolved,cd,angle}`，各武器可附加欄位。被動是 `{[id]: level}`。 `stats` 含 `speed,attack,haste,area,pickup,regen,xp,crit,duration`，其中 haste 為攻擊頻率倍率，area、attack、xp、duration 為倍率，pickup 為世界距離，crit 為機率。 `g.charIndex` 為 0–4。
- `g.time` 為存活秒數，`g.dt` 固定為 1/60，`g.camera` 含世界中心座標 x/y，`g.width / g.height` 為 CSS 像素，`g.zoom` 為世界至 CSS 像素的比例。 `g.enemyPool.items` 及 `g.gems.items` 是敵人與拾取物。敵人共用欄位 `id,type,x,y,r,hp,maxHp,hit,elite,boss,face`；拾取物 `x,y,value,type`，type 為 gem / coffee / magnet / chest。
- 共用 `g.damage(enemy,amount,weaponId,knockback=0)` 回傳實際傷害。 `g.hurt(amount)` 套用受傷。 `g.spawnLoot(type,x,y,value=1)` 產生拾取物。 `g.effect(kind,x,y,color,count=8)`、`g.sound(name,value)`、`g.discover(group,id)`、`g.announce(title,subtitle,duration)` 處理回饋。敵人防護與擊殺由 Game 收尾。
- `g.effects` / `g.numbers` 各為池。粒子欄位 `kind,x,y,vx,vy,life,maxLife,color,size`，飄字 `x,y,life,maxLife,text,color,crit`。 `g.settings` 為目前生效設定。 `g.state` 為 title/playing/levelup/paused/gameover/victory。

## 渲染與武器

- `AOS.Art` 提供 `floor(ctx,g)`、`player(ctx,p,charIndex,t)`、`enemy(ctx,e,t)`、`loot(ctx,item,t)`、`effects(ctx,g)`、`overlay(ctx,g)`、`title(ctx,g)`。前五項已套用世界轉換，overlay/title 使用 CSS 像素。 `bot(ctx,index,x,y,size,t)`、`icon(ctx,id,x,y,size)` 使用中心座標且供 UI 呼叫。Canvas 繪製不修改實體狀態。
- `AOS.WeaponDefs` 為物件，鍵依序為 `code,coffee,sticky,pulse,firewall,laser,cloud,merge,keyboard,drone,recycle`。每筆 `{id,name,description,color,passive,evolution,evolutionDescription,levels}`，levels 為從第一級到第八級的說明陣列。每把武器使用獨立的機制，共享投射物與視效池。
- `AOS.Weapons.init(g)` 初始化池，`update(g,dt)` 每幀執行，`draw(ctx,g)` 在世界座標、畫完地板之後執行。主程式敵人渲染於武器之上。武器自行管理發射物與接觸間隔，禁止使用 UI 或更動遊戲狀態。
- `AOS.Passives` 紀錄 `mech,screen,network,backup,mouse,overtime,fan,cache,focus` 的介面說明與數值。 `AOS.Upgrades` 提供角色資料 `AOS.Characters`、產生候選、套用選擇、重算數值。
- `AOS.Enemies` 擁有普通種、菁英、頭目、敵方投射物、預警更新與繪製。 `AOS.EnemyDefs` 給 UI 欄位 `{id,name,description,color}`。敵人 ID 為 `bug,ghost,syntax,leak,leakling,loop,popup,spam,crash,blue,zombie,prod`。敵人死亡回呼 `AOS.Enemies.onDeath(g,enemy)` 須在池移除後執行。

## 介面、存檔與控制

- `AOS.UI.init(g,root)` 回傳 `{render(),update(),openShop(),key(event)}`。render 在狀態變化時執行，update 用於 HUD、計數與動畫。UI 呼叫 Game 方法 `start, pause, resume, toTitle, choose(index), reroll, skip, banish(index), continueEndless, changeSetting(key,value), purchase(id), unlock(index), resetSave, dismissTutorial, sound`。Enter/Esc 導覽由 UI.key 消化，成功時回 true。主程式負責遊戲鍵、單獨處理 Esc/P 暫停、1–4 選卡以及觸控。 `banish(index)` 移除本局候選並扣一次封印。UI 可先切換挑選封印模式。
- `g.choices` 為 `{kind,id,name,description,level,color,icon}` 陣列。kind 為 weapon / passive / evolution / heal / coins。 `g.reward` 為 level / chest。 `g.tools` 含 reroll, skip, banish 剩餘次數。 `g.chestAnim` 為開箱起始時的 performance.now()，一般升級為 0。暫停可由 playing 或 levelup 進入，`g.resumeState` 紀錄返回的畫面。
- `AOS.Characters` 陣列每筆 `{name,role,weapon,trait,color,cost}`。 `AOS.Shop` 陣列每筆 `{id,name,description,max,cost}`，cost 為第一級成本，再乘（已擁有等級 + 1）。
- `g.save` 結構 `{version,points,record:{time,kills},perks:{},unlocked:[],seen:{weapons:[],passives:[],enemies:[],evolutions:[]},settings:{},tutorialSeen}`。settings 鍵為 `muted,sfx,music,shake,numbers,quality,joystick,fps`，音量 0–1，quality auto/high/low，joystick floating/fixed，其他布林。
- `g.kills`、`g.earned`、`g.weaponDamage`（武器 ID 對應傷害）、`g.newRecord`、`g.endless`、`g.fps`、`g.boss`、`g.announcement`（title/subtitle/until，until 為 performance.now() 時基）及 `g.tutorial` 供 UI 讀取。
- `AOS.Audio` 提供 `unlock()`、`play(name,value)`、`update(settings,state)`，音效 ID 為 click, shoot, hit, die, gem, level, hurt, warning, win, chest, revive。
- `window.__game` 公開指定測試 hooks，支援 file:// 以及網址查詢參數。測試 hook 可直接試用角色，正常標題選單遵循商店解鎖規則。

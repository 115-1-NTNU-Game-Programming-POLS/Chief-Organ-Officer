# Chief Organ Officer

在一個細胞裡，扮演沿微管搬運貨物的馬達蛋白（驅動蛋白或動力蛋白），用溶酶體、泛素與自噬體等細胞內真實存在的成分驅離入侵者，每次細胞決策都是一次「向未來借能量」的選擇，目標是撐得越久越好。

國立臺灣師範大學「遊戲程式設計」（115-1）第七組的專題，由前作《人體股份有限公司》（Body Inc.）改版而來。世界觀、角色設定與已查證的衛教內容沿用，美術改為全程式生成、不使用圖檔，玩法由探索冒險改為肉鴿割草：每局重新開始、靠隨機的三選一組出不同構築，玩家只負責移動，武器自動攻擊並成群驅離大量敵人（類似 Vampire Survivors 與 Brotato）。

## 狀態

可玩的最小原型，已部署在 https://115-1-ntnu-game-programming-pols.github.io/Chief-Organ-Officer/ 。目前已有：只用 WASD 或方向鍵移動、五把自動攻擊的細胞成分武器、兩把代價很大的強力武器（發炎體與整合壓力反應）、六項自動施放的勤務、七種敵人、隨機的腸道環境事件（進食、腸液湧動、膽汁、產氣）、經驗結晶與三選一的升級、每 5 次升級出現一次的細胞決策（決策卡、透支、蛋白質聚集體與休息點）、隨時間遞增的無盡難度，以及局末的倒下調查報告、本機最佳紀錄、用養成點數購買永久強化的能力養成，與完全程序化合成的音效（可靜音）。尚未有：全球排行榜。第 10 分鐘會有 Boss 巨型病毒，之後每 5 分鐘一隻更強的變體。

在本機執行：安裝 Node.js 22.18 以上（工具腳本直接執行 TypeScript 檔案）之後，在專案資料夾執行 `npm install` 與 `npm run dev`。`npm run verify` 會依序執行型別檢查、測試、模擬層邊界檢查、建置與建置體積預算檢查。`node tools/sim/headless.ts` 以無頭機器人跑數局模擬，用於平衡調整。

## 文件

[docs/design.md](docs/design.md) 是遊戲設計文件，內容包括一局的流程、武器與勤務、升級與細胞決策的兩層升級、透支與反撲、決策卡範例、細胞內部的場景、馬達蛋白角色與後續角色、局外成長與待決風險。文件中的知識句與名稱的來源與限制記在 [docs/factcheck.md](docs/factcheck.md)，環境事件仍是腸道版，尚未改寫。

[docs/design-cell.md](docs/design-cell.md) 是把主角換成馬達蛋白、整個世界搬進細胞內的設計提案，尚待確認，確認前以設計文件為準。

[docs/balance.md](docs/balance.md) 記錄用無頭機器人做平衡量測的方法、結果與限制。

[docs/factcheck.md](docs/factcheck.md) 記錄遊戲內衛教與免疫學文字的查證結果與待確認項目，內容引用前作的查證表，並補查本作新增的句子。

[docs/tech.md](docs/tech.md) 是技術選型文件，內容包括 Three.js 加 TypeScript 加 Vite 的渲染路線、模擬與渲染的分層、畫質分級與光照預算、GitHub Pages 部署限制，以及尚待基準測試驗證的項目。

## 前作

前作《人體股份有限公司》的程式、設計文件與衛教查證表在 [body-inc](https://github.com/115-1-NTNU-Game-Programming-POLS/body-inc)，可線上試玩：https://115-1-ntnu-game-programming-pols.github.io/body-inc/ 。

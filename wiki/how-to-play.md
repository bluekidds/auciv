---
title: How to play · 怎麼玩
type: overview
status: current
updated: 2026-12-01
sources: [web/js/ext/tutorial/index.js, web/js/ext/game/rules.js, docs/GAME_DESIGN.md]
---

# How to play · 怎麼玩

New here? Press **🎓 Tutorial** in the top bar for a one-minute guided tour. Open the game with the flag
(**Play**) and a guide walks you through your first turns. 第一次來？按頂列的 **🎓 教學** 看一分鐘導覽；按旗子進入遊戲後，指南會帶你走完前幾回合。

## Explore the map

| Do | How |
|---|---|
| Pan / zoom | Drag, scroll or pinch; double-click zooms in on a spot |
| City screen | Click a city banner |
| State statistics | Click any land |
| Lenses | Pick one in the lens dock (bottom). It colours ~2,400 suburbs and towns by income, rent, age, land cover… |
| Search | Press `/` and type a city, suburb, wonder or resource |
| Controls | Press `?` · music on/off `M` · language EN / 中 |

## Founders: the game

You lead a real Australian city for **30 turns** and race **rival colonies** (2 on Easy, 3 otherwise) that start in other big cities. Each turn your settlements work the best claimed tiles within 2 hexes and fill the treasury. Your starting state gives a **trait** (NSW First Port, VIC Gold Rush, QLD Sunshine State, WA Iron Frontier, SA Free Settlers, TAS Island Haven, NT Top End, ACT Seat of Government).

**Five yields** (each is a real statistic, see [yields](concepts/yields.md)):

- **Food** feeds citizens (2 each per turn) and grows settlements.
- **Production** founds settlements and builds projects.
- **Gold** pays for emergencies, rush-buys at double price.
- **Science** researches advances.
- **Culture** claims new land.

**A turn, step by step**

1. **Claim** a tile: click a tile next to your border, click it again (or press *Claim*). Costs Culture (or twice that in Gold).
2. **Research** an advance with Science: it boosts a yield or protects you from a hazard.
3. **Found** a settlement on a tile you own at least 3 hexes from the others (Food + Production).
4. **Grow** settlements with Food and **build** projects with Production.
5. **End turn**.

**Rivals** colour the map with their own borders. Their land is closed to you: you can **annex** a border tile for 3× the Culture (not next to their towns), and that makes them hostile. Hostile colonies annex your border land back. A **truce** from an envoy event stops it for a while.

**Charters**: pick one of two short goals (more land, citizens, a new town, an advance, public works, coast, outgrowing a rival) and meet it within 5 turns for a reward and +15 score.

**Choice events**: a gold strike, a bumper season, a migrant ship, the agricultural show, an expedition, visiting scholars, the railway question, envoys at the border. Each offers two options with a trade-off.

**Hazards** come from the real land under you: bushfire in dry woodland, floods by rivers and wetlands, drought on farmland, storms on the coast. When one strikes, **Respond** with Gold for mild harm or **Endure** it for full harm. You must decide before ending the turn.

**Winning**: hold 100 tiles (Frontier), research every advance (Knowledge), earn 800 Culture (Heritage) or reach 45 citizens (Growth). If a rival reaches 100 tiles or 45 citizens first, you lose. Otherwise your score after 30 turns earns a laurel (gold 1,100, silver 850, bronze 600) and a place in the colony rankings. The game autosaves; *Save* / *Load* keep one extra slot.

## 遊戲：拓荒者

你帶領一座真實的澳洲城市發展 **30 回合**，和從其他大城市出發的**敵對殖民地**（簡單 2 個，其他 3 個）搶地盤。起始州會給你一項**特性**，例如新南威爾斯的「第一港」、維多利亞的「淘金熱」。每回合，聚落會耕作周圍 2 格內最好的已佔領地塊，替國庫帶來收入。

**五種產出**：糧食養活居民（每人每回合 2）並讓聚落成長；生產力用來建立聚落和興建建設；金幣用來應急，也能用雙倍價格直接購買；科學用來研究技術；文化用來佔領新土地。

**每回合怎麼做**

1. **佔領**：點選緊鄰邊界的地塊，再點一次（或按「佔領」）。花文化，或雙倍金幣。
2. **研究**：花科學研究技術，提高產出或抵禦天災。
3. **建立聚落**：選一塊你擁有、距離其他聚落至少 3 格的地塊（花糧食和生產力）。
4. 用糧食讓聚落**成長**，用生產力**興建**建設。
5. **結束回合**。

**敵對殖民地**用自己的顏色標示邊界，他們的土地不能直接佔領，只能花 3 倍文化**併吞**邊界地塊（緊鄰對方城鎮的不行），而且會讓對方轉為敵對、反過來搶你的地。邊境使節事件可以簽**停戰**。

**特許狀**：從兩個短期目標中選一個，5 回合內達成就有獎勵，另加 15 分。

**抉擇事件**：發現金礦、大豐收、移民船、農業博覽會、內陸探險、學者來訪、鐵路議題、邊境使節，每個都有兩個各有取捨的選項。

**天災**來自真實的土地：乾燥林地有叢林大火，河川和濕地旁會淹水，農地會乾旱，海岸有風暴。天災來時，花金幣**應變**只受輕微損害，**硬撐**則承受全部損害；結束回合前必須先決定。

**勝利條件**：擁有 100 個地塊（拓疆）、研究完所有技術（知識）、累計 800 文化（文化），或居民達到 45 人（人口）。如果對手先擁有 100 個地塊或 45 位居民，你就輸了。否則 30 回合後依分數頒發桂冠（金 1,100、銀 850、銅 600），並列出殖民地排名。遊戲會自動存檔，「儲存／讀取」另有一個存檔欄位。

See also: [founders-game-mode](decisions/founders-game-mode.md) for the design reasons.

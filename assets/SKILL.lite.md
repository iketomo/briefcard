---
name: briefcard-lite
description: チャット内で数値・比較・戦略・工程などを図解化するときに参照するBriefCard超軽量インデックス（全38型）。MCPの get_visual_schemas → render_visual_template で純JSON一発描画し、明示指定された案件フォルダへ再利用コピーも自動保存する。
---

# BriefCard 超軽量ガイド（全38型）

現在のユーザー既定カラーセット: `paper`（色変更・カスタムHEX・自作プリセット・案件保存はBriefCard側が自動適用）。

## 最短2手ワークフロー（0秒機械処理）
1. 文章を構成する段階で下のメニューから適した型IDを1〜複数個ピンポイントで選び、`get_visual_schemas({ templateIds: [...] })` で必要なJSONフォーマットだけを1回で取得する。
2. 取得した構造に沿ってデータ（`headline` 強調は `{{primary:...}}` / `{{secondary:...}}`、長文は `{text, medium, short}` 可変）を純JSONで組み立て、`render_visual_template`（複数は `render_visual_batch`）へ渡す。
   - 案件・分析フォルダへ残したい場合のみ `saveToDir` にそのフォルダ絶対パスを渡すと `<案件フォルダ>/briefcard-files/` 配下へ再利用HTMLと一覧 `index.html` が保存される。
3. 返却された `::orca-visual{file="..." title="..."}` 行を返信の単独行（コードブロック外）にそのまま貼る。

[BriefCard 全38型 選択メニュー]
- 数値・財務: 01-kpi-hero(KPI主役数値), 02-rank-bars(順位・シェア棒), 03-bridge-delta(増減ウォーターフォール), 04-mix-breakdown(100%構成比), 31-driver-equation(KPI因数分解式), 32-money-sankey(お金のサンキー流), 34-runway-ladder(資金繰り・返済の崖), 38-target-pace(目標進捗ブレット)
- 推移・変化: 05-trend-steps(時点推移・折れ線), 07-before-after(変革ビフォーアフター), 08-funnel-drop(歩留まりファネル), 09-timeline-alert(重要日程・期限), 33-roadmap-lanes(並行ガント工程), 37-gap-trend(2系列開き・逆転)
- 比較・ポジショニング: 06-versus-compare(2〜3社対比), 10-quadrant-map(4象限マップ), 11-tier-pricing(料金プラン階段), 12-score-card(多軸スコア評価), 36-cohort-heatmap(コホート濃淡表)
- 構造・ビジネスモデル: 13-flywheel-loop(成長循環ループ), 14-value-chain(工程・価値連鎖), 15-layer-stack(階層アーキテクチャ), 16-pillars-grid(事業ポートフォリオ柱)
- 判断・分析・リスク: 17-pros-cons(賛否・強気vs懐疑), 18-reality-gap(公称vs実態ギャップ), 19-decision-tree(YES/NO判断分岐), 20-risk-domino(リスク波及ドミノ), 35-sensitivity-tornado(感応度トルネード)
- ストーリー・要約・実務: 21-story-stepper(紙芝居モーション), 22-check-matrix(○△×比較表), 23-action-playbook(優先度別打ち手), 24-punch-quote(結論パンチカード)
- 戦略フレームワーク・高機能表: 25-positioning-bubble(戦略バブル配置), 26-swot-matrix(SWOT等2×2戦略), 27-five-forces(5フォース圧力), 28-bcg-portfolio(PPM資金還流), 29-strategy-canvas(価値曲線比較), 30-smart-table(3幅可変比較表)

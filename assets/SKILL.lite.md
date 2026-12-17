---
name: briefcard-lite
description: 数値・比較・推移・構造・戦略・手順・メリット/リスク・分析を含む回答で、ユーザー指定がなくても積極的に図解カードを1〜2枚添えるBriefCard超軽量インデックス（全48型）。get_visual_schemas → render_visual_template / render_visual_batch で純JSON一発描画。
---

# BriefCard 超軽量ガイド（全48型）

現在のユーザー設定: カラー `paper` / カード出現頻度 `balanced`（標準（バランス））。色変更・カスタムHEX・自作プリセット・案件保存はBriefCard側が自動適用。

## いつ出すか（出現頻度ルール）
- 数値・比較・推移・構造・手順・意思決定・メリット/リスク・企業や市場の分析を含む回答では、ユーザーから図解の指定がなくても積極的に1〜2枚のBriefCard図解を添える。
- 論点が2つ以上あるときは render_visual_batch で1回にまとめて生成し、本文中の該当箇所へ ::orca-visual を差し込む。1〜2文の挨拶・一言確認のみの場合は不要。

## 最短2手ワークフロー（0秒機械処理）
1. 文章を構成する段階で下のメニューから適した型IDを1〜複数個ピンポイントで選び、`get_visual_schemas({ templateIds: [...] })` で必要なJSONフォーマットだけを1回で取得する。
2. 取得した構造に沿ってデータ（`headline` 強調は `{{primary:...}}` / `{{secondary:...}}` / `{{neutral:...}}`、長文は `{text, medium, short}` 可変）を純JSONで組み立て、`render_visual_template`（複数は `render_visual_batch`）へ渡す。
   - 案件・分析フォルダへ残したい場合のみ `saveToDir` にそのフォルダ絶対パスを渡すと `<案件フォルダ>/briefcard-files/` 配下へ再利用HTMLと一覧 `index.html` が保存される。
3. 返却された `::orca-visual{file="..." title="..."}` 行を返信の単独行（コードブロック外）にそのまま貼る。

[BriefCard 全48型 選択メニュー]
- 数値・財務: 01-kpi-hero(KPI主役数値), 02-rank-bars(順位・シェア棒), 03-bridge-delta(増減ウォーターフォール), 04-mix-breakdown(100%構成比), 31-driver-equation(KPI因数分解式), 32-money-sankey(お金のサンキー流), 34-runway-ladder(資金繰り・返済の崖), 38-target-pace(目標進捗ブレット), 39-stacked-trend(期間別積み上げ推移), 41-multi-period-pl(多期P/L・収支表)
- 推移・変化: 05-trend-steps(時点推移・折れ線), 07-before-after(変革ビフォーアフター), 08-funnel-drop(歩留まりファネル), 09-timeline-alert(重要日程・期限), 33-roadmap-lanes(並行ガント工程), 37-gap-trend(2系列開き・逆転)
- 比較・ポジショニング: 06-versus-compare(2〜3社対比), 10-quadrant-map(4象限マップ), 11-tier-pricing(料金プラン階段), 12-score-card(多軸スコア評価), 36-cohort-heatmap(コホート濃淡表), 40-grouped-bars(複数候補グループ棒)
- 構造・ビジネスモデル: 13-flywheel-loop(成長循環ループ), 14-value-chain(工程・価値連鎖), 15-layer-stack(階層アーキテクチャ), 16-pillars-grid(事業ポートフォリオ柱), 42-io-pipeline(入出力連携パイプライン), 43-hub-integration(ハブ&スポーク構成図)
- 判断・分析・リスク: 17-pros-cons(賛否・強気vs懐疑), 18-reality-gap(公称vs実態ギャップ), 19-decision-tree(YES/NO判断分岐), 20-risk-domino(リスク波及ドミノ), 35-sensitivity-tornado(感応度トルネード), 44-boundary-gate(権限境界・関所フロー), 47-troubleshoot-map(症状→原因→対処早見), 48-ops-impact-guide(操作別・影響範囲早見)
- ストーリー・要約・実務: 21-story-stepper(紙芝居モーション), 22-check-matrix(○△×比較表), 23-action-playbook(優先度別打ち手), 24-punch-quote(結論パンチカード), 45-howto-steps(番号付き手順ガイド), 46-do-dont-checklist(OK/NG安全チェック)
- 戦略フレームワーク・高機能表: 25-positioning-bubble(戦略バブル配置), 26-swot-matrix(SWOT等2×2戦略), 27-five-forces(5フォース圧力), 28-bcg-portfolio(PPM資金還流), 29-strategy-canvas(価値曲線比較), 30-smart-table(3幅可変比較表)

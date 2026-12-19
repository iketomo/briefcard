# BriefCard for Orca (`v0.2.3`)

![BriefCard — How it works in Orca Chat](assets/demo.gif)

## Quick Start (English)

Turn long chat replies into clean, easy-to-read visual cards right inside Orca Chat.

- **48 ready-made templates**: KPI cards, bar charts, flows, pipelines, how-to guides, troubleshooting cards, 2x2 maps, SWOT, tables, and more.
- **6 color themes in 1 click**: High-contrast light paper style that works cleanly in dark mode and fits Phone, Fold, and PC screens with zero scrolling.
- **3 card frequency modes (`minimal` / `balanced` / `proactive`)**: Control how proactively AI attaches visual cards right from Settings.
- **100% offline & private**: Zero cloud servers, zero tracking, MIT free.

```bash
orca plugin install iketomo/briefcard
```

Or in Orca: **Settings → Plugins → Add plugin → From a Git URL…** → `https://github.com/iketomo/briefcard#v0.2.3`

To update later: click **Update** in **Settings → Plugins** or run `orca plugin update iketomo.briefcard` (Orca only asks to re-confirm when a release adds new capabilities or settings).

---

Orcaチャット向けの検証済みインラインHTML図解 **48型** ＋ **6色カラーパレット** を同梱し、AIの超軽量選定からチャット描画・案件フォルダへの再利用保存（`briefcard-files/`＋一覧 `index.html`）まで完結できる、**完全オフライン・外部通信ゼロ・npm依存ゼロ**のOrcaプラグインです。

> **English Summary**: BriefCard brings 48 verified responsive inline HTML visual templates (mobile 320px / foldable 540px / desktop 760px) and 6 curated color palettes into Orca Chat via a local MCP server (`briefcard`), sidebar gallery/settings panel, safe declarative JSON presets, and optional lightweight agent skill (`SKILL.lite.md`). 100% offline — zero external telemetry or network calls.

## 主な機能

1. **カラーセット＆出現頻度＆カスタムHEX設定（即座に反映）**
   - 6つの標準カラーセット（`paper` / `navy` / `emerald` / `warm` / `editorial` / `mono`）に加え、**カードの出現頻度（`控えめ` / `標準` / `積極的：1要点1枚・3〜6枚`）**・主色/強調色/背景色のHEX上書き・無音モーションON/OFFを管理パネルからワンクリックで設定できます。
2. **ライブギャラリー（アイコン一覧＋3幅自動切替プレビュー）**
   - サイドバーから全48型＋自作プリセットを検索・カテゴリ絞り込みでき、スマホ（320px）・折りたたみ（540px）・PC（760px）の3幅でリアルタイムプレビュー、JSON・指示プロンプト・HTML保存が可能です。
   - **ダークテーマ＆スマホ自動最適化済み**：チャット背景が暗くても見やすい上質紙カード基調に加え、全48型で1行省略（`...`）を廃止し、狭い画面では自動縮小・折り返しで文字切れを防ぎます。
3. **AIエージェント主導の自作プリセット追加（安全JSON方式）**
   - 「自作プリセット」タブの依頼文をAIへ渡すだけで、検証済み内蔵48型をベースにした専用プリセット（ID・ベース型・色設定・サンプルJSONデータ）を生成・取り込みできます。任意HTML/スクリプトの追加や実行は行わない安全な設計です。
4. **超軽量AI連携・ローカルMCPサーバー（`briefcard`）**
   - MCP接続時に約1,400文字前後の軽量選定メニューと出現頻度ルールを共有し、AIは `get_visual_schemas` → `render_visual_template` / `render_visual_batch` でJSONを差し替えるだけで描画できます。
   - 起動時にMCP説明書を自動で読まないエージェント向けに、`SKILL.lite.md` をワンクリックで配置する初期セットアップも備えています（設定変更時は導入済みスキルも自動同期）。
5. **案件フォルダへの明示保存（`briefcard-files/`）**
   - `saveToDir` で保存先フォルダを明示指定したときだけ、`<案件フォルダ>/briefcard-files/` 配下に日付付きHTMLと一覧ページ `index.html`（iframe `sandbox` 隔離付き）を生成します。OSシステム領域・ユーザーホーム直下・隠し設定フォルダ・ボット管理ホームへの保存はブロックされます。
6. **完全オフライン・端末内ローカル履歴のみ**
   - Orcaプラグイン掲載ポリシーに完全準拠し、**外部サーバーへの送信・テレメトリ収集は一切行いません**。設定パネルでは端末内だけの利用回数を確認・リセットできます。

## テンプレート一覧（全48型）

- **数値・財務（10型）**：`01-kpi-hero`, `02-rank-bars`, `03-bridge-delta`, `04-mix-breakdown`, `31-driver-equation`, `32-money-sankey`, `34-runway-ladder`, `38-target-pace`, `39-stacked-trend`, `41-multi-period-pl`
- **推移・変化（6型）**：`05-trend-steps`, `07-before-after`, `08-funnel-drop`, `09-timeline-alert`, `33-roadmap-lanes`, `37-gap-trend`
- **比較・ポジショニング（6型）**：`06-versus-compare`, `10-quadrant-map`, `11-tier-pricing`, `12-score-card`, `36-cohort-heatmap`, `40-grouped-bars`
- **構造・ビジネスモデル（6型）**：`13-flywheel-loop`, `14-value-chain`, `15-layer-stack`, `16-pillars-grid`, `42-io-pipeline`, `43-hub-integration`
- **判断・分析・リスク（8型）**：`17-pros-cons`, `18-reality-gap`, `19-decision-tree`, `20-risk-domino`, `35-sensitivity-tornado`, `44-boundary-gate`, `47-troubleshoot-map`, `48-ops-impact-guide`
- **ストーリー・要約・実務（6型）**：`21-story-stepper`, `22-check-matrix`, `23-action-playbook`, `24-punch-quote`, `45-howto-steps`, `46-do-dont-checklist`
- **戦略フレームワーク・高機能表（6型）**：`25-positioning-bubble`, `26-swot-matrix`, `27-five-forces`, `28-bcg-portfolio`, `29-strategy-canvas`, `30-smart-table`

## 権限とファイルアクセス

- **Orca権限**: `settings:own`（設定の読み書き）、`storage:own`（プリセット・お気に入り・端末内履歴の保存）、ローカルMCPサーバー登録（`briefcard`）、バックグラウンドワーカー（`trusted-worker`：OSユーザー権限で動作し、シークレットや外部通信にはアクセスしません）
- **ファイル読み書き範囲**:
  - プラグイン状態・MCP設定同期：`~/.config/briefcard-orca/` 配下（`runtime-state.json`, `SKILL.lite.md`, `mcp-usage.json`）
  - 初期セットアップ／設定ボタン押下時のみ：`~/.gemini/config/skills/briefcard-lite/SKILL.md`
  - チャット描画HTML：`ORCA_CHAT_SCRATCH_DIR` 配下のみ
  - 再利用アーカイブ：`saveToDir` 明示指定時かつ安全な案件フォルダ配下のみ（`<案件フォルダ>/briefcard-files/`）

## 開発・型チェック

```bash
orca plugin types .
npx tsc -p . --noEmit
orca plugin validate . --json
orca plugin test . --json
node --test mcp/server.test.mjs
```

> `.orca/types/` は `.gitignore` 対象のため、クローン直後に型チェックを行う場合は `orca plugin types .` を実行してください。

## Support Policy / サポート方針

- **Feature & template requests**: Welcome via [GitHub Issues](https://github.com/iketomo/briefcard/issues) (best-effort only; individual replies or implementation are not guaranteed).
- **Pull Requests / Discussions / Wiki**: Closed (external PRs are not accepted). Shared as-is under the MIT License.

- **要望・テンプレート案**：[GitHub Issues](https://github.com/iketomo/briefcard/issues) からお気軽にどうぞ（個別返信や実装のお約束はできませんが、今後の改善の参考にします）。
- **Pull Request・Discussion・Wiki**：受付を閉じています（外部からのPR取り込みは行いません）。MITライセンスのもと現状のまま公開しています。

## Author

**Tomohiro Ikeda（いけとも）** — CEO, Workstyle Evolution Inc.（株式会社Workstyle Evolution 代表取締役）

- 起業9社・うち4社をM&Aでイグジット後、企業100社以上へのAI導入・研修・顧問およびAIエージェント実装を支援
- 著書『ChatGPT最強の仕事術』『Gemini 最強のAI仕事術』『Claude 最強のAI自動化術』など多数
- YouTube「いけともch（チャンネル）」運営（登録者20万人超）

## License

MIT

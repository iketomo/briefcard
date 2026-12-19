#!/usr/bin/env node
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = path.resolve(__dirname, '..')
const realpathNative = fs.realpathSync.native ? fs.realpathSync.native.bind(fs) : fs.realpathSync.bind(fs)

const THEME_KEYS = [
  'bg',
  'card',
  'ink',
  'sub',
  'line',
  'tagBg',
  'primary',
  'primarySoft',
  'secondary',
  'secondarySoft',
  'track',
  'muted',
]
const THEME_KEY_SET = new Set(THEME_KEYS)
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
const SAFE_OUTFILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.html$/
const ARCHIVE_FOLDER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
const MAX_HTML_BYTES = 512 * 1024
const VISUAL_FREQUENCIES = new Set(['minimal', 'balanced', 'proactive'])

const COMPACT_HINTS = {
  '01-kpi-hero': 'KPI主役数値',
  '02-rank-bars': '順位・シェア棒',
  '03-bridge-delta': '増減ウォーターフォール',
  '04-mix-breakdown': '100%構成比',
  '05-trend-steps': '時点推移・折れ線',
  '06-versus-compare': '2〜3社対比',
  '07-before-after': '変革ビフォーアフター',
  '08-funnel-drop': '歩留まりファネル',
  '09-timeline-alert': '重要日程・期限',
  '10-quadrant-map': '4象限マップ',
  '11-tier-pricing': '料金プラン階段',
  '12-score-card': '多軸スコア評価',
  '13-flywheel-loop': '成長循環ループ',
  '14-value-chain': '工程・価値連鎖',
  '15-layer-stack': '階層アーキテクチャ',
  '16-pillars-grid': '事業ポートフォリオ柱',
  '17-pros-cons': '賛否・強気vs懐疑',
  '18-reality-gap': '公称vs実態ギャップ',
  '19-decision-tree': 'YES/NO判断分岐',
  '20-risk-domino': 'リスク波及ドミノ',
  '21-story-stepper': '紙芝居モーション',
  '22-check-matrix': '○△×比較表',
  '23-action-playbook': '優先度別打ち手',
  '24-punch-quote': '結論パンチカード',
  '25-positioning-bubble': '戦略バブル配置',
  '26-swot-matrix': 'SWOT等2×2戦略',
  '27-five-forces': '5フォース圧力',
  '28-bcg-portfolio': 'PPM資金還流',
  '29-strategy-canvas': '価値曲線比較',
  '30-smart-table': '3幅可変比較表',
  '31-driver-equation': 'KPI因数分解式',
  '32-money-sankey': 'お金のサンキー流',
  '33-roadmap-lanes': '並行ガント工程',
  '34-runway-ladder': '資金繰り・返済の崖',
  '35-sensitivity-tornado': '感応度トルネード',
  '36-cohort-heatmap': 'コホート濃淡表',
  '37-gap-trend': '2系列開き・逆転',
  '38-target-pace': '目標進捗ブレット',
  '39-stacked-trend': '期間別積み上げ推移',
  '40-grouped-bars': '複数候補グループ棒',
  '41-multi-period-pl': '多期P/L・収支表',
  '42-io-pipeline': '入出力連携パイプライン',
  '43-hub-integration': 'ハブ&スポーク構成図',
  '44-boundary-gate': '権限境界・関所フロー',
  '45-howto-steps': '番号付き手順ガイド',
  '46-do-dont-checklist': 'OK/NG安全チェック',
  '47-troubleshoot-map': '症状→原因→対処早見',
  '48-ops-impact-guide': '操作別・影響範囲早見',
}

const manifestRaw = JSON.parse(
  fs.readFileSync(path.join(PLUGIN_ROOT, 'orca-plugin.json'), 'utf8'),
)
const PLUGIN_VERSION = manifestRaw.version || '0.2.2'
const palettesMap = JSON.parse(
  fs.readFileSync(path.join(PLUGIN_ROOT, 'assets', 'palettes.json'), 'utf8'),
)
const catalogJson = JSON.parse(
  fs.readFileSync(path.join(PLUGIN_ROOT, 'assets', 'templates', 'catalog.json'), 'utf8'),
)
const builtInList = Array.isArray(catalogJson.templates) ? catalogJson.templates : []
const builtInIds = new Set(builtInList.map((t) => t.id))
const builtInHtmlCache = new Map()

function resolveStateDir() {
  const override = process.env.BRIEFCARD_STATE_DIR
  if (override !== undefined) {
    const trimmed = override.trim()
    return trimmed && trimmed !== 'disabled' ? trimmed : null
  }
  return path.join(os.homedir(), '.config', 'briefcard-orca')
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function sanitizeHex(val) {
  if (typeof val !== 'string') return ''
  const t = val.trim()
  return HEX_COLOR_RE.test(t) ? t.toUpperCase() : ''
}

function sanitizeThemeOverrides(raw) {
  if (!isPlainObject(raw)) return null
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!THEME_KEY_SET.has(k)) continue
    const hex = sanitizeHex(v)
    if (hex) out[k] = hex
  }
  return Object.keys(out).length > 0 ? out : null
}

function sanitizeArchiveFolderName(val) {
  if (typeof val !== 'string') return 'briefcard-files'
  const t = val.trim()
  if (
    !t ||
    t.includes('..') ||
    !ARCHIVE_FOLDER_RE.test(t) ||
    WINDOWS_RESERVED_RE.test(t)
  ) {
    return 'briefcard-files'
  }
  return t
}

function isSafeFileSegment(seg) {
  if (!seg || typeof seg !== 'string') return false
  if (seg === '.' || seg === '..' || seg.includes('..')) return false
  if (/[\x00/\\]/.test(seg)) return false
  if (WINDOWS_RESERVED_RE.test(seg)) return false
  if (process.platform === 'win32' && /~[0-9]+$/.test(seg)) return false
  return true
}

function expandHex(hex) {
  const m = HEX_COLOR_RE.exec(String(hex || '').trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function softenHex(fgHex, baseHex = '#FFFFFF', ratio = 0.14) {
  const fg = expandHex(fgHex)
  const bg = expandHex(baseHex) || [255, 255, 255]
  if (!fg) return '#E8F0FE'
  return (
    '#' +
    [0, 1, 2]
      .map((i) =>
        Math.max(0, Math.min(255, Math.round(fg[i] * ratio + bg[i] * (1 - ratio))))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  )
}

function sanitizeVisualFrequency(val) {
  return typeof val === 'string' && VISUAL_FREQUENCIES.has(val) ? val : 'balanced'
}

function describeVisualFrequency(freq) {
  if (freq === 'minimal') {
    return {
      id: 'minimal',
      label: '控えめ（依頼時中心）',
      frontmatterDesc: (count) =>
        `ユーザーが図解・グラフ・比較表・可視化を求めたときや複雑な数値構造を整理するときに使うBriefCard超軽量インデックス（全${count}型）。get_visual_schemas → render_visual_template で純JSON一発描画し、明示指定された案件フォルダへ再利用コピーも保存する。`,
      ruleLines: [
        '- ユーザーから図解・グラフ・比較表・可視化の指定があるとき、またはテキストだけでは伝わりにくい複雑な数値・構造を整理する場面で1枚出力する。',
        '- 通常の短い会話や単純なテキスト回答では無理に出さない。',
      ],
    }
  }
  if (freq === 'proactive') {
    return {
      id: 'proactive',
      label: '積極的（1要点1枚）',
      frontmatterDesc: (count) =>
        `【積極使用・1要点1枚】解説・分析・比較・手順・要約・提案・Q&Aを行うチャット回答で、ユーザー指定がなくても1段落・1要点につき1枚（目安3〜6枚・最大8枚）のBriefCard図解を積極的に添える超軽量インデックス（全${count}型）。get_visual_schemas → render_visual_batch で純JSON一発描画。`,
      ruleLines: [
        '- 1〜2文の挨拶や一言確認を除き、解説・分析・比較・手順・論点整理・提案・要約・Q&Aでは「1段落（1見出し・1要点）につき1枚」を基本に、回答全体で3〜6枚（最大8枚まで）のBriefCard図解を積極的に添える。',
        '- 1〜2枚だけで済ませず、結論サマリー・数値や比較・構造や流れ・リスクや打ち手など要点ごとに異なる型を選び、get_visual_schemas → render_visual_batch（最大8枚一括）でまとめて生成して各段落・各セクション直下へ ::orca-visual を差し込む。',
        '- 長文だけで説明を続けず、各セクションの核心を1枚でパッと見せる「読むスライド記事」の感覚で構成する（同じ型は連続させない）。',
      ],
    }
  }
  return {
    id: 'balanced',
    label: '標準（バランス）',
    frontmatterDesc: (count) =>
      `数値・比較・推移・構造・戦略・手順・メリット/リスク・分析を含む回答で、ユーザー指定がなくても積極的に図解カードを1〜2枚添えるBriefCard超軽量インデックス（全${count}型）。get_visual_schemas → render_visual_template / render_visual_batch で純JSON一発描画。`,
    ruleLines: [
      '- 数値・比較・推移・構造・手順・意思決定・メリット/リスク・企業や市場の分析を含む回答では、ユーザーから図解の指定がなくても積極的に1〜2枚のBriefCard図解を添える。',
      '- 論点が2つ以上あるときは render_visual_batch で1回にまとめて生成し、本文中の該当箇所へ ::orca-visual を差し込む。1〜2文の挨拶・一言確認のみの場合は不要。',
    ],
  }
}

function loadRuntimeState() {
  const defaults = {
    defaultPalette: 'paper',
    visualFrequency: 'balanced',
    customPrimary: '',
    customSecondary: '',
    customBg: '',
    motionEnabled: true,
    archiveEnabled: true,
    archiveFolderName: 'briefcard-files',
    archiveIndexEnabled: true,
  }
  const stateDir = resolveStateDir()
  if (!stateDir) return { settings: defaults, customPresets: [], favorites: [] }
  const runtimePath = path.join(stateDir, 'runtime-state.json')
  if (!fs.existsSync(runtimePath)) {
    return { settings: defaults, customPresets: [], favorites: [] }
  }
  try {
    const raw = JSON.parse(fs.readFileSync(runtimePath, 'utf8'))
    const s = raw.settings || {}
    const rawPresets = Array.isArray(raw.customPresets) ? raw.customPresets : []
    const customPresets = []
    for (const p of rawPresets) {
      if (!isPlainObject(p)) continue
      const id = typeof p.id === 'string' ? p.id.trim() : ''
      const baseTemplateId = typeof p.baseTemplateId === 'string' ? p.baseTemplateId.trim() : ''
      if (!id || !baseTemplateId || !builtInIds.has(baseTemplateId)) continue
      if (!isPlainObject(p.sampleData)) continue
      customPresets.push({
        id,
        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : id,
        baseTemplateId,
        category: typeof p.category === 'string' && p.category.trim() ? p.category.trim() : '自作プリセット',
        defaultPalette: palettesMap[p.defaultPalette] ? p.defaultPalette : 'paper',
        theme: sanitizeThemeOverrides(p.theme),
        motion: p.motion !== false,
        description: typeof p.description === 'string' ? p.description : '',
        sampleData: p.sampleData,
      })
    }
    return {
      settings: {
        defaultPalette: palettesMap[s.defaultPalette] ? s.defaultPalette : 'paper',
        visualFrequency: sanitizeVisualFrequency(s.visualFrequency),
        customPrimary: sanitizeHex(s.customPrimary),
        customSecondary: sanitizeHex(s.customSecondary),
        customBg: sanitizeHex(s.customBg),
        motionEnabled: typeof s.motionEnabled === 'boolean' ? s.motionEnabled : true,
        archiveEnabled: typeof s.archiveEnabled === 'boolean' ? s.archiveEnabled : true,
        archiveFolderName: sanitizeArchiveFolderName(s.archiveFolderName),
        archiveIndexEnabled: typeof s.archiveIndexEnabled === 'boolean' ? s.archiveIndexEnabled : true,
      },
      customPresets,
      favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    }
  } catch {
    return { settings: defaults, customPresets: [], favorites: [] }
  }
}

function getAllTemplates(runtime) {
  const presets = runtime.customPresets.map((c) => ({
    ...c,
    countRange: 'プリセット',
    isCustom: true,
  }))
  const builtIns = builtInList.map((t) => ({ ...t, isCustom: false }))
  return [...presets, ...builtIns]
}

function readBuiltInHtml(templateId) {
  if (!builtInIds.has(templateId)) return null
  if (builtInHtmlCache.has(templateId)) return builtInHtmlCache.get(templateId)
  const p = path.join(PLUGIN_ROOT, 'assets', 'templates', `${templateId}.html`)
  if (!fs.existsSync(p)) return null
  const html = fs.readFileSync(p, 'utf8')
  builtInHtmlCache.set(templateId, html)
  return html
}

function shortMenuHint(tpl) {
  if (COMPACT_HINTS[tpl.id]) return COMPACT_HINTS[tpl.id]
  const clean = String(tpl.name || tpl.id)
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
  return clean.length > 14 ? clean.slice(0, 13) + '…' : clean
}

function buildCompactMenu(templates) {
  const presets = templates.filter((t) => t.isCustom)
  const builtIns = templates.filter((t) => !t.isCustom)
  const grouped = new Map()
  for (const t of builtIns) {
    if (!grouped.has(t.category)) grouped.set(t.category, [])
    grouped.get(t.category).push(t)
  }
  const lines = [`[BriefCard 全${templates.length}型 選択メニュー]`]
  for (const [cat, list] of grouped.entries()) {
    lines.push(`- ${cat}: ${list.map((t) => `${t.id}(${shortMenuHint(t)})`).join(', ')}`)
  }
  if (presets.length > 0) {
    lines.push(`- ★プリセット(${presets.length}): ${presets.map((t) => `${t.id}(${shortMenuHint(t)})`).join(', ')}`)
  }
  return lines.join('\n')
}

function buildLiteSkillText(templates, defaultPalette, visualFrequency = 'balanced') {
  const freqSpec = describeVisualFrequency(sanitizeVisualFrequency(visualFrequency))
  return `---
name: briefcard-lite
description: ${freqSpec.frontmatterDesc(templates.length)}
---

# BriefCard 超軽量ガイド（全${templates.length}型）

現在のユーザー設定: カラー \`${defaultPalette}\` / カード出現頻度 \`${freqSpec.id}\`（${freqSpec.label}）。色変更・カスタムHEX・自作プリセット・案件保存はBriefCard側が自動適用。

## いつ出すか（出現頻度ルール）
${freqSpec.ruleLines.join('\n')}

## 最短2手ワークフロー
1. 下のメニューから適した型IDを1〜複数個選び、\`get_visual_schemas({ templateIds: [...] })\` で必要なJSON雛形だけを一括取得する。
2. 中身を純JSONで組み立て、\`render_visual_template\`（複数は \`render_visual_batch\`）でHTMLを書き出す。
   - 案件・分析フォルダへ残したい場合のみ \`saveToDir\` にそのフォルダ絶対パスを渡すと \`<案件フォルダ>/briefcard-files/\` 配下へ再利用HTMLと一覧 \`index.html\` が保存される。
3. 返却された \`::orca-visual{file="..." title="..."}\` を返信の単独行（コードブロック外）にそのまま貼る。

${buildCompactMenu(templates)}
`
}

function resolveTheme(paletteId, settings, dataTheme, presetTheme) {
  const base = palettesMap[paletteId] || palettesMap.paper || {}
  const resolved = {}
  for (const key of THEME_KEYS) {
    if (typeof base[key] === 'string' && base[key].trim()) {
      resolved[key] = base[key].trim()
    }
  }
  const cardBase = resolved.card || '#FFFFFF'
  const sBg = sanitizeHex(settings.customBg)
  const sPrimary = sanitizeHex(settings.customPrimary)
  const sSecondary = sanitizeHex(settings.customSecondary)
  if (sBg) resolved.bg = sBg
  if (sPrimary) {
    resolved.primary = sPrimary
    resolved.primarySoft = softenHex(sPrimary, cardBase, 0.14)
  }
  if (sSecondary) {
    resolved.secondary = sSecondary
    resolved.secondarySoft = softenHex(sSecondary, cardBase, 0.14)
  }
  for (const layer of [presetTheme, dataTheme]) {
    if (!isPlainObject(layer)) continue
    const explicitPSoft = sanitizeHex(layer.primarySoft)
    const explicitSSoft = sanitizeHex(layer.secondarySoft)
    for (const key of THEME_KEYS) {
      const hex = sanitizeHex(layer[key])
      if (hex) resolved[key] = hex
    }
    const nextCard = resolved.card || '#FFFFFF'
    if (sanitizeHex(layer.primary) && !explicitPSoft) {
      resolved.primarySoft = softenHex(resolved.primary, nextCard, 0.14)
    }
    if (sanitizeHex(layer.secondary) && !explicitSSoft) {
      resolved.secondarySoft = softenHex(resolved.secondary, nextCard, 0.14)
    }
  }
  return resolved
}

function stripHighlightMarkup(str) {
  return String(str || '').replace(/\{\{(?:primary|secondary|blue|red|neutral):([^}]+)\}\}/g, '$1')
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function sanitizeDirectiveTitle(rawTitle) {
  return (
    String(rawTitle || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[{}\x00-\x1F\x7F]/g, '')
      .replace(/"/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'BriefCard'
  )
}

const isCaseInsensitiveFs = process.platform === 'win32' || process.platform === 'darwin'

function normFsPath(p) {
  const s = String(p || '')
  return isCaseInsensitiveFs ? s.toLowerCase() : s
}

function hasPathPrefix(targetNorm, prefixNorm) {
  if (!prefixNorm) return false
  if (prefixNorm === '/' || /^[a-z]:\\$/i.test(prefixNorm)) {
    return targetNorm.startsWith(prefixNorm)
  }
  return targetNorm === prefixNorm || targetNorm.startsWith(prefixNorm + path.sep)
}

function isSafeArchiveTarget(dirPath) {
  if (!dirPath || typeof dirPath !== 'string') return false
  const candidate = path.resolve(dirPath)
  if (process.platform === 'win32' && candidate.split(/[\\/]/).some((seg) => /~[0-9]+$/.test(seg))) {
    return false
  }
  let resolved
  try {
    resolved = realpathNative(candidate)
  } catch {
    return false
  }

  const resolvedNorm = normFsPath(resolved)
  const home = os.homedir()
  let homeReal = home
  try {
    homeReal = realpathNative(home)
  } catch {}
  const tmp = os.tmpdir()
  let tmpReal = tmp
  try {
    tmpReal = realpathNative(tmp)
  } catch {}
  const fsRoot = path.parse(resolved).root
  const homeParent = path.dirname(home)
  const homeRealParent = path.dirname(homeReal)

  const blockedExact = new Set(
    [
      '/',
      fsRoot,
      home,
      homeReal,
      homeParent,
      homeRealParent,
      tmp,
      tmpReal,
      '/tmp',
      '/private/tmp',
      '/Users',
      '/home',
    ]
      .filter(Boolean)
      .map(normFsPath),
  )
  if (blockedExact.has(resolvedNorm)) return false

  const tmpRealNorm = normFsPath(tmpReal)
  const isSubdirOfTmp =
    tmpRealNorm &&
    tmpRealNorm !== '/' &&
    !/^[a-z]:\\$/i.test(tmpRealNorm) &&
    resolvedNorm.startsWith(tmpRealNorm + path.sep)

  const homeBases = Array.from(new Set([home, homeReal].filter(Boolean)))
  const homeSubs = [
    '.orca',
    'Library',
    'AppData',
    '.config',
    '.gemini',
    '.codex',
    '.claude',
    '.agents',
    '.ssh',
    '.gnupg',
  ]
  const blockedPrefixes = []
  for (const hb of homeBases) {
    for (const sub of homeSubs) {
      blockedPrefixes.push(path.join(hb, sub))
    }
  }

  if (process.platform === 'win32') {
    blockedPrefixes.push(
      process.env.WINDIR || 'C:\\Windows',
      process.env.SystemRoot || 'C:\\Windows',
      process.env.ProgramFiles || 'C:\\Program Files',
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      process.env.ProgramData || 'C:\\ProgramData',
      'C:\\Windows',
      'C:\\Program Files',
      'C:\\Program Files (x86)',
      'C:\\ProgramData',
    )
  } else {
    blockedPrefixes.push(
      '/System',
      '/Library',
      '/Applications',
      '/usr',
      '/opt',
      '/etc',
      '/private/etc',
      '/Volumes',
      '/bin',
      '/sbin',
      '/dev',
      '/proc',
      '/sys',
    )
    if (!isSubdirOfTmp) {
      blockedPrefixes.push('/var', '/private/var')
    }
  }

  for (const p of blockedPrefixes.filter(Boolean)) {
    const pNorm = normFsPath(path.resolve(p))
    if (hasPathPrefix(resolvedNorm, pNorm)) return false
    try {
      const realP = realpathNative(p)
      if (hasPathPrefix(resolvedNorm, normFsPath(realP))) return false
    } catch {}
  }

  let rootReal = PLUGIN_ROOT
  try {
    rootReal = realpathNative(PLUGIN_ROOT)
  } catch {}
  if (hasPathPrefix(resolvedNorm, normFsPath(rootReal))) return false

  try {
    return fs.statSync(resolved).isDirectory()
  } catch {
    return false
  }
}

function resolveSafeScratchSubdir(scratchRootReal, candidateDir) {
  const scratchNorm = normFsPath(scratchRootReal)
  const resolvedCandidate = path.resolve(String(candidateDir))
  const rel = path.relative(scratchRootReal, resolvedCandidate)
  if (rel === '') return { ok: true, dir: scratchRootReal }
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, error: 'チャット出力先は ORCA_CHAT_SCRATCH_DIR 配下のみ許可されています。' }
  }
  const segs = rel.split(path.sep).filter(Boolean)
  let cur = scratchRootReal
  for (const seg of segs) {
    if (!isSafeFileSegment(seg)) {
      return { ok: false, error: `不正な出力サブフォルダ名 "${seg}" です。` }
    }
    cur = path.join(cur, seg)
    if (fs.existsSync(cur)) {
      const st = fs.lstatSync(cur)
      if (st.isSymbolicLink() || !st.isDirectory()) {
        return { ok: false, error: '出力先サブフォルダにシンボリックリンクまたは通常ファイルが含まれています。' }
      }
      const realCur = realpathNative(cur)
      if (!hasPathPrefix(normFsPath(realCur), scratchNorm)) {
        return { ok: false, error: '出力先パスがチャット領域外を指しています。' }
      }
    }
  }
  fs.mkdirSync(resolvedCandidate, { recursive: true })
  const finalReal = realpathNative(resolvedCandidate)
  if (!hasPathPrefix(normFsPath(finalReal), scratchNorm)) {
    return { ok: false, error: '出力先パスがチャット領域外を指しています。' }
  }
  return { ok: true, dir: finalReal }
}

function safeTitleSlug(title) {
  const cleaned = String(title || '')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
  return cleaned || 'chart'
}

function todayYmd() {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function buildArchiveIndexHtml(entries, folderName) {
  const safeJson = JSON.stringify(entries).replace(/</g, '\\u003c')
  const safeFolder = escapeHtmlText(folderName)
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BriefCard アーカイブ (${safeFolder})</title>
<style>
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #11151E;
  color: #F4F4F5;
  font-family: "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
}
@media (prefers-color-scheme: light) {
  html, body { background: #F6F5F0; color: #11151E; }
  .bar, .card { background: #FFFFFF !important; border-color: #DCD9CE !important; color: #11151E !important; }
  .search { background: #F6F5F0 !important; color: #11151E !important; border-color: #DCD9CE !important; }
  .sub { color: #525968 !important; }
}
.wrap { max-width: 1120px; margin: 0 auto; padding: 20px 16px 40px; }
.bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
  background: #1C2029; border: 1px solid #2D3340; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;
}
h1 { margin: 0; font-size: 18px; font-weight: 900; }
.sub { font-size: 13px; color: #A1A8B8; }
.search {
  min-width: 0; width: 100%; max-width: 320px; flex: 1 1 220px; padding: 8px 12px; border-radius: 8px;
  border: 1px solid #3A4150; background: #11151E; color: #F4F4F5; font-size: 13px;
}
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(310px, 100%), 1fr)); gap: 14px; }
.card {
  background: #1C2029; border: 1px solid #2D3340; border-radius: 12px; padding: 12px;
  display: flex; flex-direction: column; gap: 8px; overflow: hidden;
}
.card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.card-title { font-size: 14px; font-weight: 800; line-height: 1.35; min-width: 0; overflow-wrap: anywhere; }
.pill {
  flex: none; font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: #E8F0FE; color: #1D4ED8;
}
.frame-wrap {
  position: relative; width: 100%; height: 270px; border-radius: 8px; overflow: hidden;
  border: 1px solid rgba(127, 127, 127, 0.25); background: #F6F5F0;
}
.frame {
  position: absolute; top: 0; left: 0; width: 340px; height: 310px; border: 0;
  transform-origin: top left;
}
.card-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; }
.open-link {
  text-decoration: none; font-weight: 700; color: #3B82F6; white-space: nowrap; flex: none;
}
</style>
</head>
<body>
<div class="wrap">
  <div class="bar">
    <div>
      <h1>BriefCard 図解アーカイブ</h1>
      <div class="sub" id="summary"></div>
    </div>
    <input type="search" class="search" id="q" placeholder="タイトル・テンプレID・カラーで絞り込み">
  </div>
  <div class="grid" id="grid"></div>
</div>
<script id="briefcard-manifest" type="application/json">${safeJson}</script>
<script>
(function () {
  var items = [];
  try { items = JSON.parse(document.getElementById("briefcard-manifest").textContent || "[]"); } catch (e) {}
  var grid = document.getElementById("grid");
  var q = document.getElementById("q");
  var summary = document.getElementById("summary");
  function el(t, c, s) { var n = document.createElement(t); if (c) n.className = c; if (s != null) n.textContent = String(s); return n; }
  function render(filter) {
    grid.innerHTML = "";
    var kw = String(filter || "").trim().toLowerCase();
    var list = items.filter(function (it) {
      if (!kw) return true;
      return (it.title + " " + it.templateId + " " + it.palette + " " + it.file).toLowerCase().indexOf(kw) >= 0;
    });
    summary.textContent = "保存数: " + list.length + "件（全" + items.length + "件）";
    list.forEach(function (it) {
      var card = el("div", "card");
      var head = el("div", "card-head");
      head.appendChild(el("div", "card-title", it.title || it.file));
      head.appendChild(el("span", "pill", it.palette || "paper"));
      card.appendChild(head);
      var fw = el("div", "frame-wrap");
      var fr = document.createElement("iframe");
      fr.className = "frame";
      fr.loading = "lazy";
      fr.sandbox = "allow-scripts";
      fr.src = "./" + it.file;
      fr.title = it.title || it.file;
      fw.appendChild(fr);
      card.appendChild(fw);
      var foot = el("div", "card-foot");
      foot.appendChild(el("span", "sub", (it.templateId || "") + " ・ " + String(it.createdAt || "").slice(0, 10)));
      var a = el("a", "open-link", "単体で開く →");
      a.href = "./" + it.file;
      a.target = "_blank";
      a.rel = "noopener";
      foot.appendChild(a);
      card.appendChild(foot);
      grid.appendChild(card);
      requestAnimationFrame(function () {
        var scale = Math.min(1, (fw.clientWidth || 310) / 340);
        fr.style.transform = "scale(" + scale + ")";
        fw.style.height = Math.round(306 * scale) + "px";
      });
    });
  }
  q.addEventListener("input", function () { render(q.value); });
  render("");
})();
</script>
</body>
</html>
`
}

function writeFileNoSymlinkAtomic(targetPath, content) {
  if (fs.existsSync(targetPath)) {
    const st = fs.lstatSync(targetPath)
    if (st.isSymbolicLink() || !st.isFile()) {
      throw new Error(`Refusing to overwrite symlink or non-file: ${path.basename(targetPath)}`)
    }
  }
  const tmpPath = `${targetPath}.${process.pid}.${randomBytes(2).toString('hex')}.tmp`
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx' })
  try {
    fs.renameSync(tmpPath, targetPath)
  } catch (err) {
    try { fs.rmSync(tmpPath, { force: true }) } catch {}
    throw err
  }
}

function saveToProjectArchive({ targetDir, outHtml, templateId, templateName, title, palette, bytes, settings }) {
  if (!settings.archiveEnabled) return null
  if (!isSafeArchiveTarget(targetDir)) return null

  const resolvedTarget = realpathNative(path.resolve(targetDir))
  const folderName = sanitizeArchiveFolderName(settings.archiveFolderName)
  const archiveDir = path.join(resolvedTarget, folderName)

  if (fs.existsSync(archiveDir)) {
    const st = fs.lstatSync(archiveDir)
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`Archive folder "${folderName}" is a symlink or non-directory`)
    }
  } else {
    fs.mkdirSync(archiveDir, { recursive: true })
  }

  const archiveReal = realpathNative(archiveDir)
  if (!normFsPath(archiveReal).startsWith(normFsPath(resolvedTarget) + path.sep)) {
    throw new Error('Archive directory resolved outside approved target root')
  }

  const baseName = `${todayYmd()}_${templateId.replace(/[^A-Za-z0-9_-]/g, '-')}_${safeTitleSlug(title)}`
  let fileName = ''
  const candidates = [
    `${baseName}.html`,
    ...Array.from({ length: 98 }, (_, idx) => `${baseName}-${idx + 2}.html`),
  ]
  for (const cand of candidates) {
    const p = path.join(archiveReal, cand)
    try {
      fs.writeFileSync(p, outHtml, { encoding: 'utf8', flag: 'wx' })
      fileName = cand
      break
    } catch (err) {
      if (err && err.code === 'EEXIST') continue
      throw err
    }
  }
  if (!fileName) {
    const fallbackName = `${baseName}-${randomBytes(3).toString('hex')}.html`
    fs.writeFileSync(path.join(archiveReal, fallbackName), outHtml, { encoding: 'utf8', flag: 'wx' })
    fileName = fallbackName
  }

  const manifestPath = path.join(archiveReal, 'manifest.json')
  let entries = []
  if (fs.existsSync(manifestPath)) {
    const mst = fs.lstatSync(manifestPath)
    if (mst.isSymbolicLink() || !mst.isFile()) {
      throw new Error('Archive manifest.json is a symlink')
    }
    try {
      const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      if (Array.isArray(prev)) entries = prev
    } catch {}
  }

  const nextEntry = {
    file: fileName,
    templateId,
    templateName,
    title,
    palette,
    bytes,
    createdAt: new Date().toISOString(),
  }
  entries = [nextEntry, ...entries.filter((e) => e && e.file !== fileName)].slice(0, 200)
  writeFileNoSymlinkAtomic(manifestPath, JSON.stringify(entries, null, 2) + '\n')

  let indexWritten = false
  if (settings.archiveIndexEnabled !== false) {
    const indexHtml = buildArchiveIndexHtml(entries, folderName)
    writeFileNoSymlinkAtomic(path.join(archiveReal, 'index.html'), indexHtml)
    indexWritten = true
  }

  return {
    folderName,
    fileName,
    relPath: `${folderName}/${fileName}`,
    absPath: path.join(archiveReal, fileName),
    indexWritten,
  }
}

function recordMcpUsage(templateId, paletteId) {
  const stateDir = resolveStateDir()
  if (!stateDir) return
  try {
    fs.mkdirSync(stateDir, { recursive: true })
    const usagePath = path.join(stateDir, 'mcp-usage.json')
    let cur = { totalRenders: 0, templateCounts: {}, paletteCounts: {} }
    if (fs.existsSync(usagePath)) {
      try {
        cur = JSON.parse(fs.readFileSync(usagePath, 'utf8'))
      } catch {}
    }
    cur.totalRenders = (cur.totalRenders || 0) + 1
    cur.templateCounts = cur.templateCounts || {}
    cur.paletteCounts = cur.paletteCounts || {}
    cur.templateCounts[templateId] = (cur.templateCounts[templateId] || 0) + 1
    cur.paletteCounts[paletteId] = (cur.paletteCounts[paletteId] || 0) + 1
    cur.updatedAt = new Date().toISOString()
    const tmp = `${usagePath}.${process.pid}.${randomBytes(2).toString('hex')}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(cur, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
    fs.renameSync(tmp, usagePath)
  } catch {}
}

function injectAutofitLayer(html) {
  if (!html || html.includes('id="briefcard-autofit-style"')) return html
  const styleBlock = `<style id="briefcard-autofit-style">
.paper-board { height: auto !important; }
.paper-board .bf-wrapped {
  white-space: normal !important;
  overflow: visible !important;
  text-overflow: clip !important;
  overflow-wrap: anywhere !important;
  line-break: strict !important;
  height: auto !important;
  line-height: 1.28 !important;
}
@media (max-width: 479px) {
  .paper-board { padding: 14px 13px; }
}
</style>`
  const scriptBlock = `<script id="briefcard-autofit-script">
(function () {
  var running = false;
  var rafId = 0;
  function isLeafText(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "SVG" || tag === "BUTTON") return false;
    if (el.closest && el.closest("svg")) return false;
    if (el.closest && el.closest("[data-bf-skip]")) return false;
    if (!el.textContent || !el.textContent.trim()) return false;
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i];
      var ct = c.tagName;
      if (ct !== "SPAN" && ct !== "B" && ct !== "STRONG" && ct !== "EM" && ct !== "I" && ct !== "BR" && ct !== "SMALL") {
        return false;
      }
      var cd = getComputedStyle(c).display;
      if (cd === "block" || cd === "flex" || cd === "grid") return false;
    }
    return true;
  }
  function fitBoard() {
    if (running) return;
    running = true;
    try {
      var board = document.querySelector(".paper-board");
      if (!board) return;
      var boardW = board.clientWidth || window.innerWidth || 360;
      var nodes = board.querySelectorAll("*");
      var list = [];
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (!isLeafText(el)) continue;
        var rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (el.dataset.bfOrigFs) {
          el.style.fontSize = "";
          el.style.lineHeight = "";
          el.classList.remove("bf-wrapped");
        }
        list.push(el);
      }
      for (var j = 0; j < list.length; j++) {
        var el2 = list[j];
        var cs = getComputedStyle(el2);
        var origFs = parseFloat(cs.fontSize) || 13;
        if (!el2.dataset.bfOrigFs) el2.dataset.bfOrigFs = String(origFs);
        var isAbs = cs.position === "absolute";
        var inMeta = Boolean(el2.closest && el2.closest("[class*='meta']"));
        var minFs = origFs >= 22 ? Math.max(15, Math.round(origFs * 0.6)) : (inMeta || origFs <= 13.5 ? 10.5 : 11.5);
        var fs = origFs;

        if (el2.clientWidth > 0 && el2.scrollWidth > el2.clientWidth + 1.5) {
          while (fs > minFs && el2.scrollWidth > el2.clientWidth + 1.5) {
            fs = Math.max(minFs, Math.round((fs - 0.5) * 2) / 2);
            el2.style.fontSize = fs + "px";
          }
          if (el2.scrollWidth > el2.clientWidth + 1.5 && !isAbs) {
            el2.classList.add("bf-wrapped");
            fs = Math.max(minFs, Math.min(origFs, 12.5));
            el2.style.fontSize = fs + "px";
            while (fs > 10.5 && el2.scrollWidth > el2.clientWidth + 1.5) {
              fs = Math.max(10.5, Math.round((fs - 0.5) * 2) / 2);
              el2.style.fontSize = fs + "px";
            }
          }
        }

        cs = getComputedStyle(el2);
        if (el2.clientHeight > 0 && cs.overflowY === "hidden" && el2.scrollHeight > el2.clientHeight + 2 && !isAbs) {
          while (fs > minFs && el2.scrollHeight > el2.clientHeight + 2) {
            fs = Math.max(minFs, Math.round((fs - 0.5) * 2) / 2);
            el2.style.fontSize = fs + "px";
          }
          if (el2.scrollHeight > el2.clientHeight + 2) {
            el2.classList.add("bf-wrapped");
            if (origFs >= 12.5) el2.style.fontSize = Math.max(minFs, Math.min(origFs, 12.5)) + "px";
          }
        }

        if (boardW < 470 && !isAbs && origFs <= 15.5) {
          cs = getComputedStyle(el2);
          if (cs.whiteSpace !== "nowrap") {
            var curLh = parseFloat(cs.lineHeight) || fs * 1.3;
            var h = el2.getBoundingClientRect().height;
            if (h > curLh * 1.6 && h < curLh * 2.55) {
              var tryFs = fs;
              var fitOneLine = false;
              while (tryFs > 11.5) {
                tryFs = Math.max(11.5, Math.round((tryFs - 0.5) * 2) / 2);
                el2.style.fontSize = tryFs + "px";
                var nh = el2.getBoundingClientRect().height;
                var nl = parseFloat(getComputedStyle(el2).lineHeight) || tryFs * 1.25;
                if (nh <= nl * 1.45 && el2.scrollWidth <= el2.clientWidth + 1.5) {
                  fitOneLine = true;
                  fs = tryFs;
                  break;
                }
              }
              if (!fitOneLine) {
                el2.style.fontSize = fs === origFs ? "" : fs + "px";
              }
            }
            curLh = parseFloat(getComputedStyle(el2).lineHeight) || fs * 1.3;
            h = el2.getBoundingClientRect().height;
            if (h > curLh * 2.65 && fs >= 12.5) {
              el2.style.fontSize = Math.max(11.5, Math.round((fs - 1) * 2) / 2) + "px";
              el2.style.lineHeight = "1.28";
            }
          }
        }
      }
    } finally {
      running = false;
    }
  }
  function schedule() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(function () {
      rafId = requestAnimationFrame(fitBoard);
    });
  }
  schedule();
  if (typeof ResizeObserver !== "undefined") {
    var lastW = 0;
    var b = document.querySelector(".paper-board");
    if (b) {
      new ResizeObserver(function (entries) {
        var w = entries[0] && entries[0].contentRect ? Math.round(entries[0].contentRect.width) : 0;
        if (w && Math.abs(w - lastW) >= 2) {
          lastW = w;
          schedule();
        }
      }).observe(b);
    }
  }
  document.addEventListener("click", function () {
    setTimeout(schedule, 30);
  });
})();
</script>`

  let out = html
  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, () => `${styleBlock}\n</head>`)
  } else {
    out = `${styleBlock}\n${out}`
  }
  if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, () => `${scriptBlock}\n</body>`)
  } else {
    out = `${out}\n${scriptBlock}`
  }
  return out
}

function renderOneItem(item, defaults, runtime, templates) {
  const templateId = String(item?.templateId || '').trim()
  const tpl = templates.find((t) => t.id === templateId)
  if (!tpl) {
    return {
      ok: false,
      error: `未知のテンプレートID "${templateId}" です。list_visual_templates で有効なIDを確認してください。`,
    }
  }
  if (!item.data || typeof item.data !== 'object' || Array.isArray(item.data) || Object.keys(item.data).length === 0) {
    return {
      ok: false,
      error: `data オブジェクトが空です。${templateId} の必要構造:\n${JSON.stringify(tpl.sampleData, null, 2)}`,
    }
  }

  const builtInTargetId = tpl.isCustom ? tpl.baseTemplateId : tpl.id
  const tplHtml = readBuiltInHtml(builtInTargetId)
  if (!tplHtml) {
    return { ok: false, error: `テンプレートHTML "${builtInTargetId}" の読込に失敗しました。` }
  }

  const scratchEnv = process.env.ORCA_CHAT_SCRATCH_DIR
  const requestedOutDir = item.outputDir || defaults.outputDir
  let outDir = ''
  let scratchRestricted = false

  if (scratchEnv && scratchEnv.trim()) {
    scratchRestricted = true
    const scratchPath = path.resolve(scratchEnv.trim())
    fs.mkdirSync(scratchPath, { recursive: true })
    if (fs.lstatSync(scratchPath).isSymbolicLink()) {
      return { ok: false, error: 'ORCA_CHAT_SCRATCH_DIR がシンボリックリンクです。' }
    }
    const scratchReal = realpathNative(scratchPath)
    if (requestedOutDir) {
      const check = resolveSafeScratchSubdir(scratchReal, requestedOutDir)
      if (!check.ok) return { ok: false, error: check.error }
      outDir = check.dir
    } else {
      outDir = scratchReal
    }
  } else {
    if (!requestedOutDir) {
      return {
        ok: false,
        error: '出力先ディレクトリ（ORCA_CHAT_SCRATCH_DIR または outputDir）が未設定です。',
      }
    }
    const cand = path.resolve(String(requestedOutDir))
    if (!fs.existsSync(cand) || fs.lstatSync(cand).isSymbolicLink() || !isSafeArchiveTarget(cand)) {
      return {
        ok: false,
        error: 'ORCA_CHAT_SCRATCH_DIR 未設定時は安全な既存フォルダのみ outputDir に指定できます。',
      }
    }
    outDir = realpathNative(cand)
  }

  const explicitOutFile = Boolean(item.outFile && String(item.outFile).trim())
  const slugSafe = templateId.replace(/[^A-Za-z0-9._-]/g, '-')

  const data = JSON.parse(JSON.stringify(item.data))
  const requestedPalette =
    (item.palette && palettesMap[item.palette] ? item.palette : null) ||
    (tpl.isCustom && tpl.defaultPalette && palettesMap[tpl.defaultPalette] ? tpl.defaultPalette : null) ||
    (runtime.settings.defaultPalette && palettesMap[runtime.settings.defaultPalette]
      ? runtime.settings.defaultPalette
      : null) ||
    (typeof data.palette === 'string' && palettesMap[data.palette] ? data.palette : null) ||
    'paper'

  data.palette = requestedPalette
  if (typeof item.motion === 'boolean') {
    data.motion = item.motion
  } else if (typeof data.motion !== 'boolean') {
    data.motion = tpl.isCustom ? tpl.motion !== false : runtime.settings.motionEnabled
  }

  const rawItemTheme =
    item.theme && isPlainObject(item.theme)
      ? item.theme
      : data.theme && isPlainObject(data.theme)
        ? data.theme
        : null
  const cleanTheme = sanitizeThemeOverrides(rawItemTheme)
  if (cleanTheme) {
    data.theme = cleanTheme
  } else {
    delete data.theme
  }
  data._resolvedTheme = resolveTheme(
    requestedPalette,
    runtime.settings,
    cleanTheme,
    tpl.isCustom ? tpl.theme : null,
  )

  const dataRegex =
    /(<script\s+id=["']orca-data["']\s+type=["']application\/json["'][^>]*>)([\s\S]*?)(<\/script>)/i
  if (!dataRegex.test(tplHtml)) {
    return { ok: false, error: `テンプレート "${templateId}" に orca-data ブロックがありません。` }
  }

  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c')
  let outHtml = tplHtml.replace(dataRegex, (_, open, _old, close) => `${open}${safeJson}${close}`)
  const titleText = stripHighlightMarkup(item.title || data.title || data.headline || tpl.name)
    .replace(/[\r\n]+/g, ' ')
    .trim()
  if (titleText) {
    outHtml = outHtml.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtmlText(titleText)}</title>`)
  }

  outHtml = injectAutofitLayer(outHtml)

  const bytes = Buffer.byteLength(outHtml, 'utf8')
  if (bytes >= MAX_HTML_BYTES) {
    return { ok: false, error: `出力HTMLサイズ (${bytes} bytes) が Orca上限 512KB を超えています。` }
  }

  let outFile = ''
  let targetPath = ''
  if (explicitOutFile) {
    outFile = String(item.outFile).trim()
    if (!SAFE_OUTFILE_RE.test(outFile) || !isSafeFileSegment(outFile)) {
      return {
        ok: false,
        error: `不正な outFile "${outFile}" です。半角英数字・._- の .html ファイル名のみ指定でき、Windows予約名やパス区切りは使用不可です。`,
      }
    }
    targetPath = path.resolve(outDir, outFile)
    if (!hasPathPrefix(normFsPath(targetPath), normFsPath(outDir))) {
      return { ok: false, error: `不正な出力パスです: ${outFile}` }
    }
    if (!scratchRestricted && fs.existsSync(targetPath)) {
      return {
        ok: false,
        error: `チャット領域外への既存ファイル上書きは禁止されています (${outFile})。`,
      }
    }
    try {
      if (scratchRestricted) {
        writeFileNoSymlinkAtomic(targetPath, outHtml)
      } else {
        fs.writeFileSync(targetPath, outHtml, { encoding: 'utf8', flag: 'wx' })
      }
    } catch (err) {
      return { ok: false, error: `HTML書き出し失敗: ${err instanceof Error ? err.message : String(err)}` }
    }
  } else {
    let written = false
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candFile = `${slugSafe}-${randomBytes(3).toString('hex')}.html`
      const candPath = path.resolve(outDir, candFile)
      try {
        fs.writeFileSync(candPath, outHtml, { encoding: 'utf8', flag: 'wx' })
        outFile = candFile
        targetPath = candPath
        written = true
        break
      } catch (err) {
        if (err && err.code === 'EEXIST') continue
        return { ok: false, error: `HTML書き出し失敗: ${err instanceof Error ? err.message : String(err)}` }
      }
    }
    if (!written) {
      return { ok: false, error: '出力ファイル名の採番に失敗しました。' }
    }
  }

  recordMcpUsage(templateId, requestedPalette)

  const displayTitle = sanitizeDirectiveTitle(
    item.title || stripHighlightMarkup(data.headline || tpl.name) || tpl.name,
  )

  const wantArchive =
    item.saveArchive !== undefined
      ? Boolean(item.saveArchive)
      : defaults.saveArchive !== undefined
        ? Boolean(defaults.saveArchive)
        : true
  let archived = null
  let archiveError = null
  const candidateDir = item.saveToDir || defaults.saveToDir || null
  if (wantArchive && candidateDir) {
    try {
      archived = saveToProjectArchive({
        targetDir: candidateDir,
        outHtml,
        templateId,
        templateName: tpl.name,
        title: displayTitle,
        palette: requestedPalette,
        bytes,
        settings: runtime.settings,
      })
    } catch (err) {
      archiveError = err instanceof Error ? err.message : String(err)
    }
  }

  return {
    ok: true,
    templateId,
    palette: requestedPalette,
    outFile,
    path: targetPath,
    bytes,
    archived,
    archiveError,
    directive: `::orca-visual{file="${outFile}" title="${displayTitle}"}`,
  }
}

const TOOLS = [
  {
    name: 'get_visual_schemas',
    description:
      '【ステップ1】メニューから選んだ1〜複数個のテンプレートIDを受け取り、各型の最小JSONフォーマット（sampleData）・要素数目安・現在の適用カラー／出現頻度設定を一括で0ms返却します。',
    inputSchema: {
      type: 'object',
      properties: {
        templateIds: {
          type: 'array',
          items: { type: 'string' },
          description: '取得するテンプレートID配列（例: ["01-kpi-hero", "32-money-sankey"]）',
        },
      },
      required: ['templateIds'],
    },
  },
  {
    name: 'render_visual_template',
    description:
      '【ステップ2】テンプレートIDと純JSONデータを受け取り、BriefCard設定カラー・カスタムHEX・無音モーションを自動適用してHTMLを書き出します。saveToDir を明示指定したときだけ案件フォルダ配下（briefcard-files/＋index.html）へ再利用コピーも保存します。',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string', description: '使用するテンプレートID' },
        data: {
          type: 'object',
          description: 'テンプレート構造に沿ったJSONデータ（headlineに {{primary:...}} / {{secondary:...}} 可）',
        },
        palette: {
          type: 'string',
          enum: ['paper', 'navy', 'emerald', 'warm', 'editorial', 'mono'],
          description: '省略時はユーザーのBriefCard設定パレットを自動使用',
        },
        theme: { type: 'object', description: 'この図解だけ個別色を上書きしたい場合の任意HEXマップ（#RGB/#RRGGBBのみ）' },
        motion: { type: 'boolean', description: '無音モーションON/OFF（省略時は設定値）' },
        outFile: { type: 'string', description: 'チャット出力ファイル名（パス区切り不可・.html終わり。省略時は自動採番）' },
        title: { type: 'string', description: '::orca-visual の表示タイトル兼アーカイブ名' },
        outputDir: { type: 'string', description: 'チャット一時出力先（ORCA_CHAT_SCRATCH_DIR 配下）' },
        saveToDir: { type: 'string', description: '再利用保存先の案件・分析フォルダ絶対パス（明示指定時のみ配下に briefcard-files/ を作成）' },
        saveArchive: { type: 'boolean', description: '案件フォルダへも保存するか（省略時は設定値）' },
      },
      required: ['templateId', 'data'],
    },
  },
  {
    name: 'render_visual_batch',
    description:
      '最大8枚までの図解データを1回の呼び出しでまとめてHTML書き出し＋明示指定時は案件フォルダアーカイブし、そのまま貼れる ::orca-visual 行一覧を返します。',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              templateId: { type: 'string' },
              data: { type: 'object' },
              palette: { type: 'string' },
              theme: { type: 'object' },
              motion: { type: 'boolean' },
              outFile: { type: 'string' },
              title: { type: 'string' },
              saveToDir: { type: 'string' },
            },
            required: ['templateId', 'data'],
          },
        },
        outputDir: { type: 'string', description: 'ORCA_CHAT_SCRATCH_DIR 配下の出力サブフォルダ' },
        saveToDir: { type: 'string', description: '全アイテム共通の再利用保存先案件フォルダ絶対パス（任意）' },
        saveArchive: { type: 'boolean', description: '案件フォルダへも保存するか' },
      },
      required: ['items'],
    },
  },
  {
    name: 'list_visual_templates',
    description:
      '利用可能な全テンプレート（内蔵48型＋自作プリセット）を返します。既定(compact=true)では約1,450文字の超軽量メニューのみを返します。',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'カテゴリ名で絞り込み' },
        query: { type: 'string', description: 'キーワード検索' },
        includeCustom: { type: 'boolean', description: '自作プリセットを含める（既定true）' },
        compact: { type: 'boolean', description: 'trueで超軽量メニュー、falseで詳細一覧（既定true）' },
      },
    },
  },
  {
    name: 'get_visual_settings',
    description: '現在ユーザーがBriefCardに設定している既定カラー・カードの出現頻度・カスタムHEX・案件保存設定・プリセット件数を返します。',
    inputSchema: { type: 'object', properties: {} },
  },
]

function handleToolCall(name, args) {
  const runtime = loadRuntimeState()
  const templates = getAllTemplates(runtime)

  if (name === 'get_visual_settings') {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              settings: runtime.settings,
              palettes: Object.entries(palettesMap).map(([id, spec]) => ({ id, label: spec.label })),
              totalTemplates: templates.length,
              customPresetCount: runtime.customPresets.length,
            },
            null,
            2,
          ),
        },
      ],
    }
  }

  if (name === 'list_visual_templates') {
    const includeCustom = args?.includeCustom !== false
    let list = includeCustom ? templates : templates.filter((t) => !t.isCustom)
    if (args?.category) {
      list = list.filter((t) => t.category === args.category)
    }
    if (args?.query) {
      const q = String(args.query).toLowerCase()
      list = list.filter(
        (t) =>
          t.id.toLowerCase().includes(q) ||
          String(t.name).toLowerCase().includes(q) ||
          String(t.description || '').toLowerCase().includes(q),
      )
    }
    const compact = args?.compact !== false
    if (compact) {
      return { content: [{ type: 'text', text: buildCompactMenu(list) }] }
    }
    const slim = list.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      countRange: t.countRange,
      defaultPalette: t.defaultPalette,
      isCustom: Boolean(t.isCustom),
      baseTemplateId: t.baseTemplateId,
      description: t.description,
    }))
    return { content: [{ type: 'text', text: JSON.stringify(slim, null, 2) }] }
  }

  if (name === 'get_visual_schemas') {
    const ids = Array.isArray(args?.templateIds) ? args.templateIds.slice(0, 12) : []
    if (ids.length === 0) {
      return { isError: true, content: [{ type: 'text', text: 'templateIds 配列に1つ以上のIDを指定してください。' }] }
    }
    const found = []
    const missing = []
    for (const id of ids) {
      const tpl = templates.find((t) => t.id === id)
      if (!tpl) {
        missing.push(id)
        continue
      }
      found.push({
        id: tpl.id,
        name: tpl.name,
        category: tpl.category,
        countRange: tpl.countRange,
        description: tpl.description,
        isCustom: Boolean(tpl.isCustom),
        baseTemplateId: tpl.baseTemplateId,
        sampleData: tpl.sampleData,
      })
    }
    return {
      isError: found.length === 0,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              activeSettings: {
                defaultPalette: runtime.settings.defaultPalette,
                visualFrequency: runtime.settings.visualFrequency,
                frequencyGuide:
                  runtime.settings.visualFrequency === 'proactive'
                    ? '積極的モード: 1段落・1要点につき1枚（目安3〜6枚・最大8枚）を render_visual_batch で一括生成し各セクション直下へ配置'
                    : runtime.settings.visualFrequency === 'minimal'
                      ? '控えめモード: 図解依頼時または複雑な整理が必要な場面で1枚出力'
                      : '標準モード: 数値・比較・構造・分析を含む回答で1〜2枚を積極的に添える',
                hasCustomHex: Boolean(
                  runtime.settings.customPrimary || runtime.settings.customSecondary || runtime.settings.customBg,
                ),
                motionEnabled: runtime.settings.motionEnabled,
                archiveEnabled: runtime.settings.archiveEnabled,
                archiveFolderName: runtime.settings.archiveFolderName,
                note: '色・カスタムHEX・案件フォルダ保存はrender時に自動適用されます。',
              },
              schemas: found,
              missing,
            },
            null,
            2,
          ),
        },
      ],
    }
  }

  if (name === 'render_visual_template') {
    const res = renderOneItem(args || {}, {}, runtime, templates)
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: res.error }] }
    }
    const extra = res.archived
      ? ` / 再利用保存: ${res.archived.relPath}`
      : res.archiveError
        ? ` / アーカイブ保存スキップ: ${res.archiveError}`
        : ''
    return {
      content: [
        {
          type: 'text',
          text: `${res.directive}\n\n出力完了: ${res.outFile} (${res.bytes} bytes / palette=${res.palette}${extra})`,
        },
      ],
    }
  }

  if (name === 'render_visual_batch') {
    const items = Array.isArray(args?.items) ? args.items.slice(0, 8) : []
    if (items.length === 0) {
      return { isError: true, content: [{ type: 'text', text: 'items 配列に1件以上指定してください。' }] }
    }
    const defaults = {
      outputDir: args?.outputDir || null,
      saveToDir: args?.saveToDir || null,
      saveArchive: args?.saveArchive,
    }
    const results = items.map((it) => renderOneItem(it, defaults, runtime, templates))
    const okList = results.filter((r) => r.ok)
    const errList = results.filter((r) => !r.ok)
    const archivedList = okList.filter((r) => r.archived).map((r) => r.archived.relPath)
    const archErrList = okList.filter((r) => r.archiveError).map((r) => r.archiveError)
    const lines = [
      ...okList.map((r) => r.directive),
      '',
      `生成完了: ${okList.length}/${results.length}件`,
      ...(archivedList.length ? [`再利用保存: ${archivedList.join(', ')}`] : []),
      ...(archErrList.length ? [`アーカイブ警告: ${archErrList.join('; ')}`] : []),
      ...errList.map((r) => `失敗: ${r.error}`),
    ]
    return {
      isError: okList.length === 0,
      content: [{ type: 'text', text: lines.join('\n') }],
    }
  }

  return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] }
}

function sendResponse(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
}

function sendError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n')
}

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined && msg.id !== null
  const method = msg.method

  if (method === 'initialize') {
    const runtime = loadRuntimeState()
    const templates = getAllTemplates(runtime)
    const clientProto = msg.params?.protocolVersion
    const instructions = buildLiteSkillText(
      templates,
      runtime.settings.defaultPalette,
      runtime.settings.visualFrequency,
    )
    return sendResponse(msg.id, {
      protocolVersion: typeof clientProto === 'string' && clientProto ? clientProto : '2024-11-05',
      capabilities: {
        tools: {},
        resources: {},
      },
      serverInfo: {
        name: 'briefcard',
        version: PLUGIN_VERSION,
      },
      instructions,
    })
  }

  if (method === 'notifications/initialized' || !hasId) {
    return
  }

  if (method === 'ping') {
    return sendResponse(msg.id, {})
  }

  if (method === 'resources/list') {
    return sendResponse(msg.id, {
      resources: [
        {
          uri: 'briefcard://catalog-menu',
          name: 'BriefCard 超軽量メニュー',
          description: '全48型＋自作プリセットのカテゴリ別1行選択メニュー（約1,450文字）',
          mimeType: 'text/plain',
        },
        {
          uri: 'briefcard://lite-skill',
          name: 'BriefCard 超軽量スキルガイド',
          description: '最短2手（get_visual_schemas → render_visual_template）の使い方と軽量メニュー',
          mimeType: 'text/markdown',
        },
      ],
    })
  }

  if (method === 'resources/read') {
    const uri = msg.params?.uri
    const runtime = loadRuntimeState()
    const templates = getAllTemplates(runtime)
    if (uri === 'briefcard://catalog-menu') {
      return sendResponse(msg.id, {
        contents: [{ uri, mimeType: 'text/plain', text: buildCompactMenu(templates) }],
      })
    }
    if (uri === 'briefcard://lite-skill') {
      return sendResponse(msg.id, {
        contents: [
          {
            uri,
            mimeType: 'text/markdown',
            text: buildLiteSkillText(
              templates,
              runtime.settings.defaultPalette,
              runtime.settings.visualFrequency,
            ),
          },
        ],
      })
    }
    return sendError(msg.id, -32602, `Resource not found: ${uri}`)
  }

  if (method === 'tools/list') {
    return sendResponse(msg.id, { tools: TOOLS })
  }

  if (method === 'tools/call') {
    try {
      const toolName = msg.params?.name
      const args = msg.params?.arguments || {}
      return sendResponse(msg.id, handleToolCall(toolName, args))
    } catch (err) {
      return sendError(msg.id, -32603, err instanceof Error ? err.message : String(err))
    }
  }

  return sendError(msg.id, -32601, `Method not found: ${method}`)
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  const trimmed = line.trim()
  if (!trimmed) return
  try {
    const msg = JSON.parse(trimmed)
    handleMessage(msg)
  } catch (err) {
    sendError(null, -32700, `Parse error: ${err instanceof Error ? err.message : String(err)}`)
  }
})

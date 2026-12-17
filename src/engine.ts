import type { JsonValue } from 'orca/host'
import type { PaletteSpec, PluginSettingsState, ValidationResult, VisualFrequency } from './protocol'

export const THEME_KEYS = [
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
] as const

export const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/
export const TEMPLATE_ID_RE = /^[a-z0-9][a-z0-9-]{1,47}$/
export const ARCHIVE_FOLDER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
export const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
export const MAX_HTML_BYTES = 512 * 1024
export const MAX_PRESET_SAMPLE_BYTES = 64 * 1024
export const MAX_PRESET_COUNT = 100
export const MAX_IMPORT_BUNDLE_BYTES = 512 * 1024
export const MAX_IMPORT_ITEMS = 50

export const VISUAL_FREQUENCIES = ['minimal', 'balanced', 'proactive'] as const

export function isValidVisualFrequency(value: unknown): value is VisualFrequency {
  return value === 'minimal' || value === 'balanced' || value === 'proactive'
}

export function sanitizeVisualFrequency(value: unknown): VisualFrequency {
  return isValidVisualFrequency(value) ? value : 'balanced'
}

export const DEFAULT_SETTINGS: PluginSettingsState = {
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

const RESERVED_IDS = new Set(['constructor', 'prototype', '__proto__', 'default', 'all'])
const THEME_KEY_SET = new Set<string>(THEME_KEYS)

function expandHex(hex: string): [number, number, number] | null {
  const m = HEX_COLOR_RE.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  }
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

export function softenHex(fgHex: string, baseHex = '#FFFFFF', ratio = 0.14): string {
  const fg = expandHex(fgHex)
  const bg = expandHex(baseHex) || [255, 255, 255]
  if (!fg) return '#E8F0FE'
  const r = Math.round(fg[0] * ratio + bg[0] * (1 - ratio))
  const g = Math.round(fg[1] * ratio + bg[1] * (1 - ratio))
  const b = Math.round(fg[2] * ratio + bg[2] * (1 - ratio))
  return (
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  )
}

export function sanitizeHex(value: unknown): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toUpperCase() : ''
}

export function sanitizeThemeOverrides(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!THEME_KEY_SET.has(k)) continue
    const hex = sanitizeHex(v)
    if (hex) out[k] = hex
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function isPlainObject(value: unknown): value is Record<string, JsonValue> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function sanitizeArchiveFolderName(value: unknown): string {
  if (typeof value !== 'string') return 'briefcard-files'
  const trimmed = value.trim()
  if (
    !trimmed ||
    trimmed.includes('..') ||
    !ARCHIVE_FOLDER_RE.test(trimmed) ||
    WINDOWS_RESERVED_RE.test(trimmed)
  ) {
    return 'briefcard-files'
  }
  return trimmed
}

export function isValidArchiveFolderInput(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  return (
    !trimmed.includes('..') &&
    ARCHIVE_FOLDER_RE.test(trimmed) &&
    !WINDOWS_RESERVED_RE.test(trimmed)
  )
}

export function sanitizeSettings(
  raw: Record<string, unknown> | null | undefined,
  palettes: Record<string, Omit<PaletteSpec, 'id'>>,
): PluginSettingsState {
  const src = raw || {}
  const candidatePalette =
    typeof src.defaultPalette === 'string' && palettes[src.defaultPalette]
      ? src.defaultPalette
      : 'paper'
  return {
    defaultPalette: candidatePalette,
    visualFrequency: sanitizeVisualFrequency(src.visualFrequency),
    customPrimary: sanitizeHex(src.customPrimary),
    customSecondary: sanitizeHex(src.customSecondary),
    customBg: sanitizeHex(src.customBg),
    motionEnabled: typeof src.motionEnabled === 'boolean' ? src.motionEnabled : true,
    archiveEnabled: typeof src.archiveEnabled === 'boolean' ? src.archiveEnabled : true,
    archiveFolderName: sanitizeArchiveFolderName(src.archiveFolderName),
    archiveIndexEnabled:
      typeof src.archiveIndexEnabled === 'boolean' ? src.archiveIndexEnabled : true,
  }
}

export function resolveTheme(
  palettes: Record<string, Omit<PaletteSpec, 'id'>>,
  paletteId: string,
  settings?: Partial<PluginSettingsState>,
  dataTheme?: Record<string, unknown> | null,
  presetTheme?: Record<string, unknown> | null,
): Record<string, string> {
  const base = palettes[paletteId] || palettes.paper || {}
  const resolved: Record<string, string> = {}
  for (const key of THEME_KEYS) {
    const val = (base as Record<string, unknown>)[key]
    if (typeof val === 'string' && val.trim()) {
      resolved[key] = val.trim()
    }
  }

  const cardBase = resolved.card || '#FFFFFF'
  const sBg = sanitizeHex(settings?.customBg)
  const sPrimary = sanitizeHex(settings?.customPrimary)
  const sSecondary = sanitizeHex(settings?.customSecondary)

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
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)) continue
    const explicitPrimarySoft = sanitizeHex(layer.primarySoft)
    const explicitSecondarySoft = sanitizeHex(layer.secondarySoft)
    for (const key of THEME_KEYS) {
      const hex = sanitizeHex(layer[key])
      if (hex) {
        resolved[key] = hex
      }
    }
    const nextCard = resolved.card || '#FFFFFF'
    if (sanitizeHex(layer.primary) && !explicitPrimarySoft) {
      resolved.primarySoft = softenHex(resolved.primary, nextCard, 0.14)
    }
    if (sanitizeHex(layer.secondary) && !explicitSecondarySoft) {
      resolved.secondarySoft = softenHex(resolved.secondary, nextCard, 0.14)
    }
  }
  return resolved
}

export function stripHighlightMarkup(str: string): string {
  return String(str || '').replace(/\{\{(?:primary|secondary|blue|red|neutral):([^}]+)\}\}/g, '$1')
}

export function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function injectAutofitLayer(html: string): string {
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
        var origLh = parseFloat(cs.lineHeight) || origFs * 1.3;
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

export function renderTemplateHtml(
  templateHtml: string,
  inputData: Record<string, JsonValue>,
  palettes: Record<string, Omit<PaletteSpec, 'id'>>,
  options: {
    palette?: string
    presetPalette?: string
    presetTheme?: Record<string, string>
    motion?: boolean
    settings?: Partial<PluginSettingsState>
  } = {},
): { html: string; palette: string; bytes: number } {
  const data: Record<string, JsonValue> = JSON.parse(JSON.stringify(inputData || {}))
  const requestedPalette =
    (options.palette && palettes[options.palette] ? options.palette : null) ||
    (options.presetPalette && palettes[options.presetPalette] ? options.presetPalette : null) ||
    (options.settings?.defaultPalette && palettes[options.settings.defaultPalette]
      ? options.settings.defaultPalette
      : null) ||
    (typeof data.palette === 'string' && palettes[data.palette] ? data.palette : null) ||
    'paper'

  data.palette = requestedPalette
  if (typeof options.motion === 'boolean') {
    data.motion = options.motion
  } else if (typeof data.motion !== 'boolean' && typeof options.settings?.motionEnabled === 'boolean') {
    data.motion = options.settings.motionEnabled
  }

  const rawTheme = isPlainObject(data.theme) ? (data.theme as Record<string, unknown>) : null
  const cleanTheme = sanitizeThemeOverrides(rawTheme)
  if (cleanTheme) {
    data.theme = cleanTheme
  } else {
    delete data.theme
  }
  data._resolvedTheme = resolveTheme(
    palettes,
    requestedPalette,
    options.settings,
    cleanTheme,
    options.presetTheme,
  )

  const dataRegex =
    /(<script\s+id=["']orca-data["']\s+type=["']application\/json["'][^>]*>)([\s\S]*?)(<\/script>)/i
  if (!dataRegex.test(templateHtml)) {
    throw new Error('Template missing <script id="orca-data" type="application/json"> block')
  }

  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c')
  let out = templateHtml.replace(dataRegex, (_, open, _old, close) => `${open}${safeJson}${close}`)

  const titleRaw =
    typeof data.title === 'string'
      ? data.title
      : typeof data.headline === 'string'
        ? data.headline
        : ''
  const plainTitle = stripHighlightMarkup(titleRaw).replace(/[\r\n]+/g, ' ').trim()
  if (plainTitle) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtmlText(plainTitle)}</title>`)
  }

  out = injectAutofitLayer(out)

  const bytes = new TextEncoder().encode(out).length
  if (bytes >= MAX_HTML_BYTES) {
    throw new Error(`Rendered HTML (${bytes} bytes) exceeds 512KB Orca limit`)
  }

  return { html: out, palette: requestedPalette, bytes }
}

export function validateCustomPreset(
  input: {
    id: string
    name: string
    baseTemplateId: string
    defaultPalette?: string
    theme?: unknown
    sampleData: unknown
    html?: unknown
    editingId?: string
  },
  builtInIds: Set<string>,
  palettes: Record<string, Omit<PaletteSpec, 'id'>>,
  customIds: Set<string> = new Set(),
): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  const id = String(input.id || '').trim()
  if (!TEMPLATE_ID_RE.test(id)) {
    errors.push('IDは半角小文字英数字とハイフン（2〜48文字、先頭は英数字）で指定してください。')
  } else if (RESERVED_IDS.has(id) || WINDOWS_RESERVED_RE.test(id)) {
    errors.push(`ID "${id}" は予約語のため使用できません。`)
  } else if (builtInIds.has(id)) {
    errors.push(`ID "${id}" は公式内蔵テンプレートと重複しています。別のIDを指定してください。`)
  } else if (customIds.has(id) && id !== input.editingId) {
    errors.push(`ID "${id}" のプリセットはすでに存在します。`)
  }

  const name = String(input.name || '').trim()
  if (!name || name.length > 64) {
    errors.push('表示名（1〜64文字）を入力してください。')
  }

  if (typeof input.html === 'string' && input.html.trim()) {
    errors.push(
      '安全のため任意HTMLの直接登録は無効です。baseTemplateId（内蔵48型）＋ sampleData（JSON）形式で登録してください。',
    )
  }

  const baseId = String(input.baseTemplateId || '').trim()
  if (!baseId || !builtInIds.has(baseId)) {
    errors.push(`ベース型 "${baseId || '(未指定)'}" は内蔵48型に存在しません。`)
  }

  if (typeof input.defaultPalette === 'string' && input.defaultPalette.trim()) {
    if (!palettes[input.defaultPalette.trim()]) {
      errors.push(`カラーテーマ "${input.defaultPalette}" は未定義です。`)
    }
  }

  if (input.theme !== undefined && input.theme !== null) {
    if (!isPlainObject(input.theme)) {
      errors.push('theme は { key: "#RRGGBB" } 形式のオブジェクトで指定してください。')
    } else {
      for (const [k, v] of Object.entries(input.theme)) {
        if (!THEME_KEY_SET.has(k)) {
          errors.push(`theme の未知キー "${k}" は使用できません。`)
          break
        }
        if (v !== '' && (typeof v !== 'string' || !HEX_COLOR_RE.test(v.trim()))) {
          errors.push(`theme.${k} は #RGB または #RRGGBB で指定してください。`)
          break
        }
      }
    }
  }

  let bytes = 0
  if (!isPlainObject(input.sampleData)) {
    errors.push('sampleData は配列や文字列ではなく JSON オブジェクトで指定してください。')
  } else {
    try {
      const jsonStr = JSON.stringify(input.sampleData)
      bytes = new TextEncoder().encode(jsonStr).length
      if (bytes > MAX_PRESET_SAMPLE_BYTES) {
        errors.push(`sampleData サイズ（${bytes} bytes）が上限（64KB）を超えています。`)
      }
      if (typeof input.sampleData.headline !== 'string' && typeof input.sampleData.title !== 'string') {
        warnings.push('sampleData に headline（または title）を含めると見出しが明瞭になります。')
      }
    } catch {
      errors.push('sampleData を JSON に変換できませんでした。')
    }
  }

  return { valid: errors.length === 0, errors, warnings, bytes }
}

export function buildChatPrompt(
  tpl: { id: string; name: string },
  paletteId: string,
  settings?: Partial<PluginSettingsState>,
): string {
  const palette = paletteId || settings?.defaultPalette || 'paper'
  return `【BriefCard 図解指定】テンプレート「${tpl.id}（${tpl.name}）」を使い、カラーセット「${palette}」で今回の分析内容を図解化してください（get_visual_schemas → render_visual_template で純JSON差し替え出力）。`
}

const COMPACT_HINTS: Record<string, string> = {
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

function shortMenuHint(tpl: { id: string; name: string; isCustom?: boolean }): string {
  if (COMPACT_HINTS[tpl.id]) return COMPACT_HINTS[tpl.id]
  const clean = tpl.name
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim()
  return clean.length > 14 ? clean.slice(0, 13) + '…' : clean
}

export function buildCompactCatalogMenu(
  templates: { id: string; name: string; category: string; isCustom?: boolean }[],
): string {
  const customItems = templates.filter((t) => t.isCustom)
  const builtIns = templates.filter((t) => !t.isCustom)

  const grouped = new Map<string, typeof builtIns>()
  for (const t of builtIns) {
    const list = grouped.get(t.category) || []
    list.push(t)
    grouped.set(t.category, list)
  }

  const lines: string[] = [`[BriefCard 全${templates.length}型 選択メニュー]`]
  for (const [cat, list] of grouped.entries()) {
    const items = list.map((t) => `${t.id}(${shortMenuHint(t)})`).join(', ')
    lines.push(`- ${cat}: ${items}`)
  }
  if (customItems.length > 0) {
    const cStr = customItems.map((t) => `${t.id}(${shortMenuHint(t)})`).join(', ')
    lines.push(`- ★プリセット(${customItems.length}): ${cStr}`)
  }
  return lines.join('\n')
}

export function describeVisualFrequency(freq: VisualFrequency): {
  id: VisualFrequency
  label: string
  frontmatterDesc: (count: number) => string
  ruleLines: string[]
} {
  if (freq === 'minimal') {
    return {
      id: 'minimal',
      label: '控えめ（依頼時中心）',
      frontmatterDesc: (count: number) =>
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
      frontmatterDesc: (count: number) =>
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
    frontmatterDesc: (count: number) =>
      `数値・比較・推移・構造・戦略・手順・メリット/リスク・分析を含む回答で、ユーザー指定がなくても積極的に図解カードを1〜2枚添えるBriefCard超軽量インデックス（全${count}型）。get_visual_schemas → render_visual_template / render_visual_batch で純JSON一発描画。`,
    ruleLines: [
      '- 数値・比較・推移・構造・手順・意思決定・メリット/リスク・企業や市場の分析を含む回答では、ユーザーから図解の指定がなくても積極的に1〜2枚のBriefCard図解を添える。',
      '- 論点が2つ以上あるときは render_visual_batch で1回にまとめて生成し、本文中の該当箇所へ ::orca-visual を差し込む。1〜2文の挨拶・一言確認のみの場合は不要。',
    ],
  }
}

export function buildLiteSkillMarkdown(
  templates: { id: string; name: string; category: string; isCustom?: boolean }[],
  defaultPalette = 'paper',
  visualFrequency: VisualFrequency = 'balanced',
): string {
  const menu = buildCompactCatalogMenu(templates)
  const freqSpec = describeVisualFrequency(sanitizeVisualFrequency(visualFrequency))
  return `---
name: briefcard-lite
description: ${freqSpec.frontmatterDesc(templates.length)}
---

# BriefCard 超軽量ガイド（全${templates.length}型）

現在のユーザー設定: カラー \`${defaultPalette}\` / カード出現頻度 \`${freqSpec.id}\`（${freqSpec.label}）。色変更・カスタムHEX・自作プリセット・案件保存はBriefCard側が自動適用。

## いつ出すか（出現頻度ルール）
${freqSpec.ruleLines.join('\n')}

## 最短2手ワークフロー（0秒機械処理）
1. 文章を構成する段階で下のメニューから適した型IDを1〜複数個ピンポイントで選び、\`get_visual_schemas({ templateIds: [...] })\` で必要なJSONフォーマットだけを1回で取得する。
2. 取得した構造に沿ってデータ（\`headline\` 強調は \`{{primary:...}}\` / \`{{secondary:...}}\`、長文は \`{text, medium, short}\` 可変）を純JSONで組み立て、\`render_visual_template\`（複数は \`render_visual_batch\`）へ渡す。
   - 案件・分析フォルダへ残したい場合のみ \`saveToDir\` にそのフォルダ絶対パスを渡すと \`<案件フォルダ>/briefcard-files/\` 配下へ再利用HTMLと一覧 \`index.html\` が保存される。
3. 返却された \`::orca-visual{file="..." title="..."}\` 行を返信の単独行（コードブロック外）にそのまま貼る。

${menu}
`
}

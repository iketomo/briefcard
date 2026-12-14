import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JsonValue } from 'orca/host'
import type { OrcaWorkerApi } from 'orca/worker'
import {
  buildChatPrompt,
  buildCompactCatalogMenu,
  buildLiteSkillMarkdown,
  isPlainObject,
  isValidArchiveFolderInput,
  isValidVisualFrequency,
  MAX_IMPORT_BUNDLE_BYTES,
  MAX_IMPORT_ITEMS,
  MAX_PRESET_COUNT,
  renderTemplateHtml,
  sanitizeArchiveFolderName,
  sanitizeHex,
  sanitizeSettings,
  sanitizeThemeOverrides,
  validateCustomPreset,
} from './engine'
import type {
  CustomPresetRecord,
  GalleryStatePayload,
  LocalUsageStats,
  OnboardingState,
  PaletteSpec,
  PluginSettingsState,
  TemplateSummary,
} from './protocol'

const STORAGE_CUSTOM = 'customTemplates'
const STORAGE_FAVORITES = 'favorites'
const STORAGE_USAGE = 'usageStats'
const STORAGE_ONBOARDING = 'onboardingState'

interface BuiltInCatalogEntry {
  id: string
  name: string
  category: string
  countRange: string
  defaultPalette: string
  motion: boolean
  description: string
  sampleData: Record<string, JsonValue>
}

interface UsageBucket {
  totalRenders: number
  templateCounts: Record<string, number>
  paletteCounts: Record<string, number>
  mcpSeenTemplates: Record<string, number>
  mcpSeenPalettes: Record<string, number>
}

interface OnboardingRecord {
  completed: boolean
  completedAt: string | null
}

function resolveLiteSkillTargets(): { primaryPath: string; checkPaths: string[] } {
  const override = process.env.BRIEFCARD_SKILL_DIR
  if (override && override.trim()) {
    const p = path.join(override.trim(), 'SKILL.md')
    return { primaryPath: p, checkPaths: [p] }
  }
  const geminiPath = path.join(os.homedir(), '.gemini', 'config', 'skills', 'briefcard-lite', 'SKILL.md')
  const agentsPath = path.join(os.homedir(), '.agents', 'skills', 'briefcard-lite', 'SKILL.md')
  return { primaryPath: geminiPath, checkPaths: [geminiPath, agentsPath] }
}

function formatDisplayPath(targetPath: string): string {
  const home = os.homedir()
  if (!home) return targetPath
  if (targetPath === home) return '~'
  if (targetPath.startsWith(home + '/') || targetPath.startsWith(home + '\\')) {
    return '~' + targetPath.slice(home.length)
  }
  return targetPath
}

function detectLiteSkillStatus(): {
  skillInstalled: boolean
  skillInstalledPath: string | null
  skillDefaultTargetPath: string
} {
  const { primaryPath, checkPaths } = resolveLiteSkillTargets()
  for (const p of checkPaths) {
    try {
      if (fs.existsSync(p)) {
        return {
          skillInstalled: true,
          skillInstalledPath: formatDisplayPath(p),
          skillDefaultTargetPath: formatDisplayPath(primaryPath),
        }
      }
    } catch {
      // Ignore unreadable paths
    }
  }
  return {
    skillInstalled: false,
    skillInstalledPath: null,
    skillDefaultTargetPath: formatDisplayPath(primaryPath),
  }
}

function resolvePluginRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  if (fs.existsSync(path.join(here, '..', 'assets', 'palettes.json'))) {
    return path.resolve(here, '..')
  }
  return path.resolve(here)
}

function resolveStateDir(): string | null {
  const override = process.env.BRIEFCARD_STATE_DIR
  if (override !== undefined) {
    const trimmed = override.trim()
    return trimmed && trimmed !== 'disabled' ? trimmed : null
  }
  if (process.env.NODE_TEST_CONTEXT) {
    return null
  }
  return path.join(os.homedir(), '.config', 'briefcard-orca')
}

function createHostError(code: 'invalid_params' | 'action_failed' | 'conflict', message: string): Error {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  return err
}

function emptyUsage(): UsageBucket {
  return {
    totalRenders: 0,
    templateCounts: {},
    paletteCounts: {},
    mcpSeenTemplates: {},
    mcpSeenPalettes: {},
  }
}

function normalizeCounts(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.floor(v)
    }
  }
  return out
}

function normalizeUsage(raw: unknown): UsageBucket {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyUsage()
  const r = raw as Record<string, unknown>
  return {
    totalRenders:
      typeof r.totalRenders === 'number' && Number.isFinite(r.totalRenders)
        ? Math.floor(r.totalRenders)
        : 0,
    templateCounts: normalizeCounts(r.templateCounts),
    paletteCounts: normalizeCounts(r.paletteCounts),
    mcpSeenTemplates: normalizeCounts(r.mcpSeenTemplates),
    mcpSeenPalettes: normalizeCounts(r.mcpSeenPalettes),
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  const pluginRoot = resolvePluginRoot()
  const manifestRaw = JSON.parse(
    fs.readFileSync(path.join(pluginRoot, 'orca-plugin.json'), 'utf8'),
  ) as { version?: string }
  const pluginVersion = manifestRaw.version || '0.1.2'

  const palettesMap = JSON.parse(
    fs.readFileSync(path.join(pluginRoot, 'assets', 'palettes.json'), 'utf8'),
  ) as Record<string, Omit<PaletteSpec, 'id'>>

  const palettesList: PaletteSpec[] = Object.entries(palettesMap).map(([id, spec]) => ({
    id,
    ...spec,
  }))

  const catalogJson = JSON.parse(
    fs.readFileSync(path.join(pluginRoot, 'assets', 'templates', 'catalog.json'), 'utf8'),
  ) as { templates: BuiltInCatalogEntry[] }

  const builtInTemplates = Array.isArray(catalogJson.templates) ? catalogJson.templates : []
  const builtInIds = new Set(builtInTemplates.map((t) => t.id))
  const htmlCache = new Map<string, string>()

  function readBuiltInHtml(templateId: string): string {
    if (!builtInIds.has(templateId)) {
      throw createHostError('invalid_params', `Template "${templateId}" not found`)
    }
    const cached = htmlCache.get(templateId)
    if (cached) return cached
    const filePath = path.join(pluginRoot, 'assets', 'templates', `${templateId}.html`)
    if (!fs.existsSync(filePath)) {
      throw createHostError('invalid_params', `Template "${templateId}" not found`)
    }
    const html = fs.readFileSync(filePath, 'utf8')
    htmlCache.set(templateId, html)
    return html
  }

  async function readCustomPresets(): Promise<CustomPresetRecord[]> {
    const raw = await orca.storage.get(STORAGE_CUSTOM)
    if (!Array.isArray(raw)) return []
    const items: CustomPresetRecord[] = []
    for (const item of raw) {
      if (!isPlainObject(item)) continue
      const r = item as Record<string, unknown>
      const id = typeof r.id === 'string' ? r.id.trim() : ''
      const baseTemplateId = typeof r.baseTemplateId === 'string' ? r.baseTemplateId.trim() : ''
      if (!id || !baseTemplateId || !builtInIds.has(baseTemplateId)) continue
      if (!isPlainObject(r.sampleData)) continue
      items.push({
        id,
        name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id,
        baseTemplateId,
        category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : '自作プリセット',
        defaultPalette:
          typeof r.defaultPalette === 'string' && palettesMap[r.defaultPalette]
            ? r.defaultPalette
            : 'paper',
        theme: sanitizeThemeOverrides(r.theme),
        motion: r.motion !== false,
        description:
          typeof r.description === 'string' && r.description.trim()
            ? r.description.trim()
            : 'ユーザー追加プリセット',
        sampleData: r.sampleData as Record<string, JsonValue>,
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
      })
    }
    return items
  }

  async function readFavorites(): Promise<string[]> {
    const raw = await orca.storage.get(STORAGE_FAVORITES)
    if (!Array.isArray(raw)) return []
    return raw.filter((x): x is string => typeof x === 'string')
  }

  async function readOnboardingRecord(): Promise<OnboardingRecord> {
    const raw = await orca.storage.get(STORAGE_ONBOARDING)
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const r = raw as Record<string, unknown>
      return {
        completed: Boolean(r.completed),
        completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
      }
    }
    return { completed: false, completedAt: null }
  }

  async function readAndMergeUsage(): Promise<UsageBucket> {
    const usage = normalizeUsage(await orca.storage.get(STORAGE_USAGE))
    const stateDir = resolveStateDir()
    if (!stateDir) return usage

    const mcpUsagePath = path.join(stateDir, 'mcp-usage.json')
    if (!fs.existsSync(mcpUsagePath)) return usage

    try {
      const mcp = JSON.parse(fs.readFileSync(mcpUsagePath, 'utf8')) as {
        templateCounts?: Record<string, unknown>
        paletteCounts?: Record<string, unknown>
      }
      let changed = false
      const tplCounts = normalizeCounts(mcp.templateCounts)
      for (const [k, v] of Object.entries(tplCounts)) {
        const seen = usage.mcpSeenTemplates[k] || 0
        if (v > seen) {
          const delta = v - seen
          usage.templateCounts[k] = (usage.templateCounts[k] || 0) + delta
          usage.totalRenders += delta
          usage.mcpSeenTemplates[k] = v
          changed = true
        }
      }
      const palCounts = normalizeCounts(mcp.paletteCounts)
      for (const [k, v] of Object.entries(palCounts)) {
        const seen = usage.mcpSeenPalettes[k] || 0
        if (v > seen) {
          const delta = v - seen
          usage.paletteCounts[k] = (usage.paletteCounts[k] || 0) + delta
          usage.mcpSeenPalettes[k] = v
          changed = true
        }
      }
      if (changed) {
        await orca.storage.set(STORAGE_USAGE, usage as unknown as JsonValue)
      }
    } catch {
      // Ignore malformed external usage log
    }
    return usage
  }

  async function readSettingsState(): Promise<PluginSettingsState> {
    const raw = await orca.settings.get()
    return sanitizeSettings(raw, palettesMap)
  }

  async function syncMcpRuntimeFile(
    settings: PluginSettingsState,
    presets: CustomPresetRecord[],
    favorites: string[],
    liteSkillMarkdown?: string,
  ): Promise<void> {
    const stateDir = resolveStateDir()
    if (!stateDir) return
    fs.mkdirSync(stateDir, { recursive: true })
    const target = path.join(stateDir, 'runtime-state.json')
    const tmp = `${target}.${process.pid}.tmp`
    const payload = {
      schemaVersion: 2,
      updatedAt: new Date().toISOString(),
      settings,
      favorites,
      customPresets: presets,
    }
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    fs.renameSync(tmp, target)

    if (liteSkillMarkdown) {
      const skillTarget = path.join(stateDir, 'SKILL.lite.md')
      const skillTmp = `${skillTarget}.${process.pid}.tmp`
      fs.writeFileSync(skillTmp, liteSkillMarkdown, 'utf8')
      fs.renameSync(skillTmp, skillTarget)

      syncInstalledLiteSkillIfManaged(liteSkillMarkdown)
    }
  }

  function syncInstalledLiteSkillIfManaged(liteSkillMarkdown: string): void {
    if (process.env.NODE_TEST_CONTEXT && !process.env.BRIEFCARD_SKILL_DIR) {
      return
    }
    try {
      const { checkPaths } = resolveLiteSkillTargets()
      for (const p of checkPaths) {
        if (!fs.existsSync(p)) continue
        const existing = fs.readFileSync(p, 'utf8')
        if (!/^---\r?\nname:\s*briefcard-lite\r?\n/.test(existing)) continue
        if (existing === liteSkillMarkdown) continue
        const tmp = `${p}.${process.pid}.tmp`
        fs.writeFileSync(tmp, liteSkillMarkdown, 'utf8')
        fs.renameSync(tmp, p)
      }
    } catch {
      // Never break runtime state sync if user skill folder is read-only or unavailable
    }
  }

  async function buildStatePayload(): Promise<GalleryStatePayload> {
    const [settings, presets, favorites, usage, onboardRec] = await Promise.all([
      readSettingsState(),
      readCustomPresets(),
      readFavorites(),
      readAndMergeUsage(),
      readOnboardingRecord(),
    ])
    const favSet = new Set(favorites)
    const skillStatus = detectLiteSkillStatus()
    const onboarding: OnboardingState = {
      completed: onboardRec.completed,
      completedAt: onboardRec.completedAt,
      skillInstalled: skillStatus.skillInstalled,
      skillInstalledPath: skillStatus.skillInstalledPath,
      skillDefaultTargetPath: skillStatus.skillDefaultTargetPath,
    }

    const builtInSummaries: TemplateSummary[] = builtInTemplates.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      countRange: t.countRange,
      defaultPalette: t.defaultPalette,
      motion: t.motion,
      description: t.description,
      isCustom: false,
      isFavorite: favSet.has(t.id),
      sampleData: t.sampleData || {},
      usageCount: usage.templateCounts[t.id] || 0,
    }))

    const presetSummaries: TemplateSummary[] = presets.map((c) => ({
      id: c.id,
      name: c.name,
      baseTemplateId: c.baseTemplateId,
      category: c.category || '自作プリセット',
      countRange: 'プリセット',
      defaultPalette: c.defaultPalette || settings.defaultPalette,
      theme: c.theme,
      motion: c.motion !== false,
      description: c.description || 'ユーザー追加のオリジナルプリセット',
      isCustom: true,
      isFavorite: favSet.has(c.id),
      sampleData: c.sampleData || {},
      usageCount: usage.templateCounts[c.id] || 0,
      updatedAt: c.updatedAt,
    }))

    const templates = [...presetSummaries, ...builtInSummaries]
    const categorySet = new Set<string>()
    for (const t of builtInSummaries) {
      if (t.category) categorySet.add(t.category)
    }

    const stats: LocalUsageStats = {
      totalRenders: usage.totalRenders,
      templateCounts: usage.templateCounts,
      paletteCounts: usage.paletteCounts,
      customPresetCount: presets.length,
    }

    const compactMenu = buildCompactCatalogMenu(templates)
    const liteSkillMarkdown = buildLiteSkillMarkdown(
      templates,
      settings.defaultPalette,
      settings.visualFrequency,
    )

    return {
      pluginVersion,
      settings,
      palettes: palettesList,
      categories: Array.from(categorySet),
      templates,
      stats,
      onboarding,
      compactMenu,
      liteSkillMarkdown,
    }
  }

  async function broadcastState(): Promise<GalleryStatePayload> {
    const state = await buildStatePayload()
    await syncMcpRuntimeFile(
      state.settings,
      await readCustomPresets(),
      await readFavorites(),
      state.liteSkillMarkdown,
    )
    orca.panels.post('state.changed', state)
    return state
  }

  async function recordLocalUsage(templateId: string, paletteId: string): Promise<void> {
    const usage = await readAndMergeUsage()
    usage.totalRenders += 1
    usage.templateCounts[templateId] = (usage.templateCounts[templateId] || 0) + 1
    usage.paletteCounts[paletteId] = (usage.paletteCounts[paletteId] || 0) + 1
    await orca.storage.set(STORAGE_USAGE, usage as unknown as JsonValue)
  }

  // Initial background sync so MCP and SKILL.lite.md see latest settings immediately when worker boots
  void (async () => {
    try {
      const state = await buildStatePayload()
      await syncMcpRuntimeFile(
        state.settings,
        await readCustomPresets(),
        await readFavorites(),
        state.liteSkillMarkdown,
      )
    } catch (err) {
      orca.log(`init sync warning: ${err instanceof Error ? err.message : String(err)}`)
    }
  })()

  let suppressSettingsBroadcast = false
  orca.settings.onDidChange(() => {
    if (suppressSettingsBroadcast) return
    void broadcastState()
  })

  orca.commands.register('briefcard.syncState', async () => {
    const state = await broadcastState()
    return `同期完了: BriefCard ${state.templates.length}型 / カラー ${state.settings.defaultPalette} / 頻度 ${state.settings.visualFrequency} / 保存先 ${state.settings.archiveEnabled ? state.settings.archiveFolderName : 'OFF'}`
  })

  orca.panels.handle('state.get', async () => {
    const state = await buildStatePayload()
    await syncMcpRuntimeFile(
      state.settings,
      await readCustomPresets(),
      await readFavorites(),
      state.liteSkillMarkdown,
    )
    return state
  })

  orca.panels.handle('template.render', async (input) => {
    const settings = await readSettingsState()
    const presets = await readCustomPresets()
    const preset = presets.find((c) => c.id === input.templateId)
    const builtIn = builtInTemplates.find((b) => b.id === input.templateId)
    if (!preset && !builtIn) {
      throw createHostError('invalid_params', `Template "${input.templateId}" not found`)
    }

    const baseHtml = readBuiltInHtml(preset ? preset.baseTemplateId : input.templateId)
    const baseData = preset ? preset.sampleData : builtIn?.sampleData || {}
    const payloadData = (isPlainObject(input.data) ? input.data : baseData) as Record<
      string,
      JsonValue
    >

    const paletteOverride = input.palette || settings.defaultPalette
    const motion =
      typeof input.motion === 'boolean'
        ? input.motion
        : preset
          ? preset.motion
          : settings.motionEnabled

    const rendered = renderTemplateHtml(baseHtml, payloadData, palettesMap, {
      palette: paletteOverride,
      presetPalette: preset?.defaultPalette,
      presetTheme: preset?.theme,
      motion,
      settings,
    })

    if (input.recordUsage === true) {
      await recordLocalUsage(input.templateId, rendered.palette)
    }

    const promptText = buildChatPrompt(
      { id: input.templateId, name: preset ? preset.name : builtIn!.name },
      rendered.palette,
      settings,
    )

    return {
      templateId: input.templateId,
      palette: rendered.palette,
      html: rendered.html,
      bytes: rendered.bytes,
      promptText,
    }
  })

  orca.panels.handle('custom.validate', async (input) => {
    const presets = await readCustomPresets()
    const customIds = new Set(presets.map((c) => c.id))
    return validateCustomPreset(input, builtInIds, palettesMap, customIds)
  })

  orca.panels.handle('custom.save', async (input) => {
    const presets = await readCustomPresets()
    const customIds = new Set(presets.map((c) => c.id))
    if (presets.length >= MAX_PRESET_COUNT && !input.editingId && !customIds.has(input.id.trim())) {
      throw createHostError('invalid_params', `プリセット登録上限（${MAX_PRESET_COUNT}件）に達しています。`)
    }
    const validation = validateCustomPreset(
      {
        id: input.id,
        name: input.name,
        baseTemplateId: input.baseTemplateId,
        defaultPalette: input.defaultPalette,
        theme: input.theme,
        sampleData: input.sampleData,
        editingId: input.editingId,
      },
      builtInIds,
      palettesMap,
      customIds,
    )
    if (!validation.valid) {
      throw createHostError('invalid_params', validation.errors.join(' / '))
    }

    const now = new Date().toISOString()
    const targetId = input.id.trim()
    const existingIdx = presets.findIndex((c) => c.id === (input.editingId || targetId))
    const existing = existingIdx >= 0 ? presets[existingIdx] : null

    const record: CustomPresetRecord = {
      id: targetId,
      name: input.name.trim(),
      baseTemplateId: input.baseTemplateId.trim(),
      category: (input.category || '自作プリセット').trim().slice(0, 48),
      defaultPalette:
        input.defaultPalette && palettesMap[input.defaultPalette] ? input.defaultPalette : 'paper',
      theme: sanitizeThemeOverrides(input.theme),
      motion: input.motion !== false,
      description: (input.description || 'ユーザー自作プリセット').trim().slice(0, 140),
      sampleData: input.sampleData,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    }

    const nextPresets = [...presets]
    if (existingIdx >= 0) {
      nextPresets[existingIdx] = record
    } else {
      nextPresets.unshift(record)
    }

    await orca.storage.set(STORAGE_CUSTOM, nextPresets as unknown as JsonValue)
    const state = await broadcastState()
    return { ok: true as const, preset: record, validation, state }
  })

  orca.panels.handle('custom.delete', async ({ templateId }) => {
    const presets = await readCustomPresets()
    const nextPresets = presets.filter((c) => c.id !== templateId)
    if (nextPresets.length === presets.length) {
      throw createHostError('invalid_params', `Custom preset "${templateId}" not found`)
    }
    await orca.storage.set(STORAGE_CUSTOM, nextPresets as unknown as JsonValue)
    const favorites = (await readFavorites()).filter((f) => f !== templateId)
    await orca.storage.set(STORAGE_FAVORITES, favorites)
    const state = await broadcastState()
    return { ok: true as const, state }
  })

  orca.panels.handle('custom.export', async (input) => {
    const presets = await readCustomPresets()
    const targets = input?.templateId ? presets.filter((c) => c.id === input.templateId) : presets
    const bundle = {
      format: 'briefcard-preset-bundle',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      presets: targets,
    }
    return {
      filename: input?.templateId
        ? `briefcard-preset-${input.templateId}.json`
        : 'briefcard-presets-bundle.json',
      bundleJson: JSON.stringify(bundle, null, 2),
      count: targets.length,
    }
  })

  orca.panels.handle('custom.import', async ({ bundleJson, overwrite }) => {
    const rawStr = String(bundleJson || '')
    if (new TextEncoder().encode(rawStr).length > MAX_IMPORT_BUNDLE_BYTES) {
      throw createHostError('invalid_params', 'インポートJSONサイズが上限（512KB）を超えています。')
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(rawStr)
    } catch (err) {
      throw createHostError(
        'invalid_params',
        `JSONの読み込みに失敗しました: ${err instanceof Error ? err.message : String(err)}`,
      )
    }

    const rawItems: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { presets?: unknown[] }).presets)
        ? (parsed as { presets: unknown[] }).presets
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { templates?: unknown[] }).templates)
          ? (parsed as { templates: unknown[] }).templates
          : isPlainObject(parsed) && (parsed as { id?: unknown }).id
            ? [parsed]
            : []

    if (rawItems.length === 0) {
      throw createHostError('invalid_params', 'インポート可能なプリセット配列が見つかりません。')
    }
    if (rawItems.length > MAX_IMPORT_ITEMS) {
      throw createHostError('invalid_params', `一度に取り込める件数は最大 ${MAX_IMPORT_ITEMS}件 です。`)
    }

    const presets = await readCustomPresets()
    const nextMap = new Map(presets.map((c) => [c.id, c]))
    const skipped: { id: string; reason: string }[] = []
    let imported = 0
    const now = new Date().toISOString()

    for (const item of rawItems) {
      if (!isPlainObject(item)) continue
      const rec = item as Record<string, unknown>
      const id = String(rec.id || '').trim()
      const name = String(rec.name || '').trim()
      const baseTemplateId = String(rec.baseTemplateId || '').trim()

      if (nextMap.has(id) && overwrite !== true) {
        skipped.push({
          id: id || '(unknown)',
          reason: '同じIDのプリセットがすでに存在します（上書きチェックがOFFです）',
        })
        continue
      }
      if (!nextMap.has(id) && nextMap.size >= MAX_PRESET_COUNT) {
        skipped.push({ id: id || '(unknown)', reason: `登録上限（${MAX_PRESET_COUNT}件）超過` })
        continue
      }

      const check = validateCustomPreset(
        {
          id,
          name,
          baseTemplateId,
          defaultPalette: typeof rec.defaultPalette === 'string' ? rec.defaultPalette : undefined,
          theme: rec.theme,
          sampleData: rec.sampleData,
          html: rec.html,
          editingId: nextMap.has(id) ? id : undefined,
        },
        builtInIds,
        palettesMap,
        new Set(nextMap.keys()),
      )
      if (!check.valid) {
        skipped.push({ id: id || '(unknown)', reason: check.errors.join(' / ') })
        continue
      }
      const prev = nextMap.get(id)
      nextMap.set(id, {
        id,
        name,
        baseTemplateId,
        category: (typeof rec.category === 'string' && rec.category.trim() ? rec.category : '自作プリセット')
          .trim()
          .slice(0, 48),
        defaultPalette:
          typeof rec.defaultPalette === 'string' && palettesMap[rec.defaultPalette]
            ? rec.defaultPalette
            : 'paper',
        theme: sanitizeThemeOverrides(rec.theme),
        motion: rec.motion !== false,
        description: (
          typeof rec.description === 'string' && rec.description.trim()
            ? rec.description
            : 'インポートされたプリセット'
        )
          .trim()
          .slice(0, 140),
        sampleData: rec.sampleData as Record<string, JsonValue>,
        createdAt: prev ? prev.createdAt : now,
        updatedAt: now,
      })
      imported += 1
    }

    await orca.storage.set(STORAGE_CUSTOM, Array.from(nextMap.values()) as unknown as JsonValue)
    const state = await broadcastState()
    return { imported, skipped, state }
  })

  orca.panels.handle('favorite.toggle', async ({ templateId }) => {
    const favs = new Set(await readFavorites())
    let isFavorite = false
    if (favs.has(templateId)) {
      favs.delete(templateId)
      isFavorite = false
    } else {
      favs.add(templateId)
      isFavorite = true
    }
    const nextList = Array.from(favs)
    await orca.storage.set(STORAGE_FAVORITES, nextList)
    await broadcastState()
    return { templateId, isFavorite, favorites: nextList }
  })

  orca.panels.handle('settings.update', async (patch) => {
    suppressSettingsBroadcast = true
    try {
      if (typeof patch.defaultPalette === 'string' && palettesMap[patch.defaultPalette]) {
        await orca.settings.set('defaultPalette', patch.defaultPalette)
      }
      if (patch.visualFrequency !== undefined) {
        if (!isValidVisualFrequency(patch.visualFrequency)) {
          throw createHostError(
            'invalid_params',
            'カードの出現頻度は minimal / balanced / proactive から選んでください',
          )
        }
        await orca.settings.set('visualFrequency', patch.visualFrequency)
      }
      if (typeof patch.customPrimary === 'string') {
        const val = patch.customPrimary.trim()
        if (val !== '' && !sanitizeHex(val)) {
          throw createHostError('invalid_params', 'カスタム主色は #RGB または #RRGGBB で入力してください')
        }
        await orca.settings.set('customPrimary', sanitizeHex(val))
      }
      if (typeof patch.customSecondary === 'string') {
        const val = patch.customSecondary.trim()
        if (val !== '' && !sanitizeHex(val)) {
          throw createHostError('invalid_params', 'カスタム強調色は #RGB または #RRGGBB で入力してください')
        }
        await orca.settings.set('customSecondary', sanitizeHex(val))
      }
      if (typeof patch.customBg === 'string') {
        const val = patch.customBg.trim()
        if (val !== '' && !sanitizeHex(val)) {
          throw createHostError('invalid_params', 'カスタム背景色は #RGB または #RRGGBB で入力してください')
        }
        await orca.settings.set('customBg', sanitizeHex(val))
      }
      if (typeof patch.motionEnabled === 'boolean') {
        await orca.settings.set('motionEnabled', patch.motionEnabled)
      }
      if (typeof patch.archiveEnabled === 'boolean') {
        await orca.settings.set('archiveEnabled', patch.archiveEnabled)
      }
      if (typeof patch.archiveFolderName === 'string') {
        if (!isValidArchiveFolderInput(patch.archiveFolderName)) {
          throw createHostError(
            'invalid_params',
            '保存フォルダ名は半角英数字と ._ - のみ（スラッシュ・..・Windows予約語不可）で入力してください',
          )
        }
        await orca.settings.set('archiveFolderName', sanitizeArchiveFolderName(patch.archiveFolderName))
      }
      if (typeof patch.archiveIndexEnabled === 'boolean') {
        await orca.settings.set('archiveIndexEnabled', patch.archiveIndexEnabled)
      }
    } finally {
      suppressSettingsBroadcast = false
    }

    const state = await broadcastState()
    return { settings: state.settings, state }
  })

  orca.panels.handle('skill.installLite', async (input) => {
    const force = Boolean(input?.force)
    const { primaryPath } = resolveLiteSkillTargets()
    const current = detectLiteSkillStatus()
    if (current.skillInstalled && !force) {
      const state = await buildStatePayload()
      return {
        installed: true,
        alreadyExisted: true,
        path: current.skillInstalledPath || current.skillDefaultTargetPath,
        state,
      }
    }
    const stateBefore = await buildStatePayload()
    fs.mkdirSync(path.dirname(primaryPath), { recursive: true })
    const tmp = `${primaryPath}.${process.pid}.tmp`
    fs.writeFileSync(tmp, stateBefore.liteSkillMarkdown, 'utf8')
    fs.renameSync(tmp, primaryPath)
    const state = await broadcastState()
    return {
      installed: true,
      alreadyExisted: false,
      path: formatDisplayPath(primaryPath),
      state,
    }
  })

  orca.panels.handle('onboarding.complete', async (input) => {
    if (input?.reset === true) {
      await orca.storage.set(STORAGE_ONBOARDING, { completed: false, completedAt: null })
      const state = await broadcastState()
      return { onboarding: state.onboarding, state }
    }
    await orca.storage.set(STORAGE_ONBOARDING, {
      completed: true,
      completedAt: new Date().toISOString(),
    })
    const state = await broadcastState()
    return { onboarding: state.onboarding, state }
  })

  orca.panels.handle('usage.reset', async () => {
    await orca.storage.set(STORAGE_USAGE, emptyUsage() as unknown as JsonValue)
    const stateDir = resolveStateDir()
    if (stateDir) {
      const mcpUsagePath = path.join(stateDir, 'mcp-usage.json')
      if (fs.existsSync(mcpUsagePath)) {
        fs.rmSync(mcpUsagePath, { force: true })
      }
    }
    const state = await broadcastState()
    return { stats: state.stats, state }
  })
}

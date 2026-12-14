import type { JsonValue } from 'orca/host'

export {}

export interface PaletteSpec {
  id: string
  label: string
  bg: string
  card: string
  ink: string
  sub: string
  line: string
  tagBg: string
  primary: string
  primarySoft: string
  secondary: string
  secondarySoft: string
  track: string
  muted: string
}

export type VisualFrequency = 'minimal' | 'balanced' | 'proactive'

export interface PluginSettingsState {
  defaultPalette: string
  visualFrequency: VisualFrequency
  customPrimary: string
  customSecondary: string
  customBg: string
  motionEnabled: boolean
  archiveEnabled: boolean
  archiveFolderName: string
  archiveIndexEnabled: boolean
}

export interface TemplateSummary {
  id: string
  name: string
  category: string
  countRange: string
  defaultPalette: string
  motion: boolean
  description: string
  isCustom: boolean
  isFavorite: boolean
  baseTemplateId?: string
  theme?: Record<string, string>
  sampleData: Record<string, JsonValue>
  usageCount: number
  updatedAt?: string
}

export interface CustomPresetRecord {
  id: string
  name: string
  baseTemplateId: string
  category: string
  defaultPalette: string
  theme?: Record<string, string>
  motion: boolean
  description: string
  sampleData: Record<string, JsonValue>
  createdAt: string
  updatedAt: string
}

export interface ValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
  bytes: number
}

export interface LocalUsageStats {
  totalRenders: number
  templateCounts: Record<string, number>
  paletteCounts: Record<string, number>
  customPresetCount: number
}

export interface OnboardingState {
  completed: boolean
  completedAt: string | null
  skillInstalled: boolean
  skillInstalledPath: string | null
  skillDefaultTargetPath: string
}

export interface GalleryStatePayload {
  pluginVersion: string
  settings: PluginSettingsState
  palettes: PaletteSpec[]
  categories: string[]
  templates: TemplateSummary[]
  stats: LocalUsageStats
  onboarding: OnboardingState
  compactMenu: string
  liteSkillMarkdown: string
}

declare module 'orca' {
  interface PluginRequests {
    'state.get': {
      output: GalleryStatePayload
    }
    'template.render': {
      input: {
        templateId: string
        palette?: string
        motion?: boolean
        data?: Record<string, JsonValue>
        recordUsage?: boolean
      }
      output: {
        templateId: string
        palette: string
        html: string
        bytes: number
        promptText: string
      }
    }
    'custom.validate': {
      input: {
        id: string
        name: string
        baseTemplateId: string
        defaultPalette?: string
        theme?: Record<string, string>
        sampleData: unknown
        html?: string
        editingId?: string
      }
      output: ValidationResult
    }
    'custom.save': {
      input: {
        id: string
        name: string
        baseTemplateId: string
        category?: string
        defaultPalette?: string
        theme?: Record<string, string>
        motion?: boolean
        description?: string
        sampleData: Record<string, JsonValue>
        editingId?: string
      }
      output: {
        ok: true
        preset: CustomPresetRecord
        validation: ValidationResult
        state: GalleryStatePayload
      }
    }
    'custom.delete': {
      input: { templateId: string }
      output: {
        ok: true
        state: GalleryStatePayload
      }
    }
    'custom.export': {
      input: { templateId?: string } | undefined
      output: {
        filename: string
        bundleJson: string
        count: number
      }
    }
    'custom.import': {
      input: { bundleJson: string; overwrite?: boolean }
      output: {
        imported: number
        skipped: { id: string; reason: string }[]
        state: GalleryStatePayload
      }
    }
    'favorite.toggle': {
      input: { templateId: string }
      output: {
        templateId: string
        isFavorite: boolean
        favorites: string[]
      }
    }
    'settings.update': {
      input: Partial<PluginSettingsState>
      output: {
        settings: PluginSettingsState
        state: GalleryStatePayload
      }
    }
    'usage.reset': {
      output: {
        stats: LocalUsageStats
        state: GalleryStatePayload
      }
    }
    'skill.installLite': {
      input: { force?: boolean } | undefined
      output: {
        installed: boolean
        alreadyExisted: boolean
        path: string
        state: GalleryStatePayload
      }
    }
    'onboarding.complete': {
      input: { reset?: boolean } | undefined
      output: {
        onboarding: OnboardingState
        state: GalleryStatePayload
      }
    }
  }

  interface PluginPanelEvents {
    'state.changed': GalleryStatePayload
  }
}

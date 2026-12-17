import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, beforeEach, mockHost, mountWorker, test } from 'orca/testing'
import { softenHex, validateCustomPreset } from './engine'
import * as main from './worker'

let tempStateDir = ''
let tempSkillDir = ''

beforeEach(() => {
  tempStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-worker-test-'))
  tempSkillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-skill-test-'))
  process.env.BRIEFCARD_STATE_DIR = tempStateDir
  process.env.BRIEFCARD_SKILL_DIR = tempSkillDir
})

afterEach(() => {
  delete process.env.BRIEFCARD_STATE_DIR
  delete process.env.BRIEFCARD_SKILL_DIR
  if (tempStateDir && fs.existsSync(tempStateDir)) {
    fs.rmSync(tempStateDir, { recursive: true, force: true })
  }
  if (tempSkillDir && fs.existsSync(tempSkillDir)) {
    fs.rmSync(tempSkillDir, { recursive: true, force: true })
  }
})

test('loads 48 built-in templates, 6 palettes, compact BriefCard menu, and local-only defaults', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })
  const state = await worker.request('state.get')

  assert.equal(state.templates.length, 48)
  assert.equal(state.palettes.length, 6)
  assert.equal(state.settings.defaultPalette, 'paper')
  assert.equal(state.settings.visualFrequency, 'balanced')
  assert.equal(state.settings.archiveEnabled, true)
  assert.equal(state.settings.archiveFolderName, 'briefcard-files')
  assert.equal(state.settings.archiveIndexEnabled, true)
  assert.equal('telemetryOptIn' in state.settings, false)
  assert.equal('telemetryEndpoint' in state.settings, false)
  assert.equal('anonId' in state.stats, false)
  assert.equal(state.stats.customPresetCount, 0)
  assert.equal(state.onboarding.completed, false)
  assert.equal(state.onboarding.skillInstalled, false)
  assert.ok(state.compactMenu.includes('[BriefCard 全48型 選択メニュー]'))
  assert.ok(state.compactMenu.length > 400 && state.compactMenu.length < 2200)
  assert.ok(state.liteSkillMarkdown.includes('briefcard-lite'))
  assert.ok(state.liteSkillMarkdown.includes('カード出現頻度 `balanced`'))
  assert.ok(state.liteSkillMarkdown.includes('briefcard-files/'))
  assert.ok(fs.existsSync(path.join(tempStateDir, 'runtime-state.json')))
  assert.ok(fs.existsSync(path.join(tempStateDir, 'SKILL.lite.md')))
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('applies palette, custom HEX settings, and validates archive folder safety including Windows reserved names', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })

  const updated = await worker.request('settings.update', {
    defaultPalette: 'navy',
    visualFrequency: 'proactive',
    customPrimary: '#7C3AED',
    customBg: '#FAF8F5',
    archiveEnabled: true,
    archiveFolderName: 'charts-archive',
    archiveIndexEnabled: true,
  })
  assert.equal(updated.settings.defaultPalette, 'navy')
  assert.equal(updated.settings.visualFrequency, 'proactive')
  assert.ok(updated.state.liteSkillMarkdown.includes('【積極使用・1要点1枚】'))
  assert.ok(updated.state.liteSkillMarkdown.includes('1段落・1要点につき1枚'))
  assert.equal(updated.settings.customPrimary, '#7C3AED')
  assert.equal(updated.settings.archiveFolderName, 'charts-archive')

  await assert.rejects(
    () => worker.request('settings.update', { visualFrequency: 'invalid-mode' as never }),
    (err: unknown) => (err as { code?: string }).code === 'invalid_params',
  )

  await assert.rejects(
    () => worker.request('settings.update', { archiveFolderName: '../escape' }),
    (err: unknown) => (err as { code?: string }).code === 'invalid_params',
  )
  await assert.rejects(
    () => worker.request('settings.update', { archiveFolderName: 'CON' }),
    (err: unknown) => (err as { code?: string }).code === 'invalid_params',
  )

  const rendered = await worker.request('template.render', {
    templateId: '01-kpi-hero',
    recordUsage: true,
  })
  assert.equal(rendered.palette, 'navy')
  assert.ok(rendered.html.includes('#7C3AED'))
  assert.ok(rendered.html.includes(softenHex('#7C3AED')))
  assert.ok(rendered.html.includes('#FAF8F5'))
  assert.ok(rendered.html.includes('briefcard-autofit-style'))
  assert.ok(rendered.html.includes('briefcard-autofit-script'))

  // Ensure zero built-in templates retain ellipsis or line-clamp truncation
  const tplDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'templates')
  const cat = JSON.parse(fs.readFileSync(path.join(tplDir, 'catalog.json'), 'utf8')) as {
    templates: { id: string }[]
  }
  assert.equal(cat.templates.length, 48)
  for (const t of cat.templates) {
    const tplHtml = fs.readFileSync(path.join(tplDir, `${t.id}.html`), 'utf8')
    assert.equal(/text-overflow:\s*ellipsis/i.test(tplHtml), false, `${t.id} should not use ellipsis`)
    assert.equal(/-webkit-line-clamp:\s*\d+/i.test(tplHtml), false, `${t.id} should not use line-clamp`)
    assert.equal(
      /\\\{\\\{\(\?:?(?:primary\|secondary\|blue\|red)\):/.test(tplHtml),
      false,
      `${t.id} headline regex must include neutral`,
    )
    assert.equal(
      /\\\{\\\{[^\n]*(?:neutral|\[a-zA-Z\]\+)[^\n]*:/i.test(tplHtml),
      true,
      `${t.id} should support {{neutral:...}} headline highlight tokens`,
    )
  }

  const nextState = await worker.request('state.get')
  assert.equal(nextState.stats.totalRenders, 1)
  assert.equal(nextState.stats.templateCounts['01-kpi-hero'], 1)
  await worker.deactivate()
})

test('validates declarative presets strictly, blocks HTML/CSS injection, and supports save/export/import/overwrite', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })

  const badHtmlCheck = await worker.request('custom.validate', {
    id: 'bad-preset',
    name: '壊れたテスト',
    baseTemplateId: 'unknown-tpl',
    html: '<html><script>alert(1)</script></html>',
    sampleData: ['not-an-object'],
  })
  assert.equal(badHtmlCheck.valid, false)
  assert.ok(badHtmlCheck.errors.length >= 3)

  const badThemeCheck = validateCustomPreset(
    {
      id: 'bad-theme-box',
      name: '不正色テスト',
      baseTemplateId: '01-kpi-hero',
      theme: { primary: 'url(https://evil.example/beacon)' },
      sampleData: { headline: 'A' },
    },
    new Set(['01-kpi-hero']),
    { paper: { label: 'p', bg: '#F6F5F0', card: '#FFF', ink: '#111', sub: '#555', line: '#DDD', tagBg: '#EEE', primary: '#1D4ED8', primarySoft: '#E8F0FE', secondary: '#C81E1E', secondarySoft: '#FDECEC', track: '#DDD', muted: '#999' } },
  )
  assert.equal(badThemeCheck.valid, false)

  const sampleData = {
    tag: '月次KPI',
    headline: '{{primary:売上120%}}成長プリセット',
    heroes: [{ label: '売上', value: '120', suffix: '%' }],
  }
  const goodCheck = await worker.request('custom.validate', {
    id: 'my-kpi-box',
    name: '自社テスト指標',
    baseTemplateId: '01-kpi-hero',
    defaultPalette: 'emerald',
    theme: { primary: '#0F766E' },
    sampleData,
  })
  assert.equal(goodCheck.valid, true)
  assert.deepEqual(goodCheck.errors, [])

  const saved = await worker.request('custom.save', {
    id: 'my-kpi-box',
    name: '自社テスト指標',
    baseTemplateId: '01-kpi-hero',
    defaultPalette: 'emerald',
    theme: { primary: '#0F766E' },
    description: '独自のKPI確認プリセット',
    sampleData,
  })
  assert.equal(saved.state.templates.length, 49)
  assert.ok(saved.state.compactMenu.includes('my-kpi-box'))

  const renderedPreset = await worker.request('template.render', {
    templateId: 'my-kpi-box',
    data: { ...sampleData, theme: { primary: 'url(https://blocked.example)' } },
  })
  assert.ok(renderedPreset.html.includes('#0F766E'))
  assert.ok(!renderedPreset.html.includes('blocked.example'))
  assert.ok(renderedPreset.html.includes('売上120%'))

  const exported = await worker.request('custom.export', {})
  assert.equal(exported.count, 1)
  assert.ok(exported.filename.startsWith('briefcard-preset'))
  assert.ok(exported.bundleJson.includes('"briefcard-preset-bundle"'))

  // Import without overwrite skips duplicate ID
  const dupSkip = await worker.request('custom.import', {
    bundleJson: exported.bundleJson,
    overwrite: false,
  })
  assert.equal(dupSkip.imported, 0)
  assert.equal(dupSkip.skipped.length, 1)

  // Import with overwrite replaces cleanly
  const dupOverwrite = await worker.request('custom.import', {
    bundleJson: exported.bundleJson,
    overwrite: true,
  })
  assert.equal(dupOverwrite.imported, 1)

  const deleted = await worker.request('custom.delete', { templateId: 'my-kpi-box' })
  assert.equal(deleted.state.templates.length, 48)

  const reimported = await worker.request('custom.import', { bundleJson: exported.bundleJson })
  assert.equal(reimported.imported, 1)
  assert.equal(reimported.state.templates.length, 49)
  await worker.deactivate()
})

test('supports lite skill installation without overwrite, onboarding completion/reset, and local usage reset', async () => {
  const host = mockHost()
  const worker = await mountWorker(main, { host })

  const initialState = await worker.request('state.get')
  assert.equal(initialState.onboarding.completed, false)
  assert.equal(initialState.onboarding.skillInstalled, false)

  const inst1 = await worker.request('skill.installLite')
  assert.equal(inst1.installed, true)
  assert.equal(inst1.alreadyExisted, false)
  assert.equal(inst1.state.onboarding.skillInstalled, true)
  assert.ok(fs.existsSync(path.join(tempSkillDir, 'SKILL.md')))

  // Managed SKILL.md must auto-sync when visualFrequency changes
  await worker.request('settings.update', { visualFrequency: 'proactive' })
  const syncedSkill = fs.readFileSync(path.join(tempSkillDir, 'SKILL.md'), 'utf8')
  assert.ok(syncedSkill.includes('【積極使用・1要点1枚】'))
  assert.ok(syncedSkill.includes('3〜6枚'))
  assert.ok(syncedSkill.includes('カード出現頻度 `proactive`'))

  // User-customized non-BriefCard SKILL.md must NOT be overwritten automatically or without force
  fs.writeFileSync(path.join(tempSkillDir, 'SKILL.md'), 'CUSTOM_KEEP', 'utf8')
  await worker.request('settings.update', { visualFrequency: 'minimal' })
  const inst2 = await worker.request('skill.installLite')
  assert.equal(inst2.alreadyExisted, true)
  assert.equal(fs.readFileSync(path.join(tempSkillDir, 'SKILL.md'), 'utf8'), 'CUSTOM_KEEP')

  const doneRes = await worker.request('onboarding.complete', {})
  assert.equal(doneRes.onboarding.completed, true)

  const reopenRes = await worker.request('onboarding.complete', { reset: true })
  assert.equal(reopenRes.onboarding.completed, false)

  await worker.request('template.render', {
    templateId: '32-money-sankey',
    data: { headline: 'ローカル集計確認' },
    recordUsage: true,
  })
  const resetRes = await worker.request('usage.reset')
  assert.equal(resetRes.stats.totalRenders, 0)

  await worker.deactivate()
})

import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SERVER_PATH = path.join(__dirname, 'server.mjs')

function startMcpClient(envOverrides) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    env: { ...process.env, ...envOverrides },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const rl = readline.createInterface({ input: child.stdout })
  const pending = new Map()
  let nextId = 1

  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    const msg = JSON.parse(trimmed)
    if (msg.id != null && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id)
      pending.delete(msg.id)
      resolve(msg)
    }
  })

  function rpc(method, params) {
    const id = nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`RPC timeout for ${method}`))
      }, 5000)
      pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer)
          resolve(val)
        },
      })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  return {
    rpc,
    close: () => {
      rl.close()
      child.stdin.end()
      child.kill()
    },
  }
}

test('BriefCard MCP renders charts/presets securely, restricts scratch outputDir, guards system/macOS case paths, and writes sandboxed archives only when saveToDir is provided', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-state-'))
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-scratch-'))
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-project-'))
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-outside-'))
  const symlinkProj = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-symlink-'))
  const botHomeDir = path.join(os.homedir(), '.orca', 'bots', 'bot')
  const lowerLibDir = path.join(os.homedir(), 'library')

  fs.writeFileSync(
    path.join(stateDir, 'runtime-state.json'),
    JSON.stringify({
      schemaVersion: 2,
      settings: {
        defaultPalette: 'emerald',
        customPrimary: '#0F766E',
        customSecondary: '#B91C1C',
        customBg: '#F4FBF8',
        motionEnabled: true,
        archiveEnabled: true,
        archiveFolderName: 'briefcard-files',
        archiveIndexEnabled: true,
      },
      // Legacy customTemplates HTML must be ignored; only declarative customPresets with valid baseTemplateId work
      customTemplates: [
        {
          id: 'legacy-evil',
          name: 'Legacy',
          html: '<!DOCTYPE html><html><script>alert(1)</script><script id="orca-data" type="application/json">{}</script></html>',
          sampleData: {},
        },
      ],
      customPresets: [
        {
          id: 'my-custom-box',
          name: '社内KPIプリセット',
          baseTemplateId: '01-kpi-hero',
          category: '自作プリセット',
          defaultPalette: 'emerald',
          theme: { bg: '#F4FBF8' },
          motion: true,
          description: '内蔵KPIベースの安全プリセット',
          sampleData: { headline: 'サンプルKPI' },
        },
      ],
      favorites: [],
    }),
  )

  const client = startMcpClient({
    BRIEFCARD_STATE_DIR: stateDir,
    ORCA_CHAT_SCRATCH_DIR: scratchDir,
  })

  try {
    const initRes = await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    assert.equal(initRes.result.serverInfo.name, 'briefcard')
    assert.ok(initRes.result.instructions.includes('[BriefCard 全49型 選択メニュー]'))
    assert.ok(initRes.result.instructions.includes('my-custom-box'))
    assert.ok(!initRes.result.instructions.includes('legacy-evil'))

    const resRead = await client.rpc('resources/read', { uri: 'briefcard://catalog-menu' })
    assert.ok(resRead.result.contents[0].text.includes('32-money-sankey'))

    const schemasRes = await client.rpc('tools/call', {
      name: 'get_visual_schemas',
      arguments: { templateIds: ['01-kpi-hero', '32-money-sankey', 'my-custom-box', 'legacy-evil'] },
    })
    const parsedSchemas = JSON.parse(schemasRes.result.content[0].text)
    assert.equal(parsedSchemas.schemas.length, 3)
    assert.deepEqual(parsedSchemas.missing, ['legacy-evil'])
    assert.equal(parsedSchemas.activeSettings.archiveFolderName, 'briefcard-files')

    // Render with explicit saveToDir + directive-breaking characters in title + non-HEX theme injection
    const renderRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '01-kpi-hero',
        outFile: 'kpi-test.html',
        title: '売上成長\nテスト{safe}',
        saveToDir: projectDir,
        theme: { primary: 'url(https://evil.example)', secondary: '#991B1B' },
        data: {
          tag: 'テスト',
          headline: '{{primary:売上100億}}突破',
          heroes: [{ label: '売上', value: '100', unit: '億' }],
        },
      },
    })
    assert.equal(renderRes.result.isError, undefined)
    assert.ok(renderRes.result.content[0].text.includes('::orca-visual{file="kpi-test.html" title="売上成長 テストsafe"}'))
    assert.ok(renderRes.result.content[0].text.includes('再利用保存: briefcard-files/'))
    const renderedOut = fs.readFileSync(path.join(scratchDir, 'kpi-test.html'), 'utf8')
    assert.ok(!renderedOut.includes('evil.example'))
    assert.ok(renderedOut.includes('#991B1B'))
    assert.ok(renderedOut.includes('briefcard-autofit-style'))
    assert.ok(renderedOut.includes('briefcard-autofit-script'))

    const archiveDir = path.join(projectDir, 'briefcard-files')
    assert.ok(fs.existsSync(path.join(archiveDir, 'manifest.json')))
    assert.ok(fs.existsSync(path.join(archiveDir, 'index.html')))
    const archivedFiles = fs.readdirSync(archiveDir).filter((f) => f.endsWith('.html') && f !== 'index.html')
    assert.equal(archivedFiles.length, 1)
    assert.ok(archivedFiles[0].includes('01-kpi-hero'))

    const indexContent = fs.readFileSync(path.join(archiveDir, 'index.html'), 'utf8')
    assert.ok(indexContent.includes('BriefCard 図解アーカイブ'))
    assert.ok(indexContent.includes('fr.sandbox = "allow-scripts";'))
    assert.ok(indexContent.includes('minmax(min(310px, 100%), 1fr)'))
    assert.ok(indexContent.includes(archivedFiles[0]))

    // Omitting saveToDir MUST NOT create briefcard-files in process.cwd()
    const cwdBefore = fs.existsSync(path.join(process.cwd(), 'briefcard-files'))
    const noArchiveRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '01-kpi-hero',
        outFile: 'no-archive.html',
        data: { headline: 'アーカイブ省略確認', heroes: [{ label: 'A', value: '1' }] },
      },
    })
    assert.equal(noArchiveRes.result.isError, undefined)
    assert.ok(!noArchiveRes.result.content[0].text.includes('再利用保存:'))
    assert.equal(fs.existsSync(path.join(process.cwd(), 'briefcard-files')), cwdBefore)

    // Guard check: bot home and case-variant ~/library MUST NOT allow archive writes
    for (const badTarget of [botHomeDir, lowerLibDir, '/System/Library']) {
      const guardRes = await client.rpc('tools/call', {
        name: 'render_visual_template',
        arguments: {
          templateId: '01-kpi-hero',
          outFile: 'guard-skip.html',
          saveToDir: badTarget,
          data: { headline: 'テスト', heroes: [{ label: 'A', value: '1' }] },
        },
      })
      assert.equal(guardRes.result.isError, undefined)
      assert.ok(!guardRes.result.content[0].text.includes('再利用保存:'))
    }
    assert.equal(fs.existsSync(path.join(botHomeDir, 'briefcard-files')), false)

    // Symlink briefcard-files dir inside project MUST fail safely without breaking JSON-RPC response
    fs.symlinkSync(outsideDir, path.join(symlinkProj, 'briefcard-files'))
    const symlinkRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '01-kpi-hero',
        outFile: 'symlink-archive-skip.html',
        saveToDir: symlinkProj,
        data: { headline: 'Symlink Guard', heroes: [{ label: 'A', value: '1' }] },
      },
    })
    assert.equal(symlinkRes.result.isError, undefined)
    assert.ok(symlinkRes.result.content[0].text.includes('::orca-visual{file="symlink-archive-skip.html"'))
    assert.equal(fs.readdirSync(outsideDir).length, 0)

    // Batch render including declarative preset
    const batchRes = await client.rpc('tools/call', {
      name: 'render_visual_batch',
      arguments: {
        saveToDir: projectDir,
        items: [
          {
            templateId: '32-money-sankey',
            outFile: 'batch-1.html',
            title: '収支フロー',
            data: {
              headline: 'A',
              unit: '億',
              left: [{ id: 'a', label: '収入', value: 100 }, { id: 'b', label: '他', value: 20 }],
              right: [{ id: 'c', label: '原価', value: 60 }, { id: 'd', label: '利益', value: 60 }],
              links: [
                { from: 'a', to: 'c', value: 60 },
                { from: 'a', to: 'd', value: 40 },
                { from: 'b', to: 'd', value: 20 },
              ],
            },
          },
          { templateId: 'my-custom-box', outFile: 'batch-2.html', title: '社内KPI', data: { headline: 'B', heroes: [{ label: 'B', value: '2' }] } },
        ],
      },
    })
    const batchText = batchRes.result.content[0].text
    assert.ok(batchText.includes('::orca-visual{file="batch-1.html"'))
    assert.ok(batchText.includes('::orca-visual{file="batch-2.html"'))
    const manifest = JSON.parse(fs.readFileSync(path.join(archiveDir, 'manifest.json'), 'utf8'))
    assert.equal(manifest.length, 3)

    // Output directory outside scratchDir MUST be refused
    const badOutDirRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '01-kpi-hero',
        outputDir: outsideDir,
        outFile: 'escape.html',
        data: { headline: 'bad' },
      },
    })
    assert.equal(badOutDirRes.result.isError, true)
    assert.equal(fs.existsSync(path.join(outsideDir, 'escape.html')), false)

    // Path traversal & Windows reserved device names MUST be refused
    for (const badOutFile of ['../escape.html', 'CON.html', 'aux.html']) {
      const badPathRes = await client.rpc('tools/call', {
        name: 'render_visual_template',
        arguments: {
          templateId: '01-kpi-hero',
          outFile: badOutFile,
          data: { headline: 'bad' },
        },
      })
      assert.equal(badPathRes.result.isError, true)
    }
  } finally {
    client.close()
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(scratchDir, { recursive: true, force: true })
    fs.rmSync(projectDir, { recursive: true, force: true })
    fs.rmSync(outsideDir, { recursive: true, force: true })
    fs.rmSync(symlinkProj, { recursive: true, force: true })
  }
})

test('BriefCard MCP defaults visualFrequency to balanced and reflects proactive frequency across initialize, resources, and tool metadata', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-freq-state-'))
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-freq-scratch-'))

  // 1. Default (missing visualFrequency in runtime-state.json) -> balanced
  fs.writeFileSync(
    path.join(stateDir, 'runtime-state.json'),
    JSON.stringify({ schemaVersion: 2, settings: { defaultPalette: 'paper' }, customPresets: [] }),
  )
  const client = startMcpClient({
    BRIEFCARD_STATE_DIR: stateDir,
    ORCA_CHAT_SCRATCH_DIR: scratchDir,
  })
  try {
    const initDefault = await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    assert.ok(initDefault.result.instructions.includes('カード出現頻度 `balanced`'))
    assert.ok(initDefault.result.instructions.includes('1〜2枚'))

    const settingsDefault = await client.rpc('tools/call', { name: 'get_visual_settings', arguments: {} })
    const parsedDefault = JSON.parse(settingsDefault.result.content[0].text)
    assert.equal(parsedDefault.settings.visualFrequency, 'balanced')

    // 2. Update runtime-state.json to proactive -> immediate reflection on next initialize / resource / tool call
    fs.writeFileSync(
      path.join(stateDir, 'runtime-state.json'),
      JSON.stringify({
        schemaVersion: 2,
        settings: { defaultPalette: 'paper', visualFrequency: 'proactive' },
        customPresets: [],
      }),
    )
    const initPro = await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    assert.ok(initPro.result.instructions.includes('【積極使用・1要点1枚】'))
    assert.ok(initPro.result.instructions.includes('1段落・1要点につき1枚'))
    assert.ok(initPro.result.instructions.includes('カード出現頻度 `proactive`'))

    const skillPro = await client.rpc('resources/read', { uri: 'briefcard://lite-skill' })
    assert.ok(skillPro.result.contents[0].text.includes('【積極使用・1要点1枚】'))

    const schemasPro = await client.rpc('tools/call', {
      name: 'get_visual_schemas',
      arguments: { templateIds: ['01-kpi-hero'] },
    })
    const parsedSchemasPro = JSON.parse(schemasPro.result.content[0].text)
    assert.equal(parsedSchemasPro.activeSettings.visualFrequency, 'proactive')
    assert.ok(parsedSchemasPro.activeSettings.frequencyGuide.includes('3〜6枚'))
  } finally {
    client.close()
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(scratchDir, { recursive: true, force: true })
  }
})

test('BriefCard positioning maps (10-quadrant-map, 25-positioning-bubble) render with outer axes, data-bf-skip, and valid data', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-pos-state-'))
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-pos-scratch-'))
  fs.writeFileSync(
    path.join(stateDir, 'runtime-state.json'),
    JSON.stringify({ schemaVersion: 2, settings: { defaultPalette: 'paper' }, customPresets: [] }),
  )
  const client = startMcpClient({
    BRIEFCARD_STATE_DIR: stateDir,
    ORCA_CHAT_SCRATCH_DIR: scratchDir,
  })
  try {
    await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    const qmRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '10-quadrant-map',
        outFile: 'quad-test.html',
        data: {
          tag: 'テスト',
          headline: '右上を狙う',
          xAxis: { left: '左軸', right: '右軸' },
          yAxis: { top: '上軸', bottom: '下軸' },
          points: [
            { name: '点A', x: 25, y: 75, tone: 'neutral' },
            { name: '点B', x: 80, y: 80, tone: 'primary', highlight: true },
          ],
        },
      },
    })
    assert.equal(qmRes.result.isError, undefined)
    const qmHtml = fs.readFileSync(path.join(scratchDir, 'quad-test.html'), 'utf8')
    assert.ok(qmHtml.includes('data-bf-skip="1"') || qmHtml.includes('setAttribute("data-bf-skip", "1")'))
    assert.ok(qmHtml.includes('qm-xbar'))
    assert.ok(qmHtml.includes('qm-legend'))
    assert.ok(qmHtml.includes('closest("[data-bf-skip]")'))
    const qmMatch = qmHtml.match(/<script id="orca-data" type="application\/json">([\s\S]*?)<\/script>/)
    assert.ok(qmMatch)
    assert.equal(JSON.parse(qmMatch[1]).points.length, 2)

    const bubRes = await client.rpc('tools/call', {
      name: 'render_visual_template',
      arguments: {
        templateId: '25-positioning-bubble',
        outFile: 'bubble-test.html',
        data: {
          tag: 'バブルテスト',
          headline: '空白を狙う',
          xAxis: { left: '左', right: '右' },
          yAxis: { top: '上', bottom: '下' },
          bubbles: [
            { name: 'A社', x: 30, y: 40, size: 70, tone: 'secondary', shiftTo: { x: 60, y: 75 } },
            { name: 'B社', x: 80, y: 80, size: 50, tone: 'primary', highlight: true },
          ],
        },
      },
    })
    assert.equal(bubRes.result.isError, undefined)
    const bubHtml = fs.readFileSync(path.join(scratchDir, 'bubble-test.html'), 'utf8')
    assert.ok(bubHtml.includes('setAttribute("data-bf-skip", "1")'))
    assert.ok(bubHtml.includes('v-xbar'))
    assert.ok(bubHtml.includes('v-legend'))
    const bubMatch = bubHtml.match(/<script id="orca-data" type="application\/json">([\s\S]*?)<\/script>/)
    assert.ok(bubMatch)
    assert.equal(JSON.parse(bubMatch[1]).bubbles.length, 2)
  } finally {
    client.close()
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(scratchDir, { recursive: true, force: true })
  }
})

test('BriefCard v0.2.0 new templates (39..48) render via render_visual_batch with neutral tokens and autofit script', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-v020-state-'))
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-v020-scratch-'))
  fs.writeFileSync(
    path.join(stateDir, 'runtime-state.json'),
    JSON.stringify({ schemaVersion: 2, settings: { defaultPalette: 'paper' }, customPresets: [] }),
  )
  const cat = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'assets', 'templates', 'catalog.json'), 'utf8'))
  const new10 = cat.templates.filter((t) => /^(39|4[0-8])-/.test(t.id))
  assert.equal(new10.length, 10)

  const client = startMcpClient({
    BRIEFCARD_STATE_DIR: stateDir,
    ORCA_CHAT_SCRATCH_DIR: scratchDir,
  })
  try {
    await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    const listRes = await client.rpc('tools/call', { name: 'list_visual_templates', arguments: { compact: true } })
    assert.ok(listRes.result.content[0].text.includes('[BriefCard 全48型 選択メニュー]'))

    for (const chunk of [new10.slice(0, 5), new10.slice(5, 10)]) {
      const batchRes = await client.rpc('tools/call', {
        name: 'render_visual_batch',
        arguments: {
          items: chunk.map((t) => ({
            templateId: t.id,
            outFile: `${t.id}.html`,
            data: t.sampleData,
          })),
        },
      })
      assert.equal(batchRes.result.isError, false)
      assert.ok(batchRes.result.content[0].text.includes(`生成完了: ${chunk.length}/${chunk.length}件`))
    }

    for (const t of new10) {
      const outPath = path.join(scratchDir, `${t.id}.html`)
      assert.ok(fs.existsSync(outPath), `Missing rendered file for ${t.id}`)
      const html = fs.readFileSync(outPath, 'utf8')
      assert.ok(html.includes('_resolvedTheme'))
      assert.ok(html.includes('briefcard-autofit-script'))
      assert.equal(/<table\b/i.test(html), false, `${t.id} must not contain <table>`)
    }
  } finally {
    client.close()
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(scratchDir, { recursive: true, force: true })
  }
})

test('BriefCard v0.2.4 keeps story-stepper pace and splits fast tables (~2.95s median) from medium read-paced guides (~7.05s median)', async () => {
  const templatesDir = path.resolve(import.meta.dirname, '..', 'assets', 'templates')
  const stepperHtml = fs.readFileSync(path.join(templatesDir, '21-story-stepper.html'), 'utf8')
  assert.ok(stepperHtml.includes('--v-dur: 2200ms'), '21-story-stepper must preserve --v-dur: 2200ms')
  assert.ok(stepperHtml.includes('var STEP = 2200'), '21-story-stepper must preserve STEP = 2200')

  const cat = JSON.parse(fs.readFileSync(path.join(templatesDir, 'catalog.json'), 'utf8'))
  const targetIds = [
    '01-kpi-hero',
    '05-trend-steps',
    '30-smart-table',
    '32-money-sankey',
    '42-io-pipeline',
    '43-hub-integration',
    '44-boundary-gate',
    '45-howto-steps',
  ]
  const picks = targetIds.map((id) => {
    const t = cat.templates.find((x) => x.id === id)
    assert.ok(t, `Missing template ${id}`)
    return t
  })

  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-v024-state-'))
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mcp-v024-scratch-'))
  fs.writeFileSync(
    path.join(stateDir, 'runtime-state.json'),
    JSON.stringify({ schemaVersion: 2, settings: { defaultPalette: 'paper', motionEnabled: true }, customPresets: [] }),
  )

  const client = startMcpClient({
    BRIEFCARD_STATE_DIR: stateDir,
    ORCA_CHAT_SCRATCH_DIR: scratchDir,
  })
  try {
    await client.rpc('initialize', { protocolVersion: '2024-11-05' })
    const batchRes = await client.rpc('tools/call', {
      name: 'render_visual_batch',
      arguments: {
        items: picks.map((t) => ({
          templateId: t.id,
          outFile: `${t.id}.html`,
          data: t.sampleData,
        })),
      },
    })
    assert.equal(batchRes.result.isError, false)
    assert.ok(batchRes.result.content[0].text.includes(`生成完了: ${picks.length}/${picks.length}件`))

    for (const t of picks) {
      const outPath = path.join(scratchDir, `${t.id}.html`)
      assert.ok(fs.existsSync(outPath), `Missing rendered file for ${t.id}`)
      const bytes = fs.statSync(outPath).size
      assert.ok(bytes < 512 * 1024, `${t.id} rendered bytes (${bytes}) must stay < 512KB`)
      const html = fs.readFileSync(outPath, 'utf8')
      assert.ok(html.includes('IntersectionObserver'), `${t.id} must trigger motion via IntersectionObserver`)
    }
    assert.ok(fs.readFileSync(path.join(scratchDir, '01-kpi-hero.html'), 'utf8').includes('COUNT_DUR = 850'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '05-trend-steps.html'), 'utf8').includes('clip-path: inset(-20px 100% -20px 0)'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '30-smart-table.html'), 'utf8').includes('var(--v-step, 0.65s)'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '42-io-pipeline.html'), 'utf8').includes('getTotalLength()'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '43-hub-integration.html'), 'utf8').includes('v-link-'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '44-boundary-gate.html'), 'utf8').includes('v-zone.is-right'))
    assert.ok(fs.readFileSync(path.join(scratchDir, '45-howto-steps.html'), 'utf8').includes('--v-step'))
  } finally {
    client.close()
    fs.rmSync(stateDir, { recursive: true, force: true })
    fs.rmSync(scratchDir, { recursive: true, force: true })
  }
})

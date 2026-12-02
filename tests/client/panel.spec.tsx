// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import * as React from 'react'

// The browser half is a CJS bundle for the DSH module loader, so the only way to
// prove the panel actually renders is to load it the way the host does and drive
// it with real DOM events. Clicking through the running app is not reproducible
// (and on this machine it competes with other windows), so the render test is the
// regression gate: every tab has to mount, switch, and show what its route
// returned.

const BUNDLE = join(__dirname, '..', '..', 'client', 'verymath.js')

interface Registration {
  readonly slot: string
  readonly component: (props?: Record<string, unknown>) => unknown
}

function loadPanel(): (props?: Record<string, unknown>) => unknown {
  const code = readFileSync(BUNDLE, 'utf8')
  let entry: { id: string, factory: (req: (name: string) => unknown) => Record<string, unknown> } | undefined
  const fakeWindow = { __ModuleLoader__: { load: (loaded: typeof entry) => { entry = loaded } } }
  // eslint-disable-next-line no-new-func
  new Function('window', code)(fakeWindow)
  if (entry === undefined) throw new Error('bundle did not call window.__ModuleLoader__.load')
  const exports = entry.factory((name: string) => {
    if (name === 'react') return React
    throw new Error(`unexpected require(${name})`)
  })

  const registrations: Registration[] = []
  const ctx = {
    slots: {
      inject: (_slot: string, callback: () => unknown) => { callback(); return () => undefined },
      register: (options: Record<string, unknown>, component: Registration['component']) => {
        registrations.push({ slot: String(options.name), component })
        return () => undefined
      },
    },
    effect: (callback: () => unknown) => { callback(); return () => undefined },
  }
  ;(exports.apply as (ctx: unknown) => void)(ctx)
  const panel = registrations.find((item) => item.slot === 'main')
  if (panel === undefined) throw new Error('bundle did not register the main panel')
  return panel.component
}

const ENV_BODY = {
  ready: 5,
  total: 7,
  workspace: '/tmp/demo-workspace',
  rows: [
    { id: 'python', label: 'Python 3', enables: '术语库构建', state: 'ready', detail: 'Python 3.14.7' },
    { id: 'sage', label: 'SageMath', enables: '本机 Sage 执行', state: 'missing', hint: 'conda create -n sage sage=10.9' },
  ],
}

const GLOSSARY_BODY = {
  stats: {
    total: 3, withExamples: 1, aliases: 1, fields: ['代数学'],
    missingExamples: ['manifold'], missingField: ['cohomology'],
    missingExampleCount: 1, missingFieldCount: 1,
  },
  matched: 2,
  truncated: false,
  terms: [
    { term_id: 'manifold', en: 'manifold', cn: '流形', matchedBy: 'en', pos: '名词', field: ['拓扑学'], examples: [{ en: 'a smooth manifold', cn: '光滑流形' }] },
    { term_id: 'manifold__1', en: 'manifold', cn: '多样体', matchedBy: 'en' },
  ],
}

const PAPER_BODY = {
  title: 'Demo Paper',
  entities: 2,
  sharedNodes: [],
  cycles: [],
  isolated: [],
  longestChain: ['Theorem 1', 'Lemma 1'],
  topDownOrder: ['Theorem 1', 'Lemma 1'],
  bottomUpLevels: [['Lemma 1'], ['Theorem 1']],
  metrics: [],
  graph: {
    width: 400,
    height: 200,
    nodes: [
      { id: 'Lemma 1', label: 'Lemma 1', type: 'LEMMA', x: 20, y: 20, width: 176, height: 38, shared: false, inDegree: 1, outDegree: 0, supportsMainTheorem: true, statement: '辅助引理' },
      { id: 'Theorem 1', label: 'Theorem 1', type: 'THEOREM', x: 20, y: 90, width: 176, height: 38, shared: false, inDegree: 0, outDegree: 1, supportsMainTheorem: true, statement: '主定理陈述' },
    ],
    edges: [{ from: 'Theorem 1', to: 'Lemma 1', uncertain: false, external: false }],
  },
}

const SKILLS_BODY = {
  skills: [
    { name: 'math-glossary', description: '构建与查询双语术语库', files: 12 },
    { name: 'math-paper-reading', description: '论文结构化提取', files: 9 },
  ],
}

function mockFetch(overrides: Record<string, unknown> = {}): ReturnType<typeof vi.fn> {
  const table: Record<string, unknown> = {
    '/api/verymath/workspaces': { workspaces: [] },
    '/api/verymath/env': ENV_BODY,
    '/api/verymath/glossaries': { glossaries: [{ path: 'glossary/glossary.json', terms: 3, updatedAt: '2026-01-01' }] },
    '/api/verymath/glossary': GLOSSARY_BODY,
    '/api/verymath/structures': { structures: [{ path: 'demo_structure.json', title: 'Demo Paper', entities: 2 }] },
    '/api/verymath/paper': PAPER_BODY,
    '/api/verymath/skills': SKILLS_BODY,
    ...overrides,
  }
  const fetchMock = vi.fn(async (input: unknown, init?: unknown) => {
    const url = String(input)
    const base = url.split('?')[0] ?? url
    // A POST write echoes the patch it applied, which is enough for the panel.
    if ((init as RequestInit | undefined)?.method === 'POST') return new Response(JSON.stringify({ added: [], updated: ['manifold'], stats: GLOSSARY_BODY.stats }), { status: 200 })
    const body = table[base]
    if (body === undefined) return new Response(JSON.stringify({ error: `no mock for ${base}` }), { status: 404 })
    return new Response(JSON.stringify(body), { status: 200 })
  })
  globalThis.fetch = fetchMock as unknown as typeof fetch
  return fetchMock
}

beforeEach(() => {
  mockFetch()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('panel renders', () => {
  it('shows the environment tab with real probe rows first', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))

    expect(screen.getByText('VeryMath 数学科研')).toBeTruthy()
    for (const tab of ['环境', '术语库', '论文图', '技能']) {
      expect(screen.getByRole('tab', { name: tab })).toBeTruthy()
    }
    expect(screen.getByRole('tab', { name: '环境' }).getAttribute('aria-selected')).toBe('true')
    // Workspace bar stays hidden when <= 1 workspace is open.
    expect(screen.queryByLabelText('VeryMath 工作区')).toBeNull()
    await waitFor(() => expect(screen.getByText('5/7')).toBeTruthy())
    expect(screen.getByText(/\/tmp\/demo-workspace/)).toBeTruthy()
    expect(screen.getByText('Python 3.14.7')).toBeTruthy()
    // A missing tool must carry an actionable, copyable command.
    expect(screen.getByText('conda create -n sage sage=10.9')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: '复制' }).length).toBeGreaterThan(0)
  })

  it('switches to the glossary tab and shows stats, gaps and terms', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))

    await waitFor(() => expect(screen.getByText('glossary/glossary.json（3 条）')).toBeTruthy())
    // Stats strip.
    expect(screen.getByText('别名行')).toBeTruthy()
    expect(screen.getByText('缺例句')).toBeTruthy()
    // The gap list is a to-do, reachable by one click.
    const gapButton = await screen.findByRole('button', { name: /看缺口清单/ })
    fireEvent.click(gapButton)
    // '缺例句' labels both the stat and the gap block, so count rather than get.
    expect((await screen.findAllByText('缺例句')).length).toBeGreaterThan(1)
    expect(screen.getByText('cohomology')).toBeTruthy()

    // Search drives the query route; the term cards show examples.
    const search = screen.getByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('a smooth manifold — 光滑流形')).toBeTruthy())
    expect(screen.getByText('多样体')).toBeTruthy()
  })

  it('opens the editor for a term and for a new one', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('流形')).toBeTruthy())

    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[0])
    // Locate the form inputs by placeholder: the search box has its own, so these
    // can only be the editor's en/cn fields.
    const enField = (await screen.findByPlaceholderText('manifold')) as HTMLInputElement
    const cnField = screen.getByPlaceholderText('流形') as HTMLInputElement
    expect(enField.value).toBe('manifold')
    expect(cnField.value).toBe('流形')
    expect(screen.getByText(/带 term_id 提交/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '新增术语' }))
    expect(await screen.findByText(/不带 term_id = 新增/)).toBeTruthy()
    expect((screen.getByPlaceholderText('manifold') as HTMLInputElement).value).toBe('')
  })

  it('posts an edit to the write route', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('流形')).toBeTruthy())

    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[0])
    const cnField = (await screen.findByPlaceholderText('流形')) as HTMLInputElement
    fireEvent.change(cnField, { target: { value: '流形（几何）' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => {
      const calls = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls
      const write = calls.find((call) => String(call[0]) === '/api/verymath/glossary/upsert')
      expect(write, 'the panel must POST to the upsert route').toBeDefined()
      const payload = JSON.parse(String((write![1] as { body: string }).body))
      expect(payload).toMatchObject({ path: 'glossary/glossary.json' })
      expect(payload.terms[0]).toMatchObject({ term_id: 'manifold', cn: '流形（几何）' })
    })
  })

  it('keeps a single editor open at a time', async () => {
    // Two open forms on one document invite saving a stale draft over a fresh edit,
    // so opening another row's editor must close the first (and vice versa for 新增).
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('流形')).toBeTruthy())

    const editButtons = screen.getAllByRole('button', { name: '编辑' })
    fireEvent.click(editButtons[0]!)
    expect(screen.getAllByText(/带 term_id 提交/)).toHaveLength(1)

    fireEvent.click(editButtons[1]!)
    await waitFor(() => expect(screen.getAllByText(/带 term_id 提交/)).toHaveLength(1))
    // The second row's draft is the one now on screen.
    expect((screen.getByPlaceholderText('流形') as HTMLInputElement).value).toBe('多样体')

    // 新增 closes the row editor instead of stacking a second form.
    fireEvent.click(screen.getByRole('button', { name: '新增术语' }))
    await waitFor(() => expect(screen.queryByText(/带 term_id 提交/)).toBeNull())
    expect(screen.getByText(/不带 term_id = 新增/)).toBeTruthy()
  })

  it('keeps the draft when the list refreshes with new objects for the same term', async () => {
    // The list reloads after every save, and 刷新 reloads it on demand: each reload
    // delivers the same terms as fresh objects. Resetting the draft on the object
    // (rather than on term_id) threw away whatever the user had typed.
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('流形')).toBeTruthy())

    fireEvent.click(screen.getAllByRole('button', { name: '编辑' })[0]!)
    const cnField = (await screen.findByPlaceholderText('流形')) as HTMLInputElement
    fireEvent.change(cnField, { target: { value: '流形（正在输入）' } })
    expect(cnField.value).toBe('流形（正在输入）')

    // This is what actually re-fetches: the tab's own 刷新 button.
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await new Promise((resolve) => setTimeout(resolve, 80))
    const after = screen.getByPlaceholderText('流形') as HTMLInputElement
    expect(after.value).toBe('流形（正在输入）')
  })

  it('renders the delete button with inline 2-step confirmation instead of window.confirm', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    await waitFor(() => expect(screen.getByText('流形')).toBeTruthy())

    const remove = screen.getAllByRole('button', { name: '删除' })[0]!
    expect(remove.style.color).toMatch(/--dsw-alias-state-error-primary|#dc2626|rgb\(220, 38, 38\)/)

    // Clicking 删除 opens inline 确认删除 + 取消 without calling window.confirm.
    fireEvent.click(remove)
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '确认删除' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    await waitFor(() => {
      const calls = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls
      const del = calls.find((call) => String(call[0]) === '/api/verymath/glossary/delete')
      expect(del).toBeDefined()
    })
  })

  it('renders the dependency graph and supports click, keyboard, zoom, and focus datalist', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '论文图' }))

    await waitFor(() => expect(screen.getByText('复现顺序（自底向上）')).toBeTruthy())
    const svg = document.querySelector('svg[data-verymath-dag]')
    expect(svg).toBeTruthy()
    expect(screen.getAllByText('Lemma 1').length).toBeGreaterThan(0)
    // Focus autocomplete datalist is populated with node labels.
    expect(document.querySelectorAll('#vm-paper-focus-list option').length).toBe(2)

    // Zoom controls are available and toggle cleanly.
    const zoom135 = screen.getByRole('button', { name: '135%' })
    fireEvent.click(zoom135)
    expect(svg?.getAttribute('width')).toBe('540')
    fireEvent.click(screen.getByRole('button', { name: '适应' }))

    // Keyboard activation (Enter) on <g role="button" tabIndex=0> selects the node.
    const thmNode = svg?.querySelector('g.vm-dag-node[role="button"][aria-label^="Theorem 1"]')
    expect(thmNode?.getAttribute('tabindex')).toBe('0')
    fireEvent.keyDown(thmNode!, { key: 'Enter' })
    await waitFor(() => expect(screen.getByText('主定理陈述')).toBeTruthy())
    expect(screen.getByText(/被引用 0 · 依赖 1/)).toBeTruthy()
    expect(screen.getByText(/前置依赖 1 项/)).toBeTruthy()

    // Clicking a direct dependency chip jumps selection to Lemma 1.
    fireEvent.click(screen.getByRole('button', { name: '依赖 Lemma 1' }))
    await waitFor(() => expect(screen.getByText('辅助引理')).toBeTruthy())
    expect(screen.getByText(/后续支撑 1 项/)).toBeTruthy()
  })

  it('caches environment probe across tab switches and shows basename workspace picker when >1 workspace', async () => {
    const fetchMock = mockFetch({
      '/api/verymath/workspaces': {
        workspaces: [
          { id: 'w1', path: '/Users/demo/math-alpha' },
          { id: 'w2', path: '/Users/demo/math-beta' },
        ],
      },
    })
    const Panel = loadPanel()
    const { container } = render(React.createElement(Panel))
    await waitFor(() => expect(screen.getByText('5/7')).toBeTruthy())
    const styleEl = container.querySelector('style[data-verymath-styles]')
    expect(styleEl?.textContent).toContain('--dsw-alias-label-primary')
    expect(styleEl?.textContent).toContain('--dsw-alias-brand-primary')
    expect(screen.getByRole('button', { name: '复制缺失安装命令' })).toBeTruthy()

    // Multi-workspace selector appears with folder basenames and full-path titles.
    const picker = await screen.findByLabelText('VeryMath 工作区')
    expect(within(picker).getByText('math-alpha').getAttribute('title')).toBe('/Users/demo/math-alpha')
    expect(within(picker).getByText('math-beta').getAttribute('title')).toBe('/Users/demo/math-beta')

    // Switch away to 技能 and back to 环境: /api/verymath/env must NOT re-fetch.
    const envCallsBefore = fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/verymath/env')).length
    fireEvent.click(screen.getByRole('tab', { name: '技能' }))
    await waitFor(() => expect(screen.getByText('math-glossary')).toBeTruthy())
    fireEvent.click(screen.getByRole('tab', { name: '环境' }))
    await waitFor(() => expect(screen.getByText('5/7')).toBeTruthy())
    const envCallsAfter = fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/verymath/env')).length
    expect(envCallsAfter).toBe(envCallsBefore)

    // Clicking 重新探测 explicitly busts cache and triggers a fresh probe.
    fireEvent.click(screen.getByRole('button', { name: '重新探测' }))
    await waitFor(() => {
      const refreshed = fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/verymath/env')).length
      expect(refreshed).toBe(envCallsBefore + 1)
    })
  })

  it('lists bundled skills', async () => {
    const Panel = loadPanel()
    render(React.createElement(Panel))
    fireEvent.click(screen.getByRole('tab', { name: '技能' }))

    await waitFor(() => expect(screen.getByText('math-glossary')).toBeTruthy())
    expect(screen.getByText('构建与查询双语术语库')).toBeTruthy()
    expect(screen.getByText('12 个文件')).toBeTruthy()
  })

  it('surfaces a route failure instead of a blank screen', async () => {
    mockFetch({})
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: 'boom from the host' }), { status: 500 })) as unknown as typeof fetch
    const Panel = loadPanel()
    render(React.createElement(Panel))

    await waitFor(() => expect(screen.getByText('读不到数据')).toBeTruthy())
    expect(screen.getByText('boom from the host')).toBeTruthy()
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
  })

  it('preserves every example when only the source changes, and sends explicit empty fields', async () => {
    const examples = [{ en: 'first', cn: '一' }, { en: 'second', cn: '二' }]
    mockFetch({ '/api/verymath/glossary': { ...GLOSSARY_BODY, terms: [{ ...GLOSSARY_BODY.terms[0], examples, source: 'original' }] } })
    render(React.createElement(loadPanel()))
    fireEvent.click(screen.getByRole('tab', { name: '术语库' }))
    const search = await screen.findByPlaceholderText(/查术语/)
    fireEvent.change(search, { target: { value: 'manifold' } })
    fireEvent.click((await screen.findAllByRole('button', { name: '编辑' }))[0]!)
    expect((screen.getByLabelText('例句 2 英文') as HTMLInputElement).value).toBe('second')
    fireEvent.change(screen.getByLabelText('来源（可选）'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('子领域（逗号分隔）'), { target: { value: '代数拓扑，微分几何' } })
    fireEvent.click(screen.getByRole('button', { name: '添加例句' }))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => {
      const call = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === 'POST')
      expect(call).toBeDefined()
      expect(JSON.parse(String(call![1]!.body)).terms[0]).toMatchObject({
        examples,
        source: '',
        field: ['代数拓扑', '微分几何'],
      })
    })
  })
})

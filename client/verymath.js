/**
 * VeryMath 的浏览器面板（左侧栏独立入口）。
 *
 * 为什么手写 CJS 而不接打包链：DSH 的客户端插件产物就是
 * `window.__ModuleLoader__.load({ id, factory })` 包一层 CJS 工厂，平台表已提供
 * react / react-dom / ui-primitives。本包没有 tsdown/vite，为一个面板引入构建链
 * 只会让"能不能跑"取决于构建环境。这里用 `React.createElement`，产物即源码。
 *
 * 入口机制（读宿主包源码确认，不是猜）：
 *   - `@deepseek-ai/dsh-client-ui-sidebar` 在 root 作用域声明 `sidebar.panellist`
 *     （kind: list）：注册 `{ id, order, label }` + 图标组件，左栏就多一行；
 *   - 点开时按**同一 id** 去 `@deepseek-ai/dsh-client-ui-layout` 的 `main`
 *     （kind: keyed，root 作用域）取组件，所以主面板注册必须带 `key: <同一 id>`。
 *
 * 样式对齐 EduWork 原生 `--dsw-*` 主题令牌，自适应浅色/深色与品牌色。
 */
window.__ModuleLoader__.load({
  id: '@louisultra/dsh-verymath',
  factory: (platformRequire) => {
    const module = { exports: {} }
    const exports = module.exports
    const react = platformRequire('react')
    const h = react.createElement
    const useState = react.useState
    const useEffect = react.useEffect
    const useMemo = react.useMemo
    const useCallback = react.useCallback
    const useRef = react.useRef

    const PANEL_ID = 'verymath'
    const WorkspaceContext = react.createContext('')
    const workspacePath = (path, workspace) => path && workspace ? path + (path.includes('?') ? '&' : '?') + 'workspace=' + encodeURIComponent(workspace) : path

    function folderBasename(rawPath) {
      const cleaned = String(rawPath || '').replace(/[\\/]+$/, '')
      if (!cleaned) return ''
      const parts = cleaned.split(/[\\/]/)
      return parts[parts.length - 1] || cleaned
    }

    // ------------------------------------------------------------ 取数

    async function request(path, init) {
      const response = await fetch(path, init)
      const text = await response.text()
      let body
      try {
        body = text.length > 0 ? JSON.parse(text) : {}
      } catch {
        throw new Error(`接口返回的不是 JSON（HTTP ${response.status}）：${text.slice(0, 120)}`)
      }
      if (!response.ok || body.error) throw new Error(body.error || `HTTP ${response.status}`)
      return body
    }

    const api = (path, signal) => request(path, signal ? { signal } : undefined)
    const postJson = (path, payload) => request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        return false
      }
    }

    function useDebouncedValue(value, delayMs) {
      const [debounced, setDebounced] = useState(value)
      useEffect(() => {
        if (value === '') {
          setDebounced('')
          return undefined
        }
        const timer = setTimeout(() => setDebounced(value), delayMs)
        return () => clearTimeout(timer)
      }, [value, delayMs])
      return debounced
    }

    // ------------------------------------------------------------ 主题令牌与样式

    const SCOPED_CSS = `
@keyframes verymath-spin { to { transform: rotate(360deg); } }
.vm-root {
  --vm-type-theorem: #7c3aed;
  --vm-type-lemma: #2563eb;
  --vm-type-def: #0d9488;
  --vm-type-claim: #d97706;
  --vm-type-other: #6b7280;
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Helvetica Neue", sans-serif);
  color: var(--dsw-alias-label-primary, inherit);
  background: var(--dsw-alias-bg-base, transparent);
}
:root[data-theme="dark"] .vm-root,
:root.dark .vm-root {
  --vm-type-theorem: #a78bfa;
  --vm-type-lemma: #60a5fa;
  --vm-type-def: #2dd4bf;
  --vm-type-claim: #fbbf24;
  --vm-type-other: #9ca3af;
}
.vm-root button, .vm-root input, .vm-root select {
  font-family: inherit;
}
.vm-tabular { font-variant-numeric: tabular-nums; }
.vm-mono { font-family: var(--dsw-font-markdown-code-font-family, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace); }
.vm-btn {
  transition: background-color .14s ease, border-color .14s ease, color .14s ease, box-shadow .14s ease;
}
.vm-btn:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2, rgba(128,128,128,.45)) !important;
  background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,.08)) !important;
}
.vm-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #831628) !important;
}
.vm-btn-danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, .12) !important;
  border-color: var(--dsw-alias-state-error-primary, #dc2626) !important;
}
.vm-tab:hover {
  color: var(--dsw-alias-label-primary, inherit) !important;
}
.vm-tab:focus-visible, .vm-btn:focus-visible, .vm-chip:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #9b1c31);
  outline-offset: 1px;
}
.vm-chip {
  transition: background-color .14s ease, border-color .14s ease, color .14s ease;
}
.vm-chip:hover {
  border-color: var(--dsw-alias-brand-primary, #9b1c31) !important;
  color: var(--dsw-alias-label-primary, inherit) !important;
}
.vm-env-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.vm-skills-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.vm-dag-split {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(276px, 0.9fr);
  gap: 14px;
  align-items: start;
}
.vm-dag-sidebar {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.vm-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.vm-dag-node {
  transition: opacity .15s ease;
  outline: none;
}
.vm-dag-node:hover rect.vm-node-box {
  stroke-width: 1.8;
}
.vm-dag-node:focus-visible rect.vm-node-box {
  stroke: var(--dsw-alias-brand-primary, #9b1c31) !important;
  stroke-width: 2.2 !important;
}
@media (max-width: 920px) {
  .vm-env-grid, .vm-skills-grid, .vm-dag-split, .vm-form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .vm-dag-sidebar {
    position: static;
  }
}
`

    const T = {
      brand: 'var(--dsw-alias-brand-primary, #9b1c31)',
      btnPrimaryBg: 'var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #9b1c31))',
      btnPrimaryFg: 'var(--dsw-alias-label-primary-inverted, #ffffff)',
      ghostActiveBg: 'var(--dsw-alias-button-ghost-active-fill, rgba(155, 28, 49, .12))',
      ghostActiveBorder: 'var(--dsw-alias-button-ghost-active-border, var(--dsw-alias-brand-primary, #9b1c31))',
      bgBase: 'var(--dsw-alias-bg-base, transparent)',
      bgCard: 'var(--dsw-alias-bg-layer-1, rgba(128,128,128,.04))',
      bgWell: 'var(--dsw-alias-bg-layer-2, rgba(128,128,128,.09))',
      bgInput: 'var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1, transparent))',
      border: 'var(--dsw-alias-border-l1, rgba(128,128,128,.22))',
      borderStrong: 'var(--dsw-alias-border-l2, rgba(128,128,128,.34))',
      fg: 'var(--dsw-alias-label-primary, inherit)',
      fgMuted: 'var(--dsw-alias-label-secondary, rgba(128,128,128,.85))',
      fgSubtle: 'var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, rgba(128,128,128,.72)))',
      success: 'var(--dsw-alias-state-success-primary, #15803d)',
      warning: 'var(--dsw-alias-state-warning-primary, #b45309)',
      error: 'var(--dsw-alias-state-error-primary, #dc2626)',
      shadow: 'var(--dsw-elevation-soft, 0 1px 2px rgba(0,0,0,.08))',
      radiusMd: 'var(--dsw-radius-md, 10px)',
      radiusLg: 'var(--dsw-radius-lg, 14px)',
    }

    const S = {
      wrap: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, fontSize: 13 },
      head: {
        display: 'flex', alignItems: 'center', gap: 10, padding: '11px 18px', flexWrap: 'wrap',
        borderBottom: `1px solid ${T.border}`, flexShrink: 0, background: T.bgBase,
      },
      emblem: {
        width: 26, height: 26, borderRadius: 7, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: T.ghostActiveBg, border: `1px solid ${T.border}`, color: T.brand, flexShrink: 0,
      },
      title: { fontSize: 14.5, fontWeight: 650, letterSpacing: '.01em', color: T.fg },
      subtitle: {
        fontSize: 11.5, color: T.fgSubtle, padding: '2px 8px', borderRadius: 99,
        background: T.bgWell,
      },
      tabs: {
        display: 'flex', gap: 2, marginLeft: 'auto', background: T.bgWell,
        padding: 3, borderRadius: 10, border: `1px solid ${T.border}`,
      },
      tab: {
        border: '1px solid transparent', background: 'transparent', cursor: 'pointer', fontSize: 12.5,
        padding: '5px 12px', borderRadius: 7, color: T.fgMuted, fontWeight: 500,
      },
      tabOn: {
        background: T.bgBase, color: T.fg, fontWeight: 600,
        border: `1px solid ${T.border}`, boxShadow: T.shadow,
      },
      subbar: {
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 18px', flexWrap: 'wrap',
        borderBottom: `1px solid ${T.border}`, background: T.bgCard, flexShrink: 0,
      },
      body: { overflow: 'auto', padding: '16px 18px 28px', minHeight: 0, flex: 1 },
      toolbar: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 },
      btn: {
        border: `1px solid ${T.border}`, background: T.bgCard, cursor: 'pointer',
        fontSize: 12, padding: '5px 11px', borderRadius: 8, color: T.fg, fontWeight: 500,
      },
      btnPrimary: {
        border: '1px solid transparent', background: T.btnPrimaryBg, color: T.btnPrimaryFg,
        cursor: 'pointer', fontSize: 12, fontWeight: 600, padding: '5px 13px', borderRadius: 8,
      },
      btnDanger: {
        border: '1px solid rgba(220,38,38,.42)', background: 'transparent',
        color: T.error, cursor: 'pointer', fontSize: 12, padding: '4px 9px', borderRadius: 8, fontWeight: 500,
      },
      btnDangerSolid: {
        border: '1px solid transparent', background: T.error,
        color: '#ffffff', cursor: 'pointer', fontSize: 12, padding: '4px 10px', borderRadius: 8, fontWeight: 600,
      },
      btnSmall: {
        border: `1px solid ${T.border}`, background: T.bgBase, cursor: 'pointer',
        fontSize: 11.5, padding: '3px 9px', borderRadius: 7, color: T.fgMuted, fontWeight: 500,
      },
      btnSmallActive: {
        border: `1px solid ${T.ghostActiveBorder}`, background: T.ghostActiveBg,
        cursor: 'pointer', fontSize: 11.5, padding: '3px 9px', borderRadius: 7, color: T.fg, fontWeight: 650,
      },
      hint: { color: T.fgSubtle, fontSize: 12, lineHeight: 1.65 },
      card: {
        border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: '12px 14px',
        marginBottom: 10, background: T.bgCard,
      },
      code: {
        fontFamily: 'var(--dsw-font-markdown-code-font-family, ui-monospace, SFMono-Regular, Menlo, monospace)',
        fontSize: 11.5, color: T.fgMuted,
      },
      select: {
        fontSize: 12, padding: '5px 9px', borderRadius: 8, maxWidth: 420,
        border: `1px solid ${T.border}`, background: T.bgInput, color: T.fg,
      },
      input: {
        fontSize: 12.5, padding: '6px 10px', borderRadius: 8, boxSizing: 'border-box',
        border: `1px solid ${T.border}`, background: T.bgInput, color: T.fg, outline: 'none',
      },
      statRow: { display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 },
      statBox: {
        minWidth: 74, padding: '8px 12px', borderRadius: 9,
        border: `1px solid ${T.border}`, background: T.bgCard,
      },
      statNum: { fontSize: 17, fontWeight: 650, lineHeight: 1.15, color: T.fg },
      statLabel: { color: T.fgSubtle, fontSize: 11.5, marginTop: 2 },
      pill: {
        display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 500,
        padding: '2px 8px', borderRadius: 99, background: T.bgWell, color: T.fgMuted,
        border: `1px solid ${T.border}`,
      },
      chipBtn: {
        display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 500,
        padding: '3px 9px', borderRadius: 7, background: T.bgBase, color: T.fgMuted,
        border: `1px solid ${T.border}`, cursor: 'pointer',
      },
      chipBtnActive: {
        display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 650,
        padding: '3px 9px', borderRadius: 7, background: T.ghostActiveBg, color: T.fg,
        border: `1px solid ${T.ghostActiveBorder}`, cursor: 'pointer',
      },
    }

    function Loading(props) {
      return h('div', { style: { ...S.hint, display: 'flex', alignItems: 'center', gap: 8, padding: '12px 0' } },
        h('span', {
          style: {
            width: 13, height: 13, borderRadius: 7, border: `1.5px solid ${T.border}`,
            borderTopColor: T.brand, animation: 'verymath-spin .7s linear infinite', display: 'inline-block',
          },
        }),
        props.label || '读取中…')
    }

    function Failure(props) {
      return h('div', { role: 'alert', style: { ...S.card, borderColor: 'rgba(220,38,38,.42)', background: 'rgba(220,38,38,.06)' } },
        h('div', { style: { fontWeight: 600, marginBottom: 3, color: T.error } }, '读不到数据'),
        h('div', { style: { ...S.hint, color: T.fg } }, props.message),
        props.onRetry ? h('button', { className: 'vm-btn', onClick: props.onRetry, style: { ...S.btn, marginTop: 8 } }, '重试') : null)
    }

    function Empty(props) {
      return h('div', { style: { ...S.card, padding: '20px 16px', ...S.hint } }, props.children)
    }

    function Stat(props) {
      return h('div', { style: S.statBox },
        h('div', { className: 'vm-tabular', style: { ...S.statNum, ...(props.accent ? { color: props.accent } : {}) } }, String(props.value)),
        h('div', { style: S.statLabel }, props.label))
    }

    function useEndpoint(rawPath, options) {
      const workspace = react.useContext(WorkspaceContext)
      const path = workspacePath(rawPath, workspace)
      const cacheMap = options && options.cacheMap
      const cached = cacheMap && path ? cacheMap.get(path) : undefined
      const [state, setState] = useState(() => (
        cached !== undefined
          ? { status: 'ready', data: cached, error: '', tick: 0 }
          : { status: 'loading', data: undefined, error: '', tick: 0 }
      ))
      const reload = useCallback(() => {
        if (cacheMap && path) cacheMap.delete(path)
        setState((prev) => ({ ...prev, tick: prev.tick + 1 }))
      }, [cacheMap, path])

      useEffect(() => {
        if (path === undefined || path === null) return undefined
        if (cacheMap && cacheMap.has(path)) {
          setState((prev) => ({ ...prev, status: 'ready', data: cacheMap.get(path), error: '' }))
          return undefined
        }
        let alive = true
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined
        setState((prev) => ({ ...prev, status: 'loading' }))
        api(path, controller ? controller.signal : undefined)
          .then((data) => {
            if (!alive) return
            if (cacheMap) cacheMap.set(path, data)
            setState((prev) => ({ ...prev, status: 'ready', data, error: '' }))
          })
          .catch((error) => {
            if (!alive) return
            if (error && error.name === 'AbortError') return
            setState((prev) => ({ ...prev, status: 'failed', error: String(error && error.message ? error.message : error) }))
          })
        return () => {
          alive = false
          if (controller) controller.abort()
        }
      }, [path, state.tick, cacheMap])
      return { ...state, reload }
    }

    // ---------------------------------------------------------- 环境页签

    const ENV_ORDER = ['python', 'pyyaml', 'latexmk', 'xelatex', 'osqp', 'sage', 'lean']

    function envReport(data) {
      const lines = ['# VeryMath 环境报告', '', `工作区：${data.workspace || '(未知)'}`, `就绪：${data.ready}/${data.total}`, '']
      for (const row of data.rows || []) {
        lines.push(`- [${row.state === 'ready' ? 'OK' : 'MISSING'}] ${row.label}${row.detail ? ` — ${row.detail}` : ''}`)
        if (row.state !== 'ready' && row.hint) lines.push(`  - 安装：${row.hint}`)
      }
      return lines.join('\n')
    }

    function EnvTab(props) {
      const { status, data, error, reload } = useEndpoint('/api/verymath/env', { cacheMap: props.envCache })
      const [copied, setCopied] = useState('')
      const flashTimer = useRef(undefined)
      useEffect(() => () => { if (flashTimer.current !== undefined) clearTimeout(flashTimer.current) }, [])
      const flash = useCallback((id) => {
        if (flashTimer.current !== undefined) clearTimeout(flashTimer.current)
        setCopied(id)
        flashTimer.current = setTimeout(() => { flashTimer.current = undefined; setCopied('') }, 1400)
      }, [])

      if (status === 'loading' && data === undefined) return h(Loading, { label: '正在探测本机工具链（实际执行 --version / import）…' })
      if (status === 'failed') return h(Failure, { message: error, onRetry: reload })

      const rows = (data.rows || []).slice().sort((left, right) => {
        const leftIndex = ENV_ORDER.indexOf(left.id)
        const rightIndex = ENV_ORDER.indexOf(right.id)
        return (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex)
      })
      const ready = data.ready ?? 0
      const total = data.total ?? rows.length
      const missingCount = Math.max(0, total - ready)
      const missingHints = rows.filter((row) => row.state !== 'ready' && row.hint).map((row) => `# ${row.label}\n${row.hint}`)

      return h('div', null,
        h('div', { style: { ...S.card, padding: '14px 16px', marginBottom: 14 } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' } },
            h('div', null,
              h('div', { className: 'vm-tabular', style: { fontSize: 22, fontWeight: 700, lineHeight: 1.1, color: T.fg } }, `${ready}/${total}`),
              h('div', { style: { ...S.hint, marginTop: 2 } }, '就绪'),
            ),
            h('div', { style: { height: 28, width: 1, background: T.border } }),
            h('div', null,
              h('div', { className: 'vm-tabular', style: { fontSize: 18, fontWeight: 650, lineHeight: 1.1, color: missingCount > 0 ? T.warning : T.success } }, String(missingCount)),
              h('div', { style: { ...S.hint, marginTop: 2 } }, '缺失'),
            ),
            h('div', { style: { marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' } },
              missingHints.length > 0
                ? h('button', {
                    className: 'vm-btn',
                    onClick: async () => {
                      const ok = await copyText(missingHints.join('\n\n'))
                      flash(ok ? 'missing-all' : 'fail')
                    },
                    style: S.btn,
                  }, copied === 'missing-all' ? '已复制缺失命令' : '复制缺失安装命令')
                : null,
              h('button', { className: 'vm-btn', onClick: reload, style: S.btn }, '重新探测'),
              h('button', {
                className: 'vm-btn',
                onClick: async () => {
                  const ok = await copyText(envReport(data))
                  flash(ok ? 'report' : 'fail')
                },
                style: S.btn,
              }, copied === 'report' ? '已复制' : copied === 'fail' ? '复制失败' : '复制报告'),
            ),
          ),
          rows.length > 0
            ? h('div', { style: { display: 'flex', gap: 4, marginTop: 12 } },
                ...rows.map((row) => h('div', {
                  key: row.id,
                  title: `${row.label}: ${row.state === 'ready' ? '可用' : '缺失'}`,
                  style: {
                    flex: 1, height: 6, borderRadius: 99,
                    background: row.state === 'ready' ? T.success : row.state === 'partial' ? T.warning : T.bgWell,
                    border: row.state === 'ready' ? 'none' : `1px solid ${T.border}`,
                  },
                })))
            : null,
          h('div', { className: 'vm-mono', style: { ...S.hint, marginTop: 10, fontSize: 11.5 } }, `工作区：${data.workspace || '(未知)'}`),
        ),
        h('div', { className: 'vm-env-grid' },
          ...rows.map((row) => {
            const accent = row.state === 'ready' ? T.success : row.state === 'partial' ? T.warning : T.error
            return h('div', {
              key: row.id,
              style: {
                ...S.card, marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 6,
                borderLeft: `3.5px solid ${accent}`,
              },
            },
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
              h('span', { style: { fontWeight: 600, color: T.fg } }, row.label),
              row.detail ? h('span', { className: 'vm-mono vm-tabular', style: { ...S.code, fontSize: 11 } }, row.detail) : null,
              h('span', {
                style: {
                  ...S.pill, marginLeft: 'auto', color: accent,
                  borderColor: row.state === 'ready' ? 'rgba(21,128,61,.32)' : 'rgba(180,83,9,.32)',
                  background: row.state === 'ready' ? 'rgba(21,128,61,.08)' : 'rgba(217,119,6,.08)',
                },
              }, row.state === 'ready' ? '可用' : '缺失'),
            ),
            h('div', { style: S.hint }, row.enables),
            row.hint
              ? h('div', {
                  style: {
                    display: 'flex', gap: 8, alignItems: 'center', marginTop: 2,
                    padding: '6px 8px', borderRadius: 7, background: T.bgWell, border: `1px solid ${T.border}`,
                  },
                },
                h('code', { className: 'vm-mono', style: { ...S.code, color: T.fgMuted, flex: 1, wordBreak: 'break-all' } }, row.hint),
                h('button', {
                  className: 'vm-btn',
                  onClick: async () => { const ok = await copyText(row.hint); flash(ok ? row.id : `fail:${row.id}`) },
                  style: { ...S.btnSmall, flexShrink: 0 },
                }, copied === row.id ? '已复制' : copied === `fail:${row.id}` ? '复制失败' : '复制'),
                )
              : null,
            )
          }),
        ),
      )
    }

    // -------------------------------------------------------- 术语库页签

    function TermEditor(props) {
      const draftFor = (term) => ({
        term_id: term ? term.term_id : undefined,
        en: term ? term.en : '',
        cn: term ? term.cn : '',
        pos: term && term.pos ? term.pos : '',
        field: term && term.field ? term.field.join(', ') : '',
        source: term && term.source ? term.source : '',
        examples: term && term.examples ? term.examples.map(item => ({ ...item })) : [],
      })
      const [draft, setDraft] = useState(() => draftFor(props.term))
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')

      const termId = props.term === undefined ? '' : props.term.term_id
      useEffect(() => { setDraft(draftFor(props.term)) }, [termId])

      const field = (key) => (event) => setDraft((prev) => ({ ...prev, [key]: event.target.value }))
      const input = (key, placeholder, extra) => h('input', {
        value: draft[key], onChange: field(key), placeholder, style: { ...S.input, width: '100%', ...(extra || {}) },
      })

      const save = async () => {
        setBusy(true); setError('')
        try {
          const payload = { en: draft.en.trim(), cn: draft.cn.trim() }
          if (draft.term_id) payload.term_id = draft.term_id
          payload.pos = draft.pos.trim()
          payload.field = draft.field.split(/[,，]/).map((part) => part.trim()).filter(Boolean)
          payload.source = draft.source.trim()
          payload.examples = draft.examples
            .map(item => ({ en: item.en.trim(), cn: item.cn.trim() }))
            .filter(item => item.en.length > 0 || item.cn.length > 0)
          await props.onSave(payload)
          props.onDone()
        } catch (cause) {
          setError(String(cause && cause.message ? cause.message : cause))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { style: { ...S.card, background: T.bgWell, borderColor: T.ghostActiveBorder } },
        h('div', { style: { fontWeight: 650, marginBottom: 10, color: T.fg } },
          draft.term_id ? `编辑 ${draft.term_id}` : '新增术语'),
        h('div', { className: 'vm-form-grid' },
          h('label', { style: S.hint }, '英文（en）', h('div', { style: { marginTop: 3 } }, input('en', 'manifold'))),
          h('label', { style: S.hint }, '中文（cn）', h('div', { style: { marginTop: 3 } }, input('cn', '流形'))),
          h('label', { style: S.hint }, '词性（可选）', h('div', { style: { marginTop: 3 } }, input('pos', '名词'))),
          h('label', { style: S.hint }, '子领域（逗号分隔）', h('div', { style: { marginTop: 3 } }, input('field', '代数拓扑, 微分几何'))),
          h('label', { style: S.hint }, '来源（可选）', h('div', { style: { marginTop: 3 } }, input('source', '新英汉数学词汇'))),
        ),
        ...draft.examples.map((example, index) => h('div', { key: index, style: { marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' } },
          ...['en', 'cn'].map(language => h('label', { key: language, style: { ...S.hint, flex: '1 1 180px' } }, `例句 ${index + 1} ${language === 'en' ? '英文' : '中文'}`,
            h('input', {
              style: { ...S.input, width: '100%', marginTop: 3 },
              value: example[language],
              onChange: event => {
                const value = event.target.value
                setDraft(previous => ({ ...previous, examples: previous.examples.map((item, i) => i === index ? { ...item, [language]: value } : item) }))
              },
            }))),
          h('button', {
            className: 'vm-btn',
            style: S.btn,
            'aria-label': `删除例句 ${index + 1}`,
            onClick: () => setDraft(previous => ({ ...previous, examples: previous.examples.filter((_, i) => i !== index) })),
          }, '删除例句'))),
        h('button', {
          className: 'vm-btn',
          style: { ...S.btn, marginTop: 10 },
          onClick: () => setDraft(previous => ({ ...previous, examples: [...previous.examples, { en: '', cn: '' }] })),
        }, '添加例句'),
        draft.term_id
          ? h('div', { style: { ...S.hint, marginTop: 8 } },
              '带 term_id 提交 = 纠正这一行的中文与可选字段；英文必须与该行一致（改名不支持）。')
          : h('div', { style: { ...S.hint, marginTop: 8 } },
              '不带 term_id = 新增；同一英文的另一种译法会存成 en__N 别名行，不会覆盖现有译名。'),
        error ? h('div', { role: 'alert', style: { ...S.hint, color: T.error, marginTop: 6 } }, error) : null,
        h('div', { style: { display: 'flex', gap: 8, marginTop: 12 } },
          h('button', {
            className: 'vm-btn-primary',
            onClick: save,
            disabled: busy,
            style: { ...S.btnPrimary, opacity: busy ? 0.6 : 1 },
          }, busy ? '保存中…' : '保存'),
          h('button', { className: 'vm-btn', onClick: props.onDone, style: S.btn }, '取消'),
        ),
      )
    }

    function TermRow(props) {
      const term = props.term
      const [confirmingDelete, setConfirmingDelete] = useState(false)
      const [deleting, setDeleting] = useState(false)

      useEffect(() => { setConfirmingDelete(false); setDeleting(false) }, [term.term_id])

      if (props.editing) {
        return h(TermEditor, {
          term,
          onSave: props.onUpsert,
          onDone: props.onDoneEditing,
        })
      }
      return h('div', { style: S.card },
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { style: { fontWeight: 650, fontSize: 13.5, color: T.fg } }, term.en),
          h('span', { style: { color: T.fgSubtle } }, '→'),
          h('span', { style: { fontWeight: 550, color: T.fg } }, term.cn),
          h('span', { className: 'vm-mono', style: { ...S.pill, marginLeft: 'auto', fontSize: 11 } }, term.term_id),
          h('button', {
            className: 'vm-btn',
            onClick: () => { setConfirmingDelete(false); props.onStartEditing(term.term_id) },
            style: S.btnSmall,
          }, '编辑'),
          confirmingDelete
            ? h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
                h('button', {
                  className: 'vm-btn-danger',
                  disabled: deleting,
                  onClick: async () => {
                    setDeleting(true)
                    try {
                      await props.onDelete(term.term_id)
                      setConfirmingDelete(false)
                    } catch {
                      setConfirmingDelete(false)
                    } finally {
                      setDeleting(false)
                    }
                  },
                  style: { ...S.btnDangerSolid, opacity: deleting ? 0.6 : 1 },
                }, deleting ? '删除中…' : '确认删除'),
                h('button', {
                  className: 'vm-btn',
                  disabled: deleting,
                  onClick: () => setConfirmingDelete(false),
                  style: S.btnSmall,
                }, '取消'),
              )
            : h('button', {
                className: 'vm-btn-danger',
                onClick: () => setConfirmingDelete(true),
                style: S.btnDanger,
              }, '删除'),
        ),
        confirmingDelete
          ? h('div', { style: { ...S.hint, color: T.error, marginTop: 6 } },
              `将从 glossary.json 直接移除 ${term.term_id}（${term.en} / ${term.cn}），确认继续？`)
          : null,
        h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 7 } },
          term.matchedBy ? h('span', { style: { ...S.pill, color: T.fg, background: T.ghostActiveBg, borderColor: T.ghostActiveBorder } }, `命中：${term.matchedBy}`) : null,
          term.pos ? h('span', { style: S.pill }, `词性：${term.pos}`) : null,
          ...(term.field || []).map((f) => h('span', { key: f, style: S.pill }, f)),
          term.source ? h('span', { style: S.pill }, `来源：${term.source}`) : null,
          term.updatedAt ? h('span', { className: 'vm-tabular', style: { ...S.hint, marginLeft: 'auto', fontSize: 11 } }, `更新：${term.updatedAt}`) : null,
        ),
        ...(term.examples || []).map((example, index) => h('div', {
          key: index,
          style: {
            ...S.hint, marginTop: 7, padding: '5px 10px', borderRadius: 6,
            background: T.bgWell, borderLeft: `2.5px solid ${T.brand}`, color: T.fgMuted,
          },
        }, `${example.en} — ${example.cn}`)),
      )
    }

    function GlossaryTab() {
      const workspace = react.useContext(WorkspaceContext)
      const list = useEndpoint('/api/verymath/glossaries')
      const [selected, setSelected] = useState('')
      const [query, setQuery] = useState('')
      const debouncedQuery = useDebouncedValue(query, 200)
      const [showGaps, setShowGaps] = useState(false)
      const [adding, setAdding] = useState(false)
      const [editingId, setEditingId] = useState('')
      const [notice, setNotice] = useState('')
      const [actionError, setActionError] = useState('')

      const glossaries = (list.data && list.data.glossaries) || []
      useEffect(() => {
        if (glossaries.length === 0) { if (selected !== '') setSelected(''); return }
        if (selected === '' || !glossaries.some((item) => item.path === selected)) setSelected(glossaries[0].path)
      }, [glossaries, selected])

      const endpoint = selected === ''
        ? undefined
        : `/api/verymath/glossary?path=${encodeURIComponent(selected)}&q=${encodeURIComponent(debouncedQuery)}`
      const result = useEndpoint(endpoint)
      const refresh = useCallback(() => { list.reload(); result.reload() }, [list.reload, result.reload])

      const upsert = useCallback(async (payload) => {
        setActionError('')
        const saved = await postJson(workspacePath('/api/verymath/glossary/upsert', workspace), { path: selected, terms: [payload] })
        setNotice((saved.warnings || []).join(' '))
        refresh()
      }, [selected, workspace, refresh])

      const remove = useCallback(async (termId) => {
        setActionError('')
        try {
          const saved = await postJson(workspacePath('/api/verymath/glossary/delete', workspace), { path: selected, term_id: termId })
          setNotice((saved.warnings || []).join(' ') || `已删除术语 ${termId}`)
          refresh()
        } catch (cause) {
          setActionError(String(cause && cause.message ? cause.message : cause))
          throw cause
        }
      }, [selected, workspace, refresh])

      if (list.status === 'loading' && list.data === undefined) return h(Loading, { label: '正在扫描工作区里的 glossary.json…' })
      if (list.status === 'failed') return h(Failure, { message: list.error, onRetry: list.reload })
      if (glossaries.length === 0) {
        return h(Empty, null,
          '工作区里没有 glossary.json（扫描深度 3 层，文件名含 glossary 或「术语」）。',
          h('div', { style: { marginTop: 8 } },
            '让 Agent 说一句「从 source.csv 构建一份中英数学术语表，输出 glossary/glossary.json」，回来这里就能编辑了。'))
      }

      const stats = (result.data && result.data.stats) || {}
      const terms = (result.data && result.data.terms) || []
      const gaps = showGaps && stats.missingExampleCount + stats.missingFieldCount > 0
        ? { examples: stats.missingExamples || [], fields: stats.missingField || [] }
        : undefined

      return h('div', null,
        h('div', { style: S.toolbar },
          h('select', { value: selected, onChange: (event) => { setSelected(event.target.value); setEditingId(''); setAdding(false); setNotice(''); setActionError('') }, style: S.select },
            ...glossaries.map((item) => h('option', { key: item.path, value: item.path }, `${item.path}（${item.terms} 条）`))),
          h('button', { className: 'vm-btn-primary', onClick: () => { setEditingId(''); setAdding(true); setActionError('') }, style: S.btnPrimary }, '新增术语'),
          h('button', { className: 'vm-btn', onClick: refresh, style: S.btn }, '刷新'),
        ),
        h('div', { style: S.statRow },
          h(Stat, { value: stats.total ?? 0, label: '术语' }),
          h(Stat, { value: stats.withExamples ?? 0, label: '带例句', accent: (stats.withExamples ?? 0) > 0 ? T.success : undefined }),
          h(Stat, { value: stats.aliases ?? 0, label: '别名行' }),
          h(Stat, { value: (stats.fields || []).length, label: '子领域' }),
          h(Stat, { value: stats.missingExampleCount ?? 0, label: '缺例句', accent: (stats.missingExampleCount ?? 0) > 0 ? T.warning : undefined }),
        ),
        (stats.missingExampleCount > 0 || stats.missingFieldCount > 0)
          ? h('div', { style: { marginBottom: 10 } },
              h('button', { className: 'vm-btn', onClick: () => setShowGaps((value) => !value), style: S.btn },
                showGaps ? '收起缺口清单' : `看缺口清单（缺例句 ${stats.missingExampleCount} / 缺子领域 ${stats.missingFieldCount}）`),
              gaps
                ? h('div', { style: { ...S.card, marginTop: 8 } },
                    gaps.examples.length > 0
                      ? h('div', null,
                          h('div', { style: { fontWeight: 600, marginBottom: 4, color: T.fg } }, '缺例句'),
                          h('div', { className: 'vm-mono', style: S.code }, gaps.examples.join(', ')),
                          h('div', { style: { ...S.hint, marginTop: 4 } }, '技能脚本可补：glossary_enrich_examples.py（需显式 --model / --api-key）。'))
                      : null,
                    gaps.fields.length > 0
                      ? h('div', { style: { marginTop: 8 } },
                          h('div', { style: { fontWeight: 600, marginBottom: 4, color: T.fg } }, '缺子领域'),
                          h('div', { className: 'vm-mono', style: S.code }, gaps.fields.join(', ')))
                      : null,
                  )
                : null,
            )
          : null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 } },
          h('input', {
            value: query, onChange: (event) => setQuery(event.target.value),
            placeholder: '查术语：英文、中文、term_id 或子领域（留空只看统计）', style: { ...S.input, flex: 1 },
          }),
          query.length > 0
            ? h('button', { className: 'vm-btn', onClick: () => setQuery(''), style: S.btn }, '清空')
            : null,
        ),
        (stats.fields || []).length > 0
          ? h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 } },
              ...(stats.fields || []).slice(0, 10).map((f) => h('button', {
                key: f,
                className: 'vm-chip',
                onClick: () => setQuery(query === f ? '' : f),
                style: query === f ? S.chipBtnActive : S.chipBtn,
              }, f)))
          : null,
        actionError
          ? h('div', {
              role: 'alert',
              style: { ...S.card, borderColor: 'rgba(220,38,38,.42)', background: 'rgba(220,38,38,.06)', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px' },
            },
            h('span', { style: { color: T.error, fontSize: 12, flex: 1 } }, actionError),
            h('button', { className: 'vm-btn', onClick: () => setActionError(''), style: S.btnSmall }, '关闭'))
          : null,
        notice ? h('div', { role: 'status', style: { ...S.hint, marginBottom: 8 } }, notice) : null,
        adding ? h(TermEditor, { term: undefined, onSave: upsert, onDone: () => setAdding(false) }) : null,
        h('div', { style: { marginTop: 8 } },
          result.status === 'loading' && result.data === undefined ? h(Loading, null) : null,
          result.status === 'loading' && result.data !== undefined
            ? h('div', { style: { ...S.hint, marginBottom: 6 } }, '刷新中…')
            : null,
          result.status === 'failed' ? h(Failure, { message: result.error, onRetry: result.reload }) : null,
          result.data !== undefined && debouncedQuery.trim().length > 0 && terms.length === 0
            ? h(Empty, null, `没有匹配「${debouncedQuery}」。试试英文词根，或换个子领域名。`)
            : null,
          result.data !== undefined && terms.length > 0
            ? h('div', null,
                h('div', { className: 'vm-tabular', style: { ...S.hint, marginBottom: 8 } },
                  `命中 ${result.data.matched} 条${result.data.truncated ? `，只显示前 ${terms.length} 条` : ''}`),
                ...terms.map((term) => h(TermRow, {
                  key: term.term_id,
                  term,
                  editing: editingId === term.term_id,
                  onStartEditing: (id) => { setAdding(false); setEditingId(id); setActionError('') },
                  onDoneEditing: () => setEditingId(''),
                  onUpsert: upsert,
                  onDelete: remove,
                })),
              )
            : null,
          result.data !== undefined && debouncedQuery.trim().length === 0 && terms.length === 0
            ? h('div', { style: { ...S.hint, marginTop: 8 } }, '输入关键词或点选上方子领域标签开始查；或点「新增术语」。')
            : null,
        ),
      )
    }

    // -------------------------------------------------------- 论文图页签

    // Entity-type colors are visually decoupled from EduWork's brand selection halo
    // (crimson/blue) so the active node ring never blends into an entity stripe.
    const TYPE_META = {
      THEOREM: { color: 'var(--vm-type-theorem, #7c3aed)', label: '定理' },
      COROLLARY: { color: 'var(--vm-type-theorem, #7c3aed)', label: '推论' },
      LEMMA: { color: 'var(--vm-type-lemma, #2563eb)', label: '引理' },
      PROPOSITION: { color: 'var(--vm-type-lemma, #2563eb)', label: '命题' },
      DEFINITION: { color: 'var(--vm-type-def, #0d9488)', label: '定义' },
      CONSTRUCTION: { color: 'var(--vm-type-def, #0d9488)', label: '构造' },
      CLAIM: { color: 'var(--vm-type-claim, #d97706)', label: '断言' },
      OBSERVATION: { color: 'var(--vm-type-claim, #d97706)', label: '观察' },
      REMARK: { color: 'var(--vm-type-other, #6b7280)', label: '注记' },
      EXTERNAL: { color: 'var(--vm-type-other, #6b7280)', label: '外部文献' },
    }

    function computeLineage(picked, edges) {
      if (!picked) return { ancestors: new Set(), descendants: new Set(), ancestorEdges: new Set(), descendantEdges: new Set() }
      const outMap = new Map()
      const inMap = new Map()
      for (const edge of edges || []) {
        if (!outMap.has(edge.from)) outMap.set(edge.from, [])
        outMap.get(edge.from).push(edge.to)
        if (!inMap.has(edge.to)) inMap.set(edge.to, [])
        inMap.get(edge.to).push(edge.from)
      }
      const ancestors = new Set()
      const ancestorEdges = new Set()
      const queueA = [picked]
      while (queueA.length > 0) {
        const cur = queueA.shift()
        for (const dep of outMap.get(cur) || []) {
          ancestorEdges.add(`${cur}\0${dep}`)
          if (!ancestors.has(dep) && dep !== picked) {
            ancestors.add(dep)
            queueA.push(dep)
          }
        }
      }
      const descendants = new Set()
      const descendantEdges = new Set()
      const queueD = [picked]
      while (queueD.length > 0) {
        const cur = queueD.shift()
        for (const parent of inMap.get(cur) || []) {
          descendantEdges.add(`${parent}\0${cur}`)
          if (!descendants.has(parent) && parent !== picked) {
            descendants.add(parent)
            queueD.push(parent)
          }
        }
      }
      return { ancestors, descendants, ancestorEdges, descendantEdges }
    }

    /** Wrap a theorem/lemma label cleanly onto 1 or 2 SVG lines without mid-word truncation. */
    function wrapNodeLabel(label, maxPerLine) {
      const text = String(label || '').trim()
      if (text.length <= maxPerLine) return [text]
      // Prefer splitting near '(' or a space before maxPerLine
      let splitAt = -1
      const paren = text.indexOf(' (')
      if (paren > 0 && paren <= maxPerLine && text.length - paren - 1 <= maxPerLine + 2) {
        splitAt = paren
      } else {
        for (let i = Math.min(maxPerLine, text.length - 1); i >= Math.floor(maxPerLine * 0.45); i--) {
          if (text[i] === ' ' || text[i] === ':' || text[i] === '：' || text[i] === '-' || text[i] === '—') {
            splitAt = i
            break
          }
        }
      }
      if (splitAt < 0) splitAt = maxPerLine
      const line1 = text.slice(0, splitAt).trim()
      let line2 = text.slice(splitAt).trim()
      if (line2.length > maxPerLine + 2) {
        line2 = `${line2.slice(0, maxPerLine + 1)}…`
      }
      return line2 ? [line1, line2] : [line1]
    }

    /**
     * Route edges cleanly around intermediate nodes when spanning multiple layers.
     * Adjacent-layer edges use a direct cubic S-curve; skip-layer edges that would
     * cross an intermediate node box route smoothly through an open vertical corridor.
     */
    function routeEdgePath(from, to, allNodes, graphWidth) {
      const upward = from.y > to.y
      const x1 = from.x + from.width / 2
      const y1 = upward ? from.y : from.y + from.height
      const x2 = to.x + to.width / 2
      const y2 = upward ? to.y + to.height : to.y
      const minY = Math.min(y1, y2)
      const maxY = Math.max(y1, y2)

      const blockers = allNodes.filter((n) => (
        n.id !== from.id &&
        n.id !== to.id &&
        n.y + n.height > minY + 4 &&
        n.y < maxY - 4
      ))

      if (blockers.length === 0) {
        const mid = (y1 + y2) / 2
        return { d: `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`, extraLeft: 0, extraRight: 0 }
      }

      // Check if direct linear chord crosses near any intermediate node box
      const hitsBlocker = blockers.some((n) => {
        const cy = n.y + n.height / 2
        const t = maxY === minY ? 0.5 : (cy - y1) / (y2 - y1)
        const cx = x1 + (x2 - x1) * t
        return cx >= n.x - 10 && cx <= n.x + n.width + 10
      })
      if (!hitsBlocker) {
        const mid = (y1 + y2) / 2
        return { d: `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`, extraLeft: 0, extraRight: 0 }
      }

      // Build candidate vertical corridors: open gaps between sorted blocker X-intervals, plus outer margins
      const sorted = blockers.slice().sort((a, b) => a.x - b.x)
      const merged = []
      for (const n of sorted) {
        const left = n.x - 8
        const right = n.x + n.width + 8
        if (merged.length === 0 || left > merged[merged.length - 1][1]) {
          merged.push([left, right])
        } else {
          merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], right)
        }
      }
      const candidates = []
      for (let i = 0; i < merged.length - 1; i++) {
        const gap = merged[i + 1][0] - merged[i][1]
        if (gap >= 10) {
          candidates.push({ x: (merged[i][1] + merged[i + 1][0]) / 2, outer: false })
        }
      }
      const outerLeft = Math.min(merged[0][0] - 14, 10)
      const outerRight = Math.max(merged[merged.length - 1][1] + 14, graphWidth - 10)
      candidates.push({ x: outerLeft, outer: true }, { x: outerRight, outer: true })

      // Prefer an interior corridor closest to midpoint of (x1, x2), otherwise nearest outer margin
      const targetX = (x1 + x2) / 2
      candidates.sort((a, b) => {
        if (a.outer !== b.outer) return a.outer ? 1 : -1
        return Math.abs(a.x - targetX) - Math.abs(b.x - targetX)
      })
      const gx = candidates[0].x
      const dir = upward ? -1 : 1
      const yA = y1 + dir * 20
      const yB = y2 - dir * 20
      const midY = (y1 + y2) / 2
      const extraLeft = gx < 8 ? Math.ceil(16 - gx) : 0
      const extraRight = gx > graphWidth - 8 ? Math.ceil(gx - (graphWidth - 16)) : 0
      return {
        d: `M${x1} ${y1} C${x1} ${yA} ${gx} ${yA} ${gx} ${midY} C${gx} ${yB} ${x2} ${yB} ${x2} ${y2}`,
        extraLeft,
        extraRight,
      }
    }

    function GraphView(props) {
      const graph = props.graph
      const picked = props.picked
      const onPick = props.onPick
      const [zoom, setZoom] = useState('fit')
      const nodes = graph.nodes || []
      const edges = graph.edges || []

      const byId = useMemo(() => {
        const map = new Map()
        for (const node of nodes) map.set(node.id, node)
        return map
      }, [nodes])

      const lineage = useMemo(() => computeLineage(picked, edges), [picked, edges])
      const pickedNode = picked === '' ? undefined : byId.get(picked)
      const directDeps = pickedNode === undefined ? [] : edges.filter((edge) => edge.from === picked)
      const directParents = pickedNode === undefined ? [] : edges.filter((edge) => edge.to === picked)

      const routed = useMemo(() => {
        let padL = 8
        let padR = 8
        const list = []
        for (const edge of edges) {
          if (!byId.has(edge.from) || !byId.has(edge.to)) continue
          const res = routeEdgePath(byId.get(edge.from), byId.get(edge.to), nodes, graph.width)
          if (res.extraLeft > padL) padL = res.extraLeft
          if (res.extraRight > padR) padR = res.extraRight
          list.push({ edge, d: res.d })
        }
        return { list, padL, padR }
      }, [edges, byId, nodes, graph.width])

      const vbX = -routed.padL
      const vbW = graph.width + routed.padL + routed.padR
      const vbH = graph.height + 8
      const svgScale = zoom === '135' ? 1.35 : 1
      const fitMaxW = Math.max(540, Math.round(vbW * 1.12))
      const svgProps = zoom === 'fit'
        ? {
            'data-verymath-dag': 'true',
            width: '100%',
            preserveAspectRatio: 'xMidYMin meet',
            style: { display: 'block', width: '100%', maxWidth: fitMaxW, maxHeight: 540, height: 'auto', margin: '0 auto' },
            viewBox: `${vbX} -4 ${vbW} ${vbH}`,
          }
        : {
            'data-verymath-dag': 'true',
            width: Math.round(graph.width * svgScale),
            height: Math.round(graph.height * svgScale),
            style: { display: 'block', margin: '0 auto' },
            viewBox: `${vbX} -4 ${vbW} ${vbH}`,
          }

      const mainCandidates = nodes.filter((node) => node.type === 'THEOREM' || node.type === 'COROLLARY' || node.shared).slice(0, 6)

      return h('div', { className: 'vm-dag-split' },
        // 左侧：交互式 SVG 定理依赖图画布
        h('div', { style: { ...S.card, padding: 0, overflow: 'hidden', marginBottom: 0 } },
          h('div', {
            style: {
              display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
              padding: '9px 12px', borderBottom: `1px solid ${T.border}`, background: T.bgWell,
            },
          },
            h('span', { style: { fontSize: 12, fontWeight: 600, color: T.fg } }, '定理依赖图'),
            h('div', { style: { display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' } },
              ...[
                { label: '定义', color: 'var(--vm-type-def, #0d9488)' },
                { label: '引理/命题', color: 'var(--vm-type-lemma, #2563eb)' },
                { label: '定理/推论', color: 'var(--vm-type-theorem, #7c3aed)' },
              ].map((item) => h('span', { key: item.label, style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: T.fgMuted } },
                h('span', { style: { width: 8, height: 8, borderRadius: 2, background: item.color, display: 'inline-block' } }),
                item.label)),
            ),
            h('div', { style: { marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center' } },
              ...[
                { id: 'fit', label: '适应' },
                { id: '100', label: '100%' },
                { id: '135', label: '135%' },
              ].map((opt) => h('button', {
                key: opt.id,
                className: 'vm-btn',
                onClick: () => setZoom(opt.id),
                style: zoom === opt.id ? S.btnSmallActive : S.btnSmall,
              }, opt.label)),
              picked
                ? h('button', { className: 'vm-btn', onClick: () => onPick(''), style: S.btnSmall }, '清除选中')
                : null,
            ),
          ),
          h('div', {
            style: {
              overflow: 'auto', maxHeight: 580, padding: '12px 10px',
              background: T.bgBase,
            },
          },
            h('svg', svgProps,
              h('defs', null,
                h('marker', { id: 'vm-arrow-muted', viewBox: '0 0 8 8', refX: 6, refY: 4, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' },
                  h('path', { d: 'M1 1 L7 4 L1 7 z', fill: 'var(--dsw-alias-border-l2, #94a3b8)' })),
                h('marker', { id: 'vm-arrow-ancestor', viewBox: '0 0 8 8', refX: 6, refY: 4, markerWidth: 5.5, markerHeight: 5.5, orient: 'auto-start-reverse' },
                  h('path', { d: 'M1 1 L7 4 L1 7 z', fill: T.brand })),
                h('marker', { id: 'vm-arrow-descendant', viewBox: '0 0 8 8', refX: 6, refY: 4, markerWidth: 5.5, markerHeight: 5.5, orient: 'auto-start-reverse' },
                  h('path', { d: 'M1 1 L7 4 L1 7 z', fill: '#2563eb' })),
              ),
              ...routed.list.map(({ edge, d }, index) => {
                const key = `${edge.from}\0${edge.to}`
                const isAncestorEdge = lineage.ancestorEdges.has(key)
                const isDescendantEdge = lineage.descendantEdges.has(key)
                const dimmed = picked !== '' && !isAncestorEdge && !isDescendantEdge
                const stroke = isAncestorEdge
                  ? T.brand
                  : isDescendantEdge
                    ? '#2563eb'
                    : edge.uncertain
                      ? '#d97706'
                      : 'var(--dsw-alias-border-l2, #94a3b8)'
                const markerEnd = isAncestorEdge
                  ? 'url(#vm-arrow-ancestor)'
                  : isDescendantEdge
                    ? 'url(#vm-arrow-descendant)'
                    : 'url(#vm-arrow-muted)'
                return h('path', {
                  key: `e${index}`,
                  d,
                  fill: 'none',
                  stroke,
                  strokeWidth: isAncestorEdge || isDescendantEdge ? 2 : 1.25,
                  strokeDasharray: edge.uncertain || edge.external ? '4 3' : undefined,
                  opacity: dimmed ? 0.2 : 0.94,
                  markerEnd,
                })
              }),
              ...nodes.map((node) => {
                const meta = TYPE_META[node.type] || TYPE_META.REMARK
                const active = picked === node.id
                const inAncestors = lineage.ancestors.has(node.id)
                const inDescendants = lineage.descendants.has(node.id)
                const related = active || inAncestors || inDescendants
                const dimmed = picked !== '' && !related
                const tall = node.height >= 48
                const maxChars = Math.max(18, Math.floor((node.width - 22) / 6.2))
                const lines = tall ? wrapNodeLabel(node.label, maxChars) : [node.label.length > maxChars ? `${node.label.slice(0, maxChars - 1)}…` : node.label]
                const togglePick = () => onPick(active ? '' : node.id)
                return h('g', {
                  key: node.id,
                  className: 'vm-dag-node',
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `${node.label}，${meta.label}，被引用 ${node.inDegree}，依赖 ${node.outDegree}`,
                  'aria-pressed': active,
                  onClick: togglePick,
                  onKeyDown: (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      togglePick()
                    }
                  },
                  style: { cursor: 'pointer', opacity: dimmed ? 0.36 : 1 },
                },
                  // Decoupled outer selection halo ring (brand accent, never confused with entity stripe)
                  active
                    ? h('rect', {
                        x: node.x - 3, y: node.y - 3, width: node.width + 6, height: node.height + 6, rx: 11,
                        fill: 'none', stroke: T.brand, strokeWidth: 4, strokeOpacity: 0.24,
                      })
                    : null,
                  h('rect', {
                    className: 'vm-node-box',
                    x: node.x, y: node.y, width: node.width, height: node.height, rx: 8,
                    fill: active ? T.ghostActiveBg : T.bgCard,
                    stroke: active ? T.brand : inAncestors ? T.brand : inDescendants ? '#2563eb' : T.borderStrong,
                    strokeWidth: active ? 2 : (inAncestors || inDescendants) ? 1.35 : 1,
                    strokeDasharray: !active && (inAncestors || inDescendants) ? '4 2' : undefined,
                  }),
                  // 左侧语义色条（仅表达实体类型）
                  h('rect', {
                    x: node.x + 1.5, y: node.y + 4, width: 3.5, height: Math.max(8, node.height - 8), rx: 2,
                    fill: meta.color,
                  }),
                  h('text', {
                    x: node.x + 11, y: node.y + (tall ? 12.5 : 11.5), fontSize: tall ? 7.8 : 7.4, fontWeight: 650,
                    fill: meta.color, fontFamily: 'var(--dsw-font-family, ui-sans-serif)',
                  }, node.type === 'EXTERNAL'
                    ? 'EXTERNAL · 外部文献'
                    : `${node.type}${node.shared ? ' · 枢纽' : ''}${node.supportsMainTheorem ? '' : ' · 支线'}`),
                  h('text', {
                    x: node.x + 11,
                    y: node.y + (tall ? (lines.length > 1 ? 26 : 32) : 23.5),
                    fontSize: tall ? 10 : 9.5,
                    fontWeight: active ? 650 : 550,
                    fill: T.fg,
                    fontFamily: 'var(--dsw-font-family, ui-sans-serif)',
                  }, ...lines.map((line, lineIdx) => h('tspan', {
                    key: lineIdx,
                    x: node.x + 11,
                    dy: lineIdx === 0 ? 0 : 13,
                  }, line))),
                  h('text', {
                    x: node.x + 11, y: node.y + node.height - 6.5, fontSize: tall ? 7.6 : 7.2,
                    fill: T.fgSubtle, fontFamily: 'var(--dsw-font-markdown-code-font-family, ui-monospace)',
                  }, `in ${node.inDegree} / out ${node.outDegree}`),
                )
              }),
            ),
          ),
          h('div', { style: { padding: '7px 12px', borderTop: `1px solid ${T.border}`, ...S.hint, fontSize: 11.5 } },
            picked
              ? `已高亮「${picked}」的完整证明链路：前置依赖 ${lineage.ancestors.size} 项（品牌色），后续支撑 ${lineage.descendants.size} 项（蓝线）。再点或按回车取消选中。`
              : '点击图中节点、按 Tab/Enter 键或点选右侧路径标签，高亮完整前置/后续依赖链路并查看定理陈述。'),
        ),

        // 右侧：粘性详情卡片 + 可点击路径芯片
        h('div', { className: 'vm-dag-sidebar' },
          pickedNode !== undefined
            ? h('div', { style: { ...S.card, marginBottom: 0, borderLeft: `3.5px solid ${(TYPE_META[pickedNode.type] || TYPE_META.REMARK).color}` } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                  h('span', { style: { fontWeight: 650, fontSize: 14, color: T.fg } }, pickedNode.label),
                  h('span', { style: { ...S.pill, color: (TYPE_META[pickedNode.type] || TYPE_META.REMARK).color } }, pickedNode.type),
                  pickedNode.shared ? h('span', { style: { ...S.pill, color: T.fg, background: T.ghostActiveBg, borderColor: T.ghostActiveBorder } }, '枢纽节点') : null,
                ),
                h('div', { style: { marginTop: 8, fontSize: 12.5, lineHeight: 1.65, color: T.fgMuted, padding: '8px 10px', borderRadius: 8, background: T.bgWell } },
                  pickedNode.statement),
                h('div', { className: 'vm-tabular', style: { ...S.hint, marginTop: 8 } },
                  pickedNode.type === 'EXTERNAL'
                    ? `被引用 ${pickedNode.inDegree} · 外部文献引用`
                    : `被引用 ${pickedNode.inDegree} · 依赖 ${pickedNode.outDegree}` +
                      `${pickedNode.shared ? ' · 枢纽节点' : ''}` +
                      `${pickedNode.supportsMainTheorem ? ' · 支撑主定理' : ' · 不支撑任何主定理'}`),
                directDeps.length > 0
                  ? h('div', { style: { marginTop: 10 } },
                      h('div', { style: { fontSize: 11.5, fontWeight: 600, color: T.fgSubtle, marginBottom: 5 } }, `直接依赖（${directDeps.length}）`),
                      h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
                        ...directDeps.map((edge, idx) => {
                          const target = byId.get(edge.to)
                          const targetLabel = (target && target.label) || edge.to
                          const suffix = edge.uncertain ? '（不确定）' : edge.external ? '（外部）' : ''
                          return h('button', {
                            key: `dep-${idx}`,
                            className: 'vm-chip',
                            onClick: () => onPick(edge.to),
                            style: S.chipBtn,
                          }, `依赖 ${targetLabel}${suffix}`)
                        })))
                  : null,
                directParents.length > 0
                  ? h('div', { style: { marginTop: 10 } },
                      h('div', { style: { fontSize: 11.5, fontWeight: 600, color: T.fgSubtle, marginBottom: 5 } }, `被以下节点依赖（${directParents.length}）`),
                      h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
                        ...directParents.map((edge, idx) => {
                          const src = byId.get(edge.from)
                          const srcLabel = (src && src.label) || edge.from
                          const suffix = edge.uncertain ? '（不确定）' : ''
                          return h('button', {
                            key: `par-${idx}`,
                            className: 'vm-chip',
                            onClick: () => onPick(edge.from),
                            style: S.chipBtn,
                          }, `被 ${srcLabel} 依赖${suffix}`)
                        })))
                  : null,
              )
            : h('div', { style: { ...S.card, marginBottom: 0 } },
                h('div', { style: { fontWeight: 600, color: T.fg, marginBottom: 4 } }, '定理详情'),
                h('div', { style: S.hint }, '点击左侧图中的任意节点查看完整陈述、度数与证明依赖链。'),
                mainCandidates.length > 0
                  ? h('div', { style: { marginTop: 10 } },
                      h('div', { style: { fontSize: 11.5, color: T.fgSubtle, marginBottom: 5 } }, '快速定位核心节点'),
                      h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
                        ...mainCandidates.map((node) => h('button', {
                          key: node.id,
                          className: 'vm-chip',
                          onClick: () => onPick(node.id),
                          style: S.chipBtn,
                        }, node.label))))
                  : null,
              ),

          // 复现顺序（自底向上）+ 阅读顺序（自顶向下）可点击路径芯片
          h('div', { style: { ...S.card, marginBottom: 0 } },
            h('div', { style: { fontSize: 12, fontWeight: 600, color: T.fg, marginBottom: 7 } }, '复现顺序（自底向上）'),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              ...(props.bottomUpLevels || []).map((level, levelIdx) => h('div', {
                key: levelIdx,
                style: { display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' },
              },
                h('span', { className: 'vm-mono vm-tabular', style: { fontSize: 10.5, color: T.fgSubtle, minWidth: 22 } }, `L${levelIdx + 1}`),
                ...level.map((label) => h('button', {
                  key: label,
                  className: 'vm-chip',
                  onClick: () => onPick(picked === label ? '' : label),
                  style: picked === label ? S.chipBtnActive : S.chipBtn,
                }, label))))),
            h('div', { style: { fontSize: 12, fontWeight: 600, color: T.fg, marginTop: 12, marginBottom: 7 } }, '阅读顺序（自顶向下）'),
            h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' } },
              ...(props.topDownOrder || []).map((label, idx) => h('span', {
                key: label,
                style: { display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' },
              },
                idx > 0 ? h('span', { 'aria-hidden': 'true', style: { color: T.fgSubtle, fontSize: 11 } }, '→') : null,
                h('button', {
                  className: 'vm-chip',
                  onClick: () => onPick(picked === label ? '' : label),
                  style: picked === label ? S.chipBtnActive : S.chipBtn,
                }, label)))),
          ),
        ),
      )
    }

    function PaperTab() {
      const list = useEndpoint('/api/verymath/structures')
      const [selected, setSelected] = useState('')
      const [focus, setFocus] = useState('')
      const debouncedFocus = useDebouncedValue(focus, 200)
      const [batches, setBatches] = useState([])
      const [picked, setPicked] = useState('')

      const structures = (list.data && list.data.structures) || []
      useEffect(() => {
        if (structures.length === 0) {
          if (selected !== '') setSelected('')
          if (batches.length > 0) setBatches([])
          return
        }
        const current = structures.find((item) => item.path === selected)
        if (selected === '' || !current) {
          setSelected(structures[0].path)
          setBatches([])
          setPicked('')
          return
        }
        const activeTitle = current.title.trim()
        const validPaths = new Set(structures.filter((item) => item.title.trim() === activeTitle).map((item) => item.path))
        setBatches((prev) => {
          const next = prev.filter((path) => path !== selected && validPaths.has(path))
          return next.length === prev.length ? prev : next
        })
      }, [structures, selected])

      const endpoint = selected === ''
        ? undefined
        : `/api/verymath/paper?${[selected, ...batches].map(path => 'path=' + encodeURIComponent(path)).join('&')}&focus=${encodeURIComponent(debouncedFocus)}`
      const result = useEndpoint(endpoint)
      const refresh = useCallback(() => { list.reload(); result.reload() }, [list.reload, result.reload])

      const data = result.data
      useEffect(() => {
        if (!picked || !data || !data.graph) return
        const valid = (data.graph.nodes || []).some((node) => node.id === picked)
        if (!valid) setPicked('')
      }, [data, picked])

      if (list.status === 'loading' && list.data === undefined) return h(Loading, { label: '正在扫描工作区里的 *_structure.json…' })
      if (list.status === 'failed') return h(Failure, { message: list.error, onRetry: list.reload })
      if (structures.length === 0) {
        return h(Empty, null,
          '工作区里没有 *_structure.json（math-paper-reading 的结构产物）。',
          h('div', { style: { marginTop: 8 } },
            '让 Agent 说一句「读 papers/xxx/fulltext.txt 的第 1 节，把定义提取成结构 JSON」，产物出现后这里会列出来。'))
      }

      const activePaper = structures.find((item) => item.path === selected)
      const peerBatches = structures.filter((item) => item.path !== selected && (!activePaper || item.title.trim() === activePaper.title.trim()))
      const sharedCount = (data && data.sharedNodes ? data.sharedNodes.length : 0)
      const nodeLabels = (data && data.graph && data.graph.nodes ? data.graph.nodes.filter((n) => n.type !== 'EXTERNAL').map((n) => n.label) : [])

      return h('div', null,
        h('div', { style: S.toolbar },
          h('select', {
            value: selected,
            onChange: (event) => { setSelected(event.target.value); setBatches([]); setPicked('') },
            style: S.select,
            'aria-label': '论文结构文件',
          }, ...structures.map((item) => h('option', { key: item.path, value: item.path }, `${item.title}（${item.entities} 实体）`))),
          h('input', {
            value: focus,
            list: 'vm-paper-focus-list',
            onChange: (event) => setFocus(event.target.value),
            placeholder: '聚焦某条定理看依赖闭包（可留空）',
            style: { ...S.input, width: 240 },
          }),
          h('datalist', { id: 'vm-paper-focus-list' },
            ...nodeLabels.map((label) => h('option', { key: label, value: label }))),
          focus.length > 0
            ? h('button', { className: 'vm-btn', onClick: () => setFocus(''), style: S.btn }, '清空')
            : null,
          h('button', { className: 'vm-btn', onClick: refresh, style: S.btn }, '刷新'),
        ),
        peerBatches.length > 0
          ? h('details', { style: { ...S.card, padding: '8px 12px', marginBottom: 10 } },
              h('summary', { style: { cursor: 'pointer', fontSize: 12, fontWeight: 550, color: T.fgMuted } }, '合并同一论文的其他批次'),
              ...peerBatches.map(item => h('label', { key: item.path, style: { display: 'block', marginTop: 6, fontSize: 12, color: T.fgMuted } },
                h('input', {
                  type: 'checkbox',
                  checked: batches.includes(item.path),
                  onChange: event => {
                    const checked = event.target.checked
                    setBatches(previous => checked ? [...previous, item.path] : previous.filter(path => path !== item.path))
                  },
                }),
                ` ${item.title} — ${item.path}`)))
          : null,
        result.status === 'loading' && data === undefined ? h(Loading, null) : null,
        result.status === 'loading' && data !== undefined
          ? h('div', { style: { ...S.hint, marginBottom: 6 } }, '刷新中…')
          : null,
        result.status === 'failed' ? h(Failure, { message: result.error, onRetry: result.reload }) : null,
        data !== undefined
          ? h('div', null,
              h('div', { style: S.statRow },
                h(Stat, { value: data.entities ?? 0, label: '实体' }),
                h(Stat, { value: sharedCount, label: '枢纽', accent: sharedCount > 0 ? T.brand : undefined }),
                h(Stat, { value: (data.cycles || []).length, label: '环', accent: (data.cycles || []).length > 0 ? T.warning : undefined }),
                h(Stat, { value: (data.isolated || []).length, label: '孤立' }),
                h(Stat, { value: (data.longestChain || []).length, label: '最长链' }),
              ),
              (data.cycles || []).length > 0
                ? h('div', { style: { ...S.card, borderColor: 'rgba(217,119,6,.5)', background: 'rgba(217,119,6,.08)' } },
                    h('div', { style: { fontWeight: 600, color: T.warning } }, '依赖图里有环（需人工核验）'),
                    ...data.cycles.map((cycle, index) => h('div', { key: index, style: S.hint }, cycle.join(' → '))))
                : null,
              data.focus
                ? h('div', { style: { ...S.card, borderColor: data.focus.found ? T.ghostActiveBorder : 'rgba(180,83,9,.5)' } },
                    h('div', { style: { fontWeight: 600, marginBottom: 4, color: T.fg } },
                      data.focus.found ? `聚焦 ${data.focus.label}` : `聚焦 ${data.focus.label}（未找到）`),
                    data.focus.found
                      ? h('div', { style: S.hint }, '自顶向下依赖层：' + data.focus.levels.map((level) => `[${level.join('、')}]`).join(' → '))
                      : h('div', { style: S.hint }, '这个标签不在合并后的实体里。'))
                : null,
              data.graph && data.graph.nodes
                ? h(GraphView, {
                    graph: data.graph,
                    picked,
                    onPick: setPicked,
                    bottomUpLevels: data.bottomUpLevels,
                    topDownOrder: data.topDownOrder,
                  })
                : null,
            )
          : null,
      )
    }

    // ------------------------------------------------------------ 技能页签

    function categorizeSkill(name) {
      if (/paper|reading|ocr|literature|arxiv/.test(name)) return '论文阅读与资料整理'
      if (/glossary|writing|beamer|latex|tex|slide/.test(name)) return '术语库与学术写作'
      if (/osqp|sage|matlab|optim|compute|numerical/.test(name)) return '数值计算与符号求解'
      if (/lean|formal|proof|research|workflow|gate/.test(name)) return '形式化与科研工作流'
      return '其他数学科研技能'
    }

    const SKILL_CATEGORY_ORDER = [
      '论文阅读与资料整理',
      '术语库与学术写作',
      '数值计算与符号求解',
      '形式化与科研工作流',
      '其他数学科研技能',
    ]

    function SkillsTab() {
      const { status, data, error, reload } = useEndpoint('/api/verymath/skills')
      const [filter, setFilter] = useState('')
      if (status === 'loading' && data === undefined) return h(Loading, { label: '读取随包技能…' })
      if (status === 'failed') return h(Failure, { message: error, onRetry: reload })
      const skills = (data && data.skills) || []
      const q = filter.trim().toLowerCase()
      const visible = q
        ? skills.filter((s) => s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q))
        : skills

      const grouped = new Map()
      for (const skill of visible) {
        const cat = categorizeSkill(skill.name)
        if (!grouped.has(cat)) grouped.set(cat, [])
        grouped.get(cat).push(skill)
      }
      const categories = SKILL_CATEGORY_ORDER.filter((cat) => grouped.has(cat))

      return h('div', null,
        h('div', { style: S.toolbar },
          h('div', { className: 'vm-tabular', style: { fontSize: 14, fontWeight: 650, color: T.fg } }, `${skills.length} 个随包技能`),
          h('span', { style: S.pill }, '与工具同版本发布'),
          h('input', {
            value: filter,
            onChange: (event) => setFilter(event.target.value),
            placeholder: '筛选技能名称或说明…',
            style: { ...S.input, marginLeft: 'auto', width: 220 },
          }),
          h('button', { className: 'vm-btn', onClick: reload, style: S.btn }, '刷新'),
        ),
        visible.length === 0
          ? h(Empty, null, `没有匹配「${filter}」的技能。`)
          : h('div', null,
              ...categories.map((cat) => {
                const items = grouped.get(cat)
                return h('div', { key: cat, style: { marginBottom: 16 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 } },
                    h('span', { style: { fontSize: 12, fontWeight: 650, color: T.fgMuted, letterSpacing: '.02em' } }, cat),
                    h('span', { className: 'vm-tabular', style: { ...S.pill, fontSize: 10.5 } }, `${items.length}`),
                  ),
                  h('div', { className: 'vm-skills-grid' },
                    ...items.map((skill) => h('div', { key: skill.name, style: { ...S.card, marginBottom: 0 } },
                      h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
                        h('span', { className: 'vm-mono', style: { fontWeight: 650, fontSize: 12.5, color: T.fg } }, skill.name),
                        h('span', { className: 'vm-tabular', style: { ...S.pill, marginLeft: 'auto', fontSize: 11 } }, `${skill.files} 个文件`),
                      ),
                      h('div', { style: { ...S.hint, marginTop: 5 } }, skill.description),
                    )),
                  ),
                )
              }),
            ),
      )
    }

    // -------------------------------------------------------------- 外壳

    function VeryMathIcon(props) {
      const size = (props && props.size) || 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': 'true',
      }, h('path', { d: 'M12 3H4l4 5-4 5h8' }))
    }

    const TABS = [
      { id: 'env', label: '环境' },
      { id: 'glossary', label: '术语库' },
      { id: 'paper', label: '论文图' },
      { id: 'skills', label: '技能' },
    ]

    function VeryMathPanel() {
      const [tab, setTab] = useState('env')
      const [workspace, setWorkspace] = useState('')
      const envCacheRef = useRef(new Map())
      const workspaceList = useEndpoint('/api/verymath/workspaces')
      const workspaces = (workspaceList.data && workspaceList.data.workspaces) || []
      useEffect(() => { if (!workspace && workspaces.length === 1) setWorkspace(workspaces[0].id) }, [workspace, workspaces])
      const selectedWorkspaceRow = workspaces.find((row) => row.id === workspace)

      const onTabKeyDown = (event, index) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          setTab(TABS[(index + 1) % TABS.length].id)
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          setTab(TABS[(index - 1 + TABS.length) % TABS.length].id)
        } else if (event.key === 'Home') {
          event.preventDefault()
          setTab(TABS[0].id)
        } else if (event.key === 'End') {
          event.preventDefault()
          setTab(TABS[TABS.length - 1].id)
        }
      }

      return h('div', { className: 'vm-root', style: S.wrap },
        h('style', { 'data-verymath-styles': 'true' }, SCOPED_CSS),
        h('div', { style: S.head },
          h('div', { style: S.emblem }, h(VeryMathIcon, { size: 15 })),
          h('div', { style: S.title }, 'VeryMath 数学科研'),
          h('span', { style: S.subtitle }, '双语术语 · 定理依赖 · 工具链'),
          h('div', { style: S.tabs, role: 'tablist', 'aria-label': 'VeryMath 功能页签' },
            ...TABS.map((item, idx) => {
              const selected = item.id === tab
              return h('button', {
                key: item.id,
                type: 'button',
                role: 'tab',
                'aria-selected': selected,
                tabIndex: selected ? 0 : -1,
                className: 'vm-tab',
                onClick: () => setTab(item.id),
                onKeyDown: (event) => onTabKeyDown(event, idx),
                style: selected ? { ...S.tab, ...S.tabOn } : S.tab,
              }, item.label)
            })),
        ),
        workspaces.length > 1
          ? h('div', { style: S.subbar },
              h('label', { style: { display: 'inline-flex', alignItems: 'center', gap: 8, ...S.hint, color: T.fgMuted } },
                '工作区',
                h('select', {
                  'aria-label': 'VeryMath 工作区',
                  title: selectedWorkspaceRow ? selectedWorkspaceRow.path : '',
                  value: workspace,
                  onChange: event => setWorkspace(event.target.value),
                  style: S.select,
                },
                  h('option', { value: '' }, '请选择工作区'),
                  ...workspaces.map(row => h('option', { key: row.id, value: row.id, title: row.path }, folderBasename(row.path))))),
              h('span', { className: 'vm-tabular', style: { ...S.pill, marginLeft: 'auto' } }, `${workspaces.length} 个已打开工作区`),
            )
          : null,
        h(WorkspaceContext.Provider, { value: workspace }, h('div', { key: workspace, role: 'tabpanel', style: S.body },
          tab === 'env' ? h(EnvTab, { envCache: envCacheRef.current }) : null,
          tab === 'glossary' ? h(GlossaryTab, null) : null,
          tab === 'paper' ? h(PaperTab, null) : null,
          tab === 'skills' ? h(SkillsTab, null) : null,
        )),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 40,
        label: 'VeryMath 数学科研',
      }, VeryMathIcon)), 'verymath: sidebar entry')

      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
      }, VeryMathPanel)), 'verymath: main panel')
    }

    exports.apply = apply
    exports.inject = ['slots']
    return module.exports
  },
})

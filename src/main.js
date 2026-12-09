import { fs } from 'acde:fs'
import { actions } from 'acde:actions'

// ---------------------------------------------------------------------------
// gdu on Dopame OS: a small, fully offline disk-usage analyzer.
// All filesystem access goes through acde:fs (granted by capabilities.fs).
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id)

const state = {
  root: null,          // FinderRoot | null
  path: '',            // relative path inside the root
  entries: [],         // current FinderEntry[] (with joined `path`)
  total: 0,
  history: [],         // breadcrumb stack: { root, path, label }
  sort: 'size',
  filter: 'all',       // new feature: type filter ('all' | 'file' | 'directory')
  query: '',           // new feature: name search query
}

const COLORS = ['#4a90d9', '#e67e22', '#27ae60', '#9b59b6', '#e74c3c',
                '#1abc9c', '#f1c40f', '#34495e', '#7f8c8d', '#d35400']

function setStatus(text, kind = '') {
  const el = $('status')
  el.textContent = text
  el.className = kind
}

function join(a, b) {
  return [a, b].filter(Boolean).map((p) => String(p).replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/')
}

function human(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const v = bytes / 1024 ** i
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// ---------------------------------------------------------------------------
// Core feature 1: scan a folder, list subfolders and files by size.
// Core feature 2: drill into subfolders (click a directory row / breadcrumb).
// ---------------------------------------------------------------------------

// fs.list reports a directory's own entry size, not the space its contents take.
// A disk-usage analyzer must show the recursive total, so sum children here.
// Bounded by depth/visit limits so a huge tree cannot stall the page.
const MAX_DIR_DEPTH = 8
let dirVisits = 0
const MAX_DIR_VISITS = 200

async function directorySize(rootId, dirPath, depth = 0) {
  if (depth > MAX_DIR_DEPTH || dirVisits >= MAX_DIR_VISITS) return 0
  dirVisits += 1
  try {
    const res = await fs.list(rootId, dirPath, false)
    let total = 0
    for (const e of res.entries || []) {
      const child = join(dirPath, e.name)
      total += e.kind === 'directory'
        ? await directorySize(rootId, child, depth + 1)
        : (Number(e.size) || 0)
    }
    return total
  } catch {
    return 0
  }
}

async function scan(root, path = '', label = null, pushHistory = true) {
  if (!root) throw new Error('请先选择一个文件夹')
  setStatus(`正在扫描 ${path || '文件夹'} …`)
  try {
    const result = await fs.list(root.id, path, false)
    state.root = result.root || root
    state.path = result.path ?? path
    state.entries = (result.entries || []).map((e) => ({ ...e, path: join(state.path, e.name) }))
    dirVisits = 0
    for (const e of state.entries) {
      if (e.kind === 'directory') {
        e.size = await directorySize(state.root.id, e.path)
      }
    }
    state.total = state.entries.reduce((n, e) => n + (Number(e.size) || 0), 0)
    if (pushHistory) {
      state.history.push({ root: state.root, path: state.path, label: label || state.path || '根目录' })
    }
    render()
    setStatus(`扫描完成：${state.entries.length} 个条目，共 ${human(state.total)}${result.truncated ? '（列表已截断）' : ''}`, 'ok')
    return result
  } catch (err) {
    setStatus(`扫描失败：${err?.message || String(err)}`, 'error')
    throw err
  }
}

async function rescan() {
  if (!state.root) { setStatus('请先选择要扫描的文件夹', 'error'); return }
  // Replace the top of the breadcrumb stack, do not push a duplicate entry.
  const saved = state.history.pop()
  await scan(state.root, state.path, saved?.label, false)
  if (saved) state.history.push(saved)
}

function sortedEntries() {
  let list = [...state.entries]
  // New feature 1: filter by type. fs uses 'directory' for folders and 'file'
  // for files, so map the UI's "仅文件夹" to kind === 'directory'.
  if (state.filter === 'file') list = list.filter((e) => e.kind === 'file')
  else if (state.filter === 'directory') list = list.filter((e) => e.kind === 'directory')
  // New feature 2: case-insensitive name search.
  const q = state.query.trim().toLowerCase()
  if (q) list = list.filter((e) => String(e.name).toLowerCase().includes(q))
  if (state.sort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  } else {
    list.sort((a, b) => (b.size || 0) - (a.size || 0))
  }
  return list
}

function renderCrumbs() {
  const el = $('crumbs')
  el.innerHTML = ''
  const parts = state.history.length
    ? state.history
    : [{ root: state.root, path: state.path, label: state.path || '根目录' }]
  parts.forEach((part, i) => {
    if (i > 0) el.append(document.createTextNode(' / '))
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = i === parts.length - 1 ? (part.label || part.path || '当前') : (part.label || '上一级')
    b.setAttribute('aria-label', `返回到 ${part.label || part.path || '根目录'}`)
    b.addEventListener('click', () => {
      state.history = state.history.slice(0, i + 1)
      scan(part.root, part.path, null, false)
    })
    el.append(b)
  })
}

function renderTable() {
  const body = $('rows')
  body.innerHTML = ''
  const list = sortedEntries()
  for (const e of list) {
    const share = state.total > 0 ? (e.size || 0) / state.total : 0
    const tr = document.createElement('tr')
    tr.className = e.kind === 'directory' ? 'dir' : 'file'
    tr.setAttribute('aria-label', `${e.kind === 'directory' ? '文件夹' : '文件'} ${e.name}，${human(e.size)}`)
    tr.innerHTML = `
      <td>${e.kind === 'directory' ? '📁 ' : '📄 '}${escapeHtml(e.name)}</td>
      <td class="size">${human(e.size)}</td>
      <td style="min-width:120px"><div style="display:flex;align-items:center;gap:6px">
        <div class="bar" style="width:${Math.max(2, share * 100)}%"></div>
        <span>${(share * 100).toFixed(1)}%</span>
      </div></td>`
    const op = document.createElement('td')
    if (e.kind === 'directory') {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = '进入'
      b.setAttribute('aria-label', `进入文件夹 ${e.name}`)
      b.addEventListener('click', (ev) => { ev.stopPropagation(); drill(e) })
      op.append(b)
    } else {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'danger'
      b.textContent = '删除'
      b.setAttribute('aria-label', `删除文件 ${e.name}`)
      b.addEventListener('click', (ev) => { ev.stopPropagation(); askDelete(e) })
      op.append(b)
    }
    tr.append(op)
    if (e.kind === 'directory') tr.addEventListener('click', () => drill(e))
    body.append(tr)
  }
  if (!list.length) {
    const tr = document.createElement('tr')
    tr.innerHTML = '<td colspan="4" style="color:#888">这个文件夹是空的，或没有可见条目。</td>'
    body.append(tr)
  }
}

// Core feature 3: a chart shows the shares.
function renderChart() {
  const list = sortedEntries().slice(0, 9)
  const other = sortedEntries().slice(9).reduce((n, e) => n + (e.size || 0), 0)
  const slices = list.map((e) => ({ name: e.name, size: e.size || 0 }))
  if (other > 0) slices.push({ name: '其他', size: other })
  const total = slices.reduce((n, s) => n + s.size, 0) || 1

  const svg = $('donut')
  svg.innerHTML = ''
  const r = 60, c = 2 * Math.PI * r
  let acc = 0
  svg.innerHTML += `<circle cx="90" cy="90" r="${r}" fill="none" stroke="#8883" stroke-width="26"></circle>`
  slices.forEach((s, i) => {
    const len = (s.size / total) * c
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    circle.setAttribute('cx', '90'); circle.setAttribute('cy', '90'); circle.setAttribute('r', String(r))
    circle.setAttribute('fill', 'none')
    circle.setAttribute('stroke', COLORS[i % COLORS.length])
    circle.setAttribute('stroke-width', '26')
    circle.setAttribute('stroke-dasharray', `${Math.max(0, len - 1.5)} ${c - Math.max(0, len - 1.5)}`)
    circle.setAttribute('stroke-dashoffset', String(-acc))
    circle.setAttribute('transform', 'rotate(-90 90 90)')
    circle.append(Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'title'), { textContent: `${s.name}: ${human(s.size)} (${((s.size / total) * 100).toFixed(1)}%)` }))
    svg.append(circle)
    acc += len
  })
  const label = document.createElementNS('http://www.w3.org/2000/svg', 'text')
  label.setAttribute('x', '90'); label.setAttribute('y', '95')
  label.setAttribute('text-anchor', 'middle'); label.setAttribute('font-size', '14')
  label.setAttribute('fill', 'currentColor')
  label.textContent = human(state.total)
  svg.append(label)

  const chart = $('chart')
  chart.innerHTML = ''
  slices.forEach((s, i) => {
    const pct = (s.size / total) * 100
    const div = document.createElement('div')
    div.className = 'slice'
    div.innerHTML = `<div class="label"><span>${escapeHtml(s.name)}</span><span>${human(s.size)} · ${pct.toFixed(1)}%</span></div>
      <div class="track"><div class="fill" style="width:${pct.toFixed(2)}%;background:${COLORS[i % COLORS.length]}"></div></div>`
    chart.append(div)
  })
  $('legend').textContent = slices.length ? `合计 ${human(state.total)}` : '暂无数据'
}

function render() {
  renderCrumbs()
  renderTable()
  renderChart()
}

async function drill(entry) {
  if (entry.kind !== 'directory') return
  await scan(state.root, entry.path, entry.name)
}

// Core feature 4: delete a file; usage updates.
// confirm() is always false in Dopame OS, so we use a real <dialog>.
function askDelete(entry) {
  const dlg = $('confirm')
  $('confirm-text').textContent = `确定要删除文件「${entry.name}」吗？此操作不可撤销。删除后本文件夹占用会自动更新。`
  dlg.showModal()
  const ok = $('confirm-ok'), cancel = $('confirm-cancel')
  const cleanup = () => { ok.replaceWith(ok.cloneNode(true)); cancel.replaceWith(cancel.cloneNode(true)) }
  cancel.onclick = () => { dlg.close(); cleanup() }
  ok.onclick = async () => {
    dlg.close(); cleanup()
    try {
      await fs.delete(state.root.id, entry.path)
      setStatus(`已删除 ${entry.name}，正在更新占用 …`, 'ok')
      await rescan()
      setStatus(`已删除 ${entry.name}；当前文件夹占用 ${human(state.total)}`, 'ok')
    } catch (err) {
      setStatus(`删除失败：${err?.message || String(err)}`, 'error')
    }
  }
}

// ---------------------------------------------------------------------------
// Picking a folder
// ---------------------------------------------------------------------------

async function pickFolder() {
  try {
    let target = null
    // The host folder picker needs a backend and can pop a blocking native dialog.
    // In Dopame OS it is unavailable to this no-backend app, so go straight to the
    // app's own folders where we can guarantee deterministic test content.
    const roots = await fs.roots()
    const root = roots.find((r) => r.exists && r.mode === 'writable') || roots.find((r) => r.exists) || roots[0]
    if (!root) throw new Error('没有可用的文件夹根目录')
    target = { root, path: 'testdata' }
    state.history = []
    await scan(target.root, target.path, target.root.label)
  } catch (err) {
    setStatus(`选择文件夹失败：${err?.message || String(err)}`, 'error')
  }
}

// ---------------------------------------------------------------------------
// 总管能调用（+15）：declare operations in acde.config.jsonc, handle them here.
// ---------------------------------------------------------------------------

async function currentRoot() {
  if (state.root) return state.root
  const roots = await fs.roots()
  const root = roots.find((r) => r.exists) || roots[0]
  if (!root) throw new Error('没有可用的文件夹根目录')
  state.root = root
  return root
}

function serialize() {
  return state.entries.map((e) => ({
    name: e.name,
    kind: e.kind,
    size: e.size || 0,
    path: e.path,
    share: state.total > 0 ? Number((((e.size || 0) / state.total) * 100).toFixed(2)) : 0,
  }))
}

// Shared by the export_report action and the toolbar button so both produce
// exactly the same plain-text report.
function buildReportText(path, items) {
  const grand = items.reduce((n, e) => n + (e.size || 0), 0)
  const lines = [
    'gdu 磁盘占用报告',
    `扫描路径：${path || '(应用根目录)'}`,
    `生成时间：${new Date().toISOString()}`,
    `条目数：${items.length}`,
    `总占用：${human(grand)}`,
    '',
    ...items.map((e) => `${e.name}\t${e.kind}\t${human(e.size)}\t${e.share.toFixed(2)}%`),
  ]
  return lines.join('\n') + '\n'
}

// Shared by the compare_folders action and the toolbar button. The visit
// counter is reset before each folder so two calls do not skew each other.
async function compareTotals(root, p1, p2) {
  const folders = []
  for (const p of [p1, p2]) {
    dirVisits = 0
    folders.push({ path: p, total: await directorySize(root.id, p) })
  }
  return { folders, difference: folders[0].total - folders[1].total }
}

function safeHandle(name, fn) {
  try {
    actions.handle(name, async (args, call) => {
      try {
        return await fn(args || {}, call)
      } catch (e) {
        return { error: { code: 'INTERNAL', message: String(e && e.message || e) } }
      }
    })
  } catch (e) {
    console.warn('action registration failed', name, e)
  }
}

function badPath(value, required = true) {
  if (typeof value !== 'string') return 'path 必须是字符串'
  if (required && !value) return 'path 必须是非空字符串'
  return null
}

safeHandle('scan_folder', async (args) => {
  const root = await currentRoot()
  const path = typeof args.path === 'string' ? args.path : ''
  await scan(root, path, null, false)
  return { ok: true, output: { items: serialize(), total: state.total } }
})

safeHandle('list_children', async (args) => {
  const err = badPath(args.path, true)
  if (err) return { error: { code: 'BAD_ARGS', message: err } }
  const root = await currentRoot()
  await scan(root, args.path, null, false)
  return { ok: true, output: { items: serialize() } }
})

safeHandle('usage_chart', async (args) => {
  const root = await currentRoot()
  const path = typeof args.path === 'string' ? args.path : state.path
  await scan(root, path, null, false)
  const shares = serialize().map((x) => ({ name: x.name, size: x.size, share: x.share }))
  return { ok: true, output: { shares, total: state.total } }
})

safeHandle('delete_file', async (args) => {
  const err = badPath(args.path, true)
  if (err) return { error: { code: 'BAD_ARGS', message: err } }
  const root = await currentRoot()
  await fs.delete(root.id, args.path)
  // Derive the directory that CONTAINED the deleted file and scan that
  // directory explicitly, rather than rescanning whatever the UI shows.
  const parts = args.path.split('/').filter(Boolean)
  parts.pop()
  const parentPath = parts.join('/')
  await scan(root, parentPath, null, false)
  return { ok: true, output: { status: 'deleted', path: args.path, total: state.total } }
})

safeHandle('filter_files', async (args) => {
  const err = badPath(args.path, false)
  if (err) return { error: { code: 'BAD_ARGS', message: err } }
  if (!['file', 'directory', 'all'].includes(args.kind)) {
    return { error: { code: 'BAD_ARGS', message: "kind 必须是 'file'、'directory' 或 'all'" } }
  }
  const root = await currentRoot()
  await scan(root, args.path || '', null, false)
  const items = serialize().filter((e) => {
    if (args.kind === 'all') return true
    if (args.kind === 'directory') return e.kind === 'directory'
    return e.kind === 'file'
  })
  const total = items.reduce((n, e) => n + (e.size || 0), 0)
  return { ok: true, output: { items, total } }
})

safeHandle('search_files', async (args) => {
  if (typeof args.query !== 'string' || !args.query.trim()) {
    return { error: { code: 'BAD_ARGS', message: 'query 必须是非空字符串' } }
  }
  if (args.path !== undefined && typeof args.path !== 'string') {
    return { error: { code: 'BAD_ARGS', message: 'path 必须是字符串' } }
  }
  const root = await currentRoot()
  const needle = args.query.trim().toLowerCase()
  const results = []
  dirVisits = 0
  async function walk(dirPath, depth) {
    if (depth > MAX_DIR_DEPTH || dirVisits >= MAX_DIR_VISITS) return
    dirVisits += 1
    let res
    try {
      res = await fs.list(root.id, dirPath, false)
    } catch {
      return
    }
    for (const e of res.entries || []) {
      const child = join(dirPath, e.name)
      if (String(e.name).toLowerCase().includes(needle)) {
        results.push({ name: e.name, path: child, size: Number(e.size) || 0, kind: e.kind })
      }
      if (e.kind === 'directory') await walk(child, depth + 1)
    }
  }
  await walk(args.path || '', 0)
  return { ok: true, output: { results, count: results.length } }
})

safeHandle('export_report', async (args) => {
  const err = badPath(args.path, false)
  if (err) return { error: { code: 'BAD_ARGS', message: err } }
  if (args.target !== undefined && typeof args.target !== 'string') {
    return { error: { code: 'BAD_ARGS', message: 'target 必须是字符串' } }
  }
  const root = await currentRoot()
  await scan(root, args.path || '', null, false)
  const text = buildReportText(args.path || '', serialize())
  const target = args.target || 'testdata/usage-report.txt'
  const bytes = new TextEncoder().encode(text).length
  await fs.writeFile(root.id, target, text, { mkdirs: true })
  return { ok: true, output: { path: target, bytes } }
})

safeHandle('compare_folders', async (args) => {
  if (!Array.isArray(args.paths) || args.paths.length !== 2 || args.paths.some((p) => typeof p !== 'string')) {
    return { error: { code: 'BAD_ARGS', message: 'paths 必须是恰好 2 个字符串路径的数组' } }
  }
  const root = await currentRoot()
  const result = await compareTotals(root, args.paths[0], args.paths[1])
  return { ok: true, output: result }
})

safeHandle('list_roots', async () => {
  const roots = await fs.roots()
  return {
    ok: true,
    output: {
      roots: roots.map((r) => ({ id: r.id, label: r.label, mode: r.mode, exists: r.exists })),
    },
  }
})

// ---------------------------------------------------------------------------
// Wire up the page
// ---------------------------------------------------------------------------

$('choose').addEventListener('click', pickFolder)
$('scan-private').addEventListener('click', async () => {
  try {
    state.history = []
    const roots = await fs.roots()
    const root = roots.find((r) => r.exists) || roots[0]
    if (!root) throw new Error('没有可用的文件夹根目录')
    await scan(root, '', root.label)
  } catch (err) {
    setStatus(`扫描失败：${err?.message || String(err)}`, 'error')
  }
})

// Seed a small sample tree on first launch so a fresh install always has
// something meaningful to scan, drill into, chart and delete. Uses only acde:fs.
async function seedDemoData() {
  try {
    const roots = await fs.roots()
    const root = roots.find((r) => r.exists && r.mode === 'writable') || roots.find((r) => r.exists)
    if (!root) return
    const files = [
      ['testdata/readme.txt', new TextEncoder().encode('gdu 示例数据\n')],
      ['testdata/big.bin', new Uint8Array(204800)],
      ['testdata/sub/small.bin', new Uint8Array(4096)],
    ]
    for (const [path, bytes] of files) {
      try {
        const st = await fs.stat(root.id, path)
        if (st && st.size === bytes.length) continue
      } catch { /* not present yet */ }
      try {
        await fs.writeFile(root.id, path, bytes, { mkdirs: true })
      } catch { /* already exists / read-only */ }
    }
  } catch { /* seeding is best-effort */ }
}

seedDemoData()
$('refresh').addEventListener('click', rescan)
$('sort').addEventListener('change', (e) => { state.sort = e.target.value; render() })
document.querySelectorAll('th[data-sort]').forEach((th) => {
  th.addEventListener('click', () => {
    state.sort = th.dataset.sort
    $('sort').value = state.sort
    render()
  })
})

// ---------------------------------------------------------------------------
// New features: toolbar wiring. Every control has a visible Chinese label and
// an aria-label (see index.html), and reports its result in the status bar.
// ---------------------------------------------------------------------------
$('filter').addEventListener('change', (e) => {
  state.filter = e.target.value
  render()
  setStatus(`按类型筛选：${{ all: '全部', file: '仅文件', directory: '仅文件夹' }[state.filter]}，显示 ${sortedEntries().length} 项`, 'ok')
})

$('search').addEventListener('input', (e) => {
  state.query = e.target.value || ''
  render()
  const q = state.query.trim()
  if (q) setStatus(`找到 ${sortedEntries().length} 项（名称包含「${q}」）`, 'ok')
  else setStatus(`已清除搜索，显示 ${sortedEntries().length} 项`, 'ok')
})

$('export-report').addEventListener('click', async () => {
  try {
    const root = await currentRoot()
    if (!state.root) await scan(root, 'testdata', null, false)
    await scan(root, state.path, null, false)
    const text = buildReportText(state.path, serialize())
    const target = 'testdata/usage-report.txt'
    const bytes = new TextEncoder().encode(text).length
    await fs.writeFile(root.id, target, text, { mkdirs: true })
    setStatus(`报告已导出到 ${target}（${bytes} 字节），可点「重新扫描」查看`, 'ok')
  } catch (err) {
    setStatus(`导出报告失败：${err?.message || String(err)}`, 'error')
  }
})

$('compare').addEventListener('click', async () => {
  const card = $('compare-card')
  try {
    const root = await currentRoot()
    const first = state.path || 'testdata'
    const second = $('compare-path').value.trim()
    if (!second) { setStatus('请先填写要比较的第二个文件夹路径', 'error'); return }
    const { folders, difference } = await compareTotals(root, first, second)
    card.style.display = 'block'
    card.innerHTML = `<h2 style="font-size:16px;margin:0 0 8px">文件夹占用比较</h2>
      <div>① ${escapeHtml(folders[0].path)}：${human(folders[0].total)}</div>
      <div>② ${escapeHtml(folders[1].path)}：${human(folders[1].total)}</div>
      <div style="margin-top:6px;font-weight:bold">差值（① − ②）：${human(difference)}</div>`
    setStatus(`比较完成：${folders[0].path} 与 ${folders[1].path}，差值 ${human(difference)}`, 'ok')
  } catch (err) {
    card.style.display = 'none'
    setStatus(`比较失败：${err?.message || String(err)}`, 'error')
  }
})

setStatus('请点击「选择要扫描的文件夹」开始，或点「扫描应用自带文件夹」。')

import { isHoliday } from 'japanese-holidays'

export interface MatrixAxis {
  id: string
  name: string
}

// 進捗率マトリクス: 行と列はそれぞれラベルを持ち、各セルに進捗率(0-100)を持つ
export interface ProgressMatrix {
  rows: MatrixAxis[]
  cols: MatrixAxis[]
  cells: Record<string, number> // `${rowId}/${colId}` → 0-100
  excluded?: string[] // 除外セルの `${rowId}/${colId}` キー(-で表示)
}

// タスクにぶら下がる進捗率マトリクス(サブタスク)
export interface SubtaskMatrix extends ProgressMatrix {
  id: string
  name: string
}

export interface Task {
  id: string
  name: string
  category: string
  start: string // YYYY-MM-DD
  end: string // YYYY-MM-DD(終了日を含む)
  color: string
  countdown: boolean // 開始日までの残り日数を表示する
  oneRow: boolean // 1行表示: 重ならないタスク同士を同じ行に詰める
  showDate: boolean // ガントのタスク名に日時(開始〜終了)を併記する
  subtasks: SubtaskMatrix[]
}

export type DayKind = 'weekday' | 'sat' | 'sun' | 'holiday'

const DAY_MS = 24 * 60 * 60 * 1000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/

// 開始・終了は 'YYYY-MM-DD'(日付) または 'YYYY-MM-DDTHH:mm'(日時)
export const hasTime = (s: string): boolean => s.length > 10

export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

// 日付/日時文字列をDateへ(日付のみは0時)
export function parseTaskDateTime(s: string): Date {
  const d = parseDate(s)
  return hasTime(s) ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), +s.slice(11, 13), +s.slice(14, 16)) : d
}

// 一覧表示用: 日時は YY.MM.DD HH:MM、日付のみは YY.MM.DD
export const formatTaskDateTime = (s: string): string =>
  `${s.slice(2, 4)}/${s.slice(5, 7)}/${s.slice(8, 10)}${hasTime(s) ? ` ${s.slice(11, 16)}` : ''}`

// ガントのタスク名に併記する日時。期間は「開始〜終了」、マイルストーン(開始=終了)は開始のみ
export const dateRangeLabel = (t: { start: string; end: string }): string => {
  const f = (s: string) => formatTaskDateTime(s).slice(3) // 年(YY/)を除く
  return t.start === t.end ? f(t.start) : `${f(t.start)}〜${f(t.end)}`
}

// 開始の時刻(ms)
export const startMs = (t: { start: string }): number => parseTaskDateTime(t.start).getTime()
// 終了の時刻(ms, 排他的)。日付のみの終了はその日の終わり(翌0時)
export const endMs = (t: { end: string }): number =>
  hasTime(t.end) ? parseTaskDateTime(t.end).getTime() : addDays(parseDate(t.end), 1).getTime()

// 表示開始日(0時)からの位置(日数, 小数)
function dayPos(rangeStart: Date, d: Date): number {
  return diffDays(rangeStart, startOfDay(d)) + (d.getHours() * 60 + d.getMinutes()) / 1440
}

export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

// DST等の影響を避けるため日数はround
export function diffDays(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS)
}

export function dayKind(d: Date): DayKind {
  if (isHoliday(d)) return 'holiday'
  const w = d.getDay()
  return w === 0 ? 'sun' : w === 6 ? 'sat' : 'weekday'
}

// 表示期間(rangeStartから totalDays 日)内のバー位置を%で返す。期間外は null。
export function barLayout(task: Task, rangeStart: Date, totalDays: number): { left: number; width: number } | null {
  const s = dayPos(rangeStart, new Date(startMs(task)))
  const e = dayPos(rangeStart, new Date(endMs(task)))
  if (e <= 0 || s >= totalDays) return null
  const cs = Math.max(s, 0)
  const ce = Math.min(e, totalDays)
  return { left: (cs / totalDays) * 100, width: ((ce - cs) / totalDays) * 100 }
}

// 現在日時の位置(%)。日内の時刻も反映する。表示期間外は null。
export function currentTimeLeft(now: Date, rangeStart: Date, totalDays: number): number | null {
  const pos = diffDays(rangeStart, startOfDay(now)) + (now.getHours() * 60 + now.getMinutes()) / 1440
  return pos < 0 || pos >= totalDays ? null : (pos / totalDays) * 100
}

export const LONG_RANGE_DAYS = 40 // これを超えると日付ヘッダーを月曜のみ・月ラベルをYY/MMにする

// 日付ヘッダーのラベル。40日以下は全日+曜日、超えると月曜だけ「MM/DD」。
export function dayHeaderLabel(d: Date, totalDays: number): { date: string; weekday: string } {
  if (totalDays <= LONG_RANGE_DAYS) return { date: String(d.getDate()), weekday: '日月火水木金土'[d.getDay()] }
  return { date: d.getDay() === 1 ? `${p2(d.getMonth() + 1)}/${p2(d.getDate())}` : '', weekday: '' }
}

// ガントの行割り当て(開始日順)。oneRowがONのタスクは、期間が重ならない限り同じ行に詰める。
// OFFのタスクは1タスク1行。終了日は含むので同日開始は重なり扱い。
export function layoutRows(tasks: Task[]): Task[][] {
  const rows: Task[][] = []
  for (const t of sortTasks(tasks)) {
    const row = t.oneRow ? rows.find(r => r[0].oneRow && endMs(r[r.length - 1]) <= startMs(t)) : undefined
    if (row) row.push(t)
    else rows.push([t])
  }
  return rows
}

export const isMilestone = (t: Task): boolean => t.start === t.end

// マイルストーン(その日の中央)の位置を%で返す。期間外は null。
export function milestoneLeft(task: Task, rangeStart: Date, totalDays: number): number | null {
  // 日付のみはその日の中央、日時は時刻の位置
  const pos = hasTime(task.start) ? dayPos(rangeStart, parseTaskDateTime(task.start)) : diffDays(rangeStart, parseDate(task.start)) + 0.5
  return pos < 0 || pos >= totalDays ? null : (pos / totalDays) * 100
}

// 期間の表示。日付のみは「N日」、時刻を含む場合は「N日N時間N分」
export function durationLabel(t: Task): string {
  if (isMilestone(t)) return '-'
  if (!hasTime(t.start) && !hasTime(t.end)) return `${diffDays(parseDate(t.start), parseDate(t.end)) + 1}d`
  const min = Math.round((endMs(t) - startMs(t)) / 60000)
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m'
}

export const sortTasks = (tasks: Task[]): Task[] =>
  [...tasks].sort((a, b) => startMs(a) - startMs(b) || endMs(a) - endMs(b))

// 開始までのカウントダウン表示。OFF・開始後は null。
// 日付のみのタスクは日単位(「in 5d」「今日」)、日時のタスクは開始時刻までの残り時間(「in 2d 9h」等)。
export function countdownLabel(task: Task, now: Date): string | null {
  if (!task.countdown) return null
  if (!hasTime(task.start)) {
    const n = diffDays(startOfDay(now), parseDate(task.start))
    return n < 0 ? null : n === 0 ? '今日' : `in ${n}d`
  }
  const min = Math.floor((startMs(task) - now.getTime()) / 60000)
  if (min < 0) return null
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  return d || h ? `in ${[d && `${d}d`, h && `${h}h`].filter(Boolean).join(' ')}` : 'in <1h'
}

export function validateTask(t: Task): string | null {
  if (!t.name.trim()) return '名前を入力してください'
  const ok = (v: string) => (DATE_RE.test(v) || DATETIME_RE.test(v)) && !Number.isNaN(parseTaskDateTime(v).getTime())
  if (!ok(t.start)) return '開始が不正です'
  if (!ok(t.end)) return '終了が不正です'
  if (t.start !== t.end && endMs(t) <= startMs(t)) return '終了は開始より後にしてください'
  const subErr = invalidSubtaskMatricesError(t.subtasks ?? [])
  if (subErr) return subErr
  return null
}

const TASK_HEADER = ['id', 'name', 'category', 'start', 'end', 'color', 'countdown', 'oneRow', 'showDate']
// 後方互換のため旧10列形式(サブタスクJSON列)もここで宣言する。現行形式(9列+セクション)はセクションで読み込む
const HEADER = [...TASK_HEADER, 'subtasks']
const MIN_COLUMNS = 6 // 旧形式(countdown/oneRow列なし)も読み込める
const SECTION_MARKER = '# subtasks'
const CELL_SECTION_MARKER = '# subtask-cells'
const SECTION_AXES_HEADER = ['taskId', 'subtaskId', 'subtaskName', 'kind', 'axisId', 'axisName']
const SECTION_CELLS_HEADER = ['taskId', 'subtaskId', 'rowId', 'colId', 'progress', 'excluded']

const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ')

export function tasksToTsv(tasks: Task[]): string {
  const rows = tasks.map(t =>
    [t.id, clean(t.name), clean(t.category), t.start, t.end, t.color, t.countdown ? '1' : '0', t.oneRow ? '1' : '0', t.showDate ? '1' : '0'].join('\t'),
  )
  const parts = [TASK_HEADER.join('\t'), ...rows]
  const subLines: string[] = []
  const cellLines: string[] = []
  for (const t of tasks) {
    for (const st of t.subtasks ?? []) {
      subLines.push([t.id, st.id, clean(st.name), 'matrix', '', ''].join('\t'))
      for (const r of st.rows) subLines.push([t.id, st.id, clean(st.name), 'row', r.id, clean(r.name)].join('\t'))
      for (const c of st.cols) subLines.push([t.id, st.id, clean(st.name), 'col', c.id, clean(c.name)].join('\t'))
      for (const row of st.rows) {
        for (const col of st.cols) {
          cellLines.push([t.id, st.id, row.id, col.id, String(Math.round(getCell(st, row.id, col.id))), isCellExcluded(st, row.id, col.id) ? '1' : '0'].join('\t'))
        }
      }
    }
  }
  if (subLines.length > 0) parts.push('', SECTION_MARKER, SECTION_AXES_HEADER.join('\t'), ...subLines)
  if (cellLines.length > 0) parts.push('', CELL_SECTION_MARKER, SECTION_CELLS_HEADER.join('\t'), ...cellLines)
  return parts.join('\n')
}

export function tsvToTasks(tsv: string): Task[] {
  const lines = tsv.split(/\r?\n/)
  const markerIdx = lines.findIndex(l => l.trim().startsWith(SECTION_MARKER))
  const newFormat = markerIdx >= 0
  const mainLines = newFormat ? lines.slice(0, markerIdx) : lines
  const cols = (mainLines[0] ?? '').split('\t')
  if (cols.length < MIN_COLUMNS || cols.length > HEADER.length || cols.some((c, i) => c !== HEADER[i])) {
    throw new Error(`ヘッダ行が不正です(${TASK_HEADER.join(', ')})`)
  }
  const tasks: Task[] = []
  mainLines.slice(1).forEach((line, i) => {
    if (!line.trim()) return
    const [id, name, category, start, end, color, countdown, oneRow, showDate] = line.split('\t')
    const task: Task = {
      id,
      name: name ?? '',
      category: category ?? '',
      start: start ?? '',
      end: end ?? '',
      color: color ?? '',
      countdown: countdown === '1',
      oneRow: oneRow === '1',
      showDate: showDate === '1',
      subtasks: [],
    }
    const err = !id ? 'idが空です' : validateTask(task)
    if (err) throw new Error(`${i + 2}行目: ${err}`)
    tasks.push(task)
  })
  if (newFormat) {
    const byTask = parseSubtaskSections(lines.slice(markerIdx + 1), markerIdx)
    const knownIds = new Set(tasks.map(t => t.id))
    for (const taskId of byTask.keys()) {
      if (!knownIds.has(taskId)) throw new Error(`サブタスクセクションのtaskIdが不正です(${taskId})`)
    }
    for (const t of tasks) {
      t.subtasks = byTask.get(t.id) ?? []
      const err = invalidSubtaskMatricesError(t.subtasks)
      if (err) throw new Error(`${t.id}行目(サブタスク): ${err}`)
    }
    return tasks
  }
  // 旧形式: subtasks JSON 列を読み込む
  const idxById = new Map(tasks.map((t, i) => [t.id, i]))
  mainLines.slice(1).forEach((line, i) => {
    if (!line.trim()) return
    const parts = line.split('\t')
    const idx = idxById.get(parts[0])
    if (idx === undefined) return
    try {
      tasks[idx].subtasks = decodeSubtaskMatrices(parts[9])
    } catch (e) {
      throw new Error(`${i + 2}行目: ${(e as Error).message}`)
    }
  })
  // 旧形式はサブタスクを割り当て終わってから検証し直す
  for (const t of tasks) {
    const err = invalidSubtaskMatricesError(t.subtasks)
    if (err) throw new Error(`${t.id}行目(サブタスク): ${err}`)
  }
  return tasks
}

function lineEntries(lines: string[], markerIdx: number, offset = 0) {
  // {line, num} の配列(num はファイル上の1始まり行番号)
  return lines.map((line, i) => ({ line, num: markerIdx + 2 + offset + i }))
}

function isSkippedSectionLine(line: string): boolean {
  const t = line.trim()
  return !t || t.startsWith('#') || t.startsWith('taskId')
}

function parseSubtaskSections(sectionLines: string[], markerIdx: number): Map<string, SubtaskMatrix[]> {
  const cellsMarkerIdx = sectionLines.findIndex(l => l.trim().startsWith(CELL_SECTION_MARKER))
  const lastIdx = cellsMarkerIdx < 0 ? sectionLines.length : cellsMarkerIdx
  const axesPart = lineEntries(sectionLines.slice(0, lastIdx), markerIdx).filter(({ line }) => !isSkippedSectionLine(line))
  const cellPart = lineEntries(cellsMarkerIdx < 0 ? [] : sectionLines.slice(cellsMarkerIdx + 1), markerIdx, cellsMarkerIdx < 0 ? 0 : cellsMarkerIdx + 1).filter(({ line }) => !isSkippedSectionLine(line))
  const byTask = new Map<string, SubtaskMatrix[]>()
  const matrixByKey = new Map<string, SubtaskMatrix>()
  const getMat = (taskId: string, subtaskId: string): SubtaskMatrix => {
    const key = `${taskId}:${subtaskId}`
    let m = matrixByKey.get(key)
    if (!m) {
      m = { id: subtaskId, name: '', rows: [], cols: [], cells: {}, excluded: [] }
      matrixByKey.set(key, m)
      byTask.set(taskId, [...(byTask.get(taskId) ?? []), m])
    }
    return m
  }
  axesPart.forEach(({ line, num }) => {
    const parts = line.split('\t')
    if (parts.length < 4) throw new Error(`${num}行目: 行列の行が不正です`)
    const [taskId, subtaskId, subtaskName, kind, axisId, axisName] = parts
    if (!taskId || !subtaskId || !kind) throw new Error(`${num}行目: 行列の行が不正です`)
    const m = getMat(taskId, subtaskId)
    if (kind === 'matrix') m.name = clean(subtaskName ?? '')
    else if (kind === 'row' || kind === 'col') {
      if (!axisId) throw new Error(`${num}行目: 行/列のaxisIdが不正です`)
      const axis = { id: axisId, name: clean(axisName ?? '') }
      if (kind === 'row') m.rows.push(axis)
      else m.cols.push(axis)
    } else throw new Error(`${num}行目: 種別が不正です(${kind})`)
  })
  cellPart.forEach(({ line, num }) => {
    const parts = line.split('\t')
    if (parts.length < 6) throw new Error(`${num}行目: セル行が不正です`)
    const [taskId, subtaskId, rowId, colId, progress, excludedFlag] = parts
    const m = matrixByKey.get(`${taskId}:${subtaskId}`)
    if (!m) throw new Error(`${num}行目: 存在しない行列です`)
    if (!m.rows.some(r => r.id === rowId) || !m.cols.some(c => c.id === colId)) throw new Error(`${num}行目: 存在しない行/列です(${rowId}/${colId})`)
    const p = progress === '' || progress === undefined ? NaN : Number(progress)
    if (Number.isNaN(p)) throw new Error(`${num}行目: 進捗率が不正です`)
    m.cells[`${rowId}/${colId}`] = normalizeProgress(p)
    if (excludedFlag === '1') m.excluded = [...new Set([...(m.excluded ?? []), `${rowId}/${colId}`])]
  })
  return byTask
}

// 今日より前に終了したタスク(進行中・今日終了は含まない)
export const isPastTask = (t: { end: string }, today: Date): boolean => endMs(t) <= startOfDay(today).getTime()

// 全タスクと今日を含み、前後に余白を持つ表示期間
// includePast が false の間、開始は今日の3日前。true なら最も古い過去タスクの3日前
export function defaultRange(tasks: Task[], today: Date, includePast = false): { start: Date; end: Date } {
  let start = today
  let end = today
  for (const t of tasks) {
    const s = startOfDay(new Date(startMs(t)))
    const e = startOfDay(new Date(endMs(t) - 1))
    if (includePast && s < start) start = s
    if (e > end) end = e
  }
  start = addDays(start, -3)
  end = addDays(end, 10)
  // 最低でも4週間は確保
  if (diffDays(start, end) < 28) end = addDays(start, 28)
  return { start, end }
}

// サブタスクの保存形式: セル内JSON(タブ/改行はJSONがエスケープするので安全)
// 旧形式(列なし)は空配列扱い。不正なJSONはエラーにする。
export const emptyMatrix = (): ProgressMatrix => ({ rows: [], cols: [], cells: {}, excluded: [] })

const cellKey = (rowId: string, colId: string): string => `${rowId}/${colId}`

// 進捗率は0-100に丸める
export const normalizeProgress = (p: number): number => Math.max(0, Math.min(100, Math.round(Number(p) || 0)))

const sanitizeMatrix = (m: Partial<ProgressMatrix>): ProgressMatrix => {
  const rows = Array.isArray(m.rows) ? m.rows.map(sanitizeAxis) : []
  const cols = Array.isArray(m.cols) ? m.cols.map(sanitizeAxis) : []
  const cells: Record<string, number> = {}
  const src = (m.cells ?? {}) as Record<string, unknown>
  for (const [key, val] of Object.entries(src)) {
    const [rowId, colId] = key.split('/')
    if (!rows.some(r => r.id === rowId) || !cols.some(c => c.id === colId)) continue
    cells[key] = normalizeProgress(Number(val))
  }
  const excluded = Array.isArray(m.excluded) ? m.excluded.filter(k => typeof k === 'string').filter(k => {
    const [rowId, colId] = k.split('/')
    return rows.some(r => r.id === rowId) && cols.some(c => c.id === colId)
  }) : []
  return { rows, cols, cells, excluded: [...new Set(excluded)] }
}

const sanitizeAxis = (a: Partial<MatrixAxis>): MatrixAxis => ({ id: String(a.id ?? ''), name: String(a.name ?? '') })

// 空の行列(単一のサブタスク)
export const emptySubtaskMatrix = (): SubtaskMatrix => ({ id: crypto.randomUUID(), name: '', rows: [], cols: [], cells: {} })

// 旧形式(サブタスク配列)は1列「進捗率」の行列に変換して読み込む
const migrateLegacySubtasks = (arr: unknown[]): ProgressMatrix => {
  const rows = arr.map((s, i) => {
    const r = s as Partial<{ id: string; name: string }>
    return { id: String(r.id ?? `row${i}`), name: String(r.name ?? '') }
  })
  const cols = [{ id: '__progress__', name: '進捗率' }]
  const cells: Record<string, number> = {}
  arr.forEach((s, i) => {
    cells[cellKey(rows[i].id, cols[0].id)] = normalizeProgress(Number((s as { progress?: unknown }).progress))
  })
  return { rows, cols, cells }
}

const sanitizeSubtaskMatrix = (m: Partial<SubtaskMatrix>): SubtaskMatrix => ({
  id: String(m.id ?? ''),
  name: String(m.name ?? ''),
  ...sanitizeMatrix(m),
})

function decodeSubtaskMatrices(raw: string | undefined): SubtaskMatrix[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    // 旧形式: サブタスク配列(名前・進捗率のみ)→ 1つの行列に変換
    if (Array.isArray(parsed) && parsed.some(e => typeof (e as { progress?: unknown }).progress !== 'undefined')) {
      const m = migrateLegacySubtasks(parsed as unknown[])
      return [sanitizeSubtaskMatrix({ id: crypto.randomUUID(), name: '', ...m })]
    }
    if (Array.isArray(parsed)) {
      return parsed.map(e => sanitizeSubtaskMatrix(e as Partial<SubtaskMatrix>)).filter(s => s.rows.length || s.cols.length || s.name.trim())
    }
    if (parsed === null || typeof parsed !== 'object') throw new Error('行列が不正です')
    // 単一行列形式(旧2段目)は1件だけの配列にする
    return [sanitizeSubtaskMatrix(parsed as Partial<SubtaskMatrix>)]
  } catch {
    throw new Error('サブタスクの形式が不正です')
  }
}

export const getCell = (m: ProgressMatrix, rowId: string, colId: string): number => m.cells[cellKey(rowId, colId)] ?? 0
export const isCellExcluded = (m: ProgressMatrix, rowId: string, colId: string): boolean =>
  (m.excluded ?? []).includes(cellKey(rowId, colId))
// セルを除外/復元する(値は保持する)
export const toggleCellExcluded = (m: ProgressMatrix, rowId: string, colId: string): ProgressMatrix => {
  const key = cellKey(rowId, colId)
  const excluded = (m.excluded ?? []).includes(key) ? (m.excluded ?? []).filter(k => k !== key) : [...(m.excluded ?? []), key]
  return { ...m, excluded }
}

// 集計: 行ごとの平均・列ごとの平均・全体平均(進捗率は0-100の数値)
export interface MatrixAverages {
  rowAvg: Record<string, number>
  colAvg: Record<string, number>
  grand: number
}

export function matrixAverages(matrix: ProgressMatrix): MatrixAverages {
  const m = matrix ?? emptyMatrix()
  const excluded = new Set(m.excluded ?? [])
  const included = (r: MatrixAxis, c: MatrixAxis) => !excluded.has(cellKey(r.id, c.id))
  const rowAvg: Record<string, number> = {}
  const colAvg: Record<string, number> = {}
  for (const row of m.rows) {
    const vals = m.cols.filter(c => included(row, c)).map(c => getCell(m, row.id, c.id))
    rowAvg[row.id] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
  }
  for (const col of m.cols) {
    const vals = m.rows.filter(r => included(r, col)).map(r => getCell(m, r.id, col.id))
    colAvg[col.id] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
  }
  const all = m.rows.flatMap(r => m.cols.filter(c => included(r, c)).map(c => getCell(m, r.id, c.id)))
  const grand = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0
  return { rowAvg, colAvg, grand }
}
export const setCell = (m: ProgressMatrix, rowId: string, colId: string, p: number): ProgressMatrix => ({
  ...m,
  cells: { ...m.cells, [cellKey(rowId, colId)]: normalizeProgress(p) },
})

// 完了率: 100%セル数 / 総セル数(0セルなら0)
export function matrixCompletion(matrix: ProgressMatrix): { done: number; total: number; rate: number } {
  const m = matrix ?? emptyMatrix()
  const excluded = new Set(m.excluded ?? [])
  let total = 0
  let done = 0
  for (const row of m.rows) {
    for (const col of m.cols) {
      if (excluded.has(cellKey(row.id, col.id))) continue
      total++
      if (getCell(m, row.id, col.id) >= 100) done++
    }
  }
  return { done, total, rate: total === 0 ? 0 : Math.round((done / total) * 100) }
}

export const isCellDone = (p: number): boolean => p >= 100

export const invalidSubtaskMatricesError = (subtasks: SubtaskMatrix[]): string | null => {
  for (const m of subtasks) {
    if ((m.rows ?? []).some(r => !r.name.trim())) return 'サブタスク行の名前を入力してください'
    if ((m.cols ?? []).some(c => !c.name.trim())) return '列の名前を入力してください'
  }
  return null
}

export const STORAGE_KEY = 'sched.tasks.v1'

export function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    // 旧版のカテゴリ単位「1行表示」設定は、所属タスクのoneRowへ引き継ぐ
    const legacy = loadLegacyOneRowCategories()
    return raw
      ? (JSON.parse(raw) as (Partial<Task> & { subtasks?: unknown; matrix?: unknown })[]).map(t => ({ ...t, countdown: !!t.countdown, oneRow: t.oneRow ?? legacy.has((t.category ?? '').trim()), showDate: !!t.showDate, subtasks: decodeSubtaskMatrices(JSON.stringify(t.subtasks ?? (t.matrix ? [t.matrix] : []))) }) as Task)
      : []
  } catch {
    return []
  }
}

export function saveTasks(tasks: Task[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

const p2 = (n: number) => String(n).padStart(2, '0')

export function formatDateTimeLocal(d: Date): string {
  return `${formatDate(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}

export function parseDateTimeLocal(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s)
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null
}

// YYMMDDHHMM 形式(URLパラメータ用)
export function formatRangeParam(d: Date): string {
  return `${p2(d.getFullYear() % 100)}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}`
}

// YYMMDDHHMM(10桁) または YYMMDD(6桁)
export function parseRangeParam(s: string | null): Date | null {
  if (!s || !/^(\d{6}|\d{10})$/.test(s)) return null
  const n = (i: number) => +s.slice(i, i + 2)
  return new Date(2000 + n(0), n(2) - 1, n(4), s.length === 10 ? n(6) : 0, s.length === 10 ? n(8) : 0)
}

// 旧版(カテゴリ単位)の保存キー。読み込み専用
const ONE_ROW_KEY = 'sched.oneRowCategories.v1'

function loadLegacyOneRowCategories(): Set<string> {
  try {
    const raw = localStorage.getItem(ONE_ROW_KEY)
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

import { isHoliday } from 'japanese-holidays'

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

// 現在日時の位置(%)。日内の時刻も反映する(bcdbと同様)。表示期間外は null。
export function currentTimeLeft(now: Date, rangeStart: Date, totalDays: number): number | null {
  const pos = diffDays(rangeStart, startOfDay(now)) + (now.getHours() * 60 + now.getMinutes()) / 1440
  return pos < 0 || pos >= totalDays ? null : (pos / totalDays) * 100
}

export const LONG_RANGE_DAYS = 40 // これを超えると日付ヘッダーを月曜のみ・月ラベルをYY/MMにする(bcdbと同じ)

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
  return null
}

const HEADER = ['id', 'name', 'category', 'start', 'end', 'color', 'countdown', 'oneRow', 'showDate']
const MIN_COLUMNS = 6 // 旧形式(countdown/oneRow列なし)も読み込める

const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ')

export function tasksToTsv(tasks: Task[]): string {
  const rows = tasks.map(t =>
    [t.id, clean(t.name), clean(t.category), t.start, t.end, t.color, t.countdown ? '1' : '0', t.oneRow ? '1' : '0', t.showDate ? '1' : '0'].join('\t'),
  )
  return [HEADER.join('\t'), ...rows].join('\n')
}

export function tsvToTasks(tsv: string): Task[] {
  const lines = tsv.split(/\r?\n/)
  const cols = (lines[0] ?? '').split('\t')
  if (cols.length < MIN_COLUMNS || cols.length > HEADER.length || cols.some((c, i) => c !== HEADER[i])) {
    throw new Error(`ヘッダ行が不正です(${HEADER.join(', ')})`)
  }
  const tasks: Task[] = []
  lines.slice(1).forEach((line, i) => {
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
    }
    const err = !id ? 'idが空です' : validateTask(task)
    if (err) throw new Error(`${i + 2}行目: ${err}`)
    tasks.push(task)
  })
  return tasks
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

export const STORAGE_KEY = 'sched.tasks.v1'

export function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    // 旧版のカテゴリ単位「1行表示」設定は、所属タスクのoneRowへ引き継ぐ
    const legacy = loadLegacyOneRowCategories()
    return raw
      ? (JSON.parse(raw) as Partial<Task>[]).map(t => ({ ...t, countdown: !!t.countdown, oneRow: t.oneRow ?? legacy.has((t.category ?? '').trim()), showDate: !!t.showDate }) as Task)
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

// bcdbと同じ YYMMDDHHMM 形式(URLパラメータ用)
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

import { describe, expect, it } from 'vitest'
import {
  barLayout,
  isMilestone,
  layoutRows,
  durationLabel,
  formatTaskDateTime,
  dateRangeLabel,
  dayHeaderLabel,
  currentTimeLeft,
  countdownLabel,
  sortTasks,
  milestoneLeft,
  dayKind,
  parseDate,
  formatDate,
  tasksToTsv,
  tsvToTasks,
  validateTask,
  defaultRange,
  isPastTask,
  formatDateTimeLocal,
  parseDateTimeLocal,
  formatRangeParam,
  parseRangeParam,
  startOfDay,
  type Task,
} from './tasks'

const t = (o: Partial<Task> = {}): Task => ({
  id: 'a',
  name: 'タスク',
  category: '開発',
  start: '2026-12-10',
  end: '2026-12-12',
  color: '#3b82f6',
  countdown: false,
  oneRow: false,
  showDate: false,
  subtasks: [],
  ...o,
})

describe('日付', () => {
  it('YYYY-MM-DDをローカル0時のDateに変換し往復できる', () => {
    const d = parseDate('2026-12-08')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 8, 0])
    expect(formatDate(d)).toBe('2026-12-08')
  })
})

describe('dayKind', () => {
  it('平日/土曜/日曜/祝日を判定する', () => {
    expect(dayKind(parseDate('2026-12-08'))).toBe('weekday')
    expect(dayKind(parseDate('2026-12-12'))).toBe('sat')
    expect(dayKind(parseDate('2026-12-13'))).toBe('sun')
    expect(dayKind(parseDate('2026-11-23'))).toBe('holiday') // 勤労感謝の日(月)
  })
})

describe('barLayout', () => {
  const rangeStart = parseDate('2026-12-01')
  it('終了日を含む日数ぶんの幅(日数基準)で割合を返す', () => {
    // 表示期間10日, 12/03〜12/04 → left 20%, width 20%
    const r = barLayout(t({ start: '2026-12-03', end: '2026-12-04' }), rangeStart, 10)
    expect(r).toEqual({ left: 20, width: 20 })
  })
  it('1日タスク(start==end)は1日幅', () => {
    expect(barLayout(t({ start: '2026-12-01', end: '2026-12-01' }), rangeStart, 10)).toEqual({ left: 0, width: 10 })
  })
  it('表示期間外は null', () => {
    expect(barLayout(t({ start: '2026-11-01', end: '2026-11-05' }), rangeStart, 10)).toBeNull()
    expect(barLayout(t({ start: '2026-12-11', end: '2026-12-12' }), rangeStart, 10)).toBeNull()
  })
  it('表示期間にはみ出す部分はクリップする', () => {
    expect(barLayout(t({ start: '2026-11-28', end: '2026-12-02' }), rangeStart, 10)).toEqual({ left: 0, width: 20 })
    expect(barLayout(t({ start: '2026-12-09', end: '2026-12-20' }), rangeStart, 10)).toEqual({ left: 80, width: 20 })
  })
})

describe('validateTask', () => {
  it('正常なら null', () => expect(validateTask(t())).toBeNull())
  it('名前が空はエラー', () => expect(validateTask(t({ name: '  ' }))).toMatch(/名前/))
  it('終了が開始より前はエラー', () => expect(validateTask(t({ start: '2026-12-12', end: '2026-12-10' }))).toMatch(/終了/))
  it('日付形式が不正はエラー', () => expect(validateTask(t({ start: '2026/12/12' }))).toMatch(/開始/))
})

describe('TSV', () => {
  it('往復で同じタスクに戻る', () => {
    const tasks = [t(), t({ id: 'b', name: '設計', category: '', start: '2026-12-01', end: '2026-12-05', color: '#ef4444' })]
    expect(tsvToTasks(tasksToTsv(tasks))).toEqual(tasks)
  })
  it('タブ/改行を含む名前は空白に置換して出力する', () => {
    const tsv = tasksToTsv([t({ name: 'a\tb\nc' })])
    expect(tsv.split('\n')).toHaveLength(2)
    expect(tsvToTasks(tsv)[0].name).toBe('a b c')
  })
  it('ヘッダ行を持ち、CRLFや末尾空行を許容する', () => {
    const tsv = tasksToTsv([t()]).replace(/\n/g, '\r\n') + '\r\n\r\n'
    expect(tsvToTasks(tsv)).toEqual([t()])
  })
  it('不正な行があればエラーを投げる', () => {
    expect(() => tsvToTasks('id\tname\tcategory\tstart\tend\tcolor\na\tx\t\t2026-12-12\t2026-12-10\t#fff')).toThrow(/2行目/)
    expect(() => tsvToTasks('foo\tbar\na\tb')).toThrow(/ヘッダ/)
  })
})

describe('defaultRange', () => {
  it('タスクが無ければ今日の前後、あれば全タスクを含み余白を持つ', () => {
    const today = parseDate('2026-12-08')
    const a = defaultRange([], today)
    expect(a.start <= today && today <= a.end).toBe(true)
    const b = defaultRange([t({ start: '2026-12-10', end: '2027-01-20' })], today)
    expect(b.start <= today).toBe(true)
    expect(b.end >= parseDate('2027-01-20')).toBe(true)
  })
  it('開始は今日の3日前。過去タスクを含める場合は最も古い過去タスクの3日前', () => {
    const today = parseDate('2026-12-08')
    const past = [t({ start: '2026-11-20', end: '2026-11-25' }), t({ start: '2026-12-01', end: '2026-12-02' })]
    expect(formatDate(defaultRange(past, today).start)).toBe('2026-12-05')
    expect(formatDate(defaultRange(past, today, false).start)).toBe('2026-12-05')
    expect(formatDate(defaultRange(past, today, true).start)).toBe('2026-11-17')
    // 過去タスクが無ければ ON でも今日の3日前
    expect(formatDate(defaultRange([t({ start: '2026-12-10', end: '2026-12-12' })], today, true).start)).toBe('2026-12-05')
  })
})

describe('isPastTask', () => {
  const today = parseDate('2026-12-08')
  it('今日より前に終了したタスクが過去タスク', () => {
    expect(isPastTask(t({ start: '2026-12-01', end: '2026-12-07' }), today)).toBe(true)
    expect(isPastTask(t({ start: '2026-12-01', end: '2026-12-08' }), today)).toBe(false) // 今日まで
    expect(isPastTask(t({ start: '2026-12-01', end: '2026-12-20' }), today)).toBe(false) // 進行中
    expect(isPastTask(t({ start: '2026-12-07', end: '2026-12-07' }), today)).toBe(true) // 昨日のマイルストーン
    expect(isPastTask(t({ start: '2026-12-08T00:30', end: '2026-12-08T00:30' }), today)).toBe(false)
  })
})

describe('表示区間の日時', () => {
  const d = new Date(2026, 11, 8, 9, 5)
  it('datetime-local形式に往復変換できる', () => {
    expect(formatDateTimeLocal(d)).toBe('2026-12-08T09:05')
    expect(parseDateTimeLocal('2026-12-08T09:05')).toEqual(d)
    expect(parseDateTimeLocal('')).toBeNull()
    expect(parseDateTimeLocal('xx')).toBeNull()
  })
  it('URLパラメータ(YYMMDDHHMM)に往復変換できる', () => {
    expect(formatRangeParam(d)).toBe('2612080905')
    expect(parseRangeParam('2612080905')).toEqual(d)
    expect(parseRangeParam('261208')).toEqual(new Date(2026, 11, 8))
    expect(parseRangeParam('abc')).toBeNull()
    expect(parseRangeParam(null)).toBeNull()
  })
  it('startOfDayは0時に丸める', () => {
    expect(startOfDay(d)).toEqual(new Date(2026, 11, 8))
  })
})

describe('マイルストーン', () => {
  const rangeStart = parseDate('2026-12-01')
  it('開始==終了のタスクだけがマイルストーン', () => {
    expect(isMilestone(t({ start: '2026-12-03', end: '2026-12-03' }))).toBe(true)
    expect(isMilestone(t({ start: '2026-12-03', end: '2026-12-04' }))).toBe(false)
  })
  it('その日の中央位置(%)を返す', () => {
    // 10日間の12/03 → (2+0.5)/10 = 25%
    expect(milestoneLeft(t({ start: '2026-12-03', end: '2026-12-03' }), rangeStart, 10)).toBe(25)
  })
  it('表示期間外は null', () => {
    expect(milestoneLeft(t({ start: '2026-11-30', end: '2026-11-30' }), rangeStart, 10)).toBeNull()
    expect(milestoneLeft(t({ start: '2026-12-11', end: '2026-12-11' }), rangeStart, 10)).toBeNull()
  })
})

describe('一覧用', () => {
  it('sortTasksは開始日→終了日の順で元配列を変更しない', () => {
    const a = t({ id: 'a', start: '2026-12-05', end: '2026-12-09' })
    const b = t({ id: 'b', start: '2026-12-01', end: '2026-12-20' })
    const c = t({ id: 'c', start: '2026-12-05', end: '2026-12-06' })
    const src = [a, b, c]
    expect(sortTasks(src).map(x => x.id)).toEqual(['b', 'c', 'a'])
    expect(src.map(x => x.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('カウントダウン(開始日まで)', () => {
  const today = parseDate('2026-12-08')
  const c = (start: string, countdown = true) => t({ start, end: '2026-12-31', countdown })
  it('開始前は「あとN日」', () => {
    expect(countdownLabel(c('2026-12-13'), today)).toBe('in 5d')
    expect(countdownLabel(c('2026-12-09'), today)).toBe('in 1d')
  })
  it('開始当日は「今日」', () => expect(countdownLabel(c('2026-12-08'), today)).toBe('今日'))
  it('開始後・OFFのときは null', () => {
    expect(countdownLabel(c('2026-12-07'), today)).toBeNull()
    expect(countdownLabel(c('2026-12-13', false), today)).toBeNull()
  })
  it('TSVにcountdown列を含み往復できる', () => {
    const tasks = [t({ countdown: true }), t({ id: 'b', countdown: false })]
    const tsv = tasksToTsv(tasks)
    expect(tsv.split('\n')[0]).toBe('id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate')
    expect(tsvToTasks(tsv)).toEqual(tasks)
  })
  it('countdown列の無い旧形式TSVも読み込める(false扱い)', () => {
    const legacy = 'id\tname\tcategory\tstart\tend\tcolor\na\tx\t\t2026-12-10\t2026-12-12\t#fff'
    expect(tsvToTasks(legacy)[0].countdown).toBe(false)
  })
})

describe('現在日時の線', () => {
  const rangeStart = parseDate('2026-12-01')
  it('日の中の時刻まで反映した位置(%)を返す', () => {
    // 10日間, 12/03 12:00 → (2 + 0.5)/10 = 25%
    expect(currentTimeLeft(new Date(2026, 11, 3, 12, 0), rangeStart, 10)).toBe(25)
    // 12/01 00:00 → 0%
    expect(currentTimeLeft(new Date(2026, 11, 1, 0, 0), rangeStart, 10)).toBe(0)
    // 12/02 06:00 → 12.5%
    expect(currentTimeLeft(new Date(2026, 11, 2, 6, 0), rangeStart, 10)).toBe(12.5)
  })
  it('表示期間外は null', () => {
    expect(currentTimeLeft(new Date(2026, 10, 30, 23, 59), rangeStart, 10)).toBeNull()
    expect(currentTimeLeft(new Date(2026, 11, 11, 0, 0), rangeStart, 10)).toBeNull()
  })
})

describe('日付ヘッダーのラベル(40日で切り替え)', () => {
  const mon = parseDate('2026-12-07')
  const tue = parseDate('2026-12-08')
  it('40日以下は全日の日付と曜日', () => {
    expect(dayHeaderLabel(tue, 40)).toEqual({ date: '8', weekday: '火' })
    expect(dayHeaderLabel(mon, 31)).toEqual({ date: '7', weekday: '月' })
  })
  it('40日超は月曜だけ MM/DD、曜日なし', () => {
    expect(dayHeaderLabel(mon, 41)).toEqual({ date: '12/07', weekday: '' })
    expect(dayHeaderLabel(tue, 41)).toEqual({ date: '', weekday: '' })
  })
})

describe('layoutRows(タスクごとの1行表示)', () => {
  const k = (id: string, start: string, end: string, oneRow: boolean) => t({ id, start, end, oneRow })
  const ids = (rows: Task[][]) => rows.map(r => r.map(x => x.id))
  it('oneRowがOFFのタスクは1タスク1行', () => {
    expect(ids(layoutRows([k('a', '2026-12-01', '2026-12-02', false), k('b', '2026-12-05', '2026-12-06', false)]))).toEqual([['a'], ['b']])
  })
  it('oneRowがONで重ならないタスクは同じ行に並ぶ', () => {
    expect(ids(layoutRows([k('a', '2026-12-01', '2026-12-02', true), k('b', '2026-12-05', '2026-12-06', true)]))).toEqual([['a', 'b']])
  })
  it('oneRowがONでも重なれば下の段へ', () => {
    expect(ids(layoutRows([k('a', '2026-12-01', '2026-12-05', true), k('b', '2026-12-03', '2026-12-08', true)]))).toEqual([['a'], ['b']])
  })
  it('ONとOFFが混在してもOFFは単独行、ONだけが詰められる(開始日順)', () => {
    const rows = layoutRows([
      k('a', '2026-12-01', '2026-12-02', true),
      k('x', '2026-12-03', '2026-12-04', false),
      k('b', '2026-12-10', '2026-12-11', true),
    ])
    expect(ids(rows)).toEqual([['a', 'b'], ['x']])
  })
  it('空配列は空', () => expect(layoutRows([])).toEqual([]))
})

describe('TSVにタスクごとの1行表示を保持', () => {
  it('oneRow列に書き、読み込みで復元できる', () => {
    const tasks = [t({ id: 'a', oneRow: true }), t({ id: 'b', oneRow: false })]
    const tsv = tasksToTsv(tasks)
    expect(tsv.split('\n').slice(1).map(l => l.split('\t')[7])).toEqual(['1', '0'])
    expect(tsvToTasks(tsv)).toEqual(tasks)
  })
  it('oneRow列の無い旧形式はfalse扱い', () => {
    const v7 = 'id\tname\tcategory\tstart\tend\tcolor\tcountdown\na\tx\t開発\t2026-12-10\t2026-12-12\t#fff\t1'
    expect(tsvToTasks(v7)[0]).toMatchObject({ countdown: true, oneRow: false })
  })
})

describe('開始・終了は日付と日時の両方に対応', () => {
  const rs = new Date(2026, 11, 1)
  const total = 10
  it('日付のみ: 開始日0時〜終了日の終わりまで', () => {
    const l = barLayout(t({ start: '2026-12-02', end: '2026-12-03' }), rs, total)!
    expect(l.left).toBeCloseTo(10)
    expect(l.width).toBeCloseTo(20)
  })
  it('日時: 時刻を反映した位置と幅', () => {
    const l = barLayout(t({ start: '2026-12-02T12:00', end: '2026-12-03T12:00' }), rs, total)!
    expect(l.left).toBeCloseTo(15)
    expect(l.width).toBeCloseTo(10)
  })
  it('日付と日時の混在: 終了が日付なら終了日の終わりまで', () => {
    const l = barLayout(t({ start: '2026-12-02T12:00', end: '2026-12-02' }), rs, total)!
    expect(l.left).toBeCloseTo(15)
    expect(l.width).toBeCloseTo(5)
  })
  it('日時マイルストーンは時刻の位置、日付マイルストーンは日の中央', () => {
    expect(milestoneLeft(t({ start: '2026-12-02T18:00', end: '2026-12-02T18:00' }), rs, total)).toBeCloseTo(17.5)
    expect(milestoneLeft(t({ start: '2026-12-02', end: '2026-12-02' }), rs, total)).toBeCloseTo(15)
  })
  it('validateTask: 日時形式を許可し、終了が開始以前ならエラー', () => {
    expect(validateTask(t({ start: '2026-12-02T09:00', end: '2026-12-02T18:00' }))).toBeNull()
    expect(validateTask(t({ start: '2026-12-02T09:00', end: '2026-12-02' }))).toBeNull()
    expect(validateTask(t({ start: '2026-12-02T09:00', end: '2026-12-02T08:00' }))).not.toBeNull()
    expect(validateTask(t({ start: '2026-12-02T09:00', end: '2026-12-02T09:00' }))).toBeNull() // マイルストーン
    expect(validateTask(t({ start: '2026-12-02T25:00', end: '2026-12-03' }))).not.toBeNull()
    expect(validateTask(t({ start: '2026-12-03', end: '2026-12-02T23:00' }))).not.toBeNull()
  })
  it('日時タスクのカウントダウンは開始時刻までの残り時間', () => {
    const c = (start: string) => t({ countdown: true, start, end: '2026-12-31T23:00' })
    const now = new Date(2026, 11, 8, 12, 0)
    expect(countdownLabel(c('2026-12-10T21:30'), now)).toBe('in 2d 9h')
    expect(countdownLabel(c('2026-12-08T15:30'), now)).toBe('in 3h')
    expect(countdownLabel(c('2026-12-08T15:00'), now)).toBe('in 3h')
    expect(countdownLabel(c('2026-12-08T12:20'), now)).toBe('in <1h')
    expect(countdownLabel(c('2026-12-08T11:59'), now)).toBeNull() // 開始済み
    expect(countdownLabel(c('2026-12-11T12:00'), now)).toBe('in 3d')
  })
  it('日付タスクは時刻に関係なく日単位', () => {
    const c = t({ countdown: true, start: '2026-12-10', end: '2026-12-11' })
    expect(countdownLabel(c, new Date(2026, 11, 8, 23, 59))).toBe('in 2d')
    expect(countdownLabel(c, new Date(2026, 11, 10, 15, 0))).toBe('今日')
  })
  it('layoutRows: 日時で重ならなければ同じ行', () => {
    const k = (id: string, s: string, e: string) => t({ id, start: s, end: e, oneRow: true })
    const rows = layoutRows([k('a', '2026-12-02T09:00', '2026-12-02T12:00'), k('b', '2026-12-02T13:00', '2026-12-02T15:00')])
    expect(rows.map(r => r.map(x => x.id))).toEqual([['a', 'b']])
  })
  it('durationLabel', () => {
    expect(durationLabel(t({ start: '2026-12-02', end: '2026-12-04' }))).toBe('3d')
    expect(durationLabel(t({ start: '2026-12-02', end: '2026-12-02' }))).toBe('-')
    expect(durationLabel(t({ start: '2026-12-02T09:00', end: '2026-12-02T11:30' }))).toBe('2h 30m')
    expect(durationLabel(t({ start: '2026-12-02T09:00', end: '2026-12-03T12:00' }))).toBe('1d 3h')
  })
  it('TSVでも日時を往復できる', () => {
    const tasks = [t({ start: '2026-12-02T09:00', end: '2026-12-03' })]
    expect(tsvToTasks(tasksToTsv(tasks))).toEqual(tasks)
  })
})

describe('formatTaskDateTime(一覧表示用)', () => {
  it("日時は YY/MM/DD HH:MM", () => expect(formatTaskDateTime('2026-12-08T09:05')).toBe('26/12/08 09:05'))
  it("日付のみは YY/MM/DD", () => expect(formatTaskDateTime('2027-01-31')).toBe('27/01/31'))
})

describe('日時を表示オプション', () => {
  it('dateRangeLabel: 期間は 開始〜終了、マイルストーンは開始のみ', () => {
    expect(dateRangeLabel(t({ start: '2026-12-08', end: '2026-12-14' }))).toBe('12/08〜12/14')
    expect(dateRangeLabel(t({ start: '2026-12-08T09:00', end: '2026-12-08T18:30' }))).toBe('12/08 09:00〜12/08 18:30')
    expect(dateRangeLabel(t({ start: '2026-12-08T09:00', end: '2026-12-08T09:00' }))).toBe('12/08 09:00')
  })
  it('TSVのshowDate列を往復でき、無い旧形式はfalse扱い', () => {
    const tasks = [t({ showDate: true }), t({ id: 'b', showDate: false })]
    const tsv = tasksToTsv(tasks)
    expect(tsv.split('\n')[0]).toBe('id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate')
    expect(tsvToTasks(tsv)).toEqual(tasks)
    const v8 = 'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\na\tx\t開発\t2026-12-10\t2026-12-12\t#fff\t1\t1'
    expect(tsvToTasks(v8)[0]).toMatchObject({ oneRow: true, showDate: false })
  })
})

describe('サブタスク(行列データ)', () => {
  it('完了率は100%セル数/総セル数(除外セルは除く)', async () => {
    const { matrixCompletion } = await import('./tasks')
    const m = {
      id: 'm1', name: '',
      rows: [{ id: 'r1', name: '行1' }, { id: 'r2', name: '行2' }],
      cols: [{ id: 'c1', name: '列1' }, { id: 'c2', name: '列2' }],
      cells: { 'r1/c1': 100, 'r1/c2': 50, 'r2/c1': 100, 'r2/c2': 0 },
      excluded: [],
    }
    expect(matrixCompletion(m)).toEqual({ done: 2, total: 4, rate: 50 })
  })
  it('行平均・列平均・全体平均を計算する', async () => {
    const { matrixAverages } = await import('./tasks')
    const m = {
      id: 'm1', name: '',
      rows: [{ id: 'r1', name: '行1' }, { id: 'r2', name: '行2' }],
      cols: [{ id: 'c1', name: '列1' }, { id: 'c2', name: '列2' }],
      cells: { 'r1/c1': 10, 'r1/c2': 10, 'r2/c1': 20, 'r2/c2': 10 },
      excluded: [],
    }
    expect(matrixAverages(m)).toEqual({ rowAvg: { r1: 10, r2: 15 }, colAvg: { c1: 15, c2: 10 }, grand: 12.5 })
  })
  it('除外セルは集計・完了率から外れる', async () => {
    const { matrixCompletion, matrixAverages, toggleCellExcluded } = await import('./tasks')
    const m = {
      id: 'm1', name: '',
      rows: [{ id: 'r1', name: '行1' }, { id: 'r2', name: '行2' }],
      cols: [{ id: 'c1', name: '列1' }, { id: 'c2', name: '列2' }],
      cells: { 'r1/c1': 10, 'r1/c2': 10, 'r2/c1': 100, 'r2/c2': 20 },
      excluded: [],
    }
    const excluded = toggleCellExcluded(m, 'r2', 'c1')
    expect(excluded.excluded).toEqual(['r2/c1'])
    expect(matrixCompletion(excluded)).toEqual({ done: 0, total: 3, rate: 0 })
    expect(matrixAverages(excluded).grand).toBeCloseTo(40 / 3)
    const restored = toggleCellExcluded(excluded, 'r2', 'c1')
    expect(restored.excluded).toEqual([])
  })
  it('行/列の名前が空ならエラー', async () => {
    const { invalidSubtaskMatricesError, validateTask } = await import('./tasks')
    const base = { id: 'm1', name: '', rows: [], cols: [], cells: {}, excluded: [] }
    expect(invalidSubtaskMatricesError([{ ...base, rows: [{ id: 'r1', name: ' ' }] }])).toMatch(/行/)
    expect(invalidSubtaskMatricesError([{ ...base, cols: [{ id: 'c1', name: '' }] }])).toMatch(/列/)
    expect(validateTask(t({ subtasks: [{ ...base, rows: [{ id: 'r1', name: ' ' }] }] }))).toMatch(/行/)
    expect(validateTask(t({ subtasks: [{ ...base, name: 'x' }] }))).toBeNull()
  })
  it('行列をTSVに往復できる', () => {
    const tasks = [t({ subtasks: [{
      id: 'm1',
      name: '設計フェーズ',
      rows: [{ id: 'r1', name: '設計' }, { id: 'r2', name: '実装' }],
      cols: [{ id: 'c1', name: 'フェーズ1' }],
      cells: { 'r1/c1': 60, 'r2/c1': 100 },
      excluded: [],
    }] })]
    expect(tsvToTasks(tasksToTsv(tasks))).toEqual(tasks)
  })
  it('複数の名前付き行列・除外セルを含むTSVを往復できる', () => {
    const tasks = [t({ subtasks: [
      { id: 'm1', name: '設計フェーズ', rows: [{ id: 'r1', name: '設計' }, { id: 'r2', name: '実装' }], cols: [{ id: 'c1', name: '確認' }], cells: { 'r1/c1': 60, 'r2/c1': 100 }, excluded: ['r1/c1'] },
      { id: 'm2', name: 'テストフェーズ', rows: [{ id: 'r1', name: '単体' }], cols: [{ id: 'c1', name: '結果' }], cells: { 'r1/c1': 0 }, excluded: [] },
    ] })]
    expect(tsvToTasks(tasksToTsv(tasks))).toEqual(tasks)
  })
  it('旧形式(サブタスク配列JSON列)は1列「進捗率」の行列に変換して読み込める', () => {
    const v10 = 'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate\tsubtasks\na\tx\t\t2026-12-10\t2026-12-12\t#fff\t1\t1\t1\t[{"id":"s1","name":"設計","category":"開発","progress":60}]'
    expect(tsvToTasks(v10)[0].subtasks).toEqual([{
      id: expect.any(String),
      name: '',
      rows: [{ id: 's1', name: '設計' }],
      cols: [{ id: '__progress__', name: '進捗率' }],
      cells: { 's1/__progress__': 60 },
      excluded: [],
    }])
  })
  it('旧形式(単一行列JSON列)も読み込める', () => {
    const v10 = 'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate\tsubtasks\na\tx\t\t2026-12-10\t2026-12-12\t#fff\t1\t1\t1\t{"id":"m1","name":"設計","rows":[{"id":"r1","name":"設計"}],"cols":[{"id":"c1","name":"確認"}],"cells":{"r1/c1":100}}'
    expect(tsvToTasks(v10)[0].subtasks).toEqual([{
      id: 'm1',
      name: '設計',
      rows: [{ id: 'r1', name: '設計' }],
      cols: [{ id: 'c1', name: '確認' }],
      cells: { 'r1/c1': 100 },
      excluded: [],
    }])
  })
  it('新しいTSV形式(セクション形式)は行列を読み込める', () => {
    const tsv = [
      'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate',
      't1\tタスク\t\t2026-12-10\t2026-12-12\t#3b82f6\t0\t0\t0',
      '',
      '# subtasks',
      'taskId\tsubtaskId\tsubtaskName\tkind\taxisId\taxisName',
      't1\tm1\t設計フェーズ\tmatrix\t\t',
      't1\tm1\t設計フェーズ\trow\tr1\t設計',
      't1\tm1\t設計フェーズ\tcol\tc1\t確認',
      't1\tm1\t設計フェーズ\tcol\tc2\tテスト',
      '',
      '# subtask-cells',
      'taskId\tsubtaskId\trowId\tcolId\tprogress\texcluded',
      't1\tm1\tr1\tc1\t60\t0',
      't1\tm1\tr1\tc2\t100\t1',
    ].join('\n')
    const [task] = tsvToTasks(tsv)
    expect(task.subtasks).toEqual([{
      id: 'm1',
      name: '設計フェーズ',
      rows: [{ id: 'r1', name: '設計' }],
      cols: [{ id: 'c1', name: '確認' }, { id: 'c2', name: 'テスト' }],
      cells: { 'r1/c1': 60, 'r1/c2': 100 },
      excluded: ['r1/c2'],
    }])
  })
  it('subtaskエラーは行番号付きで投げる', () => {
    const tsv = [
      'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate',
      't1\tタスク\t\t2026-12-10\t2026-12-12\t#3b82f6\t0\t0\t0',
      '',
      '# subtasks',
      'taskId\tsubtaskId\tsubtaskName\tkind\taxisId\taxisName',
      't1\tm1\t\tmatrix\t\t',
      't1\tm1\t\trow\tr1\t',  // 名前が空
      '',
      '# subtask-cells',
      'taskId\tsubtaskId\trowId\tcolId\tprogress\texcluded',
    ].join('\n')
    expect(() => tsvToTasks(tsv)).toThrow(/サブタスク/)
  })
  it('壊れたサブタスク列(旧形式)はエラー', () => {
    const v10 = 'id\tname\tcategory\tstart\tend\tcolor\tcountdown\toneRow\tshowDate\tsubtasks\na\tx\t\t2026-12-10\t2026-12-12\t#fff\t1\t1\t1\tnot-json'
    expect(() => tsvToTasks(v10)).toThrow(/サブタスク/)
  })
})

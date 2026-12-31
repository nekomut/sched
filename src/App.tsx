import { useEffect, useMemo, useState } from 'react'
import GanttChart from './GanttChart'
import TaskModal from './TaskModal'
import TaskList from './TaskList'
import {
  addDays,
  defaultRange,
  formatDate,
  formatDateTimeLocal,
  formatRangeParam,
  isPastTask,
  parseDateTimeLocal,
  parseRangeParam,
  startOfDay,
  loadTasks,
  saveTasks,
  tasksToTsv,
  tsvToTasks,
  type Task,
} from './lib/tasks'

const newTask = (today: Date): Task => ({
  id: crypto.randomUUID(),
  name: '',
  category: '',
  start: formatDate(today),
  end: formatDate(addDays(today, 6)),
  color: '#3b82f6',
  countdown: false,
  oneRow: false,
  showDate: false,
  subtasks: [],
})

export default function App() {
  // 現在日時の線用。1分ごとに更新
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  const today = useMemo(() => {
    const n = new Date()
    return new Date(n.getFullYear(), n.getMonth(), n.getDate())
  }, [])
  const [tasks, setTasks] = useState<Task[]>(loadTasks)
  const [showPast, setShowPast] = useState(false) // 全体表示で過去タスクまで含めるか
  const [editing, setEditing] = useState<{ task: Task; isNew: boolean } | null>(null)
  // 表示区間(日時で指定しURLの start/end に保持)。チャートは該当する日単位で描画する
  const [range, setRange] = useState<{ start: Date; end: Date }>(() => {
    const q = new URLSearchParams(location.search)
    const s = parseRangeParam(q.get('start'))
    const e = parseRangeParam(q.get('end'))
    if (s && e && s <= e) return { start: s, end: e }
    const d = defaultRange(loadTasks(), today)
    return { start: d.start, end: new Date(d.end.getFullYear(), d.end.getMonth(), d.end.getDate(), 23, 59) }
  })

  useEffect(() => saveTasks(tasks), [tasks])


  useEffect(() => {
    const q = new URLSearchParams({ start: formatRangeParam(range.start), end: formatRangeParam(range.end) })
    history.replaceState(null, '', `?${q}`)
  }, [range])

  const start = startOfDay(range.start)
  const end = startOfDay(range.end)
  const changeRange = (which: 'start' | 'end', value: string) => {
    const d = parseDateTimeLocal(value)
    if (!d) return
    const next = { ...range, [which]: d }
    if (next.start <= next.end) setRange(next)
  }
  const fitRange = (list: Task[]) => {
    const d = defaultRange(list, today, showPast)
    setRange({ start: d.start, end: new Date(d.end.getFullYear(), d.end.getMonth(), d.end.getDate(), 23, 59) })
  }
  const resetRange = () => fitRange(tasks)
  const categories = useMemo(() => [...new Set(tasks.map(t => t.category.trim()).filter(Boolean))], [tasks])

  const save = (task: Task) => {
    setTasks(ts => (ts.some(t => t.id === task.id) ? ts.map(t => (t.id === task.id ? task : t)) : [...ts, task]))
    setEditing(null)
  }

  const exportTsv = () => {
    const blob = new Blob([tasksToTsv(tasks)], { type: 'text/tab-separated-values;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `sched-${formatDate(today)}.tsv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importTsv = async (file: File) => {
    try {
      const imported = tsvToTasks(await file.text())
      if (tasks.length === 0 || confirm(`現在の${tasks.length}件を置き換えて${imported.length}件をインポートしますか？`)) {
        setTasks(imported)
        fitRange(imported) // 復元したタスクが表示期間外にならないよう、全体表示にする
      }
    } catch (e) {
      alert(`インポートに失敗しました: ${(e as Error).message}`)
    }
  }

  const btn = 'px-2 py-0.5 text-sm rounded border border-gray-300 bg-white hover:bg-gray-50'

  return (
    <div className="px-2 py-4 space-y-3 text-gray-900">
      <header className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-3 w-full">
          <h1 className="text-lg font-bold">スケジュール</h1>
          <label className="flex items-center gap-0.5 text-sm">
            <input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} />
            過去タスク表示
          </label>
        </div>
        <input
          type="datetime-local"
          title="表示開始日時"
          aria-label="表示開始日時"
          className="border border-gray-300 rounded px-1 py-0 text-sm"
          value={formatDateTimeLocal(range.start)}
          onChange={e => changeRange('start', e.target.value)}
        />
        <span className="font-semibold text-gray-600">~</span>
        <input
          type="datetime-local"
          title="表示終了日時"
          aria-label="表示終了日時"
          className="border border-gray-300 rounded px-1 py-0 text-sm"
          value={formatDateTimeLocal(range.end)}
          onChange={e => changeRange('end', e.target.value)}
        />
        <button className={btn} onClick={resetRange}>
          全体表示
        </button>
      </header>
      <GanttChart tasks={tasks} start={start} end={end} now={now} onSelect={task => setEditing({ task, isNew: false })} />
      <TaskList tasks={showPast ? tasks : tasks.filter(t => !isPastTask(t, today))} now={now} onAdd={() => setEditing({ task: newTask(today), isNew: true })} onExport={exportTsv} onImport={importTsv} onSelect={task => setEditing({ task, isNew: false })} />
      {editing && (
        <TaskModal
          task={editing.task}
          isNew={editing.isNew}
          categories={categories}
          onSave={save}
          onDelete={() => {
            setTasks(ts => ts.filter(t => t.id !== editing.task.id))
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

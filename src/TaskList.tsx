import { useRef } from 'react'
import { countdownLabel, isPastTask, formatTaskDateTime, sortTasks, durationLabel, type Task } from './lib/tasks'

interface Props {
  tasks: Task[]
  now: Date
  onSelect: (task: Task) => void
  onAdd: () => void
  onExport: () => void
  onImport: (file: File) => void
}

export default function TaskList({ tasks, now, onSelect, onAdd, onExport, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const btn = 'px-2 py-0.5 text-sm rounded bg-[#f59e0b] text-white hover:bg-amber-600 disabled:opacity-50 disabled:hover:bg-[#f59e0b]'

  return (
    <section>
      <div className="flex items-center gap-3 mb-1">
        <h2 className="text-sm font-bold">タスク一覧 ({tasks.length}件)</h2>
        <button type="button" className="px-2 py-0.5 text-sm rounded bg-blue-600 text-white" onClick={onAdd}>
          追加
        </button>
        <span className="flex-1" />
        <button type="button" className={btn} onClick={onExport} disabled={tasks.length === 0}>
          保存
        </button>
        <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
          復元
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".tsv,.txt,text/tab-separated-values"
          hidden
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) onImport(f)
            e.target.value = ''
          }}
        />
      </div>
      <div className="border border-gray-300 rounded bg-white overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-gray-100 text-[10px] text-gray-600">
            <tr>
              <th className="text-left font-semibold px-1 py-1 w-full">名前</th>
              <th className="text-left font-semibold px-1 py-1 whitespace-nowrap">分類</th>
              <th className="text-left font-semibold px-1 py-1 w-1">開始日</th>
              <th className="text-left font-semibold px-1 py-1 w-1">終了日</th>
              <th className="text-right font-semibold px-1 py-1 whitespace-nowrap">期間</th>
              <th className="text-right font-semibold px-1 py-1 whitespace-nowrap">残り</th>
            </tr>
          </thead>
          <tbody>
            {tasks.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-3 text-gray-500">
                  タスクがありません。
                </td>
              </tr>
            )}
            {sortTasks(tasks).map(t => (
              <tr key={t.id} onClick={() => onSelect(t)} className={`border-t border-gray-100 cursor-pointer hover:bg-gray-50${isPastTask(t, now) ? ' opacity-40' : ''}`}>
                <td className="px-1 py-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm mr-1 align-middle" style={{ backgroundColor: t.color }} />
                  {t.name}
                </td>
                <td className="px-1 py-1 whitespace-nowrap text-gray-600">
                  {t.category}
                  {t.oneRow && (
                    // 1行表示のアイコン(横に並んだ2本のバー)
                    <svg className="block mt-0.5 text-gray-500" width="16" height="8" viewBox="0 0 16 8" role="img" aria-label="1行表示">
                      <title>1行表示</title>
                      <rect x="0" y="2" width="7" height="4" rx="1" fill="currentColor" />
                      <rect x="9" y="2" width="7" height="4" rx="1" fill="currentColor" />
                    </svg>
                  )}
                </td>
                <td className="px-1 py-1 tabular-nums">{formatTaskDateTime(t.start)}</td>
                <td className="px-1 py-1 tabular-nums">{formatTaskDateTime(t.end)}</td>
                <td className="px-1 py-1 text-right whitespace-nowrap text-[11px] text-gray-600">{durationLabel(t)}</td>
                <td className="px-1 py-1 text-right whitespace-nowrap text-[11px] font-semibold text-amber-600">{countdownLabel(t, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

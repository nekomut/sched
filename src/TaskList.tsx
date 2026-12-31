import { Fragment, useRef, useState } from 'react'
import { countdownLabel, isPastTask, formatTaskDateTime, sortTasks, durationLabel, getCell, isCellDone, isCellExcluded, matrixCompletion, matrixAverages, type SubtaskMatrix, type Task } from './lib/tasks'

function MatrixBlock({ subtask, index }: { subtask: SubtaskMatrix; index: number }) {
  const [open, setOpen] = useState(true)
  const m = subtask
  const { done, total, rate } = matrixCompletion(m)
  const singleRow = m.rows.length === 1
  const { rowAvg, colAvg, grand } = matrixAverages(m)
  const fmt = (n: number) => n.toFixed(2)
  const rowIncludedCount = (mm: SubtaskMatrix, id: string) => mm.cols.filter(c => !isCellExcluded(mm, id, c.id)).length
  const colIncludedCount = (mm: SubtaskMatrix, id: string) => mm.rows.filter(r => !isCellExcluded(mm, r.id, id)).length
  const grandIncluded = (mm: SubtaskMatrix) => mm.rows.reduce((n, r) => n + rowIncludedCount(mm, r.id), 0)
  return (
    <tr key={m.id} className="border-t border-gray-100 bg-gray-50/60">
      <td colSpan={6} className="px-2 py-1.5">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="flex items-center gap-2 text-[11px] font-semibold text-gray-700 hover:underline"
        >
          <span aria-hidden="true" className="text-[9px] text-gray-500">{open ? '▼' : '▶'}</span>
          {m.name.trim() || `サブタスク ${index + 1}`}
          <span className="font-normal text-gray-500">{done}/{total} 完了({rate}%)</span>
        </button>
        {open && (m.rows.length > 0 || m.cols.length > 0) && (
        <table className="mt-1 w-full text-[11px] border border-gray-200 rounded overflow-hidden text-right">
          <thead>
            <tr className="bg-gray-100 text-gray-600">
              <th className="px-1 py-0.5 whitespace-nowrap" aria-label="行" />
              {m.cols.map(c => <th key={c.id} className="px-1 py-0.5 font-semibold whitespace-nowrap text-right">{c.name}</th>)}
              <th className="px-1 py-0.5 font-semibold whitespace-nowrap text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {!singleRow && m.rows.map(row => (
              <tr key={row.id} className="border-t border-gray-100">
                <th scope="row" className="text-left px-1 py-0.5 font-semibold whitespace-nowrap bg-gray-100 text-gray-600">{row.name}</th>
                {m.cols.map(col => {
                  const excluded = isCellExcluded(m, row.id, col.id)
                  const p = getCell(m, row.id, col.id)
                  return (
                    <td key={col.id} className="px-1 py-0.5">
                      {excluded ? <span className="text-gray-400">-</span> : <span className={`tabular-nums ${isCellDone(p) ? 'text-green-600 font-bold' : 'text-black'}`}>{p}%</span>}
                    </td>
                  )
                })}
                <td className={`px-1 py-0.5 tabular-nums ${rowIncludedCount(m, row.id) > 0 && (rowAvg[row.id] ?? 0) >= 100 ? 'text-green-600 font-bold' : 'text-black'}`}>{rowIncludedCount(m, row.id) === 0 ? '-' : `${fmt(rowAvg[row.id] ?? 0)}%`}</td>
              </tr>
            ))}
            <tr className="border-t border-gray-200 bg-gray-100">
              <th scope="row" className="text-left px-1 py-0.5 text-gray-600">%</th>
              {m.cols.map(col => (
                <td key={col.id} className={`px-1 py-0.5 tabular-nums ${colIncludedCount(m, col.id) > 0 && (colAvg[col.id] ?? 0) >= 100 ? 'text-green-600 font-bold' : 'text-black'}`}>{colIncludedCount(m, col.id) === 0 ? '-' : `${fmt(colAvg[col.id] ?? 0)}%`}</td>
              ))}
              <td className={`px-1 py-0.5 font-bold tabular-nums ${grandIncluded(m) > 0 && grand >= 100 ? 'text-green-600' : 'text-black'}`}>{grandIncluded(m) === 0 ? '-' : `${fmt(grand)}%`}</td>
            </tr>
          </tbody>
        </table>
        )}
      </td>
    </tr>
  )
}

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
              <Fragment key={t.id}>
              <tr onClick={() => onSelect(t)} className={`border-t border-gray-100 cursor-pointer hover:bg-gray-50${isPastTask(t, now) ? ' opacity-40' : ''}`}>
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
              {(t.subtasks ?? []).map((st, i) => <MatrixBlock key={st.id} subtask={st} index={i} />)}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

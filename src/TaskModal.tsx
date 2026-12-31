import { useState } from 'react'
import { hasTime, validateTask, normalizeProgress, setCell, getCell, isCellExcluded, toggleCellExcluded, emptySubtaskMatrix, type ProgressMatrix, type SubtaskMatrix, type Task } from './lib/tasks'

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#6b7280']

interface Props {
  task: Task
  isNew: boolean
  categories: string[]
  onSave: (task: Task) => void
  onDelete: () => void
  onClose: () => void
}

export default function TaskModal({ task, isNew, categories, onSave, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState<Task>({ ...task, subtasks: task.subtasks ?? [] })
  // 終了を開始と同じにする(=マイルストーン)。ON中は開始の変更に終了が追従する
  const [sameAsStart, setSameAsStart] = useState(task.start === task.end)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setDraft(d => ({ ...d, [k]: v }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const normalized = {
      ...draft,
      name: draft.name.trim(),
      category: draft.category.trim(),
      subtasks: draft.subtasks.map(s => ({ ...normalizedMatrix(s), id: s.id, name: s.name.trim() })),
    }
    const err = validateTask(normalized)
    if (err) return setError(err)
    onSave(normalized)
  }

  const setSubtask = (id: string, patch: Partial<SubtaskMatrix>) =>
    setDraft(d => ({ ...d, subtasks: d.subtasks.map(s => (s.id === id ? { ...s, ...patch } : s)) }))
  const setMatrix = (id: string, patch: (m: ProgressMatrix) => ProgressMatrix) =>
    setDraft(d => ({ ...d, subtasks: d.subtasks.map(s => (s.id === id ? { ...s, ...patch(s) } : s)) }))
  const addSubtask = () => setDraft(d => ({ ...d, subtasks: [...d.subtasks, emptySubtaskMatrix()] }))
  const removeSubtask = (id: string) => setDraft(d => ({ ...d, subtasks: d.subtasks.filter(s => s.id !== id) }))

  const setRowName = (subId: string, rowId: string, name: string) =>
    setMatrix(subId, m => ({ ...m, rows: m.rows.map(r => (r.id === rowId ? { ...r, name } : r)) }))
  const setColName = (subId: string, colId: string, name: string) =>
    setMatrix(subId, m => ({ ...m, cols: m.cols.map(c => (c.id === colId ? { ...c, name } : c)) }))
  const setCellValue = (subId: string, rowId: string, colId: string, p: number) =>
    setMatrix(subId, m => setCell(m, rowId, colId, p))
  const toggleExcluded = (subId: string, rowId: string, colId: string) =>
    setMatrix(subId, m => toggleCellExcluded(m, rowId, colId))
  const addRow = (subId: string) =>
    setMatrix(subId, m => ({ ...m, rows: [...m.rows, { id: crypto.randomUUID(), name: '' }] }))
  const addCol = (subId: string) =>
    setMatrix(subId, m => ({ ...m, cols: [...m.cols, { id: crypto.randomUUID(), name: '' }] }))
  const removeRow = (subId: string, rowId: string) =>
    setMatrix(subId, m => ({
      ...m,
      rows: m.rows.filter(r => r.id !== rowId),
      cells: Object.fromEntries(Object.entries(m.cells).filter(([k]) => !k.startsWith(`${rowId}/`))),
    }))
  const removeCol = (subId: string, colId: string) =>
    setMatrix(subId, m => ({
      ...m,
      cols: m.cols.filter(c => c.id !== colId),
      cells: Object.fromEntries(Object.entries(m.cells).filter(([k]) => !k.endsWith(`/${colId}`))),
    }))

  const normalizedMatrix = (m: ProgressMatrix): ProgressMatrix => {
    const matrix = { ...m, rows: m.rows.map(r => ({ ...r, name: r.name.trim() })), cols: m.cols.map(c => ({ ...c, name: c.name.trim() })) }
    return {
      ...matrix,
      cells: Object.fromEntries(
        Object.entries(matrix.cells).map(([k, v]): [string, number] => [k, normalizeProgress(v)]).filter(([key]) => {
          const [rowId, colId] = key.split('/')
          return matrix.rows.some(r => r.id === rowId) && matrix.cols.some(c => c.id === colId)
        }),
      ),
    }
  }

  // 時刻指定ON: 開始・終了とも日時(datetime-local)、OFF: 日付のみ
  const withTime = hasTime(draft.start) || hasTime(draft.end)
  const toggleTime = (on: boolean) =>
    setDraft(d => ({
      ...d,
      start: on ? (hasTime(d.start) ? d.start : `${d.start}T00:00`) : d.start.slice(0, 10),
      end: sameAsStart ? (on ? (hasTime(d.start) ? d.start : `${d.start}T00:00`) : d.start.slice(0, 10)) : on ? (hasTime(d.end) ? d.end : `${d.end}T23:59`) : d.end.slice(0, 10),
    }))
  const changeStart = (v: string) => setDraft(d => ({ ...d, start: v, end: sameAsStart ? v : d.end }))
  const toggleSame = (on: boolean) => {
    setSameAsStart(on)
    if (on) setDraft(d => ({ ...d, end: d.start }))
  }
  const dtType = withTime ? 'datetime-local' : 'date'

  const input = 'w-full border border-gray-300 rounded px-2 py-1 text-sm'

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-y-auto" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="bg-white rounded-lg shadow-xl w-full max-h-full overflow-y-auto p-5 space-y-3 my-auto">
        <h2 className="font-bold">{isNew ? 'タスク追加' : 'タスク編集'}</h2>
        <label className="block text-sm">
          名前
          <input autoFocus className={input} value={draft.name} onChange={e => set('name', e.target.value)} />
        </label>
        <label className="block text-sm">
          分類
          <input className={input} list="categories" value={draft.category} onChange={e => set('category', e.target.value)} />
          <datalist id="categories">
            {categories.map(c => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="flex gap-3">
          <label className="block text-sm flex-1">
            開始
            <input type={dtType} className={input} value={draft.start} onChange={e => changeStart(e.target.value)} />
          </label>
          <div className="text-sm flex-1">
            <label className="block">
              終了
              <input type={dtType} className={`${input} disabled:bg-gray-100 disabled:text-gray-500`} value={draft.end} disabled={sameAsStart} onChange={e => set('end', e.target.value)} />
            </label>
            <label className="flex items-center gap-1 mt-1 text-xs text-gray-600">
              <input type="checkbox" checked={sameAsStart} onChange={e => toggleSame(e.target.checked)} />
              開始と同じ
            </label>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={withTime} onChange={e => toggleTime(e.target.checked)} />
          時刻を指定
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.countdown} onChange={e => set('countdown', e.target.checked)} />
          残り(開始までの残り日数・時間を表示)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.oneRow} onChange={e => set('oneRow', e.target.checked)} />
          1行表示（同じカテゴリのタスク）
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.showDate} onChange={e => set('showDate', e.target.checked)} />
          日時表示
        </label>
        {draft.subtasks.map((st, idx) => (
          <fieldset key={st.id} className="min-w-0 w-full border border-gray-200 rounded p-2 space-y-2">
            <legend className="text-xs font-semibold text-gray-600 px-1">サブタスク{idx + 1}</legend>
            <div className="flex items-center gap-2">
              <input
                className="border border-gray-300 rounded px-1 py-0.5 text-xs font-semibold"
                aria-label="サブタスク名"
                placeholder="サブタスク名"
                value={st.name}
                onChange={e => setSubtask(st.id, { name: e.target.value })}
              />
              <button type="button" onClick={() => removeSubtask(st.id)} aria-label="サブタスクを削除" className="ml-auto text-red-500 text-xs hover:underline">× 削除</button>
            </div>
            <div className="overflow-x-auto">
              <table className="text-xs border border-gray-200 rounded text-center">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="px-1 py-0.5 whitespace-nowrap" aria-label="行" />
                    {st.cols.map(col => (
                      <th key={col.id} className="px-1 py-0.5 font-semibold whitespace-nowrap">
                        <div className="flex items-center gap-1 justify-center">
                          <input
                            className="w-14 border border-gray-300 rounded px-1 py-0.5 text-center text-xs font-normal"
                            aria-label="列名"
                            value={col.name}
                            placeholder="列名"
                            onChange={e => setColName(st.id, col.id, e.target.value)}
                          />
                          <button type="button" aria-label="列を削除" onClick={() => removeCol(st.id, col.id)} className="text-red-500 text-xs hover:underline">×</button>
                        </div>
                      </th>
                    ))}
                    <th className="sticky right-0 z-10 bg-gray-100 px-1 py-0.5 w-8 text-left">
                      <button type="button" aria-label="列を追加" onClick={() => addCol(st.id)} className="w-7 h-7 rounded border border-dashed border-gray-400 text-blue-600 hover:bg-blue-50 text-base leading-none">+</button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {st.rows.map(row => (
                    <tr key={row.id} className="border-t border-gray-100">
                      <td className="px-1 py-0.5 whitespace-nowrap bg-gray-100">
                        <div className="flex items-center gap-1">
                          <input
                            className="w-24 border border-gray-300 rounded px-1 py-0.5 text-xs font-normal"
                            aria-label="名前"
                            value={row.name}
                            placeholder="名前"
                            onChange={e => setRowName(st.id, row.id, e.target.value)}
                          />
                          <button type="button" aria-label="行を削除" onClick={() => removeRow(st.id, row.id)} className="text-red-500 text-xs hover:underline">×</button>
                        </div>
                      </td>
                      {st.cols.map(col => {
                        const excluded = isCellExcluded(st, row.id, col.id)
                        return (
                          <td key={col.id} className="px-1 py-0.5">
                            <div className="flex items-center justify-center gap-0.5">
                              {excluded ? (
                                <span className="w-11 text-center text-gray-400">-</span>
                              ) : (
                                <select
                                  title="進捗率(0-100)"
                                  className="w-14 border border-gray-300 rounded px-1 py-0.5 text-center text-xs"
                                  value={getCell(st, row.id, col.id)}
                                  onChange={e => setCellValue(st.id, row.id, col.id, Number(e.target.value))}
                                >
                                  {Array.from({ length: 11 }, (_, i) => i * 10).concat(getCell(st, row.id, col.id) % 10 !== 0 ? [getCell(st, row.id, col.id)] : []).sort((a, b) => a - b).map(v => <option key={v} value={v}>{v}%</option>)}
                                </select>
                              )}
                              <button
                                type="button"
                                aria-label={excluded ? 'セルを復元' : 'セルを除外'}
                                title={excluded ? '復元' : '除外'}
                                onClick={() => toggleExcluded(st.id, row.id, col.id)}
                                className="text-[10px] leading-none px-0.5 rounded border border-gray-200 text-gray-400 hover:text-red-500 hover:border-red-300"
                              >
                                {excluded ? '↺' : '×'}
                              </button>
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="px-1 py-0.5 bg-gray-100 text-left">
                      <button type="button" aria-label="行を追加" onClick={() => addRow(st.id)} className="w-7 h-7 rounded border border-dashed border-gray-400 text-blue-600 hover:bg-blue-50 text-base leading-none">+</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </fieldset>
        ))}
        <button type="button" onClick={addSubtask} className="text-sm text-blue-600 hover:underline">+ サブタスク追加</button>
        <div className="text-sm">
          色
          <div className="flex gap-2 mt-1">
            {COLORS.map(c => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => set('color', c)}
                className={`w-6 h-6 rounded-full ${draft.color === c ? 'ring-2 ring-offset-1 ring-gray-800' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-between pt-2">
          {isNew ? <span /> : (
            <button type="button" onClick={() => confirm('このタスクを削除しますか？') && onDelete()} className="text-sm text-red-600 hover:underline">
              削除
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1 text-sm rounded border border-gray-300">
              キャンセル
            </button>
            <button type="submit" className="px-3 py-1 text-sm rounded bg-blue-600 text-white">
              保存
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

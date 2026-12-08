import { useState } from 'react'
import { hasTime, validateTask, type Task } from './lib/tasks'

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
  const [draft, setDraft] = useState<Task>(task)
  // 終了を開始と同じにする(=マイルストーン)。ON中は開始の変更に終了が追従する
  const [sameAsStart, setSameAsStart] = useState(task.start === task.end)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setDraft(d => ({ ...d, [k]: v }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const normalized = { ...draft, name: draft.name.trim(), category: draft.category.trim() }
    const err = validateTask(normalized)
    if (err) return setError(err)
    onSave(normalized)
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
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 space-y-3">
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
          1行表示(重ならない他のタスクと同じ行に並べる)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.showDate} onChange={e => set('showDate', e.target.checked)} />
          日時を表示(ガントのタスク名に開始〜終了を併記)
        </label>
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

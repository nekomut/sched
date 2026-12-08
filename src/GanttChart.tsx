import { Fragment, useMemo } from 'react'
import { LONG_RANGE_DAYS, layoutRows, dayHeaderLabel, addDays, barLayout, countdownLabel, currentTimeLeft, startOfDay, dayKind, isMilestone, milestoneLeft, diffDays, formatDate, type DayKind, type Task } from './lib/tasks'

const ROW_H = 20 // bcdbのバー高 h-3.5(14px)+上下余白
const CD_H = 9 // カウントダウン(バー下に改行表示)を含む行の追加高
const SHORT_BAR_PERCENT = 8 // bcdbのSHORT_BAR_THRESHOLDと同じ。これ未満の幅のバーは文字をバー外に出す
// 週(日曜終わり=月曜の左側)の区切り線は濃く、日の区切りは薄く(bcdbと同様)
const gridLine = (d: Date) => (d.getDay() === 1 ? 'border-l border-gray-600' : 'border-l border-gray-300')


const KIND_BG: Record<DayKind, string> = {
  weekday: '',
  sat: 'bg-blue-50',
  sun: 'bg-red-50',
  holiday: 'bg-red-50',
}
const KIND_TEXT: Record<DayKind, string> = {
  weekday: 'text-gray-700',
  sat: 'text-blue-600',
  sun: 'text-red-600',
  holiday: 'text-red-600',
}

// カウントダウンはバー/◆の下に改行して表示
function CountdownText({ left, shift, text }: { left: string; shift?: string; text: string }) {
  return (
    <span className="absolute top-[17px] text-[8px] leading-none font-bold text-amber-600 whitespace-nowrap pointer-events-none" style={{ left, transform: shift ? `translateX(${shift})` : undefined }}>
      {text}
    </span>
  )
}

interface Props {
  tasks: Task[]
  start: Date
  end: Date
  now: Date
  onSelect: (task: Task) => void
}

export default function GanttChart({ tasks, start, end, now, onSelect }: Props) {
  const totalDays = diffDays(start, end) + 1
  const days = useMemo(() => Array.from({ length: totalDays }, (_, i) => addDays(start, i)), [start, totalDays])

  // 月ヘッダ: 連続する同月をまとめる。表示は bcdb と同じく40日以内は「12月」、超えると「26/12」
  const months = useMemo(() => {
    const out: { key: string; label: string; span: number }[] = []
    for (const d of days) {
      const key = `${d.getFullYear()}-${d.getMonth()}`
      const label =
        totalDays > LONG_RANGE_DAYS ? `${String(d.getFullYear()).slice(-2)}/${String(d.getMonth() + 1).padStart(2, '0')}` : `${d.getMonth() + 1}月`
      const last = out[out.length - 1]
      if (last?.key === key) last.span++
      else out.push({ key, label, span: 1 })
    }
    return out
  }, [days, totalDays])

  // カテゴリごとにまとめ、カテゴリ内は開始日順。カテゴリ未設定は末尾。
  const groups = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const t of [...tasks].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))) {
      const key = t.category.trim()
      map.set(key, [...(map.get(key) ?? []), t])
    }
    return [...map.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'ja')))
  }, [tasks])

  const isLong = totalDays > LONG_RANGE_DAYS
  const today = startOfDay(now)
  const nowLeft = currentTimeLeft(now, start, totalDays)

  return (
    // 横スクロールなし: 表示区間を常にコンテナ幅へ収める(bcdbと同様)
    <div className="relative border border-gray-600 rounded bg-white">
      {/* 現在日時の赤線(bcdbと同様: 月行の下からチャート最下部まで1本、現在時刻の位置) */}
      {nowLeft !== null && (
        <div className="absolute top-[16px] bottom-0 left-0 right-0 pointer-events-none">
          <div className="absolute top-0 bottom-0 w-[1px] bg-red-600 z-20" style={{ left: `${nowLeft}%` }} />
        </div>
      )}
      <div>
        {/* ヘッダ */}
        <div className="bg-white border-b border-gray-600">
          <div>
            <div className="flex">
              {months.map(m => (
                <div key={m.key} className="text-xs font-semibold px-1 border-r border-gray-300 bg-gray-50 truncate" style={{ flex: m.span }}>
                  {m.label}
                </div>
              ))}
            </div>
            <div className="flex">
              {days.map(d => {
                const k = dayKind(d)
                const isToday = formatDate(d) === formatDate(today)
                const label = dayHeaderLabel(d, totalDays)
                return (
                  <div key={d.getTime()} className={`min-w-0 ${isLong ? `${label.date ? 'relative z-10 ' : ''}overflow-visible whitespace-nowrap text-left pl-[2px]` : 'overflow-hidden text-center'} text-[10px] leading-tight py-0.5 ${gridLine(d)} ${isToday ? 'bg-amber-200 font-bold' : KIND_BG[k]} ${KIND_TEXT[k]}`} style={{ flex: 1, height: 28 }}>
                    <div>{label.date}</div>
                    <div>{label.weekday}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* 本体 */}
        {groups.length === 0 && <div className="p-6 text-sm text-gray-500">タスクがありません。「追加」から登録してください。</div>}
        {groups.map(([category, items]) => (
          <div key={category} className="contents">
            {/* カテゴリ行: ガントエリアに名前を表示(カテゴリなしは行を出さない)。日の罫線と土日祝の背景は維持 */}
            {category !== '' && (
              <div className="relative h-4 flex">
                {days.map(d => (
                  <div key={d.getTime()} className={`flex-1 ${gridLine(d)} ${KIND_BG[dayKind(d)]}`} />
                ))}
                <span className="absolute left-1 top-0 h-full flex items-center text-[10px] leading-none font-bold text-gray-700 whitespace-nowrap pointer-events-none">{category}</span>
              </div>
            )}
            {layoutRows(items).map(row => (
              <div key={row.map(t => t.id).join(',')} className="border-b border-gray-300" style={{ height: ROW_H + (row.some(t => countdownLabel(t, now)) ? CD_H : 0) }}>
                <div className="relative h-full overflow-hidden">
                  {/* 土日祝の背景 */}
                  <div className="absolute inset-0 flex pointer-events-none">
                    {days.map(d => (
                      <div key={d.getTime()} className={`flex-1 ${gridLine(d)} ${KIND_BG[dayKind(d)]}`} />
                    ))}
                  </div>
                  {row.map(task => {
                    const cd = countdownLabel(task, now)
                    if (isMilestone(task)) {
                      const mLeft = milestoneLeft(task, start, totalDays)
                      return (
                        mLeft !== null && (
                          <Fragment key={task.id}>
                          <button
                            type="button"
                            onClick={() => onSelect(task)}
                            className="absolute top-[3px] h-3.5 flex items-center gap-1 text-[9px] text-gray-600 whitespace-nowrap hover:brightness-110"
                            style={{ left: `${mLeft}%`, transform: 'translateX(-0.5em)' }}
                            title={`${task.name} (${task.start}) マイルストーン`}
                          >
                            <span className="shrink-0" style={{ color: task.color }}>◆</span>
                            <span>{task.name}</span>
                          </button>
                          {cd && <CountdownText left={`${mLeft}%`} shift="-0.5em" text={cd} />}
                          </Fragment>
                        )
                      )
                    }
                    const layout = barLayout(task, start, totalDays)
                    if (!layout) return null
                    // 短いバーは文字がバー内に収まらないため、バーの左端に揃えてはみ出して表示(bcdbと同様)
                    const isShort = layout.width < SHORT_BAR_PERCENT
                                    return (
                      <Fragment key={task.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(task)}
                        className={`absolute top-[3px] h-3.5 rounded-sm border border-gray-600 text-[8px] leading-none text-left hover:brightness-110 ${isShort ? 'overflow-visible' : 'text-gray-900 px-0.5 truncate'}`}
                        style={{ left: `${layout.left}%`, width: `${layout.width}%`, backgroundColor: task.color, minWidth: 4 }}
                        title={`${task.name} (${task.start.replace('T', ' ')} 〜 ${task.end.replace('T', ' ')})`}
                      >
                        {isShort ? (
                          <span className="absolute left-0 top-0 h-full flex items-center whitespace-nowrap text-gray-900 px-0.5">
                            {task.name}
                          </span>
                        ) : (
                          <>
                            {task.name}
                          </>
                        )}
                      </button>
                      {cd && <CountdownText left={`${layout.left}%`} text={cd} />}
                      </Fragment>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

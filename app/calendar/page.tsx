'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'

interface Todo {
  id: number; title: string; priority: 'high' | 'medium' | 'low'
  is_completed: number; due_date: string | null
}
interface Holiday { id: number; name: string; date: string; day_of_week: string }

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December']
const DAY_HEADERS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const PRIORITY_DOT: Record<string,string> = { high: 'bg-red-500', medium: 'bg-yellow-500', low: 'bg-blue-500' }

export default function CalendarPage() {
  const router = useRouter()
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Singapore' }))
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth())
  const [todos, setTodos] = useState<Todo[]>([])
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [selectedDay, setSelectedDay] = useState<number | null>(null)

  const fetchData = useCallback(async () => {
    const [todosRes, holidaysRes] = await Promise.all([
      fetch('/api/todos'),
      fetch(`/api/holidays?year=${year}&month=${month + 1}`),
    ])
    if (todosRes.status === 401) { router.push('/login'); return }
    if (todosRes.ok) setTodos(await todosRes.json())
    if (holidaysRes.ok) setHolidays(await holidaysRes.json())
  }, [year, month, router])

  useEffect(() => { fetchData() }, [fetchData])

  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = Array(firstDay).fill(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)

  function todosForDay(day: number) {
    return todos.filter((t) => {
      if (!t.due_date) return false
      const d = new Date(t.due_date)
      const sg = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Singapore' }))
      return sg.getFullYear() === year && sg.getMonth() === month && sg.getDate() === day
    })
  }

  function holidayForDay(day: number) {
    const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    return holidays.find((h) => h.date === ds)
  }

  function prevMonth() {
    if (month === 0) { setYear(year - 1); setMonth(11) } else setMonth(month - 1)
    setSelectedDay(null)
  }
  function nextMonth() {
    if (month === 11) { setYear(year + 1); setMonth(0) } else setMonth(month + 1)
    setSelectedDay(null)
  }

  const isToday = (day: number) => day === now.getDate() && month === now.getMonth() && year === now.getFullYear()
  const selectedTodos = selectedDay ? todosForDay(selectedDay) : []
  const selectedHoliday = selectedDay ? holidayForDay(selectedDay) : null

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => router.push('/')} className="text-sm text-blue-600 hover:text-blue-800">← Back to Todos</button>
          <h1 className="text-2xl font-bold">Calendar View</h1>
          <div className="w-24" />
        </div>

        {/* Month Nav */}
        <div className="flex items-center justify-between mb-4">
          <button onClick={prevMonth} className="px-3 py-1.5 bg-gray-200 rounded hover:bg-gray-300 text-sm">← Prev</button>
          <h2 className="text-xl font-semibold">{MONTH_NAMES[month]} {year}</h2>
          <button onClick={nextMonth} className="px-3 py-1.5 bg-gray-200 rounded hover:bg-gray-300 text-sm">Next →</button>
        </div>

        {/* Calendar Grid */}
        <div className="bg-white rounded-lg shadow border border-gray-200 overflow-hidden mb-6">
          <div className="grid grid-cols-7">
            {DAY_HEADERS.map((d) => (
              <div key={d} className="p-2 text-center text-xs font-semibold text-gray-500 bg-gray-50 border-b">{d}</div>
            ))}
            {cells.map((day, i) => {
              if (day === null) return <div key={i} className="p-2 min-h-[80px] border-b border-r bg-gray-50/50" />
              const dt = todosForDay(day)
              const hol = holidayForDay(day)
              const today = isToday(day)
              const sel = selectedDay === day
              return (
                <div key={i} onClick={() => setSelectedDay(sel ? null : day)}
                  className={`p-2 min-h-[80px] border-b border-r cursor-pointer transition-colors
                    ${today ? 'bg-blue-50' : ''} ${sel ? 'ring-2 ring-blue-500 ring-inset' : ''}
                    ${hol ? 'bg-red-50' : ''} hover:bg-gray-50`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-sm font-medium ${today ? 'bg-blue-600 text-white rounded-full w-6 h-6 flex items-center justify-center' : 'text-gray-700'}`}>
                      {day}
                    </span>
                    {dt.length > 0 && <span className="text-xs text-gray-400">{dt.length}</span>}
                  </div>
                  {hol && <p className="text-xs text-red-600 mt-1 truncate" title={hol.name}>{hol.name}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {dt.slice(0, 3).map((t) => (
                      <div key={t.id} className={`w-2 h-2 rounded-full ${t.is_completed ? 'bg-green-400' : PRIORITY_DOT[t.priority] || 'bg-gray-400'}`}
                        title={t.title} />
                    ))}
                    {dt.length > 3 && <span className="text-xs text-gray-400">+{dt.length - 3}</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Selected Day Details */}
        {selectedDay && (
          <div className="bg-white rounded-lg shadow border border-gray-200 p-4">
            <h3 className="text-lg font-semibold mb-3">
              {MONTH_NAMES[month]} {selectedDay}, {year}
            </h3>
            {selectedHoliday && (
              <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                🎉 {selectedHoliday.name}
              </div>
            )}
            {selectedTodos.length > 0 ? (
              <div className="space-y-2">
                {selectedTodos.map((t) => (
                  <div key={t.id} className="flex items-center gap-2 p-2 rounded border border-gray-100">
                    <span className={`w-2 h-2 rounded-full ${t.is_completed ? 'bg-green-500' : PRIORITY_DOT[t.priority]}`} />
                    <span className={`text-sm ${t.is_completed ? 'line-through text-gray-400' : ''}`}>{t.title}</span>
                    <span className={`ml-auto text-xs px-1.5 py-0.5 rounded ${t.priority === 'high' ? 'bg-red-100 text-red-700' : t.priority === 'medium' ? 'bg-yellow-100 text-yellow-700' : 'bg-blue-100 text-blue-700'}`}>
                      {t.priority}
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-gray-500">No todos due on this day</p>}
          </div>
        )}

        {/* Legend */}
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> High priority</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500" /> Medium priority</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Low priority</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" /> Completed</span>
        </div>
      </div>
    </div>
  )
}

'use client'

import { useState, useEffect, useCallback, FormEvent, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useNotifications } from '@/lib/hooks/useNotifications'

// --- Types ---

type Priority = 'high' | 'medium' | 'low'
type RecurrencePattern = 'daily' | 'weekly' | 'monthly' | 'yearly'

interface Tag { id: number; name: string; color: string }
interface Subtask { id: number; todo_id: number; title: string; is_completed: number; position: number }
interface Todo {
  id: number; user_id: number; title: string; description: string | null
  priority: Priority; is_completed: number; due_date: string | null
  is_recurring: number; recurrence_pattern: RecurrencePattern | null
  reminder_minutes: number | null; last_notification_sent: string | null
  created_at: string; updated_at: string; tags?: Tag[]
}
interface Template {
  id: number; name: string; description: string | null; category: string | null
  title_template: string; priority: Priority; is_recurring: number
  recurrence_pattern: RecurrencePattern | null; reminder_minutes: number | null
  subtasks_json: string | null
}

// --- Constants ---

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 }
const PRIORITY_COLORS: Record<Priority, string> = {
  high: 'bg-red-100 text-red-800 border-red-200',
  medium: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  low: 'bg-blue-100 text-blue-800 border-blue-200',
}
const REMINDER_OPTIONS = [
  { value: '', label: 'None' },
  { value: '15', label: '15 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '120', label: '2 hours before' },
  { value: '1440', label: '1 day before' },
  { value: '2880', label: '2 days before' },
  { value: '10080', label: '1 week before' },
]
const REMINDER_SHORT: Record<number, string> = {
  15: '15m', 30: '30m', 60: '1h', 120: '2h', 1440: '1d', 2880: '2d', 10080: '1w',
}

// --- Helpers ---

function getTimeDisplay(dueDate: string | null): { text: string; colorClass: string } | null {
  if (!dueDate) return null
  const now = new Date()
  const due = new Date(dueDate)
  const diffMs = due.getTime() - now.getTime()
  const abs = Math.abs(diffMs)
  const mins = Math.round(abs / 60000)
  const hrs = Math.round(abs / 3600000)
  const days = Math.round(abs / 86400000)

  if (diffMs < 0) {
    if (mins < 60) return { text: `${mins}m overdue`, colorClass: 'text-red-600' }
    if (hrs < 24) return { text: `${hrs}h overdue`, colorClass: 'text-red-600' }
    return { text: `${days}d overdue`, colorClass: 'text-red-600' }
  }
  if (mins < 60) return { text: `Due in ${mins}m`, colorClass: 'text-red-600' }
  if (hrs < 24) return { text: `Due in ${hrs}h`, colorClass: 'text-orange-500' }
  if (days < 7) return { text: `Due in ${days}d`, colorClass: 'text-yellow-600' }
  return {
    text: due.toLocaleString('en-SG', { timeZone: 'Asia/Singapore', dateStyle: 'medium', timeStyle: 'short' }),
    colorClass: 'text-blue-500',
  }
}

function sortTodos(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    const pd = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    if (pd !== 0) return pd
    if (a.due_date && b.due_date) return new Date(a.due_date).getTime() - new Date(b.due_date).getTime()
    if (a.due_date) return -1
    if (b.due_date) return 1
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })
}

function categorizeTodos(todos: Todo[]) {
  const now = new Date()
  const overdue: Todo[] = [], pending: Todo[] = [], completed: Todo[] = []
  for (const t of todos) {
    if (t.is_completed) completed.push(t)
    else if (t.due_date && new Date(t.due_date) < now) overdue.push(t)
    else pending.push(t)
  }
  return {
    overdue: sortTodos(overdue), pending: sortTodos(pending),
    completed: completed.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
  }
}

function toDateTimeLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const sg = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Singapore' }))
  return `${sg.getFullYear()}-${String(sg.getMonth()+1).padStart(2,'0')}-${String(sg.getDate()).padStart(2,'0')}T${String(sg.getHours()).padStart(2,'0')}:${String(sg.getMinutes()).padStart(2,'0')}`
}

// --- Small Components ---

function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`px-2 py-0.5 text-xs font-medium rounded-full border ${PRIORITY_COLORS[priority]}`}>{priority.charAt(0).toUpperCase() + priority.slice(1)}</span>
}

function TagBadge({ tag, onClick }: { tag: Tag; onClick?: () => void }) {
  return (
    <span onClick={onClick} className={`px-2 py-0.5 text-xs font-medium rounded-full text-white cursor-pointer`}
      style={{ backgroundColor: tag.color }}>{tag.name}</span>
  )
}

function ProgressBar({ completed, total }: { completed: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100)
  return (
    <div className="flex items-center gap-2 mt-1">
      <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-green-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500">{completed}/{total}</span>
    </div>
  )
}

// --- SubtaskSection ---

function SubtaskSection({ todoId, userId }: { todoId: number; userId: number }) {
  const [subtasks, setSubtasks] = useState<Subtask[]>([])
  const [expanded, setExpanded] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  void userId

  const fetchSubtasks = useCallback(async () => {
    const res = await fetch(`/api/todos/${todoId}/subtasks`)
    if (res.ok) setSubtasks(await res.json())
  }, [todoId])

  useEffect(() => { fetchSubtasks() }, [fetchSubtasks])

  async function addSubtask(e: FormEvent) {
    e.preventDefault()
    if (!newTitle.trim()) return
    const res = await fetch(`/api/todos/${todoId}/subtasks`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newTitle.trim() }),
    })
    if (res.ok) { setNewTitle(''); fetchSubtasks() }
  }

  async function toggleSubtask(s: Subtask) {
    await fetch(`/api/subtasks/${s.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_completed: s.is_completed ? 0 : 1 }),
    })
    fetchSubtasks()
  }

  async function deleteSubtask(id: number) {
    await fetch(`/api/subtasks/${id}`, { method: 'DELETE' })
    fetchSubtasks()
  }

  const completedCount = subtasks.filter((s) => s.is_completed).length

  return (
    <div className="mt-1">
      {subtasks.length > 0 && !expanded && <ProgressBar completed={completedCount} total={subtasks.length} />}
      <button onClick={() => setExpanded(!expanded)} className="text-xs text-gray-500 hover:text-gray-700 mt-1"
        data-testid="subtask-toggle">
        {expanded ? '▼' : '▶'} Subtasks{subtasks.length > 0 ? ` (${completedCount}/${subtasks.length})` : ''}
      </button>
      {expanded && (
        <div className="mt-2 ml-4 space-y-1">
          {subtasks.map((s) => (
            <div key={s.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!s.is_completed} onChange={() => toggleSubtask(s)}
                className="h-4 w-4 rounded border-gray-300" />
              <span className={s.is_completed ? 'line-through text-gray-400' : 'text-gray-700'}>{s.title}</span>
              <button onClick={() => deleteSubtask(s.id)} className="text-red-400 hover:text-red-600 text-xs ml-auto">✕</button>
            </div>
          ))}
          <form onSubmit={addSubtask} className="flex gap-2 mt-2">
            <input type="text" value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add subtask..." className="flex-1 px-2 py-1 text-sm border border-gray-300 rounded" />
            <button type="submit" className="text-sm text-blue-600 hover:text-blue-800">Add</button>
          </form>
        </div>
      )}
    </div>
  )
}

// --- TodoItem ---

function TodoItem({ todo, onToggle, onEdit, onDelete, onTagFilter }: {
  todo: Todo; onToggle: (t: Todo) => void; onEdit: (t: Todo) => void
  onDelete: (id: number) => void; onTagFilter?: (tagId: number) => void
}) {
  const td = getTimeDisplay(todo.due_date)
  return (
    <div className="px-4 py-3" data-testid="todo-item">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={!!todo.is_completed} onChange={() => onToggle(todo)}
          className="h-5 w-5 rounded border-gray-300 text-blue-600 cursor-pointer flex-shrink-0" data-testid="todo-checkbox" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-sm font-medium ${todo.is_completed ? 'line-through text-gray-400' : 'text-gray-900'}`}>{todo.title}</span>
            <PriorityBadge priority={todo.priority} />
            {todo.is_recurring && todo.recurrence_pattern && (
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-purple-100 text-purple-800 border border-purple-200">🔄 {todo.recurrence_pattern}</span>
            )}
            {todo.reminder_minutes && (
              <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-amber-100 text-amber-800 border border-amber-200">🔔 {REMINDER_SHORT[todo.reminder_minutes] || `${todo.reminder_minutes}m`}</span>
            )}
            {todo.tags?.map((tag) => <TagBadge key={tag.id} tag={tag} onClick={() => onTagFilter?.(tag.id)} />)}
          </div>
          {td && !todo.is_completed && <p className={`text-xs mt-0.5 ${td.colorClass}`}>{td.text}</p>}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={() => onEdit(todo)} className="text-sm text-blue-600 hover:text-blue-800" data-testid="edit-button">Edit</button>
          <button onClick={() => onDelete(todo.id)} className="text-sm text-red-600 hover:text-red-800" data-testid="delete-button">Delete</button>
        </div>
      </div>
      <SubtaskSection todoId={todo.id} userId={todo.user_id} />
    </div>
  )
}

// --- Main Page ---

export default function HomePage() {
  const router = useRouter()
  const { enabled: notifEnabled, requestPermission } = useNotifications()
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Core state
  const [todos, setTodos] = useState<Todo[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [darkMode, setDarkMode] = useState(false)

  // Create form
  const [newTitle, setNewTitle] = useState('')
  const [newPriority, setNewPriority] = useState<Priority>('medium')
  const [newDueDate, setNewDueDate] = useState('')
  const [newRecurring, setNewRecurring] = useState(false)
  const [newRecurrencePattern, setNewRecurrencePattern] = useState<RecurrencePattern>('daily')
  const [newReminder, setNewReminder] = useState('')
  const [newTagIds, setNewTagIds] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)

  // Edit modal
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPriority, setEditPriority] = useState<Priority>('medium')
  const [editDueDate, setEditDueDate] = useState('')
  const [editRecurring, setEditRecurring] = useState(false)
  const [editRecurrencePattern, setEditRecurrencePattern] = useState<RecurrencePattern>('daily')
  const [editReminder, setEditReminder] = useState('')
  const [editTagIds, setEditTagIds] = useState<number[]>([])

  // Tags modal
  const [showTagModal, setShowTagModal] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('#3B82F6')
  const [editingTag, setEditingTag] = useState<Tag | null>(null)
  const [editTagName, setEditTagName] = useState('')
  const [editTagColor, setEditTagColor] = useState('#3B82F6')

  // Templates modal
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateDesc, setTemplateDesc] = useState('')
  const [templateCategory, setTemplateCategory] = useState('')

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('')
  const [filterPriority, setFilterPriority] = useState<Priority | ''>('')
  const [filterTagId, setFilterTagId] = useState<number | ''>('')
  const [filterCompletion, setFilterCompletion] = useState<'all' | 'incomplete' | 'completed'>('all')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  // --- Data Fetching ---

  const fetchTodos = useCallback(async () => {
    try {
      const res = await fetch('/api/todos')
      if (!res.ok) { if (res.status === 401) { router.push('/login'); return }; throw new Error('Failed to fetch') }
      setTodos(await res.json())
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to fetch todos') }
    finally { setLoading(false) }
  }, [router])

  const fetchTags = useCallback(async () => {
    const res = await fetch('/api/tags')
    if (res.ok) setTags(await res.json())
  }, [])

  const fetchTemplates = useCallback(async () => {
    const res = await fetch('/api/templates')
    if (res.ok) setTemplates(await res.json())
  }, [])

  useEffect(() => { fetchTodos(); fetchTags(); fetchTemplates() }, [fetchTodos, fetchTags, fetchTemplates])
  useEffect(() => { if (error) { const t = setTimeout(() => setError(null), 5000); return () => clearTimeout(t) } }, [error])
  useEffect(() => {
    if (darkMode) document.documentElement.classList.add('dark')
    else document.documentElement.classList.remove('dark')
  }, [darkMode])

  // --- Filtering ---

  const filteredTodos = todos.filter((todo) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      const matchTitle = todo.title.toLowerCase().includes(q)
      const matchTags = todo.tags?.some((t) => t.name.toLowerCase().includes(q))
      if (!matchTitle && !matchTags) return false
    }
    if (filterPriority && todo.priority !== filterPriority) return false
    if (filterTagId && !todo.tags?.some((t) => t.id === filterTagId)) return false
    if (filterCompletion === 'incomplete' && todo.is_completed) return false
    if (filterCompletion === 'completed' && !todo.is_completed) return false
    if (filterDateFrom && todo.due_date && new Date(todo.due_date) < new Date(filterDateFrom)) return false
    if (filterDateTo && todo.due_date && new Date(todo.due_date) > new Date(filterDateTo + 'T23:59:59')) return false
    if ((filterDateFrom || filterDateTo) && !todo.due_date) return false
    return true
  })

  const hasActiveFilters = searchQuery || filterPriority || filterTagId || filterCompletion !== 'all' || filterDateFrom || filterDateTo
  function clearFilters() {
    setSearchQuery(''); setFilterPriority(''); setFilterTagId('')
    setFilterCompletion('all'); setFilterDateFrom(''); setFilterDateTo('')
  }

  // --- CRUD Handlers ---

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (!newTitle.trim() || submitting) return
    setSubmitting(true); setError(null)

    const tempId = -Date.now()
    const optimistic: Todo = {
      id: tempId, user_id: 0, title: newTitle.trim(), description: null,
      priority: newPriority, is_completed: 0,
      due_date: newDueDate ? new Date(newDueDate).toISOString() : null,
      is_recurring: newRecurring ? 1 : 0, recurrence_pattern: newRecurring ? newRecurrencePattern : null,
      reminder_minutes: newReminder ? Number(newReminder) : null,
      last_notification_sent: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      tags: tags.filter((t) => newTagIds.includes(t.id)),
    }
    setTodos((prev) => [optimistic, ...prev])
    setNewTitle(''); setNewPriority('medium'); setNewDueDate('')
    setNewRecurring(false); setNewReminder(''); setNewTagIds([])

    try {
      const res = await fetch('/api/todos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: optimistic.title, priority: optimistic.priority,
          due_date: optimistic.due_date, is_recurring: optimistic.is_recurring,
          recurrence_pattern: optimistic.recurrence_pattern,
          reminder_minutes: optimistic.reminder_minutes, tag_ids: newTagIds,
        }),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed to create') }
      const created = await res.json()
      setTodos((prev) => prev.map((t) => t.id === tempId ? created : t))
    } catch (err) {
      setTodos((prev) => prev.filter((t) => t.id !== tempId))
      setError(err instanceof Error ? err.message : 'Failed to create todo')
    } finally { setSubmitting(false) }
  }

  async function handleToggleComplete(todo: Todo) {
    const nc = todo.is_completed ? 0 : 1
    setTodos((prev) => prev.map((t) => t.id === todo.id ? { ...t, is_completed: nc, updated_at: new Date().toISOString() } : t))
    try {
      const res = await fetch(`/api/todos/${todo.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_completed: nc }),
      })
      if (!res.ok) throw new Error('Failed')
      await fetchTodos() // Refresh to get new recurring instance if created
    } catch {
      setTodos((prev) => prev.map((t) => t.id === todo.id ? { ...t, is_completed: todo.is_completed } : t))
      setError('Failed to toggle completion')
    }
  }

  async function handleDelete(todoId: number) {
    const prev = todos
    setTodos((p) => p.filter((t) => t.id !== todoId))
    try {
      const res = await fetch(`/api/todos/${todoId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed')
    } catch { setTodos(prev); setError('Failed to delete todo') }
  }

  function openEditModal(todo: Todo) {
    setEditingTodo(todo); setEditTitle(todo.title); setEditPriority(todo.priority)
    setEditDueDate(toDateTimeLocal(todo.due_date))
    setEditRecurring(!!todo.is_recurring); setEditRecurrencePattern(todo.recurrence_pattern || 'daily')
    setEditReminder(todo.reminder_minutes ? String(todo.reminder_minutes) : '')
    setEditTagIds(todo.tags?.map((t) => t.id) || [])
  }

  async function handleUpdate(e: FormEvent) {
    e.preventDefault()
    if (!editingTodo || !editTitle.trim()) return
    const prev = editingTodo
    const updates = {
      title: editTitle.trim(), priority: editPriority,
      due_date: editDueDate ? new Date(editDueDate).toISOString() : null,
      is_recurring: editRecurring ? 1 : 0, recurrence_pattern: editRecurring ? editRecurrencePattern : null,
      reminder_minutes: editReminder ? Number(editReminder) : null, tag_ids: editTagIds,
    }
    setTodos((p) => p.map((t) => t.id === editingTodo.id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t))
    setEditingTodo(null)

    try {
      const res = await fetch(`/api/todos/${editingTodo.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed') }
      const updated = await res.json()
      setTodos((p) => p.map((t) => t.id === updated.id ? updated : t))
    } catch (err) {
      setTodos((p) => p.map((t) => t.id === prev.id ? prev : t))
      setError(err instanceof Error ? err.message : 'Failed to update todo')
    }
  }

  // --- Tag Handlers ---

  async function createTag(e: FormEvent) {
    e.preventDefault()
    if (!newTagName.trim()) return
    const res = await fetch('/api/tags', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newTagName.trim(), color: newTagColor }),
    })
    if (res.ok) { setNewTagName(''); setNewTagColor('#3B82F6'); fetchTags() }
    else { const d = await res.json(); setError(d.error) }
  }

  async function updateTag(e: FormEvent) {
    e.preventDefault()
    if (!editingTag) return
    await fetch(`/api/tags/${editingTag.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editTagName.trim(), color: editTagColor }),
    })
    setEditingTag(null); fetchTags(); fetchTodos()
  }

  async function deleteTag(id: number) {
    await fetch(`/api/tags/${id}`, { method: 'DELETE' })
    fetchTags(); fetchTodos()
  }

  // --- Template Handlers ---

  async function saveTemplate(e: FormEvent) {
    e.preventDefault()
    if (!templateName.trim()) return
    await fetch('/api/templates', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: templateName.trim(), description: templateDesc || null,
        category: templateCategory || null, title_template: newTitle || templateName,
        priority: newPriority, is_recurring: newRecurring ? 1 : 0,
        recurrence_pattern: newRecurring ? newRecurrencePattern : null,
        reminder_minutes: newReminder ? Number(newReminder) : null,
      }),
    })
    setShowSaveTemplateModal(false); setTemplateName(''); setTemplateDesc(''); setTemplateCategory('')
    fetchTemplates()
  }

  async function useTemplate(id: number) {
    const res = await fetch(`/api/templates/${id}/use`, { method: 'POST' })
    if (res.ok) { fetchTodos(); setShowTemplateModal(false) }
  }

  async function deleteTemplate(id: number) {
    await fetch(`/api/templates/${id}`, { method: 'DELETE' })
    fetchTemplates()
  }

  // --- Export/Import ---

  async function handleExport() {
    const res = await fetch('/api/todos/export')
    if (!res.ok) return
    const data = await res.json()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `todos-${new Date().toISOString().split('T')[0]}.json`
    a.click(); URL.revokeObjectURL(url)
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      const res = await fetch('/api/todos/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (res.ok) { const d = await res.json(); setError(`Successfully imported ${d.imported} todos`); fetchTodos(); fetchTags() }
      else { const d = await res.json(); setError(d.error) }
    } catch { setError('Failed to import: invalid file') }
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  // --- Render ---

  const { overdue, pending, completed } = categorizeTodos(filteredTodos)

  if (loading) return <div className="min-h-screen flex items-center justify-center"><p className="text-gray-500 text-lg">Loading...</p></div>

  return (
    <div className={`min-h-screen transition-colors ${darkMode ? 'bg-gray-900 text-gray-100' : 'bg-gray-50 text-gray-900'}`}>
      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
          <h1 className="text-2xl font-bold">My Todos</h1>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => setDarkMode(!darkMode)} className="px-3 py-1.5 text-sm rounded-md bg-gray-200 dark:bg-gray-700 hover:opacity-80">
              {darkMode ? '☀️ Light' : '🌙 Dark'}
            </button>
            <button onClick={requestPermission}
              className={`px-3 py-1.5 text-sm rounded-md ${notifEnabled ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
              {notifEnabled ? '🔔 Notifications On' : '🔔 Enable Notifications'}
            </button>
            <button onClick={() => router.push('/calendar')} className="px-3 py-1.5 text-sm bg-purple-100 text-purple-700 rounded-md hover:bg-purple-200">
              Calendar
            </button>
            <button onClick={handleExport} className="px-3 py-1.5 text-sm bg-green-100 text-green-700 rounded-md hover:bg-green-200">
              Export JSON
            </button>
            <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 text-sm bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200">
              Import
            </button>
            <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
            <button onClick={() => setShowTagModal(true)} className="px-3 py-1.5 text-sm bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200">
              + Manage Tags
            </button>
            <button onClick={() => setShowTemplateModal(true)} className="px-3 py-1.5 text-sm bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200">
              📋 Templates
            </button>
            <button onClick={handleLogout} className="text-sm text-gray-500 hover:text-gray-700">Logout</button>
          </div>
        </div>

        {/* Error Banner */}
        {error && <div className={`mb-4 p-3 rounded-md text-sm ${error.startsWith('Successfully') ? 'bg-green-50 border border-green-200 text-green-700' : 'bg-red-50 border border-red-200 text-red-700'}`}>{error}</div>}

        {/* Create Form */}
        <form onSubmit={handleCreate} className={`mb-6 rounded-lg shadow-sm border p-4 ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`}>
          <div className="flex flex-wrap gap-3">
            <input type="text" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Enter todo title..."
              className={`flex-1 min-w-[200px] px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'border-gray-300'}`}
              data-testid="todo-input" />
            <select value={newPriority} onChange={(e) => setNewPriority(e.target.value as Priority)}
              className={`px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'border-gray-300 bg-white'}`}
              data-testid="priority-select">
              <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select>
            <input type="datetime-local" value={newDueDate} onChange={(e) => setNewDueDate(e.target.value)}
              className={`px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'border-gray-300'}`}
              data-testid="due-date-input" />
            <button type="submit" disabled={!newTitle.trim() || submitting}
              className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 font-medium"
              data-testid="add-button">Add</button>
          </div>

          {/* Recurring + Reminder */}
          <div className="flex flex-wrap gap-3 mt-3 items-center">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={newRecurring} onChange={(e) => setNewRecurring(e.target.checked)} className="rounded" />
              Repeat
            </label>
            {newRecurring && (
              <select value={newRecurrencePattern} onChange={(e) => setNewRecurrencePattern(e.target.value as RecurrencePattern)}
                className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                <option value="daily">Daily</option><option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option><option value="yearly">Yearly</option>
              </select>
            )}
            <select value={newReminder} onChange={(e) => setNewReminder(e.target.value)} disabled={!newDueDate}
              className={`px-2 py-1 text-sm border rounded ${!newDueDate ? 'opacity-50' : ''} ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
              {REMINDER_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            {newTitle.trim() && (
              <button type="button" onClick={() => setShowSaveTemplateModal(true)}
                className="text-sm text-green-600 hover:text-green-800">💾 Save as Template</button>
            )}
            {templates.length > 0 && (
              <select onChange={(e) => { if (e.target.value) useTemplate(Number(e.target.value)); e.target.value = '' }}
                className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                <option value="">Use Template</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.category ? ` (${t.category})` : ''}</option>)}
              </select>
            )}
          </div>

          {/* Tag selection */}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {tags.map((tag) => {
                const sel = newTagIds.includes(tag.id)
                return (
                  <button key={tag.id} type="button"
                    onClick={() => setNewTagIds((prev) => sel ? prev.filter((x) => x !== tag.id) : [...prev, tag.id])}
                    className={`px-2 py-0.5 text-xs rounded-full border transition-colors ${sel ? 'text-white' : 'text-gray-600 bg-white'}`}
                    style={sel ? { backgroundColor: tag.color, borderColor: tag.color } : { borderColor: '#d1d5db' }}>
                    {sel && '✓ '}{tag.name}
                  </button>
                )
              })}
            </div>
          )}
        </form>

        {/* Search & Filters */}
        <div className={`mb-6 rounded-lg border p-4 ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`}>
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search todos and subtasks..."
                className={`w-full pl-9 pr-8 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'border-gray-300'}`} />
              {searchQuery && <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">✕</button>}
            </div>
            <select value={filterPriority} onChange={(e) => setFilterPriority(e.target.value as Priority | '')}
              className={`px-2 py-2 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
              <option value="">All Priorities</option>
              <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select>
            {tags.length > 0 && (
              <select value={filterTagId} onChange={(e) => setFilterTagId(e.target.value ? Number(e.target.value) : '')}
                className={`px-2 py-2 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                <option value="">All Tags</option>
                {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            <button onClick={() => setShowAdvanced(!showAdvanced)}
              className={`px-3 py-2 text-sm rounded ${showAdvanced ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
              {showAdvanced ? '▼' : '▶'} Advanced
            </button>
            {hasActiveFilters && (
              <>
                <button onClick={clearFilters} className="px-3 py-2 text-sm bg-red-100 text-red-700 rounded hover:bg-red-200">Clear All</button>
              </>
            )}
          </div>
          {showAdvanced && (
            <div className="flex flex-wrap gap-3 mt-3 items-center">
              <select value={filterCompletion} onChange={(e) => setFilterCompletion(e.target.value as 'all' | 'incomplete' | 'completed')}
                className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                <option value="all">All Todos</option><option value="incomplete">Incomplete Only</option><option value="completed">Completed Only</option>
              </select>
              <input type="date" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} placeholder="From"
                className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
              <input type="date" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} placeholder="To"
                className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
            </div>
          )}
        </div>

        {/* Overdue Section */}
        {overdue.length > 0 && (
          <section className="mb-6">
            <h2 className="text-lg font-semibold text-red-700 mb-3 flex items-center gap-2">⚠️ Overdue ({overdue.length})</h2>
            <div className={`rounded-lg divide-y ${darkMode ? 'bg-red-900/30 border border-red-800 divide-red-800' : 'bg-red-50 border border-red-200 divide-red-200'}`}>
              {overdue.map((t) => <TodoItem key={t.id} todo={t} onToggle={handleToggleComplete} onEdit={openEditModal} onDelete={handleDelete} onTagFilter={(id) => setFilterTagId(id)} />)}
            </div>
          </section>
        )}

        {/* Pending Section */}
        <section className="mb-6">
          <h2 className={`text-lg font-semibold mb-3 ${darkMode ? 'text-gray-300' : 'text-gray-700'}`}>Pending ({pending.length})</h2>
          {pending.length > 0 ? (
            <div className={`rounded-lg divide-y ${darkMode ? 'bg-gray-800 border border-gray-700 divide-gray-700' : 'bg-white border border-gray-200 divide-gray-100'}`}>
              {pending.map((t) => <TodoItem key={t.id} todo={t} onToggle={handleToggleComplete} onEdit={openEditModal} onDelete={handleDelete} onTagFilter={(id) => setFilterTagId(id)} />)}
            </div>
          ) : <p className="text-gray-400 text-sm py-4 text-center">No pending todos</p>}
        </section>

        {/* Completed Section */}
        {completed.length > 0 && (
          <section className="mb-6">
            <h2 className={`text-lg font-semibold mb-3 ${darkMode ? 'text-gray-400' : 'text-gray-500'}`}>Completed ({completed.length})</h2>
            <div className={`rounded-lg divide-y ${darkMode ? 'bg-gray-800/50 border border-gray-700 divide-gray-700' : 'bg-gray-50 border border-gray-200 divide-gray-100'}`}>
              {completed.map((t) => <TodoItem key={t.id} todo={t} onToggle={handleToggleComplete} onEdit={openEditModal} onDelete={handleDelete} onTagFilter={(id) => setFilterTagId(id)} />)}
            </div>
          </section>
        )}

        {/* Edit Modal */}
        {editingTodo && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={(e) => { if (e.target === e.currentTarget) setEditingTodo(null) }}>
            <div className={`rounded-lg shadow-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto ${darkMode ? 'bg-gray-800' : 'bg-white'}`}>
              <h2 className="text-lg font-semibold mb-4">Edit Todo</h2>
              <form onSubmit={handleUpdate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Title</label>
                  <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required autoFocus
                    className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} data-testid="edit-title-input" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Due Date</label>
                  <input type="datetime-local" value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Priority</label>
                  <select value={editPriority} onChange={(e) => setEditPriority(e.target.value as Priority)}
                    className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                    <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                  </select>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={editRecurring} onChange={(e) => setEditRecurring(e.target.checked)} className="rounded" />
                    Repeat
                  </label>
                  {editRecurring && (
                    <select value={editRecurrencePattern} onChange={(e) => setEditRecurrencePattern(e.target.value as RecurrencePattern)}
                      className={`px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                      <option value="daily">Daily</option><option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option><option value="yearly">Yearly</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Reminder</label>
                  <select value={editReminder} onChange={(e) => setEditReminder(e.target.value)} disabled={!editDueDate}
                    className={`w-full px-3 py-2 border rounded-md ${!editDueDate ? 'opacity-50' : ''} ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300 bg-white'}`}>
                    {REMINDER_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
                {tags.length > 0 && (
                  <div>
                    <label className="block text-sm font-medium mb-1">Tags</label>
                    <div className="flex flex-wrap gap-2">
                      {tags.map((tag) => {
                        const sel = editTagIds.includes(tag.id)
                        return (
                          <button key={tag.id} type="button"
                            onClick={() => setEditTagIds((prev) => sel ? prev.filter((x) => x !== tag.id) : [...prev, tag.id])}
                            className={`px-2 py-0.5 text-xs rounded-full border ${sel ? 'text-white' : ''}`}
                            style={sel ? { backgroundColor: tag.color, borderColor: tag.color } : { borderColor: '#d1d5db' }}>
                            {sel && '✓ '}{tag.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setEditingTodo(null)}
                    className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200">Cancel</button>
                  <button type="submit" className="px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700">Update</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Tag Management Modal */}
        {showTagModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={(e) => { if (e.target === e.currentTarget) setShowTagModal(false) }}>
            <div className={`rounded-lg shadow-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto ${darkMode ? 'bg-gray-800' : 'bg-white'}`}>
              <h2 className="text-lg font-semibold mb-4">Manage Tags</h2>
              <form onSubmit={createTag} className="flex gap-2 mb-4">
                <input type="text" value={newTagName} onChange={(e) => setNewTagName(e.target.value)} placeholder="Tag name..."
                  className={`flex-1 px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
                <input type="color" value={newTagColor} onChange={(e) => setNewTagColor(e.target.value)} className="w-10 h-10 rounded cursor-pointer" />
                <button type="submit" className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md">Create</button>
              </form>
              <div className="space-y-2">
                {tags.map((tag) => (
                  <div key={tag.id} className="flex items-center gap-2">
                    {editingTag?.id === tag.id ? (
                      <form onSubmit={updateTag} className="flex-1 flex gap-2">
                        <input type="text" value={editTagName} onChange={(e) => setEditTagName(e.target.value)}
                          className={`flex-1 px-2 py-1 text-sm border rounded ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
                        <input type="color" value={editTagColor} onChange={(e) => setEditTagColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer" />
                        <button type="submit" className="text-sm text-green-600">Save</button>
                        <button type="button" onClick={() => setEditingTag(null)} className="text-sm text-gray-500">Cancel</button>
                      </form>
                    ) : (
                      <>
                        <span className="px-2 py-0.5 text-xs text-white rounded-full" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                        <div className="ml-auto flex gap-2">
                          <button onClick={() => { setEditingTag(tag); setEditTagName(tag.name); setEditTagColor(tag.color) }}
                            className="text-sm text-blue-600">Edit</button>
                          <button onClick={() => deleteTag(tag.id)} className="text-sm text-red-600">Delete</button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
                {tags.length === 0 && <p className="text-sm text-gray-500 text-center py-4">No tags yet</p>}
              </div>
              <div className="mt-4 pt-4 border-t flex justify-end">
                <button onClick={() => setShowTagModal(false)} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-md">Close</button>
              </div>
            </div>
          </div>
        )}

        {/* Template Modal */}
        {showTemplateModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={(e) => { if (e.target === e.currentTarget) setShowTemplateModal(false) }}>
            <div className={`rounded-lg shadow-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto ${darkMode ? 'bg-gray-800' : 'bg-white'}`}>
              <h2 className="text-lg font-semibold mb-4">📋 Templates</h2>
              <div className="space-y-3">
                {templates.map((t) => (
                  <div key={t.id} className={`p-3 rounded-lg border ${darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-medium text-sm">{t.name}</span>
                        {t.category && <span className="ml-2 px-2 py-0.5 text-xs bg-gray-100 text-gray-600 rounded-full">{t.category}</span>}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => useTemplate(t.id)} className="text-sm text-blue-600 hover:text-blue-800">Use</button>
                        <button onClick={() => deleteTemplate(t.id)} className="text-sm text-red-600 hover:text-red-800">Delete</button>
                      </div>
                    </div>
                    {t.description && <p className="text-xs text-gray-500 mt-1">{t.description}</p>}
                    <div className="flex gap-2 mt-2 flex-wrap">
                      <PriorityBadge priority={t.priority} />
                      {t.is_recurring && <span className="text-xs text-purple-600">🔄 {t.recurrence_pattern}</span>}
                      {t.reminder_minutes && <span className="text-xs text-amber-600">🔔 {REMINDER_SHORT[t.reminder_minutes] || `${t.reminder_minutes}m`}</span>}
                    </div>
                  </div>
                ))}
                {templates.length === 0 && <p className="text-sm text-gray-500 text-center py-4">No templates yet</p>}
              </div>
              <div className="mt-4 pt-4 border-t flex justify-end">
                <button onClick={() => setShowTemplateModal(false)} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-md">Close</button>
              </div>
            </div>
          </div>
        )}

        {/* Save Template Modal */}
        {showSaveTemplateModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={(e) => { if (e.target === e.currentTarget) setShowSaveTemplateModal(false) }}>
            <div className={`rounded-lg shadow-xl p-6 w-full max-w-md mx-4 ${darkMode ? 'bg-gray-800' : 'bg-white'}`}>
              <h2 className="text-lg font-semibold mb-4">Save as Template</h2>
              <form onSubmit={saveTemplate} className="space-y-3">
                <input type="text" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="Template name"
                  className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} required />
                <input type="text" value={templateDesc} onChange={(e) => setTemplateDesc(e.target.value)} placeholder="Description (optional)"
                  className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
                <input type="text" value={templateCategory} onChange={(e) => setTemplateCategory(e.target.value)} placeholder="Category (optional)"
                  className={`w-full px-3 py-2 border rounded-md ${darkMode ? 'bg-gray-700 border-gray-600' : 'border-gray-300'}`} />
                <div className="flex justify-end gap-3">
                  <button type="button" onClick={() => setShowSaveTemplateModal(false)} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-md">Cancel</button>
                  <button type="submit" className="px-4 py-2 text-sm bg-green-600 text-white rounded-md">Save Template</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

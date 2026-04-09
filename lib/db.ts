import Database from 'better-sqlite3'
import path from 'path'
import { getSingaporeNow } from './timezone'

const DB_PATH = path.join(process.cwd(), 'todos.db')
const db = new Database(DB_PATH)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS authenticators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    credential_id TEXT NOT NULL UNIQUE,
    credential_public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    credential_device_type TEXT,
    credential_backed_up INTEGER DEFAULT 0,
    transports TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    priority TEXT DEFAULT 'medium' CHECK(priority IN ('high', 'medium', 'low')),
    is_completed INTEGER DEFAULT 0,
    due_date TEXT,
    is_recurring INTEGER DEFAULT 0,
    recurrence_pattern TEXT CHECK(recurrence_pattern IN ('daily', 'weekly', 'monthly', 'yearly')),
    reminder_minutes INTEGER,
    last_notification_sent TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS subtasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    todo_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    is_completed INTEGER DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#3B82F6',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, name)
  );

  CREATE TABLE IF NOT EXISTS todo_tags (
    todo_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    PRIMARY KEY (todo_id, tag_id),
    FOREIGN KEY (todo_id) REFERENCES todos(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT,
    title_template TEXT NOT NULL,
    priority TEXT DEFAULT 'medium',
    is_recurring INTEGER DEFAULT 0,
    recurrence_pattern TEXT,
    reminder_minutes INTEGER,
    subtasks_json TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS holidays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    name TEXT NOT NULL,
    year INTEGER NOT NULL,
    UNIQUE(date, name)
  );
`)

// --- Types ---

export type Priority = 'high' | 'medium' | 'low'
export type RecurrencePattern = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface User {
  id: number
  username: string
  created_at: string
}

export interface Authenticator {
  id: number
  user_id: number
  credential_id: string
  credential_public_key: string
  counter: number
  credential_device_type: string | null
  credential_backed_up: number
  transports: string | null
  created_at: string
}

export interface Todo {
  id: number
  user_id: number
  title: string
  description: string | null
  priority: Priority
  is_completed: number
  due_date: string | null
  is_recurring: number
  recurrence_pattern: RecurrencePattern | null
  reminder_minutes: number | null
  last_notification_sent: string | null
  created_at: string
  updated_at: string
}

export interface Subtask {
  id: number
  todo_id: number
  title: string
  is_completed: number
  position: number
  created_at: string
}

export interface Tag {
  id: number
  user_id: number
  name: string
  color: string
  created_at: string
}

export interface Template {
  id: number
  user_id: number
  name: string
  description: string | null
  category: string | null
  title_template: string
  priority: Priority
  is_recurring: number
  recurrence_pattern: RecurrencePattern | null
  reminder_minutes: number | null
  subtasks_json: string | null
  created_at: string
}

export interface Holiday {
  id: number
  date: string
  name: string
  year: number
}

export interface CreateTodoInput {
  title: string
  priority?: Priority
  due_date?: string | null
  is_recurring?: number
  recurrence_pattern?: RecurrencePattern | null
  reminder_minutes?: number | null
}

export interface UpdateTodoInput {
  title?: string
  priority?: Priority
  due_date?: string | null
  is_completed?: number
  is_recurring?: number
  recurrence_pattern?: RecurrencePattern | null
  reminder_minutes?: number | null
}

// --- User CRUD ---

export const userDB = {
  create(username: string): User {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare('INSERT INTO users (username, created_at) VALUES (?, ?)')
    const result = stmt.run(username.trim(), now)
    return userDB.findById(result.lastInsertRowid as number)!
  },

  findById(id: number): User | null {
    return (db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User) || null
  },

  findByUsername(username: string): User | null {
    return (db.prepare('SELECT * FROM users WHERE username = ?').get(username) as User) || null
  },
}

// --- Authenticator CRUD ---

export const authenticatorDB = {
  create(data: {
    user_id: number
    credential_id: string
    credential_public_key: string
    counter: number
    credential_device_type?: string
    credential_backed_up?: number
    transports?: string
  }): Authenticator {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare(`
      INSERT INTO authenticators (user_id, credential_id, credential_public_key, counter,
        credential_device_type, credential_backed_up, transports, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const result = stmt.run(
      data.user_id, data.credential_id, data.credential_public_key,
      data.counter ?? 0, data.credential_device_type || null,
      data.credential_backed_up ?? 0, data.transports || null, now
    )
    return db.prepare('SELECT * FROM authenticators WHERE id = ?').get(result.lastInsertRowid as number) as Authenticator
  },

  findByCredentialId(credentialId: string): Authenticator | null {
    return (db.prepare('SELECT * FROM authenticators WHERE credential_id = ?').get(credentialId) as Authenticator) || null
  },

  findByUserId(userId: number): Authenticator[] {
    return db.prepare('SELECT * FROM authenticators WHERE user_id = ?').all(userId) as Authenticator[]
  },

  updateCounter(credentialId: string, counter: number): void {
    db.prepare('UPDATE authenticators SET counter = ? WHERE credential_id = ?').run(counter, credentialId)
  },
}

// --- Todo CRUD ---

export const todoDB = {
  create(userId: number, input: CreateTodoInput): Todo {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare(`
      INSERT INTO todos (user_id, title, priority, due_date, is_recurring, recurrence_pattern,
        reminder_minutes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const result = stmt.run(
      userId, input.title.trim(), input.priority || 'medium',
      input.due_date || null, input.is_recurring ?? 0,
      input.recurrence_pattern || null, input.reminder_minutes ?? null, now, now
    )
    return todoDB.findById(result.lastInsertRowid as number)!
  },

  findAllByUser(userId: number): Todo[] {
    return db.prepare('SELECT * FROM todos WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Todo[]
  },

  findById(id: number): Todo | null {
    return (db.prepare('SELECT * FROM todos WHERE id = ?').get(id) as Todo) || null
  },

  update(id: number, input: UpdateTodoInput): Todo | null {
    const now = getSingaporeNow().toISOString()
    const fields: string[] = ['updated_at = ?']
    const values: unknown[] = [now]

    if (input.title !== undefined) { fields.push('title = ?'); values.push(input.title.trim()) }
    if (input.priority !== undefined) { fields.push('priority = ?'); values.push(input.priority) }
    if (input.due_date !== undefined) { fields.push('due_date = ?'); values.push(input.due_date) }
    if (input.is_completed !== undefined) { fields.push('is_completed = ?'); values.push(input.is_completed) }
    if (input.is_recurring !== undefined) { fields.push('is_recurring = ?'); values.push(input.is_recurring) }
    if (input.recurrence_pattern !== undefined) { fields.push('recurrence_pattern = ?'); values.push(input.recurrence_pattern) }
    if (input.reminder_minutes !== undefined) { fields.push('reminder_minutes = ?'); values.push(input.reminder_minutes) }

    values.push(id)
    db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    return todoDB.findById(id)
  },

  delete(id: number): boolean {
    return db.prepare('DELETE FROM todos WHERE id = ?').run(id).changes > 0
  },

  updateNotificationSent(id: number): void {
    const now = getSingaporeNow().toISOString()
    db.prepare('UPDATE todos SET last_notification_sent = ? WHERE id = ?').run(now, id)
  },

  findDueReminders(userId: number): Todo[] {
    const now = getSingaporeNow().toISOString()
    return db.prepare(`
      SELECT * FROM todos
      WHERE user_id = ?
        AND is_completed = 0
        AND due_date IS NOT NULL
        AND reminder_minutes IS NOT NULL
        AND last_notification_sent IS NULL
        AND datetime(due_date, '-' || reminder_minutes || ' minutes') <= datetime(?)
        AND datetime(due_date) > datetime(?)
    `).all(userId, now, now) as Todo[]
  },
}

// --- Subtask CRUD ---

export const subtaskDB = {
  create(todoId: number, title: string): Subtask {
    const now = getSingaporeNow().toISOString()
    const maxPos = (db.prepare('SELECT MAX(position) as max FROM subtasks WHERE todo_id = ?').get(todoId) as { max: number | null })?.max ?? -1
    const stmt = db.prepare('INSERT INTO subtasks (todo_id, title, position, created_at) VALUES (?, ?, ?, ?)')
    const result = stmt.run(todoId, title.trim(), maxPos + 1, now)
    return db.prepare('SELECT * FROM subtasks WHERE id = ?').get(result.lastInsertRowid as number) as Subtask
  },

  findByTodoId(todoId: number): Subtask[] {
    return db.prepare('SELECT * FROM subtasks WHERE todo_id = ? ORDER BY position ASC').all(todoId) as Subtask[]
  },

  findById(id: number): Subtask | null {
    return (db.prepare('SELECT * FROM subtasks WHERE id = ?').get(id) as Subtask) || null
  },

  update(id: number, data: { title?: string; is_completed?: number }): Subtask | null {
    const fields: string[] = []
    const values: unknown[] = []
    if (data.title !== undefined) { fields.push('title = ?'); values.push(data.title.trim()) }
    if (data.is_completed !== undefined) { fields.push('is_completed = ?'); values.push(data.is_completed) }
    if (fields.length === 0) return subtaskDB.findById(id)
    values.push(id)
    db.prepare(`UPDATE subtasks SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    return subtaskDB.findById(id)
  },

  delete(id: number): boolean {
    return db.prepare('DELETE FROM subtasks WHERE id = ?').run(id).changes > 0
  },
}

// --- Tag CRUD ---

export const tagDB = {
  create(userId: number, name: string, color: string = '#3B82F6'): Tag {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare('INSERT INTO tags (user_id, name, color, created_at) VALUES (?, ?, ?, ?)')
    const result = stmt.run(userId, name.trim(), color, now)
    return db.prepare('SELECT * FROM tags WHERE id = ?').get(result.lastInsertRowid as number) as Tag
  },

  findByUser(userId: number): Tag[] {
    return db.prepare('SELECT * FROM tags WHERE user_id = ? ORDER BY name ASC').all(userId) as Tag[]
  },

  findById(id: number): Tag | null {
    return (db.prepare('SELECT * FROM tags WHERE id = ?').get(id) as Tag) || null
  },

  findByName(userId: number, name: string): Tag | null {
    return (db.prepare('SELECT * FROM tags WHERE user_id = ? AND name = ?').get(userId, name) as Tag) || null
  },

  update(id: number, data: { name?: string; color?: string }): Tag | null {
    const fields: string[] = []
    const values: unknown[] = []
    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name.trim()) }
    if (data.color !== undefined) { fields.push('color = ?'); values.push(data.color) }
    if (fields.length === 0) return tagDB.findById(id)
    values.push(id)
    db.prepare(`UPDATE tags SET ${fields.join(', ')} WHERE id = ?`).run(...values)
    return tagDB.findById(id)
  },

  delete(id: number): boolean {
    return db.prepare('DELETE FROM tags WHERE id = ?').run(id).changes > 0
  },

  getTagsForTodo(todoId: number): Tag[] {
    return db.prepare(`
      SELECT t.* FROM tags t JOIN todo_tags tt ON t.id = tt.tag_id
      WHERE tt.todo_id = ? ORDER BY t.name ASC
    `).all(todoId) as Tag[]
  },

  setTagsForTodo(todoId: number, tagIds: number[]): void {
    db.prepare('DELETE FROM todo_tags WHERE todo_id = ?').run(todoId)
    const stmt = db.prepare('INSERT OR IGNORE INTO todo_tags (todo_id, tag_id) VALUES (?, ?)')
    for (const tagId of tagIds) { stmt.run(todoId, tagId) }
  },

  addTagToTodo(todoId: number, tagId: number): void {
    db.prepare('INSERT OR IGNORE INTO todo_tags (todo_id, tag_id) VALUES (?, ?)').run(todoId, tagId)
  },

  removeTagFromTodo(todoId: number, tagId: number): void {
    db.prepare('DELETE FROM todo_tags WHERE todo_id = ? AND tag_id = ?').run(todoId, tagId)
  },
}

// --- Template CRUD ---

export const templateDB = {
  create(userId: number, data: {
    name: string; description?: string; category?: string; title_template: string
    priority?: Priority; is_recurring?: number; recurrence_pattern?: RecurrencePattern | null
    reminder_minutes?: number | null; subtasks_json?: string | null
  }): Template {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare(`
      INSERT INTO templates (user_id, name, description, category, title_template, priority,
        is_recurring, recurrence_pattern, reminder_minutes, subtasks_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const result = stmt.run(
      userId, data.name.trim(), data.description || null, data.category || null,
      data.title_template.trim(), data.priority || 'medium', data.is_recurring ?? 0,
      data.recurrence_pattern || null, data.reminder_minutes ?? null,
      data.subtasks_json || null, now
    )
    return db.prepare('SELECT * FROM templates WHERE id = ?').get(result.lastInsertRowid as number) as Template
  },

  findByUser(userId: number): Template[] {
    return db.prepare('SELECT * FROM templates WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Template[]
  },

  findById(id: number): Template | null {
    return (db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as Template) || null
  },

  delete(id: number): boolean {
    return db.prepare('DELETE FROM templates WHERE id = ?').run(id).changes > 0
  },
}

// --- Holiday CRUD ---

export const holidayDB = {
  findByMonth(year: number, month: number): Holiday[] {
    const monthStr = String(month).padStart(2, '0')
    const pattern = `${year}-${monthStr}-%`
    return db.prepare('SELECT * FROM holidays WHERE date LIKE ? ORDER BY date ASC').all(pattern) as Holiday[]
  },

  findByYear(year: number): Holiday[] {
    return db.prepare('SELECT * FROM holidays WHERE year = ? ORDER BY date ASC').all(year) as Holiday[]
  },

  upsert(date: string, name: string, year: number): void {
    db.prepare('INSERT OR REPLACE INTO holidays (date, name, year) VALUES (?, ?, ?)').run(date, name, year)
  },
}

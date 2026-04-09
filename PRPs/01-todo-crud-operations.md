# PRP 01: Todo CRUD Operations

## Feature Overview

The foundational feature of the Todo App — Create, Read, Update, and Delete (CRUD) operations for todo items. All operations use **Singapore timezone** (`Asia/Singapore`) and are scoped to the authenticated user. This is the base feature that all other features (Priority, Recurring, Subtasks, Tags, etc.) build upon.

### Key Capabilities
- Create todos with title, optional due date, and priority
- View todos organized by sections: Overdue, Pending, Completed
- Edit todos via a modal with pre-filled fields
- Delete todos with CASCADE removal of related data
- Smart time display with color-coded urgency indicators
- Optimistic UI updates for instant visual feedback
- Automatic sorting by priority → due date → creation date

---

## User Stories

### As a registered user, I want to:

1. **Create a todo** so I can track tasks I need to complete
2. **View all my todos** organized by status so I can see what needs attention
3. **Edit a todo** so I can update details as requirements change
4. **Delete a todo** so I can remove tasks I no longer need
5. **Mark a todo as complete** so I can track my progress
6. **Unmark a completed todo** so I can reopen tasks if needed
7. **See overdue todos highlighted** so I never miss a deadline
8. **See smart time displays** so I know how urgent each todo is at a glance

---

## User Flow

### Creating a Todo

```
1. User lands on main page (authenticated)
2. User sees the todo creation form at top of page
3. User enters todo title in text input (required)
4. User optionally selects priority (High/Medium/Low, default: Medium)
5. User optionally sets due date/time via date-time picker
6. User clicks "Add" button
7. Todo appears immediately in Pending section (optimistic UI)
8. API request fires in background
9. On success: todo confirmed in list
10. On failure: todo removed from list, error shown
```

### Viewing Todos

```
1. Page loads → GET /api/todos fetches all user's todos
2. Todos organized into three sections:
   a. Overdue — red background, ⚠️ icon, past due date + not completed
   b. Pending — gray background, future/no due date + not completed
   c. Completed — standard background, checked items
3. Each section shows count: "Overdue (3)", "Pending (12)", "Completed (5)"
4. Within each section, sorted by: priority → due date → creation date
```

### Editing a Todo

```
1. User clicks "Edit" button (blue text) on any todo
2. Edit modal opens with all current values pre-filled
3. User modifies any fields: title, due date, priority
4. User clicks "Update" → modal closes, todo updates in list
5. OR User clicks "Cancel" / clicks outside modal / presses Escape → no changes
6. Todo moves to correct section if due date changed (e.g., Pending → Overdue)
```

### Completing a Todo

```
1. User clicks checkbox on todo (Overdue or Pending section)
2. Todo immediately moves to Completed section (optimistic UI)
3. Checkbox shows checkmark (✓)
4. To uncomplete: click checked checkbox → todo returns to Overdue or Pending
```

### Deleting a Todo

```
1. User clicks "Delete" button (red text) on any todo
2. Todo immediately removed from list (no confirmation dialog)
3. CASCADE: subtasks, tag associations, progress data removed
4. Action is permanent — cannot be undone
```

---

## Technical Requirements

### Database Schema

**Table: `todos`**

```sql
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
```

> **Note**: `is_recurring`, `recurrence_pattern`, `reminder_minutes`, and `last_notification_sent` columns are included in the schema for forward compatibility, but their logic is covered by PRP 03 (Recurring) and PRP 04 (Reminders). This PRP covers the base CRUD only.

### TypeScript Interfaces

```typescript
// lib/db.ts
export type Priority = 'high' | 'medium' | 'low'

export interface Todo {
  id: number
  user_id: number
  title: string
  description: string | null
  priority: Priority
  is_completed: number       // 0 or 1 (SQLite boolean)
  due_date: string | null    // ISO string in Singapore timezone
  is_recurring: number       // 0 or 1
  recurrence_pattern: string | null
  reminder_minutes: number | null
  last_notification_sent: string | null
  created_at: string
  updated_at: string
}

export interface CreateTodoInput {
  title: string
  priority?: Priority
  due_date?: string | null
}

export interface UpdateTodoInput {
  title?: string
  priority?: Priority
  due_date?: string | null
  is_completed?: number
}
```

### Database CRUD Operations

```typescript
// lib/db.ts — todoDB object (synchronous, better-sqlite3)
export const todoDB = {
  create(userId: number, input: CreateTodoInput): Todo {
    const now = getSingaporeNow().toISOString()
    const stmt = db.prepare(`
      INSERT INTO todos (user_id, title, priority, due_date, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const result = stmt.run(
      userId,
      input.title.trim(),
      input.priority || 'medium',
      input.due_date || null,
      now,
      now
    )
    return todoDB.findById(result.lastInsertRowid as number)!
  },

  findAllByUser(userId: number): Todo[] {
    const stmt = db.prepare('SELECT * FROM todos WHERE user_id = ? ORDER BY created_at DESC')
    return stmt.all(userId) as Todo[]
  },

  findById(id: number): Todo | null {
    const stmt = db.prepare('SELECT * FROM todos WHERE id = ?')
    return (stmt.get(id) as Todo) || null
  },

  update(id: number, input: UpdateTodoInput): Todo | null {
    const now = getSingaporeNow().toISOString()
    const fields: string[] = ['updated_at = ?']
    const values: unknown[] = [now]

    if (input.title !== undefined) {
      fields.push('title = ?')
      values.push(input.title.trim())
    }
    if (input.priority !== undefined) {
      fields.push('priority = ?')
      values.push(input.priority)
    }
    if (input.due_date !== undefined) {
      fields.push('due_date = ?')
      values.push(input.due_date)
    }
    if (input.is_completed !== undefined) {
      fields.push('is_completed = ?')
      values.push(input.is_completed)
    }

    const stmt = db.prepare(`UPDATE todos SET ${fields.join(', ')} WHERE id = ?`)
    stmt.run(...values, id)
    return todoDB.findById(id)
  },

  delete(id: number): void {
    const stmt = db.prepare('DELETE FROM todos WHERE id = ?')
    stmt.run(id)
  }
}
```

### API Endpoints

All routes follow this pattern:
1. Check `getSession()` — return 401 if unauthenticated
2. Validate input — return 400 with specific error message
3. Perform operation using `todoDB` — return 404 if resource not found
4. Return JSON response

#### `POST /api/todos` — Create Todo

```typescript
// app/api/todos/route.ts
export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const body = await request.json()
  const { title, priority, due_date } = body

  // Validation
  if (!title || !title.trim()) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  }

  if (priority && !['high', 'medium', 'low'].includes(priority)) {
    return NextResponse.json({ error: 'Invalid priority' }, { status: 400 })
  }

  if (due_date) {
    const dueDate = new Date(due_date)
    const now = getSingaporeNow()
    const diffMs = dueDate.getTime() - now.getTime()
    if (diffMs < 60000) { // 1 minute minimum
      return NextResponse.json(
        { error: 'Due date must be at least 1 minute in the future' },
        { status: 400 }
      )
    }
  }

  const todo = todoDB.create(session.userId, { title, priority, due_date })
  return NextResponse.json(todo, { status: 201 })
}
```

#### `GET /api/todos` — List All Todos

```typescript
export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const todos = todoDB.findAllByUser(session.userId)
  return NextResponse.json(todos)
}
```

#### `GET /api/todos/[id]` — Get Single Todo

```typescript
// app/api/todos/[id]/route.ts
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { id } = await params  // Next.js 16: params is a Promise
  const todo = todoDB.findById(Number(id))

  if (!todo || todo.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  return NextResponse.json(todo)
}
```

#### `PUT /api/todos/[id]` — Update Todo

```typescript
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { id } = await params
  const existing = todoDB.findById(Number(id))

  if (!existing || existing.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  const body = await request.json()

  // Validate title if provided
  if (body.title !== undefined && !body.title.trim()) {
    return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 })
  }

  // Validate priority if provided
  if (body.priority && !['high', 'medium', 'low'].includes(body.priority)) {
    return NextResponse.json({ error: 'Invalid priority' }, { status: 400 })
  }

  const updated = todoDB.update(Number(id), body)
  return NextResponse.json(updated)
}
```

#### `DELETE /api/todos/[id]` — Delete Todo

```typescript
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { id } = await params
  const existing = todoDB.findById(Number(id))

  if (!existing || existing.user_id !== session.userId) {
    return NextResponse.json({ error: 'Todo not found' }, { status: 404 })
  }

  todoDB.delete(Number(id))
  return NextResponse.json({ success: true })
}
```

### Singapore Timezone Handling

```typescript
// lib/timezone.ts
import { format, toZonedTime } from 'date-fns-tz'

const TIMEZONE = 'Asia/Singapore'

export function getSingaporeNow(): Date {
  return toZonedTime(new Date(), TIMEZONE)
}

export function formatSingaporeDate(date: Date | string, fmt: string = 'yyyy-MM-dd HH:mm:ss'): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return format(toZonedTime(d, TIMEZONE), fmt, { timeZone: TIMEZONE })
}
```

**Rules:**
- Never use `new Date()` directly for business logic — always use `getSingaporeNow()`
- All `due_date` values stored as ISO strings, rendered in Singapore timezone
- Due date validation compares against `getSingaporeNow()`
- Smart time displays calculate difference from `getSingaporeNow()`

---

## UI Components

### Todo Creation Form

Located at the top of `app/page.tsx` (client component):

```
┌──────────────────────────────────────────────────────────────┐
│  [  Enter todo title...  ] [Priority ▼] [📅 Due Date] [Add] │
└──────────────────────────────────────────────────────────────┘
```

- **Title input**: Text field, required, placeholder "Enter todo title..."
- **Priority dropdown**: High / Medium (default) / Low
- **Date-time picker**: Optional, enforces Singapore timezone
- **Add button**: Submits form, disabled while title is empty

### Todo List Sections

```
┌─ Overdue (2) ──────────────────── Red Background ───────────┐
│  ⚠️ ☐ Buy groceries    [Medium] Due 2h ago    [Edit][Delete]│
│  ⚠️ ☐ Call dentist      [High]   Due 1d ago    [Edit][Delete]│
└─────────────────────────────────────────────────────────────┘

┌─ Pending (3) ──────────────────── Gray Background ──────────┐
│  ☐ Write report         [High]   Due in 2h     [Edit][Delete]│
│  ☐ Team meeting         [Medium] Due in 3d     [Edit][Delete]│
│  ☐ Read article         [Low]    No due date   [Edit][Delete]│
└─────────────────────────────────────────────────────────────┘

┌─ Completed (1) ─────────────────────────────────────────────┐
│  ☑ Fix login bug        [High]   Completed     [Edit][Delete]│
└─────────────────────────────────────────────────────────────┘
```

### Smart Time Display

| Time Until Due       | Display Format                        | Color    |
|----------------------|---------------------------------------|----------|
| Overdue              | "X days/hours/minutes overdue"       | 🔴 Red    |
| < 1 hour             | "Due in X minutes"                   | 🔴 Red    |
| < 24 hours           | "Due in X hours (HH:mm)"            | 🟠 Orange |
| < 7 days             | "Due in X days (date)"               | 🟡 Yellow |
| 7+ days              | Full date/time                       | 🔵 Blue   |
| No due date          | No display                           | —        |

### Edit Modal

```
┌──────────── Edit Todo ─────────────┐
│                                     │
│  Title:    [________________]       │
│  Due Date: [📅 ____________]       │
│  Priority: [Medium ▼      ]       │
│                                     │
│           [Cancel]  [Update]        │
└─────────────────────────────────────┘
```

- Opens on "Edit" button click
- All fields pre-populated with current values
- Close via: Cancel button, click outside, Escape key
- "Update" saves and closes modal

### Todo Item Layout

```
┌─────────────────────────────────────────────────────────────────┐
│  ☐  Todo Title   [Priority Badge]   Due in 3 hours   [Edit][🗑]│
└─────────────────────────────────────────────────────────────────┘
     │               │                     │              │
     Checkbox        Color-coded           Smart time     Actions
     (toggle)        (red/yellow/blue)     (color-coded)
```

---

## Edge Cases

### Input Validation

| Scenario | Behavior |
|----------|----------|
| Empty title | Show error, prevent submission |
| Whitespace-only title | Trim and reject as empty |
| Title with leading/trailing spaces | Trim before saving |
| Due date in past | Show error: "Due date must be at least 1 minute in the future" |
| Due date exactly now | Reject (must be ≥ 1 minute in future) |
| Invalid priority value | Return 400 error |
| Missing priority | Default to "medium" |
| Very long title | Accept (no max length enforced at DB level) |

### Authentication & Authorization

| Scenario | Behavior |
|----------|----------|
| No session | Return 401 on all API routes |
| Access another user's todo | Return 404 (do not leak existence) |
| Expired session | Return 401, redirect to login |

### State Transitions

| Scenario | Behavior |
|----------|----------|
| Complete a todo → moves to Completed section | Checkbox checked (✓) |
| Uncomplete a todo with past due date → moves to Overdue | Red section, ⚠️ icon |
| Uncomplete a todo with future due date → moves to Pending | Gray section |
| Uncomplete a todo with no due date → moves to Pending | Gray section |
| Edit due date from future to past → todo moves to Overdue | Real-time section change |
| Edit due date from past to future → todo moves to Pending | Real-time section change |
| Delete todo with subtasks → CASCADE delete | All subtasks removed |
| Delete todo with tags → tag associations removed | Tags themselves preserved |

### Concurrent & Network Issues

| Scenario | Behavior |
|----------|----------|
| API call fails on create | Remove optimistic todo, show error |
| API call fails on delete | Restore todo in list, show error |
| API call fails on toggle complete | Revert checkbox state, show error |
| Slow network on update | Show loading state, apply on success |
| Duplicate rapid clicks on Add | Debounce or disable button during submission |

### Timezone Edge Cases

| Scenario | Behavior |
|----------|----------|
| User in different timezone than Singapore | All dates display in Singapore time |
| Due date crossing midnight SGT | Correctly categorize Overdue vs Pending |
| DST transitions (Singapore has none) | No special handling needed |
| Date picker returns local time | Convert to Singapore timezone before storing |

---

## Acceptance Criteria

### Create

- [ ] Can create a todo with just a title (priority defaults to medium)
- [ ] Can create a todo with title + priority + due date
- [ ] Title is trimmed before saving
- [ ] Empty/whitespace-only title is rejected with clear error
- [ ] Due date must be at least 1 minute in the future (Singapore time)
- [ ] Past due date is rejected with clear error message
- [ ] New todo appears immediately in Pending section (optimistic UI)
- [ ] Created todo includes `created_at` and `updated_at` timestamps

### Read

- [ ] All user's todos are fetched on page load
- [ ] Todos organized into three sections: Overdue, Pending, Completed
- [ ] Each section shows item count in header
- [ ] Overdue section has red background and ⚠️ icon
- [ ] Todos sorted by: priority (high → medium → low) → due date (earliest first) → creation date
- [ ] Smart time display shows color-coded urgency
- [ ] Another user's todos are not visible

### Update

- [ ] Edit modal opens with all current values pre-filled
- [ ] Can update title, due date, priority independently
- [ ] Updated title is trimmed
- [ ] Empty title on update is rejected
- [ ] Modal closes on "Update", "Cancel", click outside, or Escape
- [ ] Todo moves to correct section after due date change
- [ ] `updated_at` timestamp is refreshed on every update

### Delete

- [ ] Delete immediately removes todo from list (no confirmation)
- [ ] Subtasks are CASCADE deleted
- [ ] Tag associations are removed
- [ ] Deleted todo cannot be recovered
- [ ] Deleting a non-existent todo returns 404

### Toggle Completion

- [ ] Clicking checkbox marks todo as completed
- [ ] Completed todo moves to Completed section
- [ ] Clicking checked checkbox unmarks todo
- [ ] Uncompleted todo moves to Overdue or Pending based on due date
- [ ] Optimistic UI: checkbox state changes immediately

### Error Handling

- [ ] 401 returned for unauthenticated requests
- [ ] 400 returned for validation errors with descriptive message
- [ ] 404 returned when accessing another user's todo (no information leak)
- [ ] 500 errors are caught and return generic error message
- [ ] UI shows user-friendly error messages on failure
- [ ] Optimistic updates roll back on API failure

---

## Testing Requirements

### E2E Tests (Playwright)

```typescript
// tests/02-todo-crud.spec.ts

test.describe('Todo CRUD Operations', () => {

  test('create todo with title only', async ({ page }) => {
    // Enter title → click Add → verify appears in Pending section
  })

  test('create todo with all metadata', async ({ page }) => {
    // Enter title + select priority + set due date → click Add
    // Verify todo shows priority badge, due date display
  })

  test('reject empty title', async ({ page }) => {
    // Click Add with empty input → verify error message
  })

  test('reject past due date', async ({ page }) => {
    // Set due date in the past → verify validation error
  })

  test('edit todo', async ({ page }) => {
    // Create todo → click Edit → change title → click Update
    // Verify updated title appears
  })

  test('toggle completion', async ({ page }) => {
    // Create todo → click checkbox → verify moves to Completed
    // Click checkbox again → verify moves back to Pending
  })

  test('delete todo', async ({ page }) => {
    // Create todo → click Delete → verify removed from list
  })

  test('todos sorted by priority', async ({ page }) => {
    // Create high, low, medium todos → verify order: high, medium, low
  })

  test('overdue todo appears in overdue section', async ({ page }) => {
    // Create todo with past due date (via API) → verify in Overdue section
  })

  test('smart time display shows correct urgency', async ({ page }) => {
    // Create todos with various due dates → verify color-coded displays
  })
})
```

### Test Helper Methods

```typescript
// tests/helpers.ts
export class TodoHelper {
  constructor(private page: Page) {}

  async createTodo(title: string, options?: {
    priority?: Priority
    dueDate?: string
  }): Promise<void> {
    await this.page.fill('[data-testid="todo-input"]', title)
    if (options?.priority) {
      await this.page.selectOption('[data-testid="priority-select"]', options.priority)
    }
    if (options?.dueDate) {
      await this.page.fill('[data-testid="due-date-input"]', options.dueDate)
    }
    await this.page.click('[data-testid="add-button"]')
  }

  async editTodo(title: string, newTitle: string): Promise<void> {
    const todo = this.page.locator(`[data-testid="todo-item"]`, { hasText: title })
    await todo.locator('[data-testid="edit-button"]').click()
    await this.page.fill('[data-testid="edit-title-input"]', newTitle)
    await this.page.click('[data-testid="update-button"]')
  }

  async deleteTodo(title: string): Promise<void> {
    const todo = this.page.locator(`[data-testid="todo-item"]`, { hasText: title })
    await todo.locator('[data-testid="delete-button"]').click()
  }

  async toggleComplete(title: string): Promise<void> {
    const todo = this.page.locator(`[data-testid="todo-item"]`, { hasText: title })
    await todo.locator('[data-testid="todo-checkbox"]').click()
  }
}
```

### Virtual WebAuthn Configuration

Tests use Chromium virtual authenticator (configured in `playwright.config.ts`):
- `timezoneId: 'Asia/Singapore'` to match app timezone
- Virtual authenticator for registration/login flows
- Each test file registers a user before running tests

---

## Out of Scope

These features have their own PRPs and are **not** covered here:

| Feature | PRP |
|---------|-----|
| Detailed priority system (filtering, badges, sorting UI) | PRP 02 |
| Recurring todo completion → next instance creation | PRP 03 |
| Reminder/notification system | PRP 04 |
| Subtask creation and progress tracking | PRP 05 |
| Tag creation, assignment, and filtering | PRP 06 |
| Template save/use | PRP 07 |
| Search and advanced filtering | PRP 08 |
| Export/import | PRP 09 |
| Calendar view | PRP 10 |
| WebAuthn registration/login flow details | PRP 11 |

**Assumptions:**
- Authentication exists — `getSession()` returns `{ userId: number }` or `null`
- `lib/auth.ts` provides session management (JWT with HTTP-only cookies)
- `middleware.ts` protects `/` and `/calendar` routes
- `description` field included in schema but no UI input in this PRP (future enhancement)

---

## Success Metrics

| Metric | Target |
|--------|--------|
| All CRUD E2E tests passing | 100% |
| API response time (create/read/update/delete) | < 200ms |
| Optimistic UI latency (visual update) | < 50ms |
| Zero console errors on todo operations | 0 errors |
| Singapore timezone accuracy | All dates correct |
| Accessibility: keyboard navigation | All actions reachable |
| Section sorting correctness | priority → due date → created_at |

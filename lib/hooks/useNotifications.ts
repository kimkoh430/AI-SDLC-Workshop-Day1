'use client'

import { useEffect, useRef, useCallback, useState } from 'react'

interface ReminderTodo {
  id: number
  title: string
  due_date: string
  reminder_minutes: number
}

export function useNotifications() {
  const [enabled, setEnabled] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const requestPermission = useCallback(async () => {
    if (!('Notification' in window)) return false
    if (Notification.permission === 'granted') {
      setEnabled(true)
      return true
    }
    const permission = await Notification.requestPermission()
    const granted = permission === 'granted'
    setEnabled(granted)
    return granted
  }, [])

  const checkReminders = useCallback(async () => {
    if (!enabled || Notification.permission !== 'granted') return
    try {
      const res = await fetch('/api/notifications/check')
      if (!res.ok) return
      const todos: ReminderTodo[] = await res.json()
      for (const todo of todos) {
        new Notification('Todo Reminder', {
          body: `"${todo.title}" is due soon!`,
          icon: '/favicon.ico',
          tag: `todo-${todo.id}`,
        })
      }
    } catch {
      // silently fail
    }
  }, [enabled])

  useEffect(() => {
    if (enabled && !intervalRef.current) {
      checkReminders()
      intervalRef.current = setInterval(checkReminders, 30000)
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [enabled, checkReminders])

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'granted') {
      setEnabled(true)
    }
  }, [])

  return { enabled, requestPermission }
}

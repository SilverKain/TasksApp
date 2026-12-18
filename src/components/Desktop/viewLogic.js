import { useState } from 'react'
import { localToday, dateToLocalString } from '../../utils/dateUtils'

export const NAV_TOP = [
  { type: 'inbox', label: 'Входящие', icon: 'inbox' },
  { type: 'today', label: 'Сегодня', icon: 'star' },
  { type: 'plans', label: 'Планы', icon: 'plans' },
  { type: 'calendar', label: 'Календарь', icon: 'calendar' },
]

export const NAV_BOTTOM = [
  { type: 'noproject', label: 'Без проекта', icon: 'noproject' },
  { type: 'someday', label: 'Когда-нибудь', icon: 'someday' },
  { type: 'archive', label: 'Архив', icon: 'archive' },
  { type: 'completed', label: 'Выполнено', icon: 'checkSquare' },
  { type: 'trash', label: 'Корзина', icon: 'trash' },
]

export const VIEW_META = {
  ...Object.fromEntries([...NAV_TOP, ...NAV_BOTTOM].map(v => [v.type, v])),
  settings: { type: 'settings', label: 'Настройки', icon: 'settings' },
}

// ---- Фильтры ----

/** Входящие: не разобранные — без проекта, без даты, не «когда-нибудь» */
export const isInbox = t => !t.projectId && !t.dueDate && !t.someday

/** Есть ли у задачи тэг (без учёта регистра) */
export const hasTag = (t, tag) => (t.tags || []).some(x => x.toLowerCase() === String(tag).toLowerCase())

/** Невыполненная (заметки всегда считаются открытыми) */
export const isOpen = t => t.type === 'note' || (t.status !== 'done' && t.status !== 'missed')

export const byCreated = (a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')
export const byCreatedDesc = (a, b) => byCreated(b, a)

/** Поля новой задачи в зависимости от раздела */
export function newTaskDefaults(view) {
  switch (view.type) {
    case 'today':
    case 'plans':
    case 'calendar':
      return { dueDate: localToday() }
    case 'project':
      return { projectId: view.projectId }
    case 'someday':
      return { someday: true }
    case 'tag':
      return { tags: [view.tag] }
    default:
      return {}
  }
}

/** Что меняется у задачи, перетащенной на пункт меню / проект */
export function dropChanges(target) {
  switch (target.type) {
    case 'inbox': return { projectId: null, dueDate: null, someday: false }
    case 'today': return { dueDate: localToday(), someday: false }
    case 'noproject': return { projectId: null }
    case 'someday': return { someday: true, dueDate: null }
    case 'archive': return { archived: true }
    case 'project': return { projectId: target.projectId }
    default: return null
  }
}

// ---- Drag & drop ----

const DRAG_TYPE = 'taskid'

export function startTaskDrag(e, taskId) {
  e.dataTransfer.setData(DRAG_TYPE, taskId)
  e.dataTransfer.effectAllowed = 'move'
}

/** Подсветка и обработка сброса задачи на элемент */
export function useTaskDrop(onDropTask) {
  const [over, setOver] = useState(false)
  const props = {
    onDragOver: (e) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (!over) setOver(true)
    },
    onDragLeave: (e) => {
      if (e.currentTarget.contains(e.relatedTarget)) return
      setOver(false)
    },
    onDrop: (e) => {
      setOver(false)
      const id = e.dataTransfer.getData(DRAG_TYPE)
      if (!id) return
      e.preventDefault()
      onDropTask(id)
    },
  }
  return [over, props]
}

// ---- Даты ----

/** 'YYYY-MM-DD' → локальный Date */
export function parseDay(str) {
  const [y, m, d] = str.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

export const dayStr = dateToLocalString

/** Короткая подпись даты: «Сегодня», «Завтра», «16 дек.» */
export function shortDate(str) {
  if (!str) return ''
  const today = parseDay(localToday())
  const date = parseDay(str)
  const diff = Math.round((date - today) / 86400000)
  if (diff === 0) return 'Сегодня'
  if (diff === 1) return 'Завтра'
  if (diff === -1) return 'Вчера'
  const opts = { day: 'numeric', month: 'short' }
  if (date.getFullYear() !== today.getFullYear()) opts.year = 'numeric'
  return date.toLocaleDateString('ru-RU', opts)
}

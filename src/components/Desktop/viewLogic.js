import { useState } from 'react'
import { localToday, dateToLocalString } from '../../utils/dateUtils'
import { byOrder } from '../../utils/order'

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

/** Внутри дня: сначала задачи со временем (по времени), потом остальные */
export const byTime = (a, b) => {
  if (a.dueTime !== b.dueTime) {
    if (!a.dueTime) return 1
    if (!b.dueTime) return -1
    return a.dueTime.localeCompare(b.dueTime)
  }
  return byCreated(a, b)
}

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

const DRAG_TYPES = { task: DRAG_TYPE, project: 'projectid' }

// Что сейчас перетаскивают: во время dragover данные dataTransfer
// недоступны, а для сортировки нужно знать id заранее
let dragItem = null // { kind: 'task' | 'project', id }

export function startDrag(e, kind, id) {
  dragItem = { kind, id }
  e.dataTransfer.setData(DRAG_TYPES[kind], id)
  e.dataTransfer.effectAllowed = 'move'
}

export function endDrag() { dragItem = null }

export function startTaskDrag(e, taskId) { startDrag(e, 'task', taskId) }

/**
 * Сброс для сортировки: подсветка линией сверху/снизу элемента.
 * accepts(id) — можно ли сюда положить; onDrop(id, after).
 * Возвращает ['before' | 'after' | null, props].
 */
export function useReorderDrop(kind, accepts, onDrop) {
  const [pos, setPos] = useState(null)
  const fits = () => dragItem && dragItem.kind === kind && accepts(dragItem.id)
  const props = {
    onDragOver: (e) => {
      if (!fits()) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const r = e.currentTarget.getBoundingClientRect()
      const p = e.clientY > r.top + r.height / 2 ? 'after' : 'before'
      if (p !== pos) setPos(p)
    },
    onDragLeave: (e) => {
      if (e.currentTarget.contains(e.relatedTarget)) return
      setPos(null)
    },
    onDrop: (e) => {
      const p = pos
      setPos(null)
      if (!p || !fits()) return
      e.preventDefault()
      const id = dragItem.id
      dragItem = null
      onDrop(id, p === 'after')
    },
  }
  return [pos, props]
}

/** Объединить обработчики drag & drop двух хуков */
export function mergeDropProps(a, b) {
  const both = name => e => { a[name](e); b[name](e) }
  return { onDragOver: both('onDragOver'), onDragLeave: both('onDragLeave'), onDrop: both('onDrop') }
}

// ---- Сортировка списков задач ----

export const SORT_MODES = [
  { id: 'manual', label: 'Произвольно' },
  { id: 'date', label: 'По дате' },
  { id: 'tags', label: 'По тэгам' },
]

/** Разделы, где можно выбрать сортировку */
export const SORTABLE_VIEWS = ['inbox', 'today', 'noproject', 'someday', 'project', 'tag']

const SORT_KEY = 'tasks_app_sort'

const sortKey = view => view.type === 'project' ? 'project:' + view.projectId
  : view.type === 'tag' ? 'tag:' + String(view.tag).toLowerCase()
  : view.type

function loadSorts() {
  try { return JSON.parse(localStorage.getItem(SORT_KEY)) || {} } catch { return {} }
}

/** Сортировка раздела (своя у каждого раздела, проекта и тэга) */
export function useSortMode(view) {
  const [sorts, setSorts] = useState(loadSorts)
  const key = sortKey(view)
  const mode = SORT_MODES.some(m => m.id === sorts[key]) ? sorts[key] : 'manual'
  const setMode = (m) => {
    const next = { ...loadSorts(), [key]: m }
    if (m === 'manual') delete next[key]
    localStorage.setItem(SORT_KEY, JSON.stringify(next))
    setSorts(next)
  }
  return [mode, setMode]
}

/** Первый по алфавиту тэг задачи (кроме exclude) */
export function firstTag(t, exclude) {
  const ex = exclude ? String(exclude).toLowerCase() : null
  return (t.tags || [])
    .filter(x => x.toLowerCase() !== ex)
    .sort((a, b) => a.localeCompare(b, 'ru', { sensitivity: 'base' }))[0] || null
}

/** Сравнение задач для выбранной сортировки */
export function sortComparator(mode, view) {
  if (mode === 'date') {
    return (a, b) => {
      if (a.dueDate !== b.dueDate) {
        if (!a.dueDate) return 1
        if (!b.dueDate) return -1
        return a.dueDate.localeCompare(b.dueDate)
      }
      if (a.dueTime !== b.dueTime) {
        if (!a.dueTime) return 1
        if (!b.dueTime) return -1
        return a.dueTime.localeCompare(b.dueTime)
      }
      return byOrder(a, b)
    }
  }
  if (mode === 'tags') {
    const exclude = view.type === 'tag' ? view.tag : null
    return (a, b) => {
      const ta = firstTag(a, exclude), tb = firstTag(b, exclude)
      if ((ta || '').toLowerCase() !== (tb || '').toLowerCase()) {
        if (!ta) return 1
        if (!tb) return -1
        return ta.localeCompare(tb, 'ru', { sensitivity: 'base' })
      }
      return byOrder(a, b)
    }
  }
  return byOrder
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

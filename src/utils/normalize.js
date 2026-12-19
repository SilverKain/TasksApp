/**
 * Приведение данных из Firestore к ожидаемому формату.
 * Старые записи, импорт из JSON или частичные записи
 * могут содержать поля другого типа — интерфейс не должен
 * от этого падать.
 */
import { dateToLocalString } from './dateUtils'
import { normalizeRepeat } from './repeat'

// missed — прошедший повтор, который так и не сделали
const STATUSES = ['todo', 'in-progress', 'done', 'missed']

// Timestamp Firestore, Date, число или строка → Date | null
function toDate(v) {
  if (!v) return null
  if (typeof v.toDate === 'function') return v.toDate()
  if (v instanceof Date) return v
  if (typeof v === 'number') return new Date(v)
  if (typeof v === 'object' && typeof v.seconds === 'number') {
    return new Date(v.seconds * 1000)
  }
  return null
}

function toText(v) {
  if (typeof v === 'string') return v
  if (v == null) return ''
  return String(v)
}

// Дата задачи → 'YYYY-MM-DD' | null
function toDueDate(v) {
  if (typeof v === 'string') {
    return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null
  }
  const d = toDate(v)
  return d && !isNaN(d) ? dateToLocalString(d) : null
}

// Дата создания → ISO-строка | ''
function toIso(v) {
  if (typeof v === 'string') return v
  const d = toDate(v)
  return d && !isNaN(d) ? d.toISOString() : ''
}

function toLinks(v) {
  const list = Array.isArray(v) ? v : (v ? [v] : [])
  return list
    .map(l => (l && typeof l === 'object' ? l.url || l.href || '' : toText(l)))
    .filter(Boolean)
}

// Тэги: непустые строки без «#», без повторов (регистр не важен)
export function cleanTag(v) {
  return toText(v).replace(/^#+/, '').replace(/,/g, ' ').trim().replace(/\s+/g, ' ')
}
function toTags(v) {
  const seen = new Set()
  return (Array.isArray(v) ? v : []).map(cleanTag).filter(t => {
    const key = t.toLowerCase()
    if (!t || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const toOrder = v => (typeof v === 'number' && isFinite(v) ? v : null)

const toId = v => (v == null || v === '' ? null : String(v))

export function normalizeTask(t) {
  return {
    ...t,
    id: String(t.id),
    title: toText(t.title),
    description: toText(t.description),
    notes: toText(t.notes),
    links: toLinks(t.links),
    tags: toTags(t.tags),
    projectId: toId(t.projectId),
    dueDate: toDueDate(t.dueDate),
    status: STATUSES.includes(t.status) ? t.status : 'todo',
    type: t.type === 'note' ? 'note' : 'task',
    archived: !!t.archived,
    someday: !!t.someday,
    deleted: !!t.deleted,
    // Скрытая: текст лежит в enc в зашифрованном виде (utils/secret.js)
    hidden: !!t.hidden && !!t.enc,
    locked: false,
    repeat: t.type === 'note' ? null : normalizeRepeat(t.repeat),
    createdAt: toIso(t.createdAt),
    order: toOrder(t.order),
    // Время срока 'HH:MM' — только вместе с датой
    dueTime: typeof t.dueTime === 'string' && /^\d{2}:\d{2}$/.test(t.dueTime) && toDueDate(t.dueDate) && t.type !== 'note'
      ? t.dueTime : null,
  }
}

export function normalizeProject(p) {
  return {
    ...p,
    id: String(p.id),
    title: toText(p.title),
    parentId: toId(p.parentId) === String(p.id) ? null : toId(p.parentId),
    order: toOrder(p.order),
  }
}

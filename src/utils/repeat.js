/**
 * Повторяющиеся задачи.
 * task.repeat = null | { type, days }
 *   type: 'daily' | 'weekly' | 'yearly' | 'weekdays'
 *   days: номера дней недели как у Date.getDay() (0 — вс, 1 — пн … 6 — сб),
 *         используются только для 'weekdays'
 */
import { dateToLocalString } from './dateUtils'

export const REPEAT_TYPES = [
  { value: '', label: 'Не повторять' },
  { value: 'daily', label: 'Ежедневно' },
  { value: 'weekly', label: 'Еженедельно' },
  { value: 'yearly', label: 'Ежегодно' },
  { value: 'weekdays', label: 'По дням недели' },
]

/** Дни недели в порядке пн…вс */
export const WEEK = [
  { day: 1, label: 'Пн' },
  { day: 2, label: 'Вт' },
  { day: 3, label: 'Ср' },
  { day: 4, label: 'Чт' },
  { day: 5, label: 'Пт' },
  { day: 6, label: 'Сб' },
  { day: 0, label: 'Вс' },
]

const TYPES = ['daily', 'weekly', 'yearly', 'weekdays']

const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const plusDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)

/** Данные из Firestore / импорта → корректный repeat или null */
export function normalizeRepeat(r) {
  if (!r || typeof r !== 'object' || !TYPES.includes(r.type)) return null
  const days = Array.isArray(r.days)
    ? [...new Set(r.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : []
  if (r.type === 'weekdays' && days.length === 0) return null
  return { type: r.type, days }
}

/** Подходит ли день под повтор (anchor — дата задачи, от неё берётся день недели/года) */
function matches(repeat, date, anchor) {
  switch (repeat.type) {
    case 'daily': return true
    case 'weekly': return date.getDay() === anchor.getDay()
    case 'weekdays': return repeat.days.includes(date.getDay())
    case 'yearly': {
      if (date.getMonth() !== anchor.getMonth()) return false
      // 29 февраля в невисокосный год — 28-го
      const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
      return date.getDate() === Math.min(anchor.getDate(), last)
    }
    default: return false
  }
}

/** Первый подходящий день, начиная с from (включительно) */
function findFrom(repeat, from, anchor) {
  if (repeat.type === 'yearly') {
    for (let y = from.getFullYear(); y <= from.getFullYear() + 1; y++) {
      const last = new Date(y, anchor.getMonth() + 1, 0).getDate()
      const d = new Date(y, anchor.getMonth(), Math.min(anchor.getDate(), last))
      if (d >= from) return d
    }
  }
  for (let i = 0; i < 7; i++) {
    const d = plusDays(from, i)
    if (matches(repeat, d, anchor)) return d
  }
  return from
}

/**
 * Дата следующего повтора после выполнения.
 * Считается от более поздней из дат: срок задачи или сегодня —
 * просроченная ежедневная задача переезжает на завтра, а не на «вчера + 1».
 */
export function nextRepeatDate(repeat, dueDate, today) {
  const anchor = parse(dueDate || today)
  const base = dueDate && dueDate > today ? dueDate : today
  return dateToLocalString(findFrom(repeat, plusDays(parse(base), 1), anchor))
}

/**
 * Дата следующего повтора при смене дня: ближайший подходящий день
 * после срока задачи, но не раньше сегодняшнего —
 * пропущенные дни не накапливаются.
 */
export function upcomingRepeatDate(repeat, dueDate, today) {
  const anchor = parse(dueDate)
  const afterDue = dateToLocalString(plusDays(anchor, 1))
  const from = afterDue > today ? afterDue : today
  return dateToLocalString(findFrom(repeat, parse(from), anchor))
}

/**
 * Срок задачи при включении/изменении повтора:
 * текущий срок, если он подходит, иначе ближайший подходящий день с сегодня.
 */
export function alignDueDate(repeat, dueDate, today) {
  const anchor = parse(dueDate || today)
  if (dueDate && matches(repeat, parse(dueDate), anchor)) return dueDate
  return dateToLocalString(findFrom(repeat, parse(today), anchor))
}

/** Сокращение для списка: Д, Н, Г или дни через запятую (Пн, Ср, Пт) */
export function repeatShort(repeat) {
  if (!repeat) return ''
  if (repeat.type === 'daily') return 'Д'
  if (repeat.type === 'weekly') return 'Н'
  if (repeat.type === 'yearly') return 'Г'
  const days = WEEK.filter(w => repeat.days.includes(w.day))
  if (days.length === 7) return 'Д'
  return days.map(w => w.label).join(', ')
}

/** Подпись для подсказки */
export function repeatLabel(repeat) {
  if (!repeat) return ''
  if (repeat.type === 'weekdays') {
    const days = WEEK.filter(w => repeat.days.includes(w.day))
    if (days.length === 7) return 'ежедневно'
    if (days.length === 5 && !repeat.days.includes(0) && !repeat.days.includes(6)) return 'по будням'
    return days.map(w => w.label.toLowerCase()).join(', ')
  }
  return REPEAT_TYPES.find(t => t.value === repeat.type).label.toLowerCase()
}

import React, { useState } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import TaskRow from './TaskRow'
import { isOpen, byCreated, byTime, parseDay, addDays, dayStr, useTaskDrop } from './viewLogic'

const DAYS_AHEAD = 14

function DayGroup({ date, title, tasks, tone }) {
  const { addTask, updateTask } = useTaskContext()
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const [over, dropProps] = useTaskDrop(id => date && updateTask(id, { dueDate: date, someday: false }))

  const submit = (e) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) { setAdding(false); return }
    addTask({ title: t, dueDate: date }, { open: false })
    setText('')
  }

  return (
    <section className={`d-day ${over ? 'd-day--drop' : ''}`} {...(date ? dropProps : {})}>
      <div className={`d-day__head ${tone ? `d-day__head--${tone}` : ''}`}>
        {title}
        {date && (
          <button className="d-icon-btn d-icon-btn--sm d-day__add" title="Добавить задачу на этот день" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />
          </button>
        )}
      </div>
      {tasks.map(t => <TaskRow key={t.id} task={t} showProject showDate={!date} />)}
      {adding && (
        <form className="d-day__form" onSubmit={submit}>
          <input
            autoFocus
            value={text}
            placeholder="Новая задача — Enter"
            onChange={e => setText(e.target.value)}
            onBlur={() => !text.trim() && setAdding(false)}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setText(''); setAdding(false) } }}
          />
        </form>
      )}
    </section>
  )
}

function dayTitle(date, index, todayDate) {
  const d = parseDay(date)
  const weekday = d.toLocaleDateString('ru-RU', { weekday: 'long' })
  const sameMonth = d.getMonth() === todayDate.getMonth() && d.getFullYear() === todayDate.getFullYear()
  const dayLabel = sameMonth ? d.getDate() : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
  const rel = index === 0 ? 'сегодня' : index === 1 ? 'завтра' : null
  return (
    <span className={`d-day__title ${index === 0 ? 'd-day__title--today' : ''}`}>
      <b>{dayLabel}</b> <span className="d-day__weekday">{weekday}{rel && ','}</span>
      {rel && <b> {rel}</b>}
    </span>
  )
}

export default function PlansView() {
  const { activeTasks } = useTaskContext()
  const today = localToday()
  const todayDate = parseDay(today)

  const dated = activeTasks.filter(t => t.type !== 'note' && t.dueDate)
  const sortDay = (list) => [...list.filter(isOpen).sort(byTime), ...list.filter(t => !isOpen(t)).sort(byCreated)]

  const overdue = dated.filter(t => t.dueDate < today && isOpen(t))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))

  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => dayStr(addDays(todayDate, i)))
  const lastDay = days[days.length - 1]
  const laterDates = [...new Set(dated.filter(t => t.dueDate > lastDay).map(t => t.dueDate))].sort()

  return (
    <div className="d-plans">
      {overdue.length > 0 && (
        <DayGroup title={<span className="d-day__title">Просрочено</span>} tone="danger" tasks={overdue} />
      )}
      {days.map((date, i) => (
        <DayGroup
          key={date}
          date={date}
          title={dayTitle(date, i, todayDate)}
          tasks={sortDay(dated.filter(t => t.dueDate === date))}
        />
      ))}
      {laterDates.length > 0 && <div className="d-group__title d-plans__later">Позже</div>}
      {laterDates.map(date => (
        <DayGroup
          key={date}
          date={date}
          title={dayTitle(date, -1, todayDate)}
          tasks={sortDay(dated.filter(t => t.dueDate === date))}
        />
      ))}
    </div>
  )
}

import React, { useState } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { localToday } from '../../utils/dateUtils'
import Icon from '../Desktop/Icons'
import TaskRow from '../Desktop/TaskRow'
import { isOpen, byCreated, byTime, addDays, dayStr, parseDay } from '../Desktop/viewLogic'

const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']

/** Календарь на телефоне: месяц с точками + задачи выбранного дня */
export default function MobileCalendar() {
  const { activeTasks, addTask } = useTaskContext()
  const today = localToday()
  const [selected, setSelected] = useState(today)
  const [month, setMonth] = useState(() => {
    const d = parseDay(today)
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  const byDate = {}
  activeTasks
    .filter(t => t.type !== 'note' && t.dueDate)
    .forEach(t => { (byDate[t.dueDate] ||= []).push(t) })

  const offset = (month.getDay() + 6) % 7
  const start = addDays(month, -offset)
  const weeks = Math.ceil((offset + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7)
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))

  const shift = (n) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1))
  const goToday = () => {
    const d = parseDay(today)
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
    setSelected(today)
  }

  const name = month.toLocaleDateString('ru-RU', { month: 'long' })
  const list = byDate[selected] || []
  const sorted = [...list.filter(isOpen).sort(byTime), ...list.filter(t => !isOpen(t)).sort(byCreated)]

  return (
    <div className="m-cal">
      <div className="m-cal__bar">
        <span className="m-cal__month">{name[0].toUpperCase() + name.slice(1)} {month.getFullYear()}</span>
        <button className="d-icon-btn" onClick={() => shift(-1)} title="Предыдущий месяц"><Icon name="left" /></button>
        <button className="d-btn d-btn--ghost d-btn--sm" onClick={goToday}>Сегодня</button>
        <button className="d-icon-btn" onClick={() => shift(1)} title="Следующий месяц"><Icon name="right" /></button>
      </div>
      <div className="m-cal__grid">
        {WEEKDAYS.map(w => <span key={w} className="m-cal__wd">{w}</span>)}
        {cells.map(d => {
          const s = dayStr(d)
          const count = (byDate[s] || []).filter(isOpen).length
          return (
            <button
              key={s}
              className={[
                'm-cal__day',
                d.getMonth() !== month.getMonth() ? 'm-cal__day--out' : '',
                s === today ? 'm-cal__day--today' : '',
                s === selected ? 'm-cal__day--selected' : '',
              ].join(' ')}
              onClick={() => setSelected(s)}
            >
              {d.getDate()}
              {count > 0 && <i className="m-cal__dot" />}
            </button>
          )
        })}
      </div>

      <div className="m-cal__list">
        <div className="d-group__title">
          {parseDay(selected).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' })}
          <button className="d-icon-btn d-icon-btn--sm m-cal__add" onClick={() => addTask({ dueDate: selected })} title="Задача на этот день">
            <Icon name="plus" size={16} />
          </button>
        </div>
        {sorted.length === 0
          ? <p className="d-muted m-cal__empty">Задач нет</p>
          : sorted.map(t => <TaskRow key={t.id} task={t} showProject showDate={false} />)}
      </div>
    </div>
  )
}

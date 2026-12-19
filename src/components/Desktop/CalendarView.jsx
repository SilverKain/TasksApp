import React, { useState } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import { isOpen, byCreated, byTime, addDays, dayStr, startTaskDrag, useTaskDrop } from './viewLogic'

const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс']

function CalendarCell({ date, inMonth, isToday, weekend, tasks }) {
  const { addTask, updateTask, selectedTaskId, setSelectedTaskId, toggleTaskDone } = useTaskContext()
  const [over, dropProps] = useTaskDrop(id => updateTask(id, { dueDate: date, someday: false }))
  const dayNum = Number(date.slice(8))

  return (
    <div
      className={[
        'd-cal__cell',
        inMonth ? '' : 'd-cal__cell--out',
        isToday ? 'd-cal__cell--today' : '',
        weekend ? 'd-cal__cell--weekend' : '',
        over ? 'd-cal__cell--drop' : '',
      ].join(' ')}
      onDoubleClick={e => {
        // Двойной клик по пустому месту — новая задача на этот день
        if (e.target === e.currentTarget || e.target.classList.contains('d-cal__num')) {
          addTask({ dueDate: date })
        }
      }}
      title="Двойной клик — новая задача"
      {...dropProps}
    >
      <span className="d-cal__num">{dayNum}</span>
      <div className="d-cal__tasks">
        {tasks.map(t => (
          <div
            key={t.id}
            className={`d-cal__task ${t.status === 'done' ? 'd-cal__task--done' : ''} ${t.status === 'missed' ? 'd-cal__task--missed' : ''} ${selectedTaskId === t.id ? 'd-cal__task--selected' : ''}`}
            onClick={() => setSelectedTaskId(t.id)}
            onDoubleClick={e => e.stopPropagation()}
            draggable
            onDragStart={e => startTaskDrag(e, t.id)}
            title={t.title}
          >
            <button
              className={`d-cal__dot ${t.status === 'done' ? 'd-cal__dot--done' : ''} ${t.status === 'missed' ? 'd-cal__dot--missed' : ''}`}
              onClick={e => { e.stopPropagation(); toggleTaskDone(t.id) }}
              title={t.status === 'done' ? 'Отметить невыполненной' : 'Отметить выполненной'}
            />
            <span className="d-cal__task-title">{t.dueTime && <span className="d-cal__task-time">{t.dueTime}</span>}{t.title || 'Без названия'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function CalendarView() {
  const { activeTasks } = useTaskContext()
  const today = localToday()
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  // Сетка 6 недель, начиная с понедельника
  const offset = (month.getDay() + 6) % 7
  const start = addDays(month, -offset)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))

  const byDate = {}
  activeTasks
    .filter(t => t.type !== 'note' && t.dueDate)
    .forEach(t => { (byDate[t.dueDate] ||= []).push(t) })

  const shift = (n) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1))
  const goToday = () => {
    const d = new Date()
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }

  const monthName = month.toLocaleDateString('ru-RU', { month: 'long' })
  const monthLabel = monthName[0].toUpperCase() + monthName.slice(1) + ' ' + month.getFullYear()

  return (
    <div className="d-cal">
      <div className="d-cal__bar">
        <span className="d-cal__month">{monthLabel}</span>
        <div className="d-cal__nav">
          <button className="d-icon-btn" onClick={() => shift(-1)} title="Предыдущий месяц"><Icon name="left" /></button>
          <button className="d-btn d-btn--ghost" onClick={goToday}>Сегодня</button>
          <button className="d-icon-btn" onClick={() => shift(1)} title="Следующий месяц"><Icon name="right" /></button>
        </div>
      </div>
      <div className="d-cal__grid">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`d-cal__wd ${i >= 5 ? 'd-cal__wd--weekend' : ''}`}>{w}</div>
        ))}
        {cells.map((d, i) => {
          const date = dayStr(d)
          const list = byDate[date] || []
          const sorted = [...list.filter(isOpen).sort(byTime), ...list.filter(t => !isOpen(t)).sort(byCreated)]
          return (
            <CalendarCell
              key={date}
              date={date}
              inMonth={d.getMonth() === month.getMonth()}
              isToday={date === today}
              weekend={i % 7 >= 5}
              tasks={sorted}
            />
          )
        })}
      </div>
    </div>
  )
}

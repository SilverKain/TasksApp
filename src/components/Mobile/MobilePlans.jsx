import React, { useState, useEffect, useRef } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { localToday } from '../../utils/dateUtils'
import Icon from '../Desktop/Icons'
import TaskRow from '../Desktop/TaskRow'
import { isOpen, byCreated, byTime, parseDay, addDays, dayStr } from '../Desktop/viewLogic'

const DAYS = 14
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const SHORT_WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const mondayOf = (date) => addDays(date, -((date.getDay() + 6) % 7))

function capitalize(s) { return s[0].toUpperCase() + s.slice(1) }

function DayGroup({ date, today, tasks, collapsed, onToggle, groupRef }) {
  const d = parseDay(date)
  const diff = Math.round((d - parseDay(today)) / 86400000)
  const rel = diff === 0 ? 'сегодня' : diff === 1 ? 'завтра' : diff === -1 ? 'вчера' : null
  const open = tasks.filter(isOpen).length

  return (
    <section className="m-day" ref={groupRef}>
      <button className={`m-day__head ${diff === 0 ? 'm-day__head--today' : ''}`} onClick={onToggle} disabled={!tasks.length}>
        <span className="m-day__num">{d.getDate()}</span>
        {rel && <b className="m-day__rel">{rel}</b>}
        <span className="m-day__wd">{SHORT_WD[d.getDay()]}</span>
        {tasks.length > 0 && (
          <>
            <span className="m-day__count">{open || ''}</span>
            <Icon name={collapsed ? 'right' : 'down'} size={18} className="d-muted" />
          </>
        )}
      </button>
      {!collapsed && tasks.map(t => <TaskRow key={t.id} task={t} showProject showDate={false} />)}
    </section>
  )
}

/** Планы на телефоне: полоса недели + список дней */
export default function MobilePlans({ day, onDayChange }) {
  const { activeTasks } = useTaskContext()
  const today = localToday()
  const selected = day || today
  const [week, setWeek] = useState(() => mondayOf(parseDay(selected)))
  const [collapsed, setCollapsed] = useState(() => new Set())
  const refs = useRef({})
  const touch = useRef(null)

  const dated = activeTasks.filter(t => t.type !== 'note' && t.dueDate)
  const byDate = {}
  dated.forEach(t => { (byDate[t.dueDate] ||= []).push(t) })
  const sortDay = (list = []) => [...list.filter(isOpen).sort(byTime), ...list.filter(t => !isOpen(t)).sort(byCreated)]

  // Список начинается с сегодня; если выбран прошедший день — с него
  const start = selected < today ? selected : today
  const days = Array.from({ length: DAYS }, (_, i) => dayStr(addDays(parseDay(start), i)))
  const lastDay = days[days.length - 1]
  if (selected > lastDay) {
    // Выбран день дальше двух недель — показываем и его неделю
    const extra = mondayOf(parseDay(selected))
    for (let i = 0; i < 7; i++) {
      const s = dayStr(addDays(extra, i))
      if (s > lastDay && !days.includes(s)) days.push(s)
    }
  }
  const overdue = start === today
    ? dated.filter(t => t.dueDate < today && isOpen(t)).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    : []

  // Прокрутка к выбранному дню (кроме первого показа)
  const prevSelected = useRef(selected)
  useEffect(() => {
    if (prevSelected.current === selected) return
    prevSelected.current = selected
    refs.current[selected]?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [selected])

  const pick = (date) => onDayChange(date)

  const shiftWeek = (n) => setWeek(w => addDays(w, n * 7))

  const toggle = (date) => setCollapsed(prev => {
    const next = new Set(prev)
    next.has(date) ? next.delete(date) : next.add(date)
    return next
  })

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i))
  const monthLabel = capitalize(weekDays[3].toLocaleDateString('ru-RU', { month: 'long' })) + ' ' + weekDays[3].getFullYear()

  return (
    <div className="m-plans">
      <div className="m-week">
        <div className="m-week__bar">
          <label className="m-week__month">
            {monthLabel}
            <Icon name="down" size={18} />
            {/* Выбор любой даты — системный календарь */}
            <input
              type="date"
              value={selected}
              onChange={e => {
                if (!e.target.value) return
                pick(e.target.value)
                setWeek(mondayOf(parseDay(e.target.value)))
              }}
            />
          </label>
          <button className="d-icon-btn" onClick={() => shiftWeek(-1)} title="Предыдущая неделя"><Icon name="left" /></button>
          <button className="d-icon-btn" onClick={() => shiftWeek(1)} title="Следующая неделя"><Icon name="right" /></button>
        </div>
        <div
          className="m-week__days"
          onTouchStart={e => { touch.current = e.touches[0].clientX }}
          onTouchEnd={e => {
            if (touch.current == null) return
            const dx = e.changedTouches[0].clientX - touch.current
            touch.current = null
            if (Math.abs(dx) > 50) shiftWeek(dx < 0 ? 1 : -1)
          }}
        >
          {weekDays.map((d, i) => {
            const s = dayStr(d)
            const has = (byDate[s] || []).some(isOpen)
            return (
              <button
                key={s}
                className={`m-week__day ${s === selected ? 'm-week__day--selected' : ''} ${s < today ? 'm-week__day--past' : ''}`}
                onClick={() => pick(s)}
              >
                <span className="m-week__wd">{WEEKDAYS[i]}</span>
                <span className="m-week__num">{d.getDate()}{has && <i className="m-week__dot" />}</span>
              </button>
            )
          })}
        </div>
      </div>

      {overdue.length > 0 && (
        <section className="m-day">
          <div className="m-day__head m-day__head--danger">Просрочено</div>
          {overdue.map(t => <TaskRow key={t.id} task={t} showProject />)}
        </section>
      )}
      {days.map(date => (
        <DayGroup
          key={date}
          date={date}
          today={today}
          tasks={sortDay(byDate[date])}
          collapsed={collapsed.has(date)}
          onToggle={() => toggle(date)}
          groupRef={el => { refs.current[date] = el }}
        />
      ))}
    </div>
  )
}

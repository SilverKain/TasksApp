import React, { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { getProjectOptions, getProjectPathString } from '../../utils/projectUtils'
import { formatDate, localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import { CheckBox } from './TaskRow'
import { addDays, dayStr, parseDay, shortDate } from './viewLogic'

const STATUSES = [
  { value: 'todo', label: 'Ждёт' },
  { value: 'in-progress', label: 'В работе' },
  { value: 'done', label: 'Готово' },
]

/** textarea, растущая по высоте содержимого */
const AutoText = React.forwardRef(function AutoText({ value, className = '', ...props }, ref) {
  const inner = useRef(null)
  const el = ref || inner
  useLayoutEffect(() => {
    const t = el.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = t.scrollHeight + 'px'
  }, [value, el])
  return <textarea ref={el} rows={1} value={value} className={`d-autotext ${className}`} {...props} />
})

export default function TaskPanel({ task, mobile = false }) {
  const {
    projects, updateTask, deleteTask, restoreTask, deleteTaskForever,
    setSelectedTaskId, newTaskId, setNewTaskId,
  } = useTaskContext()
  const [newLink, setNewLink] = useState('')
  const titleRef = useRef(null)
  const descRef = useRef(null)

  const isNote = task.type === 'note'
  const set = (changes) => updateTask(task.id, changes)

  // Новая задача — сразу в поле названия
  useEffect(() => {
    if (newTaskId === task.id) {
      titleRef.current?.focus()
      titleRef.current?.select()
      setNewTaskId(null)
    }
  }, [newTaskId, task.id, setNewTaskId])

  const today = localToday()
  const tomorrow = dayStr(addDays(parseDay(today), 1))
  const projectPath = getProjectPathString(task.projectId, projects)

  const addLink = (e) => {
    e.preventDefault()
    let url = newLink.trim()
    if (!url) return
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url
    set({ links: [...(task.links || []), url] })
    setNewLink('')
  }

  return (
    <aside className="d-panel">
      <div className="d-panel__top">
        {mobile && (
          <button className="d-icon-btn" title="Назад" onClick={() => setSelectedTaskId(null)}>
            <Icon name="left" />
          </button>
        )}
        {!isNote ? <CheckBox task={task} size="lg" /> : <Icon name="note" size={20} className="d-muted" />}
        <span className="d-panel__crumb">
          {isNote ? 'Заметка' : 'Задача'}
          {' · '}
          {projectPath || (!task.dueDate && !task.someday ? 'Входящие' : 'Без проекта')}
        </span>
        {!task.deleted && !task.archived && (
          <button className="d-icon-btn" title="В архив" onClick={() => { set({ archived: true }); setSelectedTaskId(null) }}>
            <Icon name="box" />
          </button>
        )}
        {!task.deleted && (
          <button className="d-icon-btn d-icon-btn--danger" title="Удалить в корзину" onClick={() => deleteTask(task.id)}>
            <Icon name="trash" />
          </button>
        )}
        {!mobile && (
          <button className="d-icon-btn" title="Закрыть (Esc)" onClick={() => setSelectedTaskId(null)}>
            <Icon name="x" />
          </button>
        )}
      </div>

      {task.deleted && (
        <div className="d-banner d-banner--danger">
          <span>В корзине</span>
          <button className="d-btn d-btn--sm" onClick={() => restoreTask(task.id)}>
            <Icon name="restore" size={14} /> Восстановить
          </button>
          <button
            className="d-btn d-btn--sm d-btn--danger"
            onClick={() => window.confirm('Удалить навсегда? Это нельзя отменить.') && deleteTaskForever(task.id)}
          >
            Удалить навсегда
          </button>
        </div>
      )}
      {task.archived && !task.deleted && (
        <div className="d-banner">
          <span>В архиве</span>
          <button className="d-btn d-btn--sm" onClick={() => set({ archived: false })}>
            <Icon name="restore" size={14} /> Вернуть из архива
          </button>
        </div>
      )}

      <div className="d-panel__body">
        <AutoText
          ref={titleRef}
          className={`d-panel__title ${task.status === 'done' && !isNote ? 'd-panel__title--done' : ''}`}
          value={task.title}
          placeholder={isNote ? 'Название заметки' : 'Название задачи'}
          onChange={e => set({ title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); descRef.current?.focus() }
          }}
        />

        <div className="d-props">
          {!isNote && (
            <>
              <span className="d-props__label"><Icon name="plans" size={16} /> Дата</span>
              <div className="d-props__value">
                <input
                  type="date"
                  className="d-input"
                  value={task.dueDate || ''}
                  onChange={e => set({ dueDate: e.target.value || null, ...(e.target.value ? { someday: false } : {}) })}
                />
                {task.dueDate !== today && (
                  <button className="d-chip d-chip--btn" onClick={() => set({ dueDate: today, someday: false })}>Сегодня</button>
                )}
                {task.dueDate !== tomorrow && (
                  <button className="d-chip d-chip--btn" onClick={() => set({ dueDate: tomorrow, someday: false })}>Завтра</button>
                )}
                {task.dueDate && (
                  <button className="d-icon-btn d-icon-btn--sm" title="Убрать дату" onClick={() => set({ dueDate: null })}>
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
            </>
          )}

          <span className="d-props__label"><Icon name="folder" size={16} /> Проект</span>
          <div className="d-props__value">
            <select
              className="d-input d-input--grow"
              value={task.projectId || ''}
              onChange={e => set({ projectId: e.target.value || null })}
            >
              <option value="">— Без проекта —</option>
              {getProjectOptions(projects).map(p => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>

          {!isNote && (
            <>
              <span className="d-props__label"><Icon name="flag" size={16} /> Статус</span>
              <div className="d-props__value">
                <div className="d-segmented d-segmented--sm">
                  {STATUSES.map(s => (
                    <button
                      key={s.value}
                      className={task.status === s.value ? 'active' : ''}
                      onClick={() => set({ status: s.value })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <span className="d-props__label"><Icon name="someday" size={16} /> Когда-нибудь</span>
              <div className="d-props__value">
                <button
                  className={`d-switch ${task.someday ? 'd-switch--on' : ''}`}
                  role="switch"
                  aria-checked={task.someday}
                  onClick={() => set(task.someday ? { someday: false } : { someday: true, dueDate: null })}
                />
                {task.someday && <span className="d-muted d-props__hint">без даты, в разделе «Когда-нибудь»</span>}
              </div>
            </>
          )}
        </div>

        <label className="d-field__label">Описание</label>
        <AutoText
          ref={descRef}
          className="d-field"
          value={task.description}
          placeholder="Добавьте описание…"
          onChange={e => set({ description: e.target.value })}
        />

        <label className="d-field__label">Ссылки</label>
        <div className="d-links">
          {(task.links || []).map((link, i) => (
            <div key={i} className="d-links__row">
              <Icon name="link" size={14} className="d-muted" />
              <a href={link} target="_blank" rel="noopener noreferrer">{link}</a>
              <button
                className="d-icon-btn d-icon-btn--sm"
                title="Удалить ссылку"
                onClick={() => set({ links: task.links.filter((_, j) => j !== i) })}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
          <form className="d-links__form" onSubmit={addLink}>
            <input
              className="d-input d-input--grow"
              value={newLink}
              onChange={e => setNewLink(e.target.value)}
              placeholder="https://…"
            />
            {newLink.trim() && <button type="submit" className="d-btn d-btn--sm">Добавить</button>}
          </form>
        </div>

        <label className="d-field__label">Заметки</label>
        <AutoText
          className="d-field d-field--notes"
          value={task.notes}
          placeholder="Заметки…"
          onChange={e => set({ notes: e.target.value })}
        />

        <div className="d-panel__footer d-muted">
          {task.createdAt && <>Создано {formatDate(task.createdAt)}</>}
          {!isNote && task.dueDate && <> · Срок: {shortDate(task.dueDate)}</>}
        </div>
      </div>
    </aside>
  )
}

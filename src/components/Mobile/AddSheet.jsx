import React, { useState } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { getProjectOptions } from '../../utils/projectUtils'
import { localToday } from '../../utils/dateUtils'
import Icon from '../Desktop/Icons'
import { addDays, dayStr, parseDay, shortDate } from '../Desktop/viewLogic'

/**
 * Нижняя панель добавления задачи (кнопка «+»).
 * После добавления поле очищается — можно ввести следующую.
 */
export default function AddSheet({ defaults, onClose }) {
  const { addTask, projects } = useTaskContext()
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(defaults.dueDate || null)
  const [projectId, setProjectId] = useState(defaults.projectId || '')
  const [added, setAdded] = useState(0)

  const today = localToday()
  const tomorrow = dayStr(addDays(parseDay(today), 1))

  const submit = (e) => {
    e.preventDefault()
    const t = title.trim()
    if (!t) { onClose(); return }
    addTask({
      ...defaults,
      title: t,
      dueDate,
      projectId: projectId || null,
      ...(dueDate ? { someday: false } : {}),
    }, { open: false })
    setTitle('')
    setAdded(n => n + 1)
  }

  const dateChip = (value, label) => (
    <button
      type="button"
      className={`m-sheet__chip ${dueDate === value ? 'm-sheet__chip--on' : ''}`}
      onClick={() => setDueDate(dueDate === value ? null : value)}
    >
      {label}
    </button>
  )

  return (
    <div className="m-sheet-backdrop" onClick={onClose}>
      <form className="m-sheet" onSubmit={submit} onClick={e => e.stopPropagation()}>
        <div className="m-sheet__row">
          <input
            autoFocus
            className="m-sheet__input"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder={added ? 'Ещё задача…' : 'Новая задача'}
            enterKeyHint="send"
          />
          <button type="submit" className="m-sheet__send" disabled={!title.trim()} title="Добавить">
            <Icon name="check" size={20} strokeWidth={2.6} />
          </button>
        </div>
        <div className="m-sheet__chips">
          {dateChip(today, 'Сегодня')}
          {dateChip(tomorrow, 'Завтра')}
          <label className={`m-sheet__chip ${dueDate && dueDate !== today && dueDate !== tomorrow ? 'm-sheet__chip--on' : ''}`}>
            <Icon name="plans" size={14} />
            {dueDate && dueDate !== today && dueDate !== tomorrow ? shortDate(dueDate) : 'Дата'}
            <input type="date" value={dueDate || ''} onChange={e => setDueDate(e.target.value || null)} />
          </label>
          <label className={`m-sheet__chip ${projectId ? 'm-sheet__chip--on' : ''}`}>
            <Icon name="folder" size={14} />
            <select value={projectId} onChange={e => setProjectId(e.target.value)}>
              <option value="">Без проекта</option>
              {getProjectOptions(projects).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
        </div>
        {added > 0 && <div className="m-sheet__done">Добавлено: {added}</div>}
      </form>
    </div>
  )
}

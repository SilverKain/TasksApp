import React from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { getProjectPathString } from '../../utils/projectUtils'
import { localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import { shortDate, startTaskDrag } from './viewLogic'
import { repeatLabel } from '../../utils/repeat'

export function CheckBox({ task, size = 'md' }) {
  const { toggleTaskDone } = useTaskContext()
  const done = task.status === 'done'
  const missed = task.status === 'missed'
  return (
    <button
      className={`d-check d-check--${size} ${done ? 'd-check--done' : ''} ${missed ? 'd-check--missed' : ''} ${task.status === 'in-progress' ? 'd-check--progress' : ''}`}
      onClick={e => { e.stopPropagation(); toggleTaskDone(task.id) }}
      title={done ? 'Отметить невыполненной' : missed ? 'Не выполнено — отметить выполненной' : 'Отметить выполненной'}
    >
      {done && <Icon name="check" size={size === 'sm' ? 10 : 12} strokeWidth={3.5} />}
      {missed && <Icon name="x" size={size === 'sm' ? 10 : 12} strokeWidth={3.5} />}
    </button>
  )
}

export default function TaskRow({ task, showProject = false, showDate = true, actions = null }) {
  const { selectedTaskId, setSelectedTaskId, projects } = useTaskContext()
  const isNote = task.type === 'note'
  const done = !isNote && task.status === 'done'
  const missed = !isNote && task.status === 'missed'
  const today = localToday()
  const overdue = !isNote && !done && !missed && task.dueDate && task.dueDate < today
  const projectName = showProject && task.projectId ? getProjectPathString(task.projectId, projects) : ''

  return (
    <div
      className={`d-row ${selectedTaskId === task.id ? 'd-row--selected' : ''} ${done ? 'd-row--done' : ''} ${missed ? 'd-row--missed' : ''}`}
      onClick={() => setSelectedTaskId(task.id)}
      draggable
      onDragStart={e => startTaskDrag(e, task.id)}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && setSelectedTaskId(task.id)}
    >
      {isNote
        ? <span className="d-row__note"><Icon name="note" size={16} /></span>
        : <CheckBox task={task} />}

      <span className="d-row__title">{task.title || <span className="d-muted">Без названия</span>}</span>

      <span className="d-row__meta">
        {(task.description || task.notes) && <Icon name="note" size={13} className="d-muted" />}
        {task.links?.length > 0 && <Icon name="link" size={13} className="d-muted" />}
        {task.status === 'in-progress' && <span className="d-chip d-chip--accent">в процессе</span>}
        {missed && <span className="d-chip d-chip--danger">не выполнено</span>}
        {!isNote && task.repeat && (
          <span className="d-chip" title={'Повтор: ' + repeatLabel(task.repeat)}><Icon name="repeat" size={12} /> {repeatLabel(task.repeat)}</span>
        )}
        {task.someday && <span className="d-chip"><Icon name="someday" size={12} /> когда-нибудь</span>}
        {projectName && <span className="d-chip"><Icon name="folder" size={12} /> {projectName}</span>}
        {showDate && !isNote && task.dueDate && (
          <span className={`d-chip ${overdue ? 'd-chip--danger' : task.dueDate === today ? 'd-chip--accent' : ''}`}>
            {shortDate(task.dueDate)}
          </span>
        )}
      </span>

      {actions && <span className="d-row__actions" onClick={e => e.stopPropagation()}>{actions}</span>}
    </div>
  )
}

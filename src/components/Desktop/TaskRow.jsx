import React from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { useNavigate } from '../../context/NavContext'
import { localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import { shortDate, startTaskDrag, endDrag } from './viewLogic'
import { repeatLabel, repeatShort } from '../../utils/repeat'

/** Тэг-чип: клик открывает все задачи с этим тэгом */
export function TagChip({ tag, onRemove }) {
  const navigate = useNavigate()
  const { setSelectedTaskId } = useTaskContext()
  return (
    <span
      className="d-chip d-chip--tag"
      role="button"
      title={`Все задачи с тэгом #${tag}`}
      onClick={e => {
        e.stopPropagation()
        if (!navigate) return
        setSelectedTaskId(null)
        navigate({ type: 'tag', tag })
      }}
    >
      #{tag}
      {onRemove && (
        <button
          className="d-chip__x"
          title="Убрать тэг"
          onClick={e => { e.stopPropagation(); onRemove() }}
        >
          <Icon name="x" size={11} />
        </button>
      )}
    </span>
  )
}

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

// showProject оставлен для совместимости: вместо проекта в строке показываются тэги
// eslint-disable-next-line no-unused-vars
export default function TaskRow({ task, showProject = false, showDate = true, actions = null, dropPos = null, dropProps = null }) {
  const { selectedTaskId, setSelectedTaskId } = useTaskContext()
  const isNote = task.type === 'note'
  const done = !isNote && task.status === 'done'
  const missed = !isNote && task.status === 'missed'
  const today = localToday()
  const overdue = !isNote && !done && !missed && task.dueDate && task.dueDate < today

  return (
    <div
      className={`d-row ${selectedTaskId === task.id ? 'd-row--selected' : ''} ${done ? 'd-row--done' : ''} ${missed ? 'd-row--missed' : ''} ${dropPos ? `d-row--drop-${dropPos}` : ''}`}
      onClick={() => setSelectedTaskId(task.id)}
      draggable
      onDragStart={e => startTaskDrag(e, task.id)}
      onDragEnd={endDrag}
      {...(dropProps || {})}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && setSelectedTaskId(task.id)}
    >
      {isNote
        ? <span className="d-row__note"><Icon name="note" size={16} /></span>
        : <CheckBox task={task} />}

      <span className="d-row__title">{task.title || <span className="d-muted">Без названия</span>}</span>

      <span className="d-row__meta">
        {task.hidden && <span title="Скрытая: текст хранится зашифрованным"><Icon name="lock" size={13} className="d-muted" /></span>}
        {(task.description || task.notes) && <Icon name="note" size={13} className="d-muted" />}
        {task.links?.length > 0 && <Icon name="link" size={13} className="d-muted" />}
        {task.status === 'in-progress' && <span className="d-chip d-chip--accent">в процессе</span>}
        {missed && <span className="d-chip d-chip--danger">не выполнено</span>}
        {!isNote && task.repeat && (
          <span className="d-chip" title={'Повтор: ' + repeatLabel(task.repeat)}><Icon name="repeat" size={12} /> {repeatShort(task.repeat)}</span>
        )}
        {task.someday && <span className="d-chip"><Icon name="someday" size={12} /> когда-нибудь</span>}
        {task.tags?.map(tag => <TagChip key={tag} tag={tag} />)}
        {showDate && !isNote && task.dueDate && (
          <span className={`d-chip ${overdue ? 'd-chip--danger' : task.dueDate === today ? 'd-chip--accent' : ''}`}>
            {shortDate(task.dueDate)}{task.dueTime && `, ${task.dueTime}`}
          </span>
        )}
        {!showDate && !isNote && task.dueTime && (
          <span className="d-chip"><Icon name="clock" size={12} /> {task.dueTime}</span>
        )}
      </span>

      {actions && <span className="d-row__actions" onClick={e => e.stopPropagation()}>{actions}</span>}
    </div>
  )
}

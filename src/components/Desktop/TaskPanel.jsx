import React, { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { getProjectPathString } from '../../utils/projectUtils'
import ProjectPicker from './ProjectPicker'
import { formatDate, localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import { CheckBox, TagChip } from './TaskRow'
import { cleanTag } from '../../utils/normalize'
import { addDays, dayStr, parseDay, shortDate } from './viewLogic'
import { REPEAT_TYPES, WEEK, alignDueDate } from '../../utils/repeat'
import useBackClose from '../Mobile/useBackClose'

const STATUSES = [
  { value: 'todo', label: 'Ждёт' },
  { value: 'in-progress', label: 'В работе' },
  { value: 'done', label: 'Готово' },
]
// Быстрый выбор времени
const TIME_PRESETS = [
  { label: 'Утро', time: '09:00' },
  { label: 'День', time: '12:00' },
  { label: 'Вечер', time: '18:00' },
]

// Ставится автоматически пропущенному повтору, вручную не выбирается
const MISSED = { value: 'missed', label: 'Не выполнено' }

/** Тэги задачи: Enter или запятая — добавить, Backspace в пустом поле — убрать последний */
function TagEditor({ tags, onChange }) {
  const { allTags } = useTaskContext()
  const [text, setText] = useState('')

  const add = (raw) => {
    const tag = cleanTag(raw)
    setText('')
    if (!tag || tags.some(t => t.toLowerCase() === tag.toLowerCase())) return
    // Если такой тэг уже есть у других задач — берём его написание
    const known = allTags.find(t => t.toLowerCase() === tag.toLowerCase())
    onChange([...tags, known || tag])
  }

  const suggestions = allTags.filter(t => !tags.some(x => x.toLowerCase() === t.toLowerCase()))

  return (
    <div className="d-tags">
      {tags.map(tag => (
        <TagChip key={tag} tag={tag} onRemove={() => onChange(tags.filter(t => t !== tag))} />
      ))}
      <input
        className="d-tags__input"
        value={text}
        list="d-tags-list"
        placeholder={tags.length ? '' : 'Добавить тэг'}
        onChange={e => {
          const v = e.target.value
          if (v.includes(',')) { v.split(',').forEach(add); return }
          setText(v)
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); add(text) }
          if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1))
          if (e.key === 'Escape' && text) { e.stopPropagation(); setText('') }
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id="d-tags-list">
        {suggestions.map(t => <option key={t} value={t} />)}
      </datalist>
    </div>
  )
}

/** textarea, растущая по высоте содержимого */
const AutoText = React.forwardRef(function AutoText({ value, className = '', ...props }, ref) {
  const inner = useRef(null)
  const el = ref || inner
  useLayoutEffect(() => {
    const t = el.current
    if (!t) return
    const fit = () => {
      t.style.height = 'auto'
      t.style.height = t.scrollHeight + 'px'
    }
    fit()
    // Ширина могла смениться (открытие панели, поворот экрана) —
    // тогда меняется и число строк
    let width = t.clientWidth
    const ro = new ResizeObserver(() => {
      if (t.clientWidth !== width) { width = t.clientWidth; fit() }
    })
    ro.observe(t)
    return () => ro.disconnect()
  }, [value, el])
  return <textarea ref={el} rows={1} value={value} className={`d-autotext ${className}`} {...props} />
})

/**
 * Телефон: описание и заметки показываются целиком, а по нажатию
 * открывается окно со всем текстом — там его удобно читать и править.
 */
function MobileTextField({ label, value, placeholder, readOnly, onChange, notes = false }) {
  const [open, setOpen] = useState(false)
  useBackClose(open, () => setOpen(false))
  return (
    <>
      <div
        className={`m-textprev ${notes ? 'm-textprev--notes' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
      >
        {value || <span className="d-muted">{placeholder}</span>}
      </div>
      {open && (
        <div className="m-textsheet-backdrop" onClick={e => e.target === e.currentTarget && setOpen(false)}>
          <div className="m-textsheet">
            <div className="m-textsheet__head">
              <span className="m-textsheet__title">{label}</span>
              <button className="d-btn d-btn--sm" onClick={() => setOpen(false)}>Готово</button>
            </div>
            <textarea
              autoFocus={!readOnly && !value}
              className="m-textsheet__input"
              value={value}
              placeholder={placeholder}
              readOnly={readOnly}
              onChange={e => onChange(e.target.value)}
            />
          </div>
        </div>
      )}
    </>
  )
}

export default function TaskPanel({ task, mobile = false }) {
  const {
    projects, archiveSections, updateTask, deleteTask, restoreTask, deleteTaskForever,
    setSelectedTaskId, newTaskId, setNewTaskId, toggleTaskDone, setTaskHidden, keyringLoaded,
  } = useTaskContext()
  const [newLink, setNewLink] = useState('')
  const titleRef = useRef(null)
  const descRef = useRef(null)

  const isNote = task.type === 'note'
  const set = (changes) => updateTask(task.id, changes)

  // Время без даты не бывает: если даты нет — ставим сегодня
  const setTime = (dueTime) => {
    if (dueTime && !task.dueDate) set({ dueTime, dueDate: localToday(), someday: false })
    else set({ dueTime })
  }

  // Новый повтор (null — выключить). Срок подстраивается под повтор,
  // «Когда-нибудь» с повтором несовместимо
  const setRepeat = (repeat) => {
    if (!repeat) { set({ repeat: null }); return }
    set({ repeat, someday: false, dueDate: alignDueDate(repeat, task.dueDate, localToday()) })
  }

  const changeRepeatType = (type) => {
    if (!type) { setRepeat(null); return }
    const weekday = parseDay(task.dueDate || localToday()).getDay()
    const days = type === 'weekdays' ? (task.repeat?.days?.length ? task.repeat.days : [weekday]) : []
    setRepeat({ type, days })
  }

  const toggleRepeatDay = (day) => {
    const cur = task.repeat.days
    const days = cur.includes(day) ? cur.filter(d => d !== day) : [...cur, day].sort()
    if (days.length === 0) return // хотя бы один день
    setRepeat({ type: 'weekdays', days })
  }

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
        {!task.deleted && (
          <button
            className="d-icon-btn"
            title={isNote ? 'Превратить в задачу' : 'Превратить в заметку'}
            onClick={() => set(isNote
              ? { type: 'task', status: 'todo' }
              // У заметки нет даты, статуса, повтора и «когда-нибудь»
              : { type: 'note', status: 'todo', dueDate: null, someday: false, repeat: null })}
          >
            <Icon name={isNote ? 'checkSquare' : 'note'} />
          </button>
        )}
        {!task.locked && (
          <button
            className={`d-icon-btn ${task.hidden ? 'd-icon-btn--on' : ''}`}
            title={task.hidden
              ? 'Скрытая: текст хранится зашифрованным. Нажмите, чтобы сделать обычной'
              : 'Сделать скрытой: текст будет храниться зашифрованным'}
            onClick={() => setTaskHidden(task.id, !task.hidden)}
          >
            <Icon name={task.hidden ? 'lock' : 'unlock'} />
          </button>
        )}
        {!task.deleted && !task.archived && (
          <button className="d-icon-btn" title={isNote ? 'В архив' : 'Завершить'} onClick={() => { set({ archived: true }); setSelectedTaskId(null) }}>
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
      {task.locked && (
        <div className="d-banner d-banner--danger">
          <span>
            {keyringLoaded
              ? 'Скрытую запись не удалось открыть — нет ключа. Данные не тронуты; восстановите ключ импортом резервной копии.'
              : 'Загрузка ключа…'}
          </span>
        </div>
      )}
      {task.archived && !task.deleted && (
        <div className="d-banner">
          <span>{isNote ? 'В архиве' : 'Завершено'}</span>
          <button
            className="d-btn d-btn--sm"
            onClick={() => set(isNote ? { archived: false, archiveSectionId: null } : { archived: false, status: 'todo' })}
          >
            <Icon name="restore" size={14} /> {isNote ? 'Вернуть из архива' : 'Снова начать'}
          </button>
        </div>
      )}

      <div className="d-panel__body">
        <AutoText
          ref={titleRef}
          className={`d-panel__title ${task.status === 'done' && !isNote ? 'd-panel__title--done' : ''}`}
          value={task.title}
          placeholder={isNote ? 'Название заметки' : 'Название задачи'}
          readOnly={task.locked}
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
                  <button className="d-icon-btn d-icon-btn--sm" title="Убрать дату" onClick={() => set({ dueDate: null, dueTime: null, repeat: null })}>
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>

              <span className="d-props__label"><Icon name="clock" size={16} /> Время</span>
              <div className="d-props__value">
                <input
                  type="time"
                  className="d-input"
                  value={task.dueTime || ''}
                  onChange={e => setTime(e.target.value || null)}
                />
                {TIME_PRESETS.map(p => (
                  <button
                    key={p.time}
                    className={`d-chip d-chip--btn ${task.dueTime === p.time ? 'd-chip--accent' : ''}`}
                    title={p.time}
                    onClick={() => setTime(p.time)}
                  >
                    {p.label}
                  </button>
                ))}
                {task.dueTime && (
                  <button className="d-icon-btn d-icon-btn--sm" title="Убрать время" onClick={() => setTime(null)}>
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
            </>
          )}

          {isNote && task.archived && (
            <>
              <span className="d-props__label"><Icon name="archive" size={16} /> Раздел</span>
              <div className="d-props__value">
                <select
                  className="d-input"
                  value={archiveSections.some(s => s.id === task.archiveSectionId) ? task.archiveSectionId : ''}
                  onChange={e => set({ archiveSectionId: e.target.value || null })}
                >
                  <option value="">Без раздела</option>
                  {[...archiveSections]
                    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
                    .map(s => <option key={s.id} value={s.id}>{s.title || 'Новый раздел'}</option>)}
                </select>
              </div>
            </>
          )}

          <span className="d-props__label"><Icon name="folder" size={16} /> Проект</span>
          <div className="d-props__value">
            <ProjectPicker task={task} projects={projects} onChange={set} />
          </div>

          <span className="d-props__label"><Icon name="tag" size={16} /> Тэги</span>
          <div className="d-props__value">
            <TagEditor tags={task.tags || []} onChange={tags => set({ tags })} />
          </div>

          {!isNote && (
            <>
              <span className="d-props__label"><Icon name="flag" size={16} /> Статус</span>
              <div className="d-props__value">
                <div className="d-segmented d-segmented--sm">
                  {(task.status === 'missed' ? [...STATUSES, MISSED] : STATUSES).map(s => (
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

              <span className="d-props__label"><Icon name="repeat" size={16} /> Повтор</span>
              <div className="d-props__value">
                <select
                  className="d-input"
                  value={task.repeat?.type || ''}
                  onChange={e => changeRepeatType(e.target.value)}
                >
                  {REPEAT_TYPES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                {task.repeat?.type === 'weekdays' && (
                  <div className="d-segmented d-segmented--sm">
                    {WEEK.map(w => (
                      <button
                        key={w.day}
                        className={task.repeat.days.includes(w.day) ? 'active' : ''}
                        onClick={() => toggleRepeatDay(w.day)}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <span className="d-props__label"><Icon name="someday" size={16} /> Когда-нибудь</span>
              <div className="d-props__value">
                <button
                  className={`d-switch ${task.someday ? 'd-switch--on' : ''}`}
                  role="switch"
                  aria-checked={task.someday}
                  onClick={() => set(task.someday ? { someday: false } : { someday: true, dueDate: null, repeat: null })}
                />
                {task.someday && <span className="d-muted d-props__hint">без даты, в разделе «Когда-нибудь»</span>}
              </div>
            </>
          )}
        </div>

        <label className="d-field__label">Описание</label>
        {mobile ? (
          <MobileTextField
            label="Описание"
            value={task.description}
            placeholder="Добавьте описание…"
            readOnly={task.locked}
            onChange={v => set({ description: v })}
          />
        ) : (
          <AutoText
            ref={descRef}
            className="d-field"
            value={task.description}
            placeholder="Добавьте описание…"
            readOnly={task.locked}
            onChange={e => set({ description: e.target.value })}
          />
        )}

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
        {mobile ? (
          <MobileTextField
            notes
            label="Заметки"
            value={task.notes}
            placeholder="Заметки…"
            readOnly={task.locked}
            onChange={v => set({ notes: v })}
          />
        ) : (
          <AutoText
            className="d-field d-field--notes"
            value={task.notes}
            placeholder="Заметки…"
            readOnly={task.locked}
            onChange={e => set({ notes: e.target.value })}
          />
        )}

        <div className="d-panel__footer d-muted">
          {task.createdAt && <>Создано {formatDate(task.createdAt)}</>}
          {!isNote && task.dueDate && <> · Срок: {shortDate(task.dueDate)}{task.dueTime && `, ${task.dueTime}`}</>}
        </div>
      </div>
    </aside>
  )
}

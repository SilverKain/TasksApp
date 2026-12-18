import React, { useState, useEffect } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import Icon from './Icons'
import TaskRow from './TaskRow'
import { byCreated, useTaskDrop } from './viewLogic'

/**
 * Архив заметок: разделы, в которые складываются заметки.
 * Заметку можно перетащить на раздел или выбрать раздел в её карточке.
 */
export default function ArchiveView({ focusSectionId, onFocused }) {
  const { tasks, archiveSections } = useTaskContext()

  const notes = tasks.filter(t => t.archived && !t.deleted && t.type === 'note').sort(byCreated)
  const sections = [...archiveSections].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
  const sectionIds = new Set(sections.map(s => s.id))
  const loose = notes.filter(n => !sectionIds.has(n.archiveSectionId))

  if (sections.length === 0 && notes.length === 0) {
    return (
      <div className="d-empty">
        <p className="d-empty__title">Архив пуст</p>
        <p className="d-empty__hint">Создайте раздел и перенесите в него заметки</p>
      </div>
    )
  }

  return (
    <>
      {sections.map(s => (
        <ArchiveSection
          key={s.id}
          section={s}
          notes={notes.filter(n => n.archiveSectionId === s.id)}
          autoFocus={s.id === focusSectionId}
          onFocused={onFocused}
        />
      ))}
      {loose.length > 0 && <ArchiveSection section={null} notes={loose} />}
    </>
  )
}

function ArchiveSection({ section, notes, autoFocus, onFocused }) {
  const { updateTask, deleteTask, addTask, updateArchiveSection, deleteArchiveSection } = useTaskContext()
  const [title, setTitle] = useState(section?.title || '')
  useEffect(() => setTitle(section?.title || ''), [section?.title])

  const sectionId = section ? section.id : null
  const [over, dropProps] = useTaskDrop((id) => updateTask(id, { archived: true, archiveSectionId: sectionId }))

  const save = () => {
    const t = title.trim()
    if (t !== section.title) updateArchiveSection(section.id, { title: t })
  }

  const remove = () => {
    const name = section.title || 'Новый раздел'
    const msg = notes.length > 0
      ? `Удалить раздел «${name}»?\nЗаметки останутся в архиве без раздела.`
      : `Удалить раздел «${name}»?`
    if (window.confirm(msg)) deleteArchiveSection(section.id)
  }

  const rowActions = (note) => (
    <>
      <button
        className="d-icon-btn"
        title="Вернуть из архива"
        onClick={() => updateTask(note.id, { archived: false, archiveSectionId: null })}
      >
        <Icon name="restore" size={16} />
      </button>
      <button className="d-icon-btn d-icon-btn--danger" title="В корзину" onClick={() => deleteTask(note.id)}>
        <Icon name="trash" size={16} />
      </button>
    </>
  )

  return (
    <section className={`d-group d-archive ${over ? 'd-archive--over' : ''}`} {...dropProps}>
      <div className="d-archive__head">
        <Icon name="folder" size={16} className="d-muted" />
        {section ? (
          <input
            className="d-archive__title"
            value={title}
            placeholder="Новый раздел"
            autoFocus={autoFocus}
            onFocus={() => autoFocus && onFocused?.()}
            onChange={e => setTitle(e.target.value)}
            onBlur={save}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') { setTitle(section.title); e.stopPropagation() }
            }}
          />
        ) : (
          <span className="d-archive__title d-muted">Без раздела</span>
        )}
        <span className="d-archive__count">{notes.length || ''}</span>
        {section && (
          <>
            <button
              className="d-icon-btn d-icon-btn--sm"
              title="Новая заметка в разделе"
              onClick={() => addTask({ type: 'note', archived: true, archiveSectionId: section.id })}
            >
              <Icon name="plus" size={16} />
            </button>
            <button className="d-icon-btn d-icon-btn--sm d-icon-btn--danger" title="Удалить раздел" onClick={remove}>
              <Icon name="trash" size={14} />
            </button>
          </>
        )}
      </div>
      {notes.length === 0 && <p className="d-archive__empty">Перетащите сюда заметку или нажмите «+»</p>}
      {notes.map(n => <TaskRow key={n.id} task={n} showProject actions={rowActions(n)} />)}
    </section>
  )
}

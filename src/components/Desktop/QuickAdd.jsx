import React, { useState, useRef, useImperativeHandle, forwardRef } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import Icon from './Icons'

/**
 * Нижняя панель «+ Новая задача».
 * Enter добавляет задачу и оставляет поле открытым — можно
 * вводить несколько задач подряд. Esc или пустое поле — закрыть.
 * defaults — поля новой задачи (проект, дата и т.п.)
 */
const QuickAdd = forwardRef(function QuickAdd({ defaults, hint }, ref) {
  const { addTask } = useTaskContext()
  const [active, setActive] = useState(false)
  const [text, setText] = useState('')
  const inputRef = useRef(null)

  const open = () => {
    setActive(true)
    // Поле появляется после перерисовки
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  useImperativeHandle(ref, () => ({ open }))

  const submit = (e) => {
    e.preventDefault()
    const title = text.trim()
    if (!title) { setActive(false); return }
    addTask({ ...defaults, title }, { open: false })
    setText('')
  }

  const addNote = () => {
    // У заметки нет даты и признака «когда-нибудь»
    const { dueDate, someday, ...rest } = defaults
    addTask({ ...rest, type: 'note' })
  }

  return (
    <div className="d-quickadd">
      {active ? (
        <form className="d-quickadd__form" onSubmit={submit}>
          <Icon name="plus" size={18} className="d-accent" />
          <input
            ref={inputRef}
            className="d-quickadd__input"
            value={text}
            onChange={e => setText(e.target.value)}
            onBlur={() => !text.trim() && setActive(false)}
            onKeyDown={e => {
              if (e.key === 'Escape') { e.stopPropagation(); setText(''); setActive(false) }
            }}
            placeholder={hint || 'Название задачи'}
          />
          <span className="d-quickadd__hint">Enter — добавить, Esc — закрыть</span>
        </form>
      ) : (
        <>
          <button className="d-quickadd__btn" onClick={open}>
            <Icon name="plus" size={18} /> Новая задача
          </button>
          <button className="d-icon-btn" onClick={addNote} title="Новая заметка">
            <Icon name="note" />
          </button>
        </>
      )}
    </div>
  )
})

export default QuickAdd

import React, { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { getProjectPath } from '../../utils/projectUtils'
import Icon from './Icons'
import { isInbox } from './viewLogic'

/**
 * Выбор «куда» положить задачу: Входящие, Без проекта или проект.
 * Кнопка с текущим местом + всплывающий список с поиском.
 * onChange получает поля, которые нужно изменить у задачи.
 */
export default function ProjectPicker({ task, projects, onChange, className = '', iconSize = 18 }) {
  const [pos, setPos] = useState(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const btnRef = useRef(null)
  const popRef = useRef(null)
  const listRef = useRef(null)

  const inbox = isInbox(task)
  const current = task.projectId || (inbox ? 'inbox' : 'noproject')

  // Дерево проектов в порядке «родитель → подпроекты»
  const ids = new Set(projects.map(p => p.id))
  const tree = []
  const walk = (parentId, depth) => {
    projects
      .filter(p => (p.parentId && ids.has(p.parentId) ? p.parentId : null) === parentId)
      .sort((a, b) => (a.title || '').localeCompare(b.title || ''))
      .forEach(p => {
        if (tree.some(t => t.id === p.id)) return // защита от цикла
        tree.push({ id: p.id, title: p.title || 'Новый проект', depth })
        walk(p.id, depth + 1)
      })
  }
  walk(null, 0)

  const q = query.trim().toLowerCase()
  const options = [
    { id: 'inbox', title: 'Входящие', icon: 'inbox', depth: 0 },
    { id: 'noproject', title: 'Без проекта', icon: 'noproject', depth: 0 },
    ...tree.map(p => ({ ...p, icon: 'folder' })),
  ].filter(o => !q || o.title.toLowerCase().includes(q))
    // При поиске показываем путь «Родитель / Проект», без отступов
    .map(o => (q && o.icon === 'folder'
      ? { ...o, depth: 0, title: getProjectPath(o.id, projects).map(p => p.title || 'Новый проект').join(' / ') }
      : o))

  // Положение окошка: под кнопкой, а если не влезает в видимую
  // область (на телефоне её урезает клавиатура) — над кнопкой
  // или прижатым к верху видимой области
  const place = () => {
    if (!btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    const vv = window.visualViewport
    const viewTop = vv ? vv.offsetTop : 0
    const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
    const width = Math.min(Math.max(260, Math.min(r.width, 360)), window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    const h = popRef.current?.offsetHeight || 340
    let top = r.bottom + 4
    if (top + h > viewBottom - 8) {
      top = r.top - h - 4 >= viewTop + 8 ? r.top - h - 4 : Math.max(viewTop + 8, viewBottom - h - 8)
    }
    setPos(prev => (prev && prev.top === top && prev.left === left && prev.width === width ? prev : { top, left, width }))
  }

  const open = () => {
    setQuery('')
    const all = ['inbox', 'noproject', ...tree.map(p => p.id)]
    setActive(Math.max(0, all.indexOf(current)))
    place()
  }

  const close = () => setPos(null)
  const isOpen = pos !== null

  // Первый показ — уточняем положение по реальной высоте окошка;
  // при поиске высота меняется — тоже
  useLayoutEffect(() => {
    if (isOpen) place()
  }, [isOpen, query]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      close()
    }
    // Клавиатура телефона меняет только высоту — не закрываем, а сдвигаем.
    // Закрываем только при изменении ширины (поворот экрана, окно браузера)
    let width = window.innerWidth
    const onResize = () => {
      if (window.innerWidth !== width) { width = window.innerWidth; close(); return }
      place()
    }
    const vv = window.visualViewport
    document.addEventListener('mousedown', onDown)
    window.addEventListener('resize', onResize)
    vv?.addEventListener('resize', onResize)
    vv?.addEventListener('scroll', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('resize', onResize)
      vv?.removeEventListener('resize', onResize)
      vv?.removeEventListener('scroll', onResize)
    }
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Выбранный пункт всегда в зоне видимости — прокручиваем только сам список,
  // scrollIntoView двигал бы и страницу
  useEffect(() => {
    const list = listRef.current
    const el = list?.children[active]
    if (!el) return
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight
    }
  }, [active, isOpen])

  const pick = (id) => {
    if (id === 'inbox') onChange({ projectId: null, dueDate: null, someday: false, repeat: null })
    else if (id === 'noproject') onChange({ projectId: null })
    else onChange({ projectId: id })
    close()
    btnRef.current?.focus()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(i => Math.min(i + 1, options.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(i => Math.max(i - 1, 0)) }
    if (e.key === 'Enter') { e.preventDefault(); if (options[active]) pick(options[active].id) }
    if (e.key === 'Escape') { e.stopPropagation(); close(); btnRef.current?.focus() }
  }

  const label = task.projectId
    ? getProjectPath(task.projectId, projects).map(p => p.title || 'Новый проект').join(' / ') || 'Без проекта'
    : inbox ? 'Входящие' : 'Без проекта'
  const icon = task.projectId ? 'folder' : inbox ? 'inbox' : 'noproject'

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`d-picker ${pos ? 'd-picker--open' : ''} ${className}`}
        onClick={() => (pos ? close() : open())}
      >
        <Icon name={icon} size={iconSize} className="d-picker__icon" />
        <span className="d-picker__label">{label}</span>
      </button>

      {pos && (
        <div className="d-picker__pop" ref={popRef} style={pos}>
          <input
            autoFocus
            className="d-input d-picker__search"
            value={query}
            placeholder="Куда"
            onChange={e => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={onKeyDown}
          />
          <div className="d-picker__list" ref={listRef}>
            {options.length === 0 && <div className="d-picker__empty">Ничего не найдено</div>}
            {options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                className={[
                  'd-picker__item',
                  i === active ? 'd-picker__item--active' : '',
                  o.id === current ? 'd-picker__item--current' : '',
                ].join(' ')}
                style={{ paddingLeft: 10 + o.depth * 18 }}
                onMouseEnter={() => setActive(i)}
                // Не забираем фокус у поиска: иначе на телефоне прячется
                // клавиатура, список прыгает и нажатие промахивается
                onMouseDown={e => e.preventDefault()}
                onClick={() => pick(o.id)}
              >
                <Icon name={o.icon} size={18} className="d-picker__item-icon" />
                <span className="d-picker__label">{o.title}</span>
                {o.id === current && <Icon name="check" size={14} strokeWidth={2.6} className="d-picker__check" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

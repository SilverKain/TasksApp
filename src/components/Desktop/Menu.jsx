import React, { useState, useRef, useEffect } from 'react'
import Icon from './Icons'

/**
 * Кнопка «⋯» с выпадающим меню.
 * Меню позиционируется fixed, чтобы его не обрезали
 * прокручиваемые контейнеры (дерево проектов).
 * items: [{ label, icon, onClick, danger, checked }] | 'divider'
 */
export default function Menu({ items, title = 'Действия', className = '', icon = 'more' }) {
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!pos) return
    const close = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return
      setPos(null)
    }
    const onKey = (e) => e.key === 'Escape' && setPos(null)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  const toggle = (e) => {
    e.stopPropagation()
    if (pos) { setPos(null); return }
    const r = btnRef.current.getBoundingClientRect()
    const width = 220
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setPos({ top: r.bottom + 4, left })
  }

  return (
    <>
      <button
        ref={btnRef}
        className={`d-icon-btn ${pos ? 'd-icon-btn--active' : ''} ${className}`}
        onClick={toggle}
        title={title}
      >
        <Icon name={icon} />
      </button>
      {pos && (
        <div className="d-menu" ref={menuRef} style={pos} onClick={e => e.stopPropagation()}>
          {items.map((item, i) =>
            item === 'divider' ? (
              <div key={i} className="d-menu__divider" />
            ) : (
              <button
                key={i}
                className={`d-menu__item ${item.danger ? 'd-menu__item--danger' : ''} ${item.checked ? 'd-menu__item--checked' : ''}`}
                onClick={() => { setPos(null); item.onClick() }}
              >
                {item.icon && <Icon name={item.icon} size={16} />}
                {item.label}
                {item.checked && <Icon name="check" size={16} className="d-menu__check" />}
              </button>
            )
          )}
        </div>
      )}
    </>
  )
}

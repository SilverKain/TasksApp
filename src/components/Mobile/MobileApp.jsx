import React, { useState, useEffect, useCallback } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { NavContext } from '../../context/NavContext'
import ErrorBoundary from '../ErrorBoundary/ErrorBoundary'
import Icon from '../Desktop/Icons'
import MainView from '../Desktop/MainView'
import TaskPanel from '../Desktop/TaskPanel'
import { newTaskDefaults } from '../Desktop/viewLogic'
import { localToday } from '../../utils/dateUtils'
import MobileMenu from './MobileMenu'
import AddSheet from './AddSheet'
import '../Desktop/desktop.css'
import './mobile.css'

const VIEW_KEY = 'tasks_app_m_view'

function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY))
    if (v && typeof v.type === 'string') return v
  } catch { /* повреждённое значение */ }
  return { type: 'today' }
}

/**
 * Системная кнопка «Назад» на телефоне закрывает открытый слой
 * (карточку задачи, меню, окно добавления), а не уходит с сайта.
 */
function useBackClose(open, close) {
  useEffect(() => {
    if (!open) return
    history.pushState({ layer: true }, '')
    let popped = false
    const onPop = () => { popped = true; close() }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (!popped && history.state?.layer) history.back()
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
}

export default function MobileApp() {
  const { selectedTask, setSelectedTaskId, projects, setSearchQuery } = useTaskContext()
  const [rawView, setRawView] = useState(loadView)
  const [menuOpen, setMenuOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [planDay, setPlanDay] = useState(localToday)

  const view = rawView.type === 'project' && !projects.some(p => p.id === rawView.projectId)
    ? { type: 'today' }
    : rawView

  const navigate = useCallback((v) => {
    setRawView(v)
    localStorage.setItem(VIEW_KEY, JSON.stringify(v))
    setSearchQuery('')
    setMenuOpen(false)
  }, [setSearchQuery])

  useBackClose(menuOpen, () => setMenuOpen(false))
  useBackClose(!!selectedTask, () => setSelectedTaskId(null))
  useBackClose(adding, () => setAdding(false))

  const canAdd = !['completed', 'archive', 'trash', 'settings'].includes(view.type)
  const defaults = view.type === 'plans'
    ? { dueDate: planDay }
    : newTaskDefaults(view)

  const tab = menuOpen ? 'menu' : view.type === 'today' ? 'today' : view.type === 'plans' ? 'plans' : null

  return (
    <NavContext.Provider value={navigate}>
    <div className="mob">
      <div className="mob__screen">
        {menuOpen ? (
          <MobileMenu view={view} onNavigate={navigate} />
        ) : (
          <ErrorBoundary resetKey={JSON.stringify(view)} title="Не удалось открыть раздел" onReset={() => navigate({ type: 'today' })}>
            <MainView
              view={view}
              onNavigate={navigate}
              mobile
              planDay={planDay}
              onPlanDayChange={setPlanDay}
            />
          </ErrorBoundary>
        )}
      </div>

      <nav className="mob__tabs">
        <button className={tab === 'menu' ? 'active' : ''} onClick={() => setMenuOpen(v => !v)}>
          <Icon name="menu" size={24} />
          Меню
        </button>
        <button className={tab === 'today' ? 'active' : ''} onClick={() => navigate({ type: 'today' })}>
          <Icon name="star" size={24} />
          Сегодня
        </button>
        <button className={tab === 'plans' ? 'active' : ''} onClick={() => navigate({ type: 'plans' })}>
          <Icon name="plans" size={24} />
          Планы
        </button>
        <span className="mob__fab-slot">
          {canAdd && !menuOpen && (
            <button className="mob__fab" onClick={() => setAdding(true)} title="Новая задача">
              <Icon name="plus" size={30} strokeWidth={2.2} />
            </button>
          )}
        </span>
      </nav>

      {adding && <AddSheet defaults={defaults} onClose={() => setAdding(false)} />}

      {selectedTask && (
        <div className="mob__task">
          <ErrorBoundary resetKey={selectedTask.id} title="Не удалось открыть задачу" onReset={() => setSelectedTaskId(null)}>
            <TaskPanel key={selectedTask.id} task={selectedTask} mobile />
          </ErrorBoundary>
        </div>
      )}
    </div>
    </NavContext.Provider>
  )
}

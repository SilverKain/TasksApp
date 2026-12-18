import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { NavContext } from '../../context/NavContext'
import ErrorBoundary from '../ErrorBoundary/ErrorBoundary'
import Sidebar from './Sidebar'
import MainView from './MainView'
import TaskPanel from './TaskPanel'
import './desktop.css'

const VIEW_KEY = 'tasks_app_view'

function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY))
    if (v && typeof v.type === 'string') return v
  } catch { /* повреждённое значение — открываем «Входящие» */ }
  return { type: 'inbox' }
}

// Поле ввода в фокусе — горячие клавиши не перехватываем
function isTyping(el) {
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export default function DesktopApp() {
  const { selectedTask, setSelectedTaskId, projects, setSearchQuery } = useTaskContext()
  const [rawView, setRawView] = useState(loadView)
  const quickAddRef = useRef(null)

  // Открытый проект удалили (в т.ч. на другом устройстве) — во «Входящие»
  const view = rawView.type === 'project' && !projects.some(p => p.id === rawView.projectId)
    ? { type: 'inbox' }
    : rawView

  const navigate = useCallback((v) => {
    setRawView(v)
    localStorage.setItem(VIEW_KEY, JSON.stringify(v))
    setSearchQuery('')
  }, [setSearchQuery])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !isTyping(e.target)) {
        setSelectedTaskId(null)
        return
      }
      const ctrlN = (e.ctrlKey || e.metaKey) && e.code === 'KeyN'
      const space = e.key === ' ' && !e.ctrlKey && !e.altKey && !e.metaKey
      if ((ctrlN || space) && !isTyping(e.target) && e.target.tagName !== 'BUTTON') {
        if (!quickAddRef.current) return
        e.preventDefault()
        quickAddRef.current.open()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setSelectedTaskId])

  return (
    <NavContext.Provider value={navigate}>
    <div className={`desk ${selectedTask ? 'desk--with-panel' : ''}`}>
      <Sidebar view={view} onNavigate={navigate} />

      <main className="desk__main">
        <ErrorBoundary resetKey={JSON.stringify(view)} title="Не удалось открыть раздел" onReset={() => navigate({ type: 'inbox' })}>
          <MainView view={view} onNavigate={navigate} quickAddRef={quickAddRef} />
        </ErrorBoundary>
      </main>

      {selectedTask && (
        <ErrorBoundary resetKey={selectedTask.id} title="Не удалось открыть задачу" onReset={() => setSelectedTaskId(null)}>
          <TaskPanel key={selectedTask.id} task={selectedTask} />
        </ErrorBoundary>
      )}
    </div>
    </NavContext.Provider>
  )
}

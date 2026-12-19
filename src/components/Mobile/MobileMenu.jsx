import React, { useState, useRef } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { useAuth } from '../../context/AuthContext'
import { localToday } from '../../utils/dateUtils'
import Icon from '../Desktop/Icons'
import TaskRow from '../Desktop/TaskRow'
import { byOrder } from '../../utils/order'
import { NAV_TOP, NAV_BOTTOM, VIEW_META, isInbox, isOpen } from '../Desktop/viewLogic'

const PROJECTS_OPEN_KEY = 'tasks_app_m_projects_open'

function ProjectList({ parentId, depth, projects, openCount, onNavigate, view }) {
  return projects
    .filter(p => (p.parentId || null) === parentId)
    .sort(byOrder)
    .map(p => (
      <React.Fragment key={p.id}>
        <button
          className={`m-item m-item--project ${view.type === 'project' && view.projectId === p.id ? 'm-item--active' : ''}`}
          style={{ paddingLeft: 52 + depth * 20 }}
          onClick={() => onNavigate({ type: 'project', projectId: p.id })}
        >
          <Icon name="folder" size={20} className="m-item__icon" />
          <span className="m-item__label">{p.title || 'Новый проект'}</span>
          <span className="m-item__count">{openCount(p.id) || ''}</span>
        </button>
        <ProjectList parentId={p.id} depth={depth + 1} projects={projects} openCount={openCount} onNavigate={onNavigate} view={view} />
      </React.Fragment>
    ))
}

export default function MobileMenu({ view, onNavigate }) {
  const { tasks, activeTasks, projects, addProject } = useTaskContext()
  const { currentUser } = useAuth()
  const [query, setQuery] = useState('')
  const [projectsOpen, setProjectsOpen] = useState(() => localStorage.getItem(PROJECTS_OPEN_KEY) !== '0')
  const [newName, setNewName] = useState(null) // null — поле создания проекта скрыто

  const today = localToday()
  const openTasks = activeTasks.filter(isOpen)
  const counts = {
    inbox: openTasks.filter(isInbox).length,
    today: openTasks.filter(t => t.type !== 'note' && t.dueDate && t.dueDate <= today).length,
    trash: tasks.filter(t => t.deleted).length,
  }
  // Счётчик проекта — только невыполненные задачи, без заметок
  const openCount = (id) => openTasks.filter(t => t.type !== 'note' && t.projectId === id).length

  const toggleProjects = () => {
    setProjectsOpen(v => {
      localStorage.setItem(PROJECTS_OPEN_KEY, v ? '0' : '1')
      return !v
    })
  }

  // Enter и потеря фокуса срабатывают оба — создаём проект один раз
  const creatingRef = useRef(false)
  const createProject = (e) => {
    e.preventDefault()
    if (creatingRef.current) return
    creatingRef.current = true
    setTimeout(() => { creatingRef.current = false }, 0)
    const title = (newName || '').trim()
    setNewName(null)
    if (!title) return
    const p = addProject({ title })
    onNavigate({ type: 'project', projectId: p.id })
  }

  // Корневые — без родителя или с удалённым родителем
  const ids = new Set(projects.map(p => p.id))
  const tree = projects.map(p => (p.parentId && ids.has(p.parentId) ? p : { ...p, parentId: null }))

  const item = (it) => (
    <button
      key={it.type}
      className={`m-item ${view.type === it.type ? 'm-item--active' : ''}`}
      onClick={() => onNavigate({ type: it.type })}
    >
      <Icon name={it.icon} size={22} className="m-item__icon" />
      <span className="m-item__label">{it.label}</span>
      {counts[it.type] > 0 && <span className="m-item__count">{counts[it.type]}</span>}
    </button>
  )

  const q = query.trim().toLowerCase()
  const name = currentUser?.email || currentUser?.displayName || ''

  return (
    <div className="m-menu">
      <button className="m-account" onClick={() => onNavigate({ type: 'settings' })}>
        {currentUser?.photoURL
          ? <img className="m-account__avatar" src={currentUser.photoURL} alt="" referrerPolicy="no-referrer" />
          : <span className="m-account__avatar">{(name[0] || '?').toUpperCase()}</span>}
        <span className="m-account__name">{name}</span>
        <Icon name="settings" size={22} className="d-muted" />
      </button>

      <label className="m-search">
        <Icon name="search" size={20} />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Поиск разделов, проектов и задач"
        />
        {query && (
          <button className="d-icon-btn d-icon-btn--sm" onClick={() => setQuery('')} title="Очистить">
            <Icon name="x" size={16} />
          </button>
        )}
      </label>

      {q ? (
        <SearchResults q={q} projects={projects} activeTasks={activeTasks} counts={counts} item={item} onNavigate={onNavigate} />
      ) : (
        <>
          {NAV_TOP.map(item)}

          <div className="m-item m-item--group" onClick={toggleProjects} role="button">
            <Icon name="grid" size={22} className="m-item__icon" />
            <span className="m-item__label">Мои проекты и списки</span>
            <button
              className="m-item__plus"
              title="Новый проект"
              onClick={e => { e.stopPropagation(); setNewName(''); if (!projectsOpen) toggleProjects() }}
            >
              <Icon name="plus" size={18} strokeWidth={2.4} />
            </button>
            <Icon name={projectsOpen ? 'down' : 'right'} size={18} className="d-muted" />
          </div>
          {projectsOpen && (
            <>
              {newName !== null && (
                <form className="m-newproject" onSubmit={createProject}>
                  <input
                    autoFocus
                    value={newName}
                    placeholder="Название проекта"
                    onChange={e => setNewName(e.target.value)}
                    onBlur={createProject}
                  />
                </form>
              )}
              <ProjectList parentId={null} depth={0} projects={tree} openCount={openCount} onNavigate={onNavigate} view={view} />
              {projects.length === 0 && newName === null && <p className="m-menu__empty">Проектов пока нет — нажмите «+»</p>}
            </>
          )}

          {NAV_BOTTOM.map(item)}
          {item(VIEW_META.settings)}
        </>
      )}
    </div>
  )
}

function SearchResults({ q, projects, activeTasks, item, onNavigate }) {
  const sections = [...NAV_TOP, ...NAV_BOTTOM, VIEW_META.settings].filter(s => s.label.toLowerCase().includes(q))
  const foundProjects = projects.filter(p => (p.title || '').toLowerCase().includes(q))
  const foundTasks = activeTasks.filter(t =>
    t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q)
  ).slice(0, 50)

  if (!sections.length && !foundProjects.length && !foundTasks.length) {
    return <p className="m-menu__empty">Ничего не найдено</p>
  }
  return (
    <>
      {sections.map(item)}
      {foundProjects.map(p => (
        <button key={p.id} className="m-item" onClick={() => onNavigate({ type: 'project', projectId: p.id })}>
          <Icon name="folder" size={22} className="m-item__icon" />
          <span className="m-item__label">{p.title}</span>
        </button>
      ))}
      {foundTasks.length > 0 && <div className="d-group__title">Задачи</div>}
      {foundTasks.map(t => <TaskRow key={t.id} task={t} showProject />)}
    </>
  )
}

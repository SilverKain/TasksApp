import React, { useState } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { useAuth } from '../../context/AuthContext'
import Icon from './Icons'
import Menu from './Menu'
import {
  NAV_TOP, NAV_BOTTOM, isInbox, isOpen, dropChanges, useTaskDrop,
  startDrag, endDrag, useReorderDrop, mergeDropProps,
} from './viewLogic'
import { projectChildren, effectiveParentId, isInsideProject } from '../../utils/projectUtils'
import { moveInList } from '../../utils/order'
import { localToday } from '../../utils/dateUtils'

const COLLAPSED_KEY = 'tasks_app_collapsed_projects'

function loadCollapsed() {
  try { return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY)) || []) } catch { return new Set() }
}

function NavItem({ item, active, count, onNavigate, onDropTask }) {
  const [over, dropProps] = useTaskDrop(id => onDropTask(item, id))
  return (
    <button
      className={`side-item ${active ? 'side-item--active' : ''} ${over ? 'side-item--drop' : ''}`}
      onClick={() => onNavigate({ type: item.type })}
      {...(onDropTask ? dropProps : {})}
    >
      <Icon name={item.icon} size={20} className="side-item__icon" />
      <span className="side-item__label">{item.label}</span>
      {count != null && <span className="side-item__count">{count}</span>}
    </button>
  )
}

function ProjectItem({ project, depth, index, siblingCount, view, onNavigate, collapsed, toggleCollapsed, openCount }) {
  const {
    projects, updateProject, deleteProject, addProject, addTask, updateTask, reorderProjects, moveProject,
  } = useTaskContext()
  const [editing, setEditing] = useState(project.title === '')
  const [title, setTitle] = useState(project.title)
  const [over, taskDropProps] = useTaskDrop(id => updateTask(id, { projectId: project.id }))
  // Перетаскивание проекта: встаёт выше или ниже этого, на тот же уровень
  const [dropPos, projectDropProps] = useReorderDrop(
    'project',
    id => !isInsideProject(project.id, id, projects),
    (id, after) => {
      const parentId = effectiveParentId(project, projects)
      const ids = moveInList(projectChildren(projects, parentId).map(p => p.id), id, project.id, after)
      if (ids) reorderProjects(ids, { id, parentId })
    },
  )
  const dropProps = mergeDropProps(taskDropProps, projectDropProps)

  const children = projectChildren(projects, project.id)
  const isCollapsed = collapsed.has(project.id)
  const active = view.type === 'project' && view.projectId === project.id

  const startEdit = () => { setTitle(project.title); setEditing(true) }

  const finishEdit = () => {
    const t = title.trim()
    if (t) updateProject(project.id, { title: t })
    else if (!project.title) deleteProject(project.id) // пустой новый проект — не создаём
    else setTitle(project.title)
    setEditing(false)
  }

  const handleDelete = () => {
    const name = project.title || 'Новый проект'
    const msg = children.length > 0 ? `Удалить «${name}» вместе с подпроектами?` : `Удалить «${name}»?`
    if (window.confirm(msg + '\nЗадачи переедут во «Входящие».')) deleteProject(project.id)
  }

  const addChild = () => {
    if (isCollapsed) toggleCollapsed(project.id)
    addProject({ parentId: project.id })
  }

  return (
    <>
      <div
        className={`side-item side-project ${active ? 'side-item--active' : ''} ${over ? 'side-item--drop' : ''} ${dropPos ? `side-item--drop-${dropPos}` : ''}`}
        style={{ paddingLeft: 10 + depth * 16 }}
        draggable={!editing}
        onDragStart={e => startDrag(e, 'project', project.id)}
        onDragEnd={endDrag}
        onClick={() => !editing && onNavigate({ type: 'project', projectId: project.id })}
        onDoubleClick={startEdit}
        {...dropProps}
      >
        <button
          className={`side-project__toggle ${children.length ? '' : 'side-project__toggle--empty'}`}
          onClick={e => { e.stopPropagation(); toggleCollapsed(project.id) }}
          tabIndex={children.length ? 0 : -1}
        >
          {children.length > 0 && <Icon name={isCollapsed ? 'right' : 'down'} size={14} />}
        </button>
        <Icon name="folder" size={18} className="side-item__icon" />
        {editing ? (
          <input
            autoFocus
            className="side-project__input"
            value={title}
            placeholder="Название проекта"
            onChange={e => setTitle(e.target.value)}
            onBlur={finishEdit}
            onClick={e => e.stopPropagation()}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') { setTitle(project.title); e.currentTarget.blur() }
            }}
          />
        ) : (
          <span className="side-item__label">{project.title || 'Новый проект'}</span>
        )}
        {!editing && (
          <>
            <span className="side-item__count">{openCount(project.id) || ''}</span>
            <Menu
              className="side-project__menu"
              items={[
                { label: 'Новая задача', icon: 'plus', onClick: () => addTask({ projectId: project.id }) },
                { label: 'Новая заметка', icon: 'note', onClick: () => addTask({ projectId: project.id, type: 'note' }) },
                { label: 'Подпроект', icon: 'folder', onClick: addChild },
                'divider',
                ...(index > 0 ? [{ label: 'Переместить выше', icon: 'arrowUp', onClick: () => moveProject(project.id, -1) }] : []),
                ...(index < siblingCount - 1 ? [{ label: 'Переместить ниже', icon: 'arrowDown', onClick: () => moveProject(project.id, 1) }] : []),
                { label: 'Переименовать', icon: 'edit', onClick: startEdit },
                { label: 'Удалить проект', icon: 'trash', danger: true, onClick: handleDelete },
              ]}
            />
          </>
        )}
      </div>
      {!isCollapsed && children.map((child, i) => (
        <ProjectItem
          key={child.id}
          project={child}
          depth={depth + 1}
          index={i}
          siblingCount={children.length}
          view={view}
          onNavigate={onNavigate}
          collapsed={collapsed}
          toggleCollapsed={toggleCollapsed}
          openCount={openCount}
        />
      ))}
    </>
  )
}

export default function Sidebar({ view, onNavigate }) {
  const { tasks, activeTasks, projects, addProject, updateTask, deleteTask } = useTaskContext()
  const { currentUser } = useAuth()
  const [collapsed, setCollapsed] = useState(loadCollapsed)

  const toggleCollapsed = (id) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]))
      return next
    })
  }

  const today = localToday()
  const openTasks = activeTasks.filter(t => isOpen(t))
  const counts = {
    inbox: openTasks.filter(isInbox).length,
    today: openTasks.filter(t => t.type !== 'note' && t.dueDate && t.dueDate <= today).length,
    trash: tasks.filter(t => t.deleted).length || null,
  }

  // Счётчик проекта — только невыполненные задачи, без заметок
  const openCount = (projectId) => openTasks.filter(t => t.type !== 'note' && t.projectId === projectId).length

  const handleDrop = (item, taskId) => {
    if (item.type === 'trash') { deleteTask(taskId); return }
    const changes = dropChanges(item)
    if (changes) updateTask(taskId, changes)
  }

  const rootProjects = projectChildren(projects, null)

  const name = currentUser?.displayName || currentUser?.email?.split('@')[0] || ''

  const newProject = () => {
    const p = addProject({})
    onNavigate({ type: 'project', projectId: p.id })
  }

  const renderItem = (item) => (
    <NavItem
      key={item.type}
      item={item}
      active={view.type === item.type}
      count={counts[item.type]}
      onNavigate={onNavigate}
      onDropTask={['plans', 'calendar', 'completed', 'settings'].includes(item.type) ? null : handleDrop}
    />
  )

  return (
    <nav className="side">
      <div className="side__head">
        <span className="side__logo"><Icon name="check" size={13} strokeWidth={3} /></span>
        <span className="side__app" title={name}>Tasks App</span>
      </div>

      <div className="side__group">{NAV_TOP.map(renderItem)}</div>

      <div className="side__projects">
        {rootProjects.map((p, i) => (
          <ProjectItem
            key={p.id}
            project={p}
            depth={0}
            index={i}
            siblingCount={rootProjects.length}
            view={view}
            onNavigate={onNavigate}
            collapsed={collapsed}
            toggleCollapsed={toggleCollapsed}
            openCount={openCount}
          />
        ))}
        <button className="side-item side-item--muted" onClick={newProject}>
          <Icon name="plus" size={18} className="side-item__icon" />
          <span className="side-item__label">Новый проект</span>
        </button>
      </div>

      <div className="side__group side__group--bordered">{NAV_BOTTOM.map(renderItem)}</div>

      <div className="side__group side__group--bordered">
        {renderItem({ type: 'settings', label: 'Настройки', icon: 'settings' })}
      </div>
    </nav>
  )
}

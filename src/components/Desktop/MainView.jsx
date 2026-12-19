import React, { useState, useEffect } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { getProjectPath } from '../../utils/projectUtils'
import { localToday } from '../../utils/dateUtils'
import Icon from './Icons'
import Menu from './Menu'
import TaskRow from './TaskRow'
import QuickAdd from './QuickAdd'
import PlansView from './PlansView'
import CalendarView from './CalendarView'
import SettingsView from './SettingsView'
import ArchiveView from './ArchiveView'
import MobilePlans from '../Mobile/MobilePlans'
import MobileCalendar from '../Mobile/MobileCalendar'
import {
  VIEW_META, isInbox, isOpen, hasTag, byCreated, newTaskDefaults,
  SORT_MODES, SORTABLE_VIEWS, useSortMode, sortComparator, firstTag, useReorderDrop,
} from './viewLogic'
import { projectChildren } from '../../utils/projectUtils'
import { moveInList } from '../../utils/order'

// ---- Группы задач для списочных разделов ----

// Открытые — в выбранной сортировке, выполненные — по дате создания
function splitDone(list, cmp) {
  return [list.filter(isOpen).sort(cmp), list.filter(t => !isOpen(t)).sort(byCreated)]
}

// Сортировка «по тэгам»: открытые задачи разбиваются на группы по первому тэгу
function groupByTag(groups, view) {
  const exclude = view.type === 'tag' ? view.tag : null
  return groups.flatMap(g => {
    if (g.key !== 'open' || g.tasks.length === 0) return [g]
    const byTag = new Map()
    g.tasks.forEach(t => {
      const tag = firstTag(t, exclude)
      const key = tag ? tag.toLowerCase() : ''
      if (!byTag.has(key)) byTag.set(key, { tag, tasks: [] })
      byTag.get(key).tasks.push(t)
    })
    if (byTag.size === 1 && byTag.has('')) return [g]
    return [...byTag.entries()].map(([key, { tag, tasks }]) => ({
      key: 'open:' + key,
      title: tag ? '#' + tag : 'Без тэга',
      tasks,
    }))
  })
}

function getGroups(view, tasks, activeTasks, sortMode) {
  const groups = getBaseGroups(view, tasks, activeTasks, sortComparator(sortMode, view))
  return sortMode === 'tags' && SORTABLE_VIEWS.includes(view.type) ? groupByTag(groups, view) : groups
}

function getBaseGroups(view, tasks, activeTasks, cmp) {
  const today = localToday()
  const done = (list) => ({ key: 'done', title: `Выполнено (${list.length})`, tasks: list, collapsible: true })

  switch (view.type) {
    case 'inbox': {
      const [open, closed] = splitDone(activeTasks.filter(isInbox), cmp)
      return [{ key: 'open', tasks: open }, done(closed)]
    }
    case 'today': {
      const dated = activeTasks.filter(t => t.type !== 'note' && t.dueDate)
      const overdue = dated.filter(t => t.dueDate < today && isOpen(t)).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      const [open, closed] = splitDone(dated.filter(t => t.dueDate === today), cmp)
      return [
        { key: 'overdue', title: 'Просрочено', tone: 'danger', tasks: overdue },
        { key: 'open', tasks: open },
        done(closed),
      ]
    }
    case 'noproject': {
      const [open, closed] = splitDone(activeTasks.filter(t => !t.projectId), cmp)
      return [{ key: 'open', tasks: open }, done(closed)]
    }
    case 'someday': {
      const [open, closed] = splitDone(activeTasks.filter(t => t.someday), cmp)
      return [{ key: 'open', tasks: open }, done(closed)]
    }
    case 'project': {
      const mine = activeTasks.filter(t => t.projectId === view.projectId)
      const [open, closed] = splitDone(mine.filter(t => t.type !== 'note'), cmp)
      const notes = mine.filter(t => t.type === 'note').sort(cmp)
      return [
        { key: 'open', tasks: open },
        { key: 'notes', title: 'Заметки', tasks: notes },
        done(closed),
      ]
    }
    case 'tag': {
      const [open, closed] = splitDone(activeTasks.filter(t => hasTag(t, view.tag)), cmp)
      return [{ key: 'open', tasks: open }, done(closed)]
    }
    case 'completed': {
      // Выполненные задачи, пропущенные повторы («не выполнено»)
      // и архив задач
      const recent = (a, b) => (b.completedAt || b.dueDate || b.createdAt || '')
        .localeCompare(a.completedAt || a.dueDate || a.createdAt || '')
      const tasksOnly = activeTasks.filter(t => t.type !== 'note')
      const archived = tasks.filter(t => t.archived && !t.deleted && t.type !== 'note').sort(recent)
      return [
        { key: 'all', tasks: tasksOnly.filter(t => t.status === 'done').sort(recent) },
        {
          key: 'missed',
          title: 'Не выполнено',
          tone: 'danger',
          tasks: tasksOnly.filter(t => t.status === 'missed')
            .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || '')),
        },
        { key: 'archived', title: `Завершено (${archived.length})`, tasks: archived, collapsible: true },
      ]
    }
    case 'trash':
      return [{
        key: 'all',
        tasks: tasks.filter(t => t.deleted)
          .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || '')),
      }]
    default:
      return []
  }
}

const EMPTY_TEXT = {
  completed: 'Выполненных задач нет',
  tag: 'С этим тэгом задач нет',
  trash: 'Корзина пуста',
}

// Строка, которую можно перетащить выше/ниже других строк своей группы
function SortableRow({ task, ids, onReorder, ...rest }) {
  const [pos, dropProps] = useReorderDrop(
    'task',
    id => id !== task.id && ids.includes(id),
    (id, after) => { const next = moveInList(ids, id, task.id, after); if (next) onReorder(next) },
  )
  return <TaskRow task={task} dropPos={pos} dropProps={dropProps} {...rest} />
}

function TaskGroups({ groups, view, manual }) {
  const [openGroups, setOpenGroups] = useState({}) // раскрытые свёрнутые группы
  const { restoreTask, deleteTaskForever, updateTask, deleteTask, reorderTasks } = useTaskContext()
  const showProject = !['project'].includes(view.type)

  const rowActions = (task) => {
    if (view.type === 'trash') {
      return (
        <>
          <button className="d-icon-btn" title="Восстановить" onClick={() => restoreTask(task.id)}>
            <Icon name="restore" size={16} />
          </button>
          <button
            className="d-icon-btn d-icon-btn--danger"
            title="Удалить навсегда"
            onClick={() => window.confirm(`Удалить «${task.title || 'Без названия'}» навсегда?`) && deleteTaskForever(task.id)}
          >
            <Icon name="x" size={16} />
          </button>
        </>
      )
    }
    if (view.type === 'completed') {
      return (
        <>
          {task.archived ? (
            <button className="d-icon-btn" title="Снова начать" onClick={() => updateTask(task.id, { archived: false, status: 'todo' })}>
              <Icon name="restore" size={16} />
            </button>
          ) : (
            <button className="d-icon-btn" title="Завершить" onClick={() => updateTask(task.id, { archived: true })}>
              <Icon name="box" size={16} />
            </button>
          )}
          <button className="d-icon-btn d-icon-btn--danger" title="В корзину" onClick={() => deleteTask(task.id)}>
            <Icon name="trash" size={16} />
          </button>
        </>
      )
    }
    return null
  }

  return groups.filter(g => g.tasks.length > 0).map(g => {
    const open = !!openGroups[g.key]
    const hidden = g.collapsible && !open
    return (
      <section key={g.key} className="d-group">
        {g.title && (
          g.collapsible ? (
            <button className="d-group__title d-group__title--btn" onClick={() => setOpenGroups(s => ({ ...s, [g.key]: !open }))}>
              <Icon name={open ? 'down' : 'right'} size={14} /> {g.title}
            </button>
          ) : (
            <div className={`d-group__title ${g.tone ? `d-group__title--${g.tone}` : ''}`}>{g.title}</div>
          )
        )}
        {!hidden && (manual && (g.key === 'open' || g.key === 'notes')
          ? g.tasks.map(t => (
            <SortableRow key={t.id} task={t} ids={g.tasks.map(x => x.id)} onReorder={reorderTasks} showProject={showProject} />
          ))
          : g.tasks.map(t => (
            <TaskRow key={t.id} task={t} showProject={showProject} actions={rowActions(t)} />
          )))}
      </section>
    )
  })
}

function ProjectHeader({ project, onNavigate }) {
  const { projects, updateProject, deleteProject, addProject, addTask, moveProject } = useTaskContext()
  const [title, setTitle] = useState(project.title)
  useEffect(() => setTitle(project.title), [project.title])

  const parents = getProjectPath(project.id, projects).slice(0, -1)
  const children = projectChildren(projects, project.id)
  const siblings = projectChildren(projects, parents.length ? parents[parents.length - 1].id : null)
  const index = siblings.findIndex(p => p.id === project.id)

  const save = () => {
    const t = title.trim()
    if (t && t !== project.title) updateProject(project.id, { title: t })
    else setTitle(project.title)
  }

  const handleDelete = () => {
    const name = project.title || 'Новый проект'
    const msg = children.length > 0 ? `Удалить «${name}» вместе с подпроектами?` : `Удалить «${name}»?`
    if (window.confirm(msg + '\nЗадачи переедут во «Входящие».')) deleteProject(project.id)
  }

  return (
    <>
      {parents.length > 0 && (
        <div className="d-crumbs">
          {parents.map(p => (
            <button key={p.id} onClick={() => onNavigate({ type: 'project', projectId: p.id })}>
              {p.title || 'Новый проект'}
            </button>
          ))}
        </div>
      )}
      <div className="d-header__title-row">
        <Icon name="folder" size={24} className="d-header__icon" />
        <input
          className="d-header__title-input"
          value={title}
          placeholder="Новый проект"
          onChange={e => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={e => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') { setTitle(project.title); e.stopPropagation() }
          }}
        />
        <Menu items={[
          { label: 'Новая задача', icon: 'plus', onClick: () => addTask({ projectId: project.id }) },
          { label: 'Новая заметка', icon: 'note', onClick: () => addTask({ projectId: project.id, type: 'note' }) },
          { label: 'Подпроект', icon: 'folder', onClick: () => addProject({ parentId: project.id }) },
          'divider',
          ...(index > 0 ? [{ label: 'Переместить выше', icon: 'arrowUp', onClick: () => moveProject(project.id, -1) }] : []),
          ...(index >= 0 && index < siblings.length - 1 ? [{ label: 'Переместить ниже', icon: 'arrowDown', onClick: () => moveProject(project.id, 1) }] : []),
          { label: 'Удалить проект', icon: 'trash', danger: true, onClick: handleDelete },
        ]} />
      </div>
      {children.length > 0 && (
        <div className="d-subprojects">
          {children.map(c => (
            <button key={c.id} className="d-subproject" onClick={() => onNavigate({ type: 'project', projectId: c.id })}>
              <Icon name="folder" size={16} /> {c.title || 'Новый проект'}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function SearchBox() {
  const { searchQuery, setSearchQuery } = useTaskContext()
  const [open, setOpen] = useState(!!searchQuery)

  if (!open) {
    return (
      <button className="d-icon-btn" title="Поиск" onClick={() => setOpen(true)}>
        <Icon name="search" />
      </button>
    )
  }
  return (
    <div className="d-search">
      <Icon name="search" size={16} />
      <input
        autoFocus
        value={searchQuery}
        placeholder="Поиск задач и заметок"
        onChange={e => setSearchQuery(e.target.value)}
        onBlur={() => !searchQuery && setOpen(false)}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); setSearchQuery(''); setOpen(false) }
        }}
      />
      <button className="d-icon-btn d-icon-btn--sm" onClick={() => { setSearchQuery(''); setOpen(false) }} title="Закрыть поиск">
        <Icon name="x" size={14} />
      </button>
    </div>
  )
}

export default function MainView({ view, onNavigate, quickAddRef, mobile = false, planDay, onPlanDayChange }) {
  const {
    tasks, activeTasks, projects, filteredTasks, searchQuery, archiveCompleted, emptyTrash, addArchiveSection,
  } = useTaskContext()
  // Только что созданный раздел архива — фокус в его название
  const [focusSectionId, setFocusSectionId] = useState(null)
  const searching = searchQuery.trim() !== ''
  const meta = view.type === 'tag'
    ? { label: '#' + view.tag, icon: 'tag' }
    : VIEW_META[view.type] || VIEW_META.inbox
  const project = view.type === 'project' ? projects.find(p => p.id === view.projectId) : null

  const isList = ['inbox', 'today', 'noproject', 'someday', 'project', 'tag', 'completed', 'trash'].includes(view.type)
  const canAdd = !searching && !['completed', 'archive', 'trash', 'settings'].includes(view.type)
  const sortable = !searching && SORTABLE_VIEWS.includes(view.type)
  const [sortMode, setSortMode] = useSortMode(view)

  const groups = isList ? getGroups(view, tasks, activeTasks, sortMode) : []
  const listEmpty = groups.every(g => g.tasks.length === 0)

  const headerActions = () => {
    if (view.type === 'archive') {
      return (
        <button className="d-btn" onClick={() => setFocusSectionId(addArchiveSection({}).id)}>
          <Icon name="plus" size={16} /> Новый раздел
        </button>
      )
    }
    const hasClosed = groups.some(g => (g.key === 'all' || g.key === 'missed') && g.tasks.length > 0)
    if (view.type === 'completed' && hasClosed) {
      return (
        <button className="d-btn" onClick={archiveCompleted} title="Перенести все выполненные и невыполненные задачи в «Завершено»">
          <Icon name="box" size={16} /> Завершить выполненные
        </button>
      )
    }
    if (view.type === 'trash' && !listEmpty) {
      return (
        <button
          className="d-btn d-btn--danger"
          onClick={() => window.confirm('Удалить все задачи из корзины навсегда?') && emptyTrash()}
        >
          <Icon name="trash" size={16} /> Очистить корзину
        </button>
      )
    }
    return null
  }

  let body
  if (searching) {
    body = filteredTasks.length === 0
      ? <div className="d-empty"><p className="d-empty__title">Ничего не найдено</p></div>
      : (
        <section className="d-group">
          <div className="d-group__title">Найдено: {filteredTasks.length}</div>
          {filteredTasks.map(t => <TaskRow key={t.id} task={t} showProject />)}
        </section>
      )
  } else if (view.type === 'plans') {
    body = mobile ? <MobilePlans day={planDay} onDayChange={onPlanDayChange} /> : <PlansView />
  } else if (view.type === 'calendar') {
    body = mobile ? <MobileCalendar /> : <CalendarView />
  } else if (view.type === 'settings') {
    body = <SettingsView />
  } else if (view.type === 'archive') {
    body = <ArchiveView focusSectionId={focusSectionId} onFocused={() => setFocusSectionId(null)} />
  } else if (listEmpty) {
    body = (
      <div className="d-empty">
        <p className="d-empty__title">{EMPTY_TEXT[view.type] || 'Тут пока ничего нет'}</p>
        {canAdd && <p className="d-empty__hint">{mobile ? 'Нажмите «+», чтобы добавить задачу' : 'Нажмите ПРОБЕЛ или «Новая задача», чтобы добавить'}</p>}
        {view.type === 'trash' && <p className="d-empty__hint">Удалённые задачи попадают сюда, их можно восстановить</p>}
      </div>
    )
  } else {
    // Перетаскивать строки можно только на компьютере и в произвольном порядке
    body = <TaskGroups key={JSON.stringify(view)} groups={groups} view={view} manual={sortable && sortMode === 'manual' && !mobile} />
  }

  return (
    <div className={`d-view d-view--${view.type}`}>
      <header className="d-header">
        {project ? (
          <ProjectHeader project={project} onNavigate={onNavigate} />
        ) : (
          <div className="d-header__title-row">
            <Icon name={meta.icon} size={24} className="d-header__icon" />
            <h1 className="d-header__title">{meta.label}</h1>
            {headerActions()}
          </div>
        )}
        {view.type !== 'settings' && (
          <div className="d-header__tools">
            {mobile && view.type === 'today' && (
              <button className="d-icon-btn" title="Календарь" onClick={() => onNavigate({ type: 'calendar' })}>
                <Icon name="calendar" />
              </button>
            )}
            {sortable && (
              <Menu
                icon="sort"
                className={sortMode !== 'manual' ? 'd-icon-btn--on' : ''}
                title={'Сортировка: ' + SORT_MODES.find(m => m.id === sortMode).label.toLowerCase()}
                items={SORT_MODES.map(m => ({
                  label: m.label,
                  checked: m.id === sortMode,
                  onClick: () => setSortMode(m.id),
                }))}
              />
            )}
            <SearchBox />
          </div>
        )}
      </header>

      <div className={`d-body ${view.type === 'calendar' && !searching && !mobile ? 'd-body--fill' : ''}`}>{body}</div>

      {canAdd && !mobile && (
        <QuickAdd
          ref={quickAddRef}
          defaults={newTaskDefaults(view)}
          hint={view.type === 'today' || view.type === 'plans' || view.type === 'calendar'
            ? 'Новая задача на сегодня' : undefined}
        />
      )}
    </div>
  )
}

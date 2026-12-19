import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from './AuthContext'
import {
  subscribeUserTasks,
  subscribeUserProjects,
  upsertTask,
  deleteTaskDoc,
  upsertProject,
  deleteProjectDoc,
  subscribeArchiveSections,
  upsertArchiveSection,
  deleteArchiveSectionDoc,
} from '../firebase/firestoreService'
import { localToday, dateToLocalString } from '../utils/dateUtils'
import { normalizeTask, normalizeProject } from '../utils/normalize'
import { upcomingRepeatDate } from '../utils/repeat'
import { projectChildren, effectiveParentId } from '../utils/projectUtils'

const TaskContext = createContext(null)

// Поля, которые сохраняются с задержкой (пока человек печатает)
const TEXT_FIELDS = ['title', 'description', 'notes']
const TEXT_SAVE_DELAY = 700 // мс

export function TaskProvider({ children }) {
  const { currentUser } = useAuth()
  const uid = currentUser?.uid

  const [tasks, setTasks] = useState([])
  const [projects, setProjects] = useState([])
  const [archiveSections, setArchiveSections] = useState([])
  const [syncLoading, setSyncLoading] = useState(true)
  const [selectedTaskId, setSelectedTaskIdRaw] = useState(null)
  const [selectedProjectId, setSelectedProjectIdRaw] = useState(null)
  const [newTaskId, setNewTaskId] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterProjectId, setFilterProjectId] = useState(null)
  // Задачи хотя бы раз пришли с сервера (а не только из кэша)
  const [serverSynced, setServerSynced] = useState(false)
  // Текущий день — меняется в полночь, если приложение открыто
  const [today, setToday] = useState(localToday)

  useEffect(() => {
    const check = () => setToday(localToday())
    const timer = setInterval(check, 60 * 1000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  // Взаимное исключение: выбор задачи сбрасывает проект и наоборот
  const setSelectedTaskId = useCallback((id) => {
    setSelectedTaskIdRaw(id)
    if (id) setSelectedProjectIdRaw(null)
  }, [])

  const setSelectedProjectId = useCallback((id) => {
    setSelectedProjectIdRaw(id)
    if (id) setSelectedTaskIdRaw(null)
  }, [])

  // Актуальные списки для колбэков (без побочных эффектов внутри setState)
  const tasksRef = useRef(tasks)
  const projectsRef = useRef(projects)
  tasksRef.current = tasks
  projectsRef.current = projects

  // ---- Отложенная запись текста ----
  // Текстовые поля пишем в Firestore не на каждую букву,
  // а через паузу после последнего ввода
  const pendingRef = useRef({}) // { [taskId]: { поле: значение } }
  const timerRef = useRef(null)

  const flushPending = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = null
    const pending = pendingRef.current
    pendingRef.current = {}
    if (!uid) return
    Object.entries(pending).forEach(([id, changes]) => {
      upsertTask(uid, id, changes)
    })
  }, [uid])

  // Сохраняем несохранённое, когда вкладку сворачивают
  // или закрывают (на телефоне — уход из приложения)
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushPending()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushPending)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushPending)
      flushPending()
    }
  }, [flushPending])

  // Подписываемся на Firestore в реальном времени
  useEffect(() => {
    if (!uid) return

    setSyncLoading(true)

    let tasksReady = false
    let projectsReady = false

    const checkReady = () => {
      if (tasksReady && projectsReady) {
        clearTimeout(timeout)
        setSyncLoading(false)
      }
    }

    // Таймаут — если Firestore не ответил за 10 сек, снимаем спиннер
    const timeout = setTimeout(() => {
      console.warn('Firestore sync timeout')
      setSyncLoading(false)
    }, 10000)

    const handleError = () => {
      setSyncLoading(false)
      clearTimeout(timeout)
    }

    setServerSynced(false)
    const unsubTasks = subscribeUserTasks(uid, (remoteTasks, fromCache) => {
      if (!fromCache) setServerSynced(true)
      // Поверх данных сервера накладываем ещё не отправленный
      // текст, иначе он «откатится» во время набора
      const pending = pendingRef.current
      setTasks(remoteTasks.map(normalizeTask).map(t =>
        pending[t.id] ? { ...t, ...pending[t.id] } : t
      ))
      tasksReady = true
      checkReady()
    }, handleError)

    const unsubProjects = subscribeUserProjects(uid, (remoteProjects) => {
      setProjects(remoteProjects.map(normalizeProject))
      projectsReady = true
      checkReady()
    }, handleError)

    const unsubSections = subscribeArchiveSections(uid, (list) => {
      setArchiveSections(list.map(s => ({ ...s, title: typeof s.title === 'string' ? s.title : '' })))
    })

    return () => {
      clearTimeout(timeout)
      unsubTasks()
      unsubProjects()
      unsubSections()
    }
  }, [uid])

  // ---- Tasks CRUD ----

  // open: false — создать задачу, не открывая её карточку
  // (быстрое добавление нескольких задач подряд)
  const addTask = useCallback((taskData, { open = true } = {}) => {
    const task = {
      id: crypto.randomUUID(),
      title: '',
      description: '',
      links: [],
      tags: [],
      notes: '',
      projectId: null,
      dueDate: null,
      status: 'todo',
      type: 'task',
      createdAt: new Date().toISOString(),
      ...taskData,
    }
    // Оптимистичное обновление
    setTasks(prev => [...prev, task])
    if (open) {
      setSelectedTaskId(task.id)
      setNewTaskId(task.id)
    }
    if (uid) upsertTask(uid, task.id, task)
    return task
  }, [uid, setSelectedTaskId])

  const updateTask = useCallback((id, changes) => {
    // Запоминаем, когда задачу выполнили — для раздела «Выполнено»
    if ('status' in changes && !('completedAt' in changes)) {
      changes = { ...changes, completedAt: changes.status === 'done' ? new Date().toISOString() : null }
    }
    // Без даты нет и времени
    if ('dueDate' in changes && !changes.dueDate && !('dueTime' in changes)) {
      changes = { ...changes, dueTime: null }
    }
    setTasks(prev => prev.map(t => (t.id === id ? { ...t, ...changes } : t)))
    if (!uid) return

    const pending = pendingRef.current
    pending[id] = { ...pending[id], ...changes }

    const onlyText = Object.keys(changes).every(k => TEXT_FIELDS.includes(k))
    if (onlyText) {
      clearTimeout(timerRef.current)
      timerRef.current = setTimeout(flushPending, TEXT_SAVE_DELAY)
    } else {
      // Статус, дата, проект и т.п. — сразу (вместе с набранным текстом)
      flushPending()
    }
  }, [uid, flushPending])

  const archiveCompleted = useCallback(() => {
    const ids = tasksRef.current
      .filter(t => t.type !== 'note' && (t.status === 'done' || t.status === 'missed') && !t.archived && !t.deleted)
      .map(t => t.id)
    if (ids.length === 0) return
    const idSet = new Set(ids)
    setTasks(prev => prev.map(t => (idSet.has(t.id) ? { ...t, archived: true } : t)))
    if (uid) ids.forEach(id => upsertTask(uid, id, { archived: true }))
    if (idSet.has(selectedTaskId)) setSelectedTaskIdRaw(null)
  }, [uid, selectedTaskId])

  // «Удалить» — переместить в корзину, оттуда можно восстановить
  const deleteTask = useCallback((id) => {
    updateTask(id, { deleted: true, deletedAt: new Date().toISOString() })
    setSelectedTaskIdRaw(prev => (prev === id ? null : prev))
  }, [updateTask])

  const restoreTask = useCallback((id) => {
    updateTask(id, { deleted: false, deletedAt: null })
  }, [updateTask])

  // Удаление навсегда (из корзины)
  const deleteTaskForever = useCallback((id) => {
    // Иначе отложенная запись создаст задачу заново
    delete pendingRef.current[id]
    setTasks(prev => prev.filter(t => t.id !== id))
    setSelectedTaskIdRaw(prev => (prev === id ? null : prev))
    if (uid) deleteTaskDoc(uid, id)
  }, [uid])

  const emptyTrash = useCallback(() => {
    tasksRef.current.filter(t => t.deleted).forEach(t => deleteTaskForever(t.id))
  }, [deleteTaskForever])

  // Повторяющаяся задача тоже просто отмечается выполненной —
  // следующий повтор появится с началом нового дня (см. ниже)
  const toggleTaskDone = useCallback((id) => {
    const task = tasksRef.current.find(t => t.id === id)
    if (!task) return
    const status = task.status === 'done' ? 'todo' : 'done'
    updateTask(id, { status })
  }, [updateTask])

  // ---- Повторы при смене дня ----
  // У повторяющейся задачи всегда одна активная копия. Когда её день прошёл:
  //  - выполнена → в истории остаётся выполненная запись, а задача
  //    переезжает на следующий повтор;
  //  - не выполнена → в истории остаётся запись «не выполнено», а задача
  //    переезжает на ближайший повтор (не раньше сегодня), без накопления
  //    просроченных копий.
  // Запись истории получает id «<задача>@<дата>» — если смену дня обработают
  // сразу два устройства, они запишут одно и то же, без дублей.
  useEffect(() => {
    if (!uid || !serverSynced) return
    const rolled = new Map() // id → изменения исходной задачи
    const copies = []
    tasksRef.current.forEach(t => {
      if (t.type === 'note' || !t.repeat || !t.dueDate || t.archived || t.deleted) return
      const done = t.status === 'done'
      const doneDay = done && t.completedAt ? dateToLocalString(new Date(t.completedAt)) : t.dueDate
      const dayPassed = done ? doneDay < today : t.dueDate < today
      if (!dayPassed) return

      copies.push({
        ...t,
        id: `${t.id}@${t.dueDate}`,
        repeat: null,
        repeatOf: t.id,
        someday: false,
        status: done ? 'done' : 'missed',
        completedAt: done ? (t.completedAt || null) : null,
      })
      rolled.set(t.id, {
        dueDate: upcomingRepeatDate(t.repeat, t.dueDate, today),
        status: 'todo',
        completedAt: null,
        someday: false,
      })
    })
    if (rolled.size === 0) return

    setTasks(prev => [
      ...prev
        .filter(t => !copies.some(c => c.id === t.id))
        .map(t => (rolled.has(t.id) ? { ...t, ...rolled.get(t.id) } : t)),
      ...copies,
    ])
    copies.forEach(c => upsertTask(uid, c.id, c))
    rolled.forEach((changes, id) => upsertTask(uid, id, changes))
  }, [uid, serverSynced, today, tasks])

  // ---- Projects CRUD ----

  const addProject = useCallback((data) => {
    const project = {
      id: crypto.randomUUID(),
      title: '',
      parentId: null,
      createdAt: new Date().toISOString(),
      ...data,
    }
    setProjects(prev => [...prev, project])
    if (uid) upsertProject(uid, project.id, project)
    return project
  }, [uid])

  const updateProject = useCallback((id, changes) => {
    setProjects(prev => prev.map(p => (p.id === id ? { ...p, ...changes } : p)))
    if (uid) upsertProject(uid, id, changes)
  }, [uid])

  const deleteProject = useCallback((id) => {
    // Собираем все id для удаления (проект + подпроекты)
    const all = projectsRef.current
    const idsToDelete = new Set()
    const collectIds = (parentId) => {
      idsToDelete.add(parentId)
      all.filter(p => p.parentId === parentId).forEach(p => collectIds(p.id))
    }
    collectIds(id)

    // Задачи удалённых проектов переезжают во «Входящие»
    const orphanIds = tasksRef.current
      .filter(t => idsToDelete.has(t.projectId))
      .map(t => t.id)

    setProjects(prev => prev.filter(p => !idsToDelete.has(p.id)))
    setTasks(prev => prev.map(t =>
      idsToDelete.has(t.projectId) ? { ...t, projectId: null } : t
    ))
    setSelectedProjectIdRaw(prev => (idsToDelete.has(prev) ? null : prev))
    setFilterProjectId(prev => (idsToDelete.has(prev) ? null : prev))

    if (uid) {
      orphanIds.forEach(tid => upsertTask(uid, tid, { projectId: null }))
      idsToDelete.forEach(pid => deleteProjectDoc(uid, pid))
    }
  }, [uid])

  // ---- Ручной порядок ----

  // ids — новый порядок братьев; moved — { id, parentId } проекта,
  // перетащенного из другого родителя
  const reorderProjects = useCallback((ids, moved = null) => {
    const changes = new Map()
    ids.forEach((id, i) => {
      const p = projectsRef.current.find(x => x.id === id)
      if (!p) return
      const c = {}
      if (p.order !== i) c.order = i
      if (moved && moved.id === id && (p.parentId || null) !== moved.parentId) c.parentId = moved.parentId
      if (Object.keys(c).length) changes.set(id, c)
    })
    if (changes.size === 0) return
    setProjects(prev => prev.map(p => (changes.has(p.id) ? { ...p, ...changes.get(p.id) } : p)))
    if (uid) changes.forEach((c, id) => upsertProject(uid, id, c))
  }, [uid])

  // dir: -1 — выше, +1 — ниже (среди проектов того же уровня)
  const moveProject = useCallback((id, dir) => {
    const all = projectsRef.current
    const p = all.find(x => x.id === id)
    if (!p) return
    const sibs = projectChildren(all, effectiveParentId(p, all)).map(x => x.id)
    const i = sibs.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= sibs.length) return
    ;[sibs[i], sibs[j]] = [sibs[j], sibs[i]]
    reorderProjects(sibs)
  }, [reorderProjects])

  // ids — задачи списка в новом порядке
  const reorderTasks = useCallback((ids) => {
    const changes = new Map()
    ids.forEach((id, i) => {
      const t = tasksRef.current.find(x => x.id === id)
      if (t && t.order !== i) changes.set(id, i)
    })
    if (changes.size === 0) return
    setTasks(prev => prev.map(t => (changes.has(t.id) ? { ...t, order: changes.get(t.id) } : t)))
    if (uid) changes.forEach((order, id) => upsertTask(uid, id, { order }))
  }, [uid])

  // ---- Разделы архива (для заметок) ----

  const addArchiveSection = useCallback((data) => {
    const section = { id: crypto.randomUUID(), title: '', createdAt: new Date().toISOString(), ...data }
    setArchiveSections(prev => [...prev, section])
    if (uid) upsertArchiveSection(uid, section.id, section)
    return section
  }, [uid])

  const updateArchiveSection = useCallback((id, changes) => {
    setArchiveSections(prev => prev.map(s => (s.id === id ? { ...s, ...changes } : s)))
    if (uid) upsertArchiveSection(uid, id, changes)
  }, [uid])

  // Заметки удалённого раздела остаются в архиве «Без раздела»
  const deleteArchiveSection = useCallback((id) => {
    const orphanIds = tasksRef.current.filter(t => t.archiveSectionId === id).map(t => t.id)
    setArchiveSections(prev => prev.filter(s => s.id !== id))
    setTasks(prev => prev.map(t => (t.archiveSectionId === id ? { ...t, archiveSectionId: null } : t)))
    if (uid) {
      orphanIds.forEach(tid => upsertTask(uid, tid, { archiveSectionId: null }))
      deleteArchiveSectionDoc(uid, id)
    }
  }, [uid])

  // ---- Computed ----

  const selectedTask = tasks.find(t => t.id === selectedTaskId) || null

  // Активные — не в архиве и не в корзине
  const activeTasks = tasks.filter(t => !t.archived && !t.deleted)

  const query = searchQuery.trim().toLowerCase()
  // Поиск по всем активным задачам и заметкам
  const filteredTasks = query
    ? activeTasks.filter(t =>
        (t.title || '').toLowerCase().includes(query) ||
        (t.description || '').toLowerCase().includes(query) ||
        (t.notes || '').toLowerCase().includes(query) ||
        (t.tags || []).some(tag => tag.toLowerCase().includes(query))
      )
    : activeTasks

  const todayStr = localToday()
  const closed = t => t.status === 'done' || t.status === 'missed'

  const todayTasks = activeTasks.filter(
    t => t.type !== 'note' && t.dueDate === todayStr && !closed(t)
  )

  const overdueTasks = activeTasks.filter(
    t => t.type !== 'note' && t.dueDate && t.dueDate < todayStr && !closed(t)
  )

  const inboxTasks = activeTasks.filter(t => !t.projectId)

  // Все тэги (для подсказок), без учёта регистра
  const allTags = [...new Map(
    tasks.filter(t => !t.deleted).flatMap(t => t.tags || []).map(tag => [tag.toLowerCase(), tag])
  ).values()].sort((a, b) => a.localeCompare(b, 'ru'))

  return (
    <TaskContext.Provider
      value={{
        tasks,
        activeTasks,
        projects,
        filteredTasks,
        selectedTask,
        selectedTaskId,
        setSelectedTaskId,
        selectedProjectId,
        setSelectedProjectId,
        newTaskId,
        setNewTaskId,
        syncLoading,
        todayTasks,
        overdueTasks,
        inboxTasks,
        allTags,
        searchQuery,
        setSearchQuery,
        filterProjectId,
        setFilterProjectId,
        addTask,
        updateTask,
        flushPending,
        deleteTask,
        restoreTask,
        deleteTaskForever,
        emptyTrash,
        archiveCompleted,
        toggleTaskDone,
        addProject,
        updateProject,
        deleteProject,
        reorderProjects,
        moveProject,
        reorderTasks,
        archiveSections,
        addArchiveSection,
        updateArchiveSection,
        deleteArchiveSection,
      }}
    >
      {children}
    </TaskContext.Provider>
  )
}

export function useTaskContext() {
  const ctx = useContext(TaskContext)
  if (!ctx) throw new Error('useTaskContext must be used inside TaskProvider')
  return ctx
}

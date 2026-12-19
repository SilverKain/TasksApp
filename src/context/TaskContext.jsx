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
  subscribeKeyring,
  ensureKeyring,
} from '../firebase/firestoreService'
import { localToday, dateToLocalString } from '../utils/dateUtils'
import { normalizeTask, normalizeProject } from '../utils/normalize'
import { upcomingRepeatDate } from '../utils/repeat'
import { projectChildren, effectiveParentId } from '../utils/projectUtils'
import {
  SECRET_FIELDS, BLANK_SECRET, pickSecret, openSecret, sealSecret, generateKeyEntry, hasKey,
} from '../utils/secret'

// Копия объекта без перечисленных полей
const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)))
const pick = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => keys.includes(k)))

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

  // ---- Скрытые (зашифрованные) задачи ----
  const keyringRef = useRef(null) // { current, keys } из users/{uid}/meta/crypto
  const [keyringLoaded, setKeyringLoaded] = useState(false)
  // Текст скрытой задачи, который сейчас шифруется и ещё не записан —
  // накладывается поверх данных сервера, чтобы не «откатывался»
  const inflightRef = useRef({}) // { [taskId]: { поле: значение } }
  const writeChainRef = useRef({}) // { [taskId]: Promise } — записи по очереди
  const writeSeqRef = useRef({}) // { [taskId]: номер последней записи }

  /**
   * Единственное место записи задач в Firestore.
   * Если задача скрытая и меняется её текст — текст шифруется,
   * а в открытых полях остаётся пусто.
   */
  const writeTask = useCallback((id, changes) => {
    if (!uid) return
    const base = tasksRef.current.find(t => t.id === id)
    const full = { ...(base || {}), ...changes }
    const touchesSecret = SECRET_FIELDS.some(f => f in changes) || changes.hidden === true
    const plain = omit(changes, ['locked'])

    // Не открылась (нет ключа) — текст не трогаем, шифр остаётся прежним
    if (full.locked) {
      const safe = omit(plain, [...SECRET_FIELDS, 'hidden'])
      // Новая запись-копия (история повтора) — с тем же шифром
      if (!base) Object.assign(safe, BLANK_SECRET, { hidden: true })
      if (Object.keys(safe).length) upsertTask(uid, id, safe)
      return
    }
    // Сделали обычной — пишем открытый текст и убираем шифр
    if (changes.hidden === false) {
      upsertTask(uid, id, { ...omit(plain, ['enc']), ...pickSecret(full), hidden: false, enc: null })
      return
    }
    if (!full.hidden || !touchesSecret) {
      upsertTask(uid, id, omit(plain, ['enc']))
      return
    }

    // Скрытая задача, меняется текст — шифруем
    const secret = pickSecret(full)
    const others = omit(plain, [...SECRET_FIELDS, 'enc'])
    const seq = (writeSeqRef.current[id] || 0) + 1
    writeSeqRef.current[id] = seq
    inflightRef.current[id] = { ...inflightRef.current[id], ...pick(changes, SECRET_FIELDS) }

    const prev = writeChainRef.current[id] || Promise.resolve()
    writeChainRef.current[id] = prev.then(async () => {
      try {
        const enc = await sealSecret(keyringRef.current, secret)
        upsertTask(uid, id, { ...others, ...BLANK_SECRET, hidden: true, enc })
      } catch (err) {
        console.error('Шифрование не удалось, текст не записан', err)
        // Остальные поля (дата, статус…) всё равно сохраняем
        const rest = omit(others, ['hidden'])
        if (Object.keys(rest).length) upsertTask(uid, id, rest)
        alert('Не удалось зашифровать скрытую запись — изменения текста не сохранены.\n' + err.message)
      } finally {
        if (writeSeqRef.current[id] === seq) delete inflightRef.current[id]
      }
    })
  }, [uid])

  const flushPending = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = null
    const pending = pendingRef.current
    pendingRef.current = {}
    if (!uid) return
    Object.entries(pending).forEach(([id, changes]) => {
      writeTask(id, changes)
    })
  }, [uid, writeTask])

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
    let raw = null // последние задачи с сервера (скрытые — зашифрованы)
    let seq = 0
    // Расшифровать скрытые и показать. Повторяется, когда придёт ключ
    const apply = async () => {
      if (!raw) return
      const my = ++seq
      const keyring = keyringRef.current
      const list = await Promise.all(raw.map(async t => {
        if (!t.hidden || !t.enc) return t
        try {
          return { ...t, ...(await openSecret(keyring, t.enc)), locked: false }
        } catch {
          // Ключ ещё не загрузился или запись не открывается —
          // показываем заглушку, данные в базе не трогаем
          return { ...t, ...BLANK_SECRET, title: 'Скрытая запись', locked: true }
        }
      }))
      if (my !== seq) return // пока расшифровывали, пришли новые данные
      // Поверх данных сервера накладываем ещё не отправленный
      // текст, иначе он «откатится» во время набора
      const pending = pendingRef.current
      const inflight = inflightRef.current
      setTasks(list.map(t => (pending[t.id] || inflight[t.id]
        ? { ...t, ...inflight[t.id], ...pending[t.id] }
        : t)))
    }

    const unsubTasks = subscribeUserTasks(uid, (remoteTasks, fromCache) => {
      if (!fromCache) setServerSynced(true)
      raw = remoteTasks.map(normalizeTask)
      apply().then(() => {
        tasksReady = true
        checkReady()
      })
    }, handleError)

    setKeyringLoaded(false)
    const unsubKeyring = subscribeKeyring(uid, (keyring) => {
      keyringRef.current = keyring
      setKeyringLoaded(true)
      apply()
    })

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
      unsubKeyring()
      keyringRef.current = null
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
    if (uid) writeTask(task.id, task)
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
    // Скрытую запись, которая не открылась, нельзя править и раскрывать
    if (tasksRef.current.find(t => t.id === id)?.locked) {
      changes = omit(changes, [...SECRET_FIELDS, 'hidden'])
      if (Object.keys(changes).length === 0) return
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

  // Скрыть (зашифровать текст) или сделать обычной.
  // При первом скрытии создаётся ключ — для этого нужен интернет
  const setTaskHidden = useCallback(async (id, hidden) => {
    const task = tasksRef.current.find(t => t.id === id)
    if (!task || task.locked || !!task.hidden === hidden) return
    if (hidden && !hasKey(keyringRef.current)) {
      try {
        keyringRef.current = await ensureKeyring(uid, generateKeyEntry)
      } catch (err) {
        console.error(err)
        alert('Не удалось создать ключ шифрования. Для первого скрытия нужен интернет.\n' + err.message)
        return
      }
    }
    updateTask(id, { hidden })
  }, [uid, updateTask])

  // Данные для резервной копии: скрытые записи — в зашифрованном виде,
  // вместе с ключами, чтобы копию можно было восстановить
  const exportData = useCallback(async () => {
    flushPending()
    const keyring = keyringRef.current
    const list = await Promise.all(tasksRef.current.map(async t => {
      const clean = omit(t, ['locked'])
      if (!t.hidden) return omit(clean, ['enc'])
      if (t.locked) return { ...clean, ...BLANK_SECRET }
      return { ...clean, ...BLANK_SECRET, enc: await sealSecret(keyring, t) }
    }))
    return {
      tasks: list,
      projects: projectsRef.current,
      archiveSections,
      ...(hasKey(keyring) ? { cryptoKeys: keyring } : {}),
      exportedAt: new Date().toISOString(),
    }
  }, [flushPending, archiveSections])

  const archiveCompleted = useCallback(() => {
    const ids = tasksRef.current
      .filter(t => t.type !== 'note' && (t.status === 'done' || t.status === 'missed') && !t.archived && !t.deleted)
      .map(t => t.id)
    if (ids.length === 0) return
    const idSet = new Set(ids)
    setTasks(prev => prev.map(t => (idSet.has(t.id) ? { ...t, archived: true } : t)))
    if (uid) ids.forEach(id => writeTask(id, { archived: true }))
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
    copies.forEach(c => writeTask(c.id, c))
    rolled.forEach((changes, id) => writeTask(id, changes))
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
      orphanIds.forEach(tid => writeTask(tid, { projectId: null }))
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
    if (uid) changes.forEach((order, id) => writeTask(id, { order }))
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
      orphanIds.forEach(tid => writeTask(tid, { archiveSectionId: null }))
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
        setTaskHidden,
        exportData,
        keyringLoaded,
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

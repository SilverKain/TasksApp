import { db } from './firebaseConfig'
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
} from 'firebase/firestore'

const tasksCol  = (uid) => collection(db, 'users', uid, 'tasks')
const projsCol  = (uid) => collection(db, 'users', uid, 'projects')
const taskDoc   = (uid, id) => doc(db, 'users', uid, 'tasks', id)
const projectDoc = (uid, id) => doc(db, 'users', uid, 'projects', id)
const sectionsCol = (uid) => collection(db, 'users', uid, 'archiveSections')
const sectionDoc = (uid, id) => doc(db, 'users', uid, 'archiveSections', id)

/**
 * Подписка на задачи пользователя в реальном времени.
 * Второй аргумент колбэка — fromCache: данные из локального кэша,
 * ещё не сверенные с сервером.
 */
export function subscribeUserTasks(uid, callback, onError) {
  return onSnapshot(tasksCol(uid), { includeMetadataChanges: true }, (snap) => {
    callback(snap.docs.map(d => ({ ...d.data(), id: d.id })), snap.metadata.fromCache)
  }, (err) => {
    console.error('subscribeUserTasks error:', err)
    onError && onError(err)
  })
}

/** Подписка на проекты пользователя в реальном времени */
export function subscribeUserProjects(uid, callback, onError) {
  return onSnapshot(projsCol(uid), (snap) => {
    callback(snap.docs.map(d => ({ ...d.data(), id: d.id })))
  }, (err) => {
    console.error('subscribeUserProjects error:', err)
    onError && onError(err)
  })
}

const logError = (what) => (err) =>
  console.error(`Firestore: ошибка (${what})`, err)

/**
 * Создать / обновить задачу.
 * merge: true — пишем только переданные поля,
 * чтобы правки с телефона и ПК не затирали друг друга.
 */
export function upsertTask(uid, id, fields) {
  return setDoc(taskDoc(uid, id), fields, { merge: true })
    .catch(logError('запись задачи'))
}

/** Удалить задачу */
export function deleteTaskDoc(uid, taskId) {
  return deleteDoc(taskDoc(uid, taskId))
    .catch(logError('удаление задачи'))
}

/** Создать / обновить проект (только переданные поля) */
export function upsertProject(uid, id, fields) {
  return setDoc(projectDoc(uid, id), fields, { merge: true })
    .catch(logError('запись проекта'))
}

/** Удалить проект */
export function deleteProjectDoc(uid, projectId) {
  return deleteDoc(projectDoc(uid, projectId))
    .catch(logError('удаление проекта'))
}

/** Подписка на разделы архива */
export function subscribeArchiveSections(uid, callback, onError) {
  return onSnapshot(sectionsCol(uid), (snap) => {
    callback(snap.docs.map(d => ({ ...d.data(), id: d.id })))
  }, (err) => {
    console.error('subscribeArchiveSections error:', err)
    onError && onError(err)
  })
}

/** Создать / обновить раздел архива */
export function upsertArchiveSection(uid, id, fields) {
  return setDoc(sectionDoc(uid, id), fields, { merge: true })
    .catch(logError('запись раздела архива'))
}

/** Удалить раздел архива */
export function deleteArchiveSectionDoc(uid, id) {
  return deleteDoc(sectionDoc(uid, id))
    .catch(logError('удаление раздела архива'))
}

/**
 * Импорт из уже распарсенного объекта { tasks, projects }.
 * Существующие записи с теми же id перезаписываются,
 * остальные остаются как есть.
 */
export async function importFromData(uid, data) {
  if (!Array.isArray(data.tasks) || !Array.isArray(data.projects)) {
    throw new Error('Неверный формат: ожидаются поля tasks и projects')
  }
  const ops = [
    ...data.tasks.map(t => [taskDoc(uid, t.id), t]),
    ...data.projects.map(p => [projectDoc(uid, p.id), p]),
    ...(Array.isArray(data.archiveSections) ? data.archiveSections : [])
      .map(s => [sectionDoc(uid, s.id), s]),
  ]
  // В одном батче Firestore — не больше 500 операций
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db)
    ops.slice(i, i + 450).forEach(([ref, value]) => batch.set(ref, value))
    await batch.commit()
  }
}

// ---- Ключи для скрытых задач ----

const cryptoDoc = (uid) => doc(db, 'users', uid, 'meta', 'crypto')

/** Подписка на связку ключей { current, keys } (null — ещё нет) */
export function subscribeKeyring(uid, callback) {
  return onSnapshot(cryptoDoc(uid), (snap) => {
    callback(snap.exists() ? snap.data() : null)
  }, (err) => console.error('subscribeKeyring error:', err))
}

/**
 * Создать ключ, если его ещё нет. В транзакции — чтобы два устройства
 * не создали два разных ключа одновременно. Нужен интернет.
 */
export async function ensureKeyring(uid, makeEntry) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cryptoDoc(uid))
    const data = snap.exists() ? snap.data() : null
    if (data?.current && data.keys?.[data.current]) return data
    const { id, b64 } = await makeEntry()
    const next = { current: id, keys: { ...(data?.keys || {}), [id]: b64 } }
    tx.set(cryptoDoc(uid), next)
    return next
  })
}

/** Добавить ключи из резервной копии (текущий ключ не меняется) */
export async function mergeKeyring(uid, keyring) {
  if (!keyring?.keys || typeof keyring.keys !== 'object') return
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(cryptoDoc(uid))
    const data = snap.exists() ? snap.data() : {}
    const next = {
      current: data.current && data.keys?.[data.current] ? data.current : keyring.current,
      keys: { ...keyring.keys, ...(data.keys || {}) },
    }
    tx.set(cryptoDoc(uid), next)
  })
}

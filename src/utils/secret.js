/**
 * Скрытые задачи и заметки: текст хранится в Firestore зашифрованным
 * (AES-GCM 256 из Web Crypto). Ключ лежит в аккаунте пользователя —
 * это защита от случайного взгляда (консоль Firebase, сама база),
 * а не от взлома аккаунта.
 *
 * Связка ключей: { current: id, keys: { id: base64 } }. Старые ключи
 * не удаляются, поэтому зашифрованное раньше всегда можно открыть.
 */

/** Поля, которые шифруются. Тэги, дата, проект и прочее остаются открытыми */
export const SECRET_FIELDS = ['title', 'description', 'notes', 'links']

/** Как выглядят скрытые поля в базе */
export const BLANK_SECRET = { title: '', description: '', notes: '', links: [] }

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}
const fromB64 = (str) => Uint8Array.from(atob(str), c => c.charCodeAt(0))

export function pickSecret(task) {
  return {
    title: typeof task.title === 'string' ? task.title : '',
    description: typeof task.description === 'string' ? task.description : '',
    notes: typeof task.notes === 'string' ? task.notes : '',
    links: Array.isArray(task.links) ? task.links : [],
  }
}

/** Новый случайный ключ для связки */
export async function generateKeyEntry() {
  const raw = crypto.getRandomValues(new Uint8Array(32))
  const id = toB64(crypto.getRandomValues(new Uint8Array(6))).replace(/[^a-zA-Z0-9]/g, 'x')
  return { id, b64: toB64(raw) }
}

// Импортированные CryptoKey по id — чтобы не импортировать каждый раз
const keyCache = new Map()

async function getKey(keyring, id) {
  const b64 = keyring?.keys?.[id]
  if (!b64) throw new Error('Нет ключа ' + id)
  const cacheId = id + ':' + b64
  if (!keyCache.has(cacheId)) {
    keyCache.set(cacheId, crypto.subtle.importKey('raw', fromB64(b64), 'AES-GCM', false, ['encrypt', 'decrypt']))
  }
  return keyCache.get(cacheId)
}

export const hasKey = (keyring) => !!(keyring?.current && keyring.keys?.[keyring.current])

// Расшифрованное по тексту шифра — шифр не меняется, пока не поменяли текст
const openCache = new Map()

/** enc → { title, description, notes, links }. Бросает ошибку, если не открывается */
export async function openSecret(keyring, enc) {
  if (!enc || typeof enc.d !== 'string' || typeof enc.iv !== 'string') throw new Error('Нет зашифрованных данных')
  const cacheId = enc.k + ':' + enc.iv + ':' + enc.d
  if (openCache.has(cacheId)) return openCache.get(cacheId)
  const key = await getKey(keyring, enc.k)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(enc.iv) }, key, fromB64(enc.d))
  const data = pickSecret(JSON.parse(new TextDecoder().decode(plain)))
  openCache.set(cacheId, data)
  return data
}

/**
 * Зашифровать поля задачи. Перед тем как вернуть результат,
 * расшифровывает его обратно и сверяет — если не совпало, бросает
 * ошибку, и в базу ничего не пишется.
 */
export async function sealSecret(keyring, task) {
  if (!hasKey(keyring)) throw new Error('Ключ шифрования ещё не загружен')
  const data = pickSecret(task)
  const json = JSON.stringify(data)
  const key = await getKey(keyring, keyring.current)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json))
  const enc = { k: keyring.current, iv: toB64(iv), d: toB64(cipher) }

  const check = await openSecret(keyring, enc)
  if (JSON.stringify(check) !== json) throw new Error('Проверка шифрования не прошла')
  return enc
}

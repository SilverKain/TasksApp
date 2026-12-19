/**
 * Ручной порядок проектов и задач — поле order (число).
 * У кого order задан, идут первыми по возрастанию; новые записи
 * без order — в конце, по дате создания.
 */
const hasOrder = x => typeof x.order === 'number' && isFinite(x.order)

export function byOrder(a, b) {
  const ao = hasOrder(a), bo = hasOrder(b)
  if (ao && bo && a.order !== b.order) return a.order - b.order
  if (ao !== bo) return ao ? -1 : 1
  return (a.createdAt || '').localeCompare(b.createdAt || '')
}

export const sortByOrder = list => [...list].sort(byOrder)

/** Новый порядок id: movedId ставится до или после targetId */
export function moveInList(ids, movedId, targetId, after) {
  const rest = ids.filter(id => id !== movedId)
  let i = rest.indexOf(targetId)
  if (i < 0) return null
  if (after) i++
  rest.splice(i, 0, movedId)
  return rest
}

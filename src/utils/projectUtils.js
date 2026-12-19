import { sortByOrder } from './order'

/**
 * Возвращает массив проектов от корня до указанного id,
 * например: [{ id: 'p1', title: 'Работа' }, { id: 'p1-2', title: 'Разработка' }]
 */
export function getProjectPath(projectId, allProjects) {
  if (!projectId) return []
  const map = new Map(allProjects.map(p => [p.id, p]))
  const path = []
  const seen = new Set()
  let current = map.get(projectId)
  // seen — защита от цикла (A → B → A), иначе бесконечный цикл
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.unshift(current)
    current = current.parentId ? map.get(current.parentId) : null
  }
  return path
}

/**
 * Возвращает строку пути вида "Проект / Подпроект"
 */
export function getProjectPathString(projectId, allProjects) {
  return getProjectPath(projectId, allProjects).map(p => p.title).join(' / ')
}

/**
 * Список проектов для <select>: полный путь как подпись,
 * отсортировано по пути, чтобы подпроекты шли под родителем
 */
export function getProjectOptions(allProjects) {
  return allProjects
    .map(p => ({
      id: p.id,
      label: getProjectPathString(p.id, allProjects) || 'Новый проект',
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** id родителя с учётом удалённых родителей (такой проект считается корневым) */
export function effectiveParentId(project, allProjects) {
  const pid = project.parentId
  return pid && allProjects.some(p => p.id === pid) ? pid : null
}

/** Дочерние проекты (parentId = null — корневые) в ручном порядке */
export function projectChildren(allProjects, parentId) {
  return sortByOrder(allProjects.filter(p => effectiveParentId(p, allProjects) === (parentId || null)))
}

/** Лежит ли проект id внутри ancestorId (или совпадает с ним) */
export function isInsideProject(id, ancestorId, allProjects) {
  return getProjectPath(id, allProjects).some(p => p.id === ancestorId)
}

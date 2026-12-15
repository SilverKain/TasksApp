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

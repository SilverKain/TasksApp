import React from 'react'
import { useTaskContext } from '../../context/TaskContext'
import TaskItem from '../TaskItem/TaskItem'
import './SearchBar.css'

function SearchResults() {
  const { filteredTasks, setMobileTab } = useTaskContext()

  return (
    <div className="search-results">
      <div className="search-results__header">
        Найдено: {filteredTasks.length}
      </div>
      <div className="search-results__list">
        {filteredTasks.length === 0 ? (
          <p className="search-results__empty">Ничего не найдено</p>
        ) : (
          filteredTasks.map(task => (
            // На телефоне сразу открываем вкладку задачи
            <div key={task.id} onClick={() => setMobileTab('task')}>
              <TaskItem task={task} showProject />
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default SearchResults

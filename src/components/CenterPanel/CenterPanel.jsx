import React from 'react'
import TaskDetails from '../TaskDetails/TaskDetails'
import ProjectView from '../ProjectView/ProjectView'
import ErrorBoundary from '../ErrorBoundary/ErrorBoundary'
import { useTaskContext } from '../../context/TaskContext'
import './CenterPanel.css'

function CenterPanel() {
  const {
    selectedProjectId,
    selectedTaskId,
    setSelectedTaskId,
    setSelectedProjectId,
  } = useTaskContext()

  // Ошибка в одной задаче не роняет всё приложение
  return (
    <main className="center-panel">
      <ErrorBoundary
        resetKey={`${selectedTaskId}|${selectedProjectId}`}
        title="Не удалось открыть"
        onReset={() => {
          setSelectedTaskId(null)
          setSelectedProjectId(null)
        }}
      >
        {selectedProjectId && !selectedTaskId
          ? <ProjectView />
          : <TaskDetails />}
      </ErrorBoundary>
    </main>
  )
}

export default CenterPanel

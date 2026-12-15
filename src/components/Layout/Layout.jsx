import React, { useEffect, useState } from 'react'
import './Layout.css'
import SidebarLeft from '../SidebarLeft/SidebarLeft'
import CenterPanel from '../CenterPanel/CenterPanel'
import SidebarRight from '../SidebarRight/SidebarRight'
import UserBadge from '../Auth/UserBadge'
import { useTaskContext } from '../../context/TaskContext'
import DesktopApp from '../Desktop/DesktopApp'

const MOBILE_QUERY = '(max-width: 768px)'

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const onChange = () => setIsMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return isMobile
}

const TABS = [
  { id: 'projects', label: 'Проекты', icon: '📁' },
  { id: 'today', label: 'Сегодня', icon: '📅' },
  { id: 'task', label: 'Задача', icon: '📝' },
  { id: 'calendar', label: 'Календарь', icon: '🗓' },
  { id: 'inbox', label: 'Входящие', icon: '📥' },
]

function Layout() {
  const { mobileTab, setMobileTab } = useTaskContext()
  const isMobile = useIsMobile()

  // Рендерим только одну версию: иначе обе открывали бы
  // карточку новой задачи и спорили за фокус
  if (!isMobile) return <DesktopApp />

  return (
    <>
      {/* Mobile layout */}
      <div className="mobile-tabs">
        <div className="mobile-content">
          {(mobileTab === 'projects' || mobileTab === 'today') && <SidebarLeft activeTab={mobileTab} />}
          {mobileTab === 'task' && <CenterPanel />}
          {(mobileTab === 'calendar' || mobileTab === 'inbox') && <SidebarRight activeTab={mobileTab} />}
        </div>
        <nav className="mobile-tab-bar">
          {TABS.map(tab => (
            <button
              key={tab.id}
              className={mobileTab === tab.id ? 'active' : ''}
              onClick={() => setMobileTab(tab.id)}
            >
              <span>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
          <div className="mobile-tab-bar__user">
            <UserBadge variant="mobile" />
          </div>
        </nav>
      </div>
    </>
  )
}

export default Layout

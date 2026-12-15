import React, { useEffect, useState } from 'react'
import DesktopApp from '../Desktop/DesktopApp'
import MobileApp from '../Mobile/MobileApp'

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

// Рендерим только одну версию: иначе обе открывали бы
// карточку новой задачи и спорили за фокус
function Layout() {
  return useIsMobile() ? <MobileApp /> : <DesktopApp />
}

export default Layout

import { createContext, useContext } from 'react'

/**
 * Переход между разделами из глубины интерфейса
 * (например, клик по тэгу в строке задачи).
 * Значение — функция navigate(view) из DesktopApp / MobileApp.
 */
export const NavContext = createContext(null)

export const useNavigate = () => useContext(NavContext)

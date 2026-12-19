import { useEffect, useRef } from 'react'

/**
 * Системная кнопка «Назад» на телефоне закрывает открытый слой
 * (карточку задачи, меню, окно добавления, окно текста), а не уходит с сайта.
 * Слои складываются в стопку: «Назад» закрывает только верхний.
 */
const stack = []
let ignore = 0 // сколько «Назад» вызвали мы сами при закрытии слоя
let installed = false

function onPop() {
  if (ignore > 0) { ignore--; return }
  const layer = stack.pop()
  if (layer) {
    layer.popped = true
    layer.close()
  }
}

export default function useBackClose(open, close) {
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    if (!open) return
    if (!installed) {
      window.addEventListener('popstate', onPop)
      installed = true
    }
    const layer = { popped: false, close: () => closeRef.current() }
    stack.push(layer)
    history.pushState({ layer: true }, '')
    return () => {
      if (layer.popped) return
      // Закрыли кнопкой в интерфейсе — убираем свою запись из истории
      const i = stack.indexOf(layer)
      if (i >= 0) stack.splice(i, 1)
      if (history.state?.layer) { ignore++; history.back() }
    }
  }, [open])
}

import React from 'react'
import './ErrorBoundary.css'

/**
 * Ловит ошибки отрисовки внутри себя и показывает
 * сообщение вместо белого экрана.
 * resetKey: когда меняется (например, выбрали другую задачу),
 * ошибка сбрасывается и содержимое рисуется заново.
 */
class ErrorBoundary extends React.Component {
  state = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error) {
    return { error }
  }

  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey }
    }
    return null
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary:', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="error-boundary">
        <div className="error-boundary__icon">⚠️</div>
        <p className="error-boundary__title">
          {this.props.title || 'Не удалось отобразить'}
        </p>
        <pre className="error-boundary__details">
          {String(error?.message || error)}
        </pre>
        {this.props.onReset && (
          <button
            className="error-boundary__btn"
            onClick={() => {
              this.setState({ error: null })
              this.props.onReset()
            }}
          >
            {this.props.buttonLabel || 'Закрыть'}
          </button>
        )}
      </div>
    )
  }
}

export default ErrorBoundary

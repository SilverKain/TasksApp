import React, { useRef } from 'react'
import { useTaskContext } from '../../context/TaskContext'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { logout } from '../../firebase/authService'
import { importFromData, mergeKeyring } from '../../firebase/firestoreService'
import { saveJSONFile, openJSONFile } from '../../utils/folderService'
import Icon from './Icons'

export default function SettingsView() {
  const { tasks, projects, flushPending, exportData } = useTaskContext()
  const { currentUser } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const fileRef = useRef(null)

  const name = currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Пользователь'
  const email = currentUser?.email || ''

  const handleExport = async () => {
    const fileName = `tasks-app-backup-${new Date().toISOString().slice(0, 10)}.json`
    try {
      const data = await exportData()
      await saveJSONFile(JSON.stringify(data, null, 2), fileName)
    } catch (err) {
      alert('Ошибка экспорта: ' + err.message)
    }
  }

  const doImport = async (data) => {
    if (!currentUser) return
    if (!Array.isArray(data?.tasks) || !Array.isArray(data?.projects)) {
      alert('Неверный формат файла')
      return
    }
    try {
      // Сначала ключи — иначе скрытые записи из копии не откроются
      if (data.cryptoKeys) await mergeKeyring(currentUser.uid, data.cryptoKeys)
      await importFromData(currentUser.uid, data)
      alert('Импорт выполнен успешно!')
    } catch (err) {
      alert('Ошибка импорта: ' + err.message)
    }
  }

  const handleImport = async () => {
    try {
      const data = await openJSONFile()
      if (data) { await doImport(data); return }
      if (!('showOpenFilePicker' in window)) fileRef.current?.click()
    } catch (err) {
      alert('Ошибка чтения файла: ' + err.message)
    }
  }

  const handleFile = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      await doImport(JSON.parse(await file.text()))
    } catch (err) {
      alert('Ошибка импорта: ' + err.message)
    }
  }

  const handleLogout = async () => {
    flushPending()
    await logout()
  }

  const live = tasks.filter(t => !t.deleted)
  const stats = [
    ['Задачи', live.filter(t => t.type !== 'note' && !t.archived && t.status !== 'done' && t.status !== 'missed').length],
    ['Выполнено', live.filter(t => t.type !== 'note' && !t.archived && t.status === 'done').length],
    ['Не выполнено', live.filter(t => t.type !== 'note' && !t.archived && t.status === 'missed').length],
    ['Заметки', live.filter(t => t.type === 'note' && !t.archived).length],
    ['Проекты', projects.length],
    ['В архиве', live.filter(t => t.archived).length],
    ['В корзине', tasks.length - live.length],
  ]

  return (
    <div className="d-settings">
      <section className="d-card">
        <h2 className="d-card__title">Аккаунт</h2>
        <div className="d-account">
          {currentUser?.photoURL
            ? <img className="d-account__avatar" src={currentUser.photoURL} alt="" referrerPolicy="no-referrer" />
            : <span className="d-account__avatar d-account__avatar--initials">{name.slice(0, 2).toUpperCase()}</span>}
          <div className="d-account__info">
            <span className="d-account__name">{name}</span>
            <span className="d-muted">{email}</span>
          </div>
          <button className="d-btn" onClick={handleLogout}><Icon name="logout" size={16} /> Выйти</button>
        </div>
      </section>

      <section className="d-card">
        <h2 className="d-card__title">Оформление</h2>
        <div className="d-setting">
          <span>Тема</span>
          <div className="d-segmented">
            <button className={theme === 'light' ? 'active' : ''} onClick={() => theme !== 'light' && toggleTheme()}>
              <Icon name="sun" size={16} /> Светлая
            </button>
            <button className={theme === 'dark' ? 'active' : ''} onClick={() => theme !== 'dark' && toggleTheme()}>
              <Icon name="moon" size={16} /> Тёмная
            </button>
          </div>
        </div>
      </section>

      <section className="d-card">
        <h2 className="d-card__title">Резервная копия</h2>
        <p className="d-muted d-card__text">
          Все задачи и проекты в одном JSON-файле. При импорте записи с теми же id перезаписываются.
        </p>
        <div className="d-card__actions">
          <button className="d-btn" onClick={handleExport}><Icon name="download" size={16} /> Экспорт</button>
          <button className="d-btn" onClick={handleImport}><Icon name="upload" size={16} /> Импорт</button>
        </div>
        <input ref={fileRef} type="file" accept=".json" hidden onChange={handleFile} />
      </section>

      <section className="d-card">
        <h2 className="d-card__title">Статистика</h2>
        <div className="d-stats">
          {stats.map(([label, value]) => (
            <div key={label} className="d-stats__item">
              <span className="d-stats__value">{value}</span>
              <span className="d-muted">{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="d-card d-card--keys">
        <h2 className="d-card__title">Горячие клавиши</h2>
        <div className="d-keys">
          <span><kbd>Пробел</kbd> / <kbd>Ctrl</kbd>+<kbd>N</kbd></span><span>Новая задача</span>
          <span><kbd>Esc</kbd></span><span>Закрыть карточку задачи</span>
          <span><kbd>Enter</kbd> в названии</span><span>Перейти к описанию</span>
          <span>Перетаскивание</span><span>Задачу можно перетащить в проект, на день в «Планах» и «Календаре», во «Входящие», «Когда-нибудь», «Архив» или «Корзину»</span>
        </div>
      </section>
    </div>
  )
}

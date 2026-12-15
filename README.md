# Tasks App — Ежедневник

Менеджер задач, заметок и проектов с синхронизацией между устройствами
(ПК и телефон) через Firebase.

https://silverkain.github.io/TasksApp/

## Технологии

- **Vite** + **React 18**, Context API
- **Firebase Auth** — вход по email/паролю или через Google
- **Cloud Firestore** — данные в реальном времени + офлайн-кэш (IndexedDB)
- **react-calendar** — календарь
- CSS Custom Properties — светлая / тёмная тема
- Адаптивная вёрстка: 3 колонки на ПК, вкладки на телефоне
- Деплой на **GitHub Pages** (`gh-pages`)

## Возможности

- 📁 Проекты и подпроекты любой вложенности, drag & drop задач в проект
- ✅ Задачи: описание, ссылки, заметки, дата, статус (todo / в процессе / выполнено)
- 📄 Заметки (без даты и статуса)
- 📅 «Сегодня» и просроченные задачи
- 🗓 Календарь с количеством задач на день
- 📥 «Входящие» — задачи без проекта, быстрое добавление
- 🔍 Поиск по названию, описанию и заметкам
- 📦 Архив выполненных задач
- 📊 Статистика
- 📤 Экспорт / импорт JSON (резервная копия)
- 📴 Работа без сети: изменения отправятся, когда сеть появится

## Запуск

1. Скопируйте `.env.example` в `.env` и заполните ключами
   из Firebase Console → Project settings → Your apps (Web app).
2. Установите зависимости и запустите:

```bash
npm install
npm run dev
```

Откройте адрес из консоли (обычно http://localhost:5173/TasksApp/).

## Деплой на GitHub Pages

```bash
npm run deploy
```

Собирает проект и публикует `dist/` в ветку `gh-pages`.

> ⚠️ Ключи Firebase встраиваются в сборку, поэтому файл `.env`
> должен быть на компьютере, с которого делается деплой.
> Без него сайт откроется, но вход и данные работать не будут.

В Firebase Console → Authentication → Settings → Authorized domains
должен быть домен `silverkain.github.io`.

## Хранение данных

```
users/{uid}/tasks/{taskId}
users/{uid}/projects/{projectId}
```

Каждый пользователь видит только свои данные — правила доступа
лежат в `firestore.rules` (их нужно опубликовать в Firebase Console →
Firestore Database → Rules).

**Задача / заметка:**

| Поле | Тип | |
|---|---|---|
| `id` | string | UUID |
| `type` | `'task'` \| `'note'` | |
| `title`, `description`, `notes` | string | |
| `links` | string[] | |
| `projectId` | string \| null | null — «Входящие» |
| `dueDate` | `'YYYY-MM-DD'` \| null | локальная дата |
| `status` | `'todo'` \| `'in-progress'` \| `'done'` | |
| `archived` | boolean | скрыта из списков |
| `createdAt` | ISO-строка | |

**Проект:** `id`, `title`, `parentId` (null — корневой проект).

## Структура

```
src/
├── components/
│   ├── Auth/          — вход, бейдж пользователя
│   ├── Calendar/      — календарь
│   ├── CenterPanel/   — центр: задача или проект
│   ├── Inbox/         — «Входящие»
│   ├── Layout/        — 3 колонки / мобильные вкладки
│   ├── Projects/      — дерево проектов
│   ├── ProjectView/   — содержимое проекта
│   ├── SearchBar/     — поиск и результаты
│   ├── SidebarLeft/   — проекты, «Сегодня», статистика
│   ├── SidebarRight/  — календарь и «Входящие»
│   ├── Stats/         — статистика, экспорт / импорт
│   ├── TaskDetails/   — карточка задачи
│   ├── TaskItem/      — строка задачи в списках
│   ├── ThemeToggle/   — тема
│   └── TodayTasks/    — «Сегодня» и просроченные
├── context/
│   ├── AuthContext.jsx   — текущий пользователь
│   ├── TaskContext.jsx   — задачи, проекты, синхронизация
│   └── ThemeContext.jsx  — тема
├── firebase/
│   ├── firebaseConfig.js    — инициализация, офлайн-кэш
│   ├── authService.js       — вход / выход
│   └── firestoreService.js  — чтение / запись / импорт
├── pages/MainPage.jsx
├── styles/            — глобальные стили и CSS-переменные
└── utils/             — даты, пути проектов, файлы
```

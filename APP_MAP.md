# Clipnova — App Map
> Этот файл ведётся AI-агентом. Обновляется после каждого реализованного компонента.
> Последнее обновление: 2026-03-14

---

## Статус проекта
- **Текущая фаза:** PHASE 7 ✅ — Advanced Features complete, Phase 4.5 Testing & Polish
- **Одобрен UI:** ✅ Да
- **Версия:** 0.2.0-alpha

---

## Реализованные компоненты

### Layout

#### TopBar
- Путь: `src/components/layout/TopBar.tsx` + `TopBar.css`
- Статус: ✅ Реализован
- Описание: Кастомный titlebar. Логотип ClipnovaLogo (инвертированный), поиск (accent), навигация (DATA_BUFFER / TOOLKIT / METRICS_AI / Ещё), кнопка удаления истории (dropdown: старше 24ч/7д/30д/всё + автоудаление), настройки, управление окном.
- Зависимости: `ClipnovaLogo`, `lucide-react` (X, Minus, Square, Search, Settings, ChevronDown, Trash2), `clearHistory` из tauri
- Моки: нет

#### PreviewPanel
- Путь: `src/components/clips/PreviewPanel.tsx` + `PreviewPanel.css`
- Статус: ✅ Реализован
- Описание: Панель предпросмотра клипа. Заголовок с бейджем типа, источник, ID, размер, действия (копировать/закрепить/избранное/удалить). Текстовый редактор с тулбаром (bold/italic/cut/paste/select all/uppercase/lowercase/trim/wordwrap). Встроенный ImageEditor для изображений. Кнопка КОПИРОВАТЬ внизу. Все бордеры 2px solid var(--text).
- Зависимости: `ImageEditor`, `lucide-react`, `clipStore`, `i18n`
- Моки: нет

#### Sidebar
- Путь: `src/components/layout/Sidebar.tsx` + `Sidebar.css`
- Статус: ✅ Реализован
- Описание: Левая навигационная панель с 6 кастомными SVG иконками + иконка настроек внизу. Tooltips с названиями секций. Активный вид подсвечивается.
- Зависимости: `NavIcons` (MissionControlIcon, TimelineIcon, SearchIcon, PinIcon, CollectionsIcon, AIInsightsIcon, SettingsIcon)
- Моки: нет

---

### Icons (кастомные анимированные SVG)

#### ClipnovaLogo
- Путь: `src/components/icons/ClipnovaLogo.tsx`
- Статус: ✅ Реализован
- Описание: 3-слойный анимированный логотип-призма. Адаптивен к категории темы (dark/light/gradient/special): разные цвета, glow-эффекты, градиенты.
- Зависимости: нет
- Моки: нет

#### NavIcons
- Путь: `src/components/icons/NavIcons.tsx`
- Статус: ✅ Реализован
- Описание: 7 навигационных иконок для Sidebar: MissionControl (сетка 2×2), Timeline (часы), Search (лупа), Pin (булавка), Collections (папка), AIInsights (звёздочки), Settings (шестерёнка). Все с hover-анимациями.
- Зависимости: нет
- Моки: нет

#### TypeIcons
- Путь: `src/components/icons/TypeIcons.tsx`
- Статус: ✅ Реализован
- Описание: 5 иконок типов клипов: Text (страница с курсором), Image (рамка с горой), Link (звенья цепи), Code (угловые скобки), File (документ). Используются в ClipCard и CommandPalette.
- Зависимости: нет
- Моки: нет

#### icons.css
- Путь: `src/components/icons/icons.css`
- Статус: ✅ Реализован
- Описание: CSS @keyframes для всех анимаций иконок: float, pulse, rotate, wobble, twinkle, blink, spread, connect, fold.

---

### Clips

#### ClipCard
- Путь: `src/components/clips/ClipCard.tsx` + `ClipCard.css`
- Статус: ✅ Реализован
- Описание: Карточка клипа с glassmorphism. Показывает: тип (иконка + badge), контент (text/image/link/code/file), время, статусы (pin/favorite/privacy), теги, источник. Клик → копирование в буфер. Mouse-tracking glow эффект.
- Зависимости: `TypeIcons`, `lucide-react` (Pin, Star, Shield, Clock, MoreHorizontal, Check), `Clip` type, i18n `t()`
- Моки: нет — реальные данные из `clipStore`

---

### Command

#### CommandPalette
- Путь: `src/components/command/CommandPalette.tsx` + `CommandPalette.css`
- Статус: ✅ Реализован
- Описание: Оверлей поиска по Ctrl+Space. Поиск по содержимому, тегам, источникам. Навигация стрелками, Enter → копирование, Esc → закрытие. Кастомные иконки типов.
- Зависимости: `TypeIcons`, `clipStore`, i18n `t()`, `Clip` type
- Моки: нет — реальные данные из `clipStore`

---

### Effects

#### ParticleEngine
- Путь: `src/components/effects/ParticleEngine.tsx`
- Статус: ✅ Реализован
- Описание: Canvas-based анимированный фон. Поддерживает 12 типов эффектов: particles, matrix, code-rain, rain, snow, petals, bubbles, fireflies, lava, crystals, aurora, grid, waves, hologram. Интенсивность настраивается.
- Зависимости: `themeStore`
- Моки: нет

#### GradientMesh
- Путь: `src/components/effects/GradientMesh.tsx` + `GradientMesh.css`
- Статус: ✅ Реализован
- Описание: Анимированный градиентный фон из 6 блобов с CSS анимациями. Цвета из текущей темы.
- Зависимости: `themeStore`
- Моки: нет

---

### Settings

#### SettingsPanel
- Путь: `src/components/settings/SettingsPanel.tsx` + `SettingsPanel.css`
- Статус: ✅ Реализован
- Описание: Drawer-панель настроек. Секции: язык (8 языков), тема (20 тем), эффекты (ползунок + scanlines), AI Provider (4 провайдера + API key + auto-category/summary), горячие клавиши, приватность, хранилище.
- Зависимости: `themeStore`, i18n, `lucide-react` (X, Monitor, Palette, Sparkles, Globe, Brain, Keyboard, Shield, Database, Eye, EyeOff)
- Моки: нет

---

### Views

#### MissionControl
- Путь: `src/views/MissionControl.tsx` + `MissionControl.css`
- Статус: ✅ Реализован
- Описание: Главный экран. 3-колоночная masonry-сетка с секциями: Pinned, Favorites, Recent.
- Моки: нет

#### TimelineView
- Путь: `src/views/TimelineView.tsx` + `TimelineView.css`
- Статус: ✅ Реализован
- Описание: Горизонтальная лента клипов по дням. Дневные маркеры с светящимися точками на линии, группировка по часам, навигация стрелками.
- Зависимости: `ClipCard`, `clipStore`, i18n, `lucide-react` (ChevronLeft/Right, Calendar)
- Моки: нет

#### SearchView
- Путь: `src/views/SearchView.tsx` + `SearchView.css`
- Статус: ✅ Реализован
- Описание: Страница поиска с полем ввода, фильтры по типу (pill buttons), masonry-сетка результатов.
- Зависимости: `ClipCard`, `clipStore`, i18n, `lucide-react` (Search, Filter)
- Моки: нет

#### PinnedView
- Путь: `src/views/PinnedView.tsx` + `PinnedView.css`
- Статус: ✅ Реализован
- Описание: Экран закреплённых клипов с счётчиком и анимированным пустым состоянием.
- Зависимости: `ClipCard`, `clipStore`, i18n, `lucide-react` (Pin)
- Моки: нет

---

### Stores

#### themeStore
- Путь: `src/store/themeStore.ts`
- Статус: ✅ Реализован
- Описание: Zustand store: текущая тема (из 20), scanlines toggle, effectIntensity (0–100). Персистенция в localStorage.
- Моки: нет

#### clipStore
- Путь: `src/store/clipStore.ts`
- Статус: ✅ Реализован
- Описание: Zustand store + Tauri IPC. Actions: fetchClips, searchClips, deleteClip, togglePin, toggleFavorite, togglePrivacy, updateTags, clearHistory. Real-time listener на `clip:new` события из Rust.
- Зависимости: `tauri.ts`, `types.ts`
- Моки: нет

---

### i18n

#### Система локализации
- Путь: `src/i18n/index.ts` + `src/i18n/locales/*.json`
- Статус: ✅ Реализован
- Описание: Кастомная i18n система. Zustand store с lazy-loaded JSON локалями. Автодетекция языка браузера, localStorage персистенция, fallback на английский, интерполяция параметров.
- Поддерживаемые языки: EN, RU, UK, DE, FR, ES, JA, ZH
- ~85 ключей переводов

---

### Styles / Themes

#### Дизайн-система
- Путь: `src/styles/tokens.css` + `src/styles/globals.css`
- Статус: ✅ Реализован
- Описание: CSS-переменные для цветов, радиусов, теней, spacing, z-index, transitions. Glassmorphism утилиты. Скроллбар стилизация.

#### 20 Тем
- Путь: `src/styles/themes/` (index.ts, types.ts, 20 .css файлов)
- Статус: ✅ Реализован
- Категории:
  - **Dark** (5): Deep Space, Midnight, Cyberpunk, Stealth, Void
  - **Light** (4): Arctic, Cloud, Ivory, Paper
  - **Gradient** (5): Aurora, Sunset, Ocean, Neon, Cosmic
  - **Special** (6): Sakura, Forest, Amber, Lavender, Matrix, Retro

---

## Rust Backend

### database.rs
- Статус: ✅ Реализован
- Описание: SQLite в WAL mode. Таблица `clips` с 19 колонками. Индексы на created_at, content_hash, content_type, pinned, deleted. CRUD: insert, get (с фильтрами), search (LIKE), delete (soft), toggle pin/favorite/privacy, update tags, clear history, stats.

### clipboard.rs
- Статус: ✅ Реализован
- Описание: Фоновый поток мониторинга через `arboard` каждые 300ms. Автоопределение типа: URL→link, file path→file, code→code (эвристики по индикаторам). SHA-256 дедупликация. Детекция чувствительных данных (API keys, tokens). Emit `clip:new` в frontend.

### commands.rs
- Статус: ✅ Реализован
- Описание: 9 Tauri IPC команд: get_clips, search_clips, delete_clip, toggle_pin, toggle_favorite, toggle_privacy, update_tags, clear_history, get_stats.

### lib.rs
- Статус: ✅ Реализован
- Описание: Setup: инициализация БД в app_data_dir, запуск clipboard monitor, регистрация всех IPC handlers. Плагины: opener, mcp-bridge.

---

## Схема БД (реализованная)

```sql
CREATE TABLE clips (
  id            TEXT PRIMARY KEY,
  content       TEXT NOT NULL,
  content_type  TEXT NOT NULL DEFAULT 'text',  -- text | image | link | code | file
  content_hash  TEXT NOT NULL,                  -- SHA-256 для дедупликации
  created_at    INTEGER NOT NULL,               -- unix timestamp (ms)
  updated_at    INTEGER NOT NULL,
  pinned        INTEGER DEFAULT 0,
  favorited     INTEGER DEFAULT 0,
  privacy_flag  INTEGER DEFAULT 0,              -- 1 = чувствительные данные
  deleted       INTEGER DEFAULT 0,              -- soft delete
  source_app    TEXT,
  source_url    TEXT,
  source_title  TEXT,
  ai_category   TEXT,
  ai_summary    TEXT,
  code_language TEXT,
  file_name     TEXT,
  file_size     TEXT,
  tags          TEXT DEFAULT '[]'               -- JSON array
);

-- Индексы
CREATE INDEX idx_clips_created_at ON clips(created_at DESC);
CREATE INDEX idx_clips_content_hash ON clips(content_hash);
CREATE INDEX idx_clips_content_type ON clips(content_type);
CREATE INDEX idx_clips_pinned ON clips(pinned);
CREATE INDEX idx_clips_deleted ON clips(deleted);
```

---

## Tauri Commands (реализованные)

| Команда | Описание |
|---------|----------|
| `get_clips(limit, offset, content_type)` | Получить список клипов с фильтрацией |
| `search_clips(query, limit)` | Поиск по контенту, тегам, источникам |
| `delete_clip(id)` | Soft delete |
| `toggle_pin(id)` | Закрепить/открепить → возвращает обновлённый clip |
| `toggle_favorite(id)` | В избранное/из избранного |
| `toggle_privacy(id)` | Пометить как приватный |
| `update_tags(id, tags)` | Обновить теги |
| `clear_history(before_timestamp?)` | Очистить историю (всю или до даты) |
| `get_stats()` | Статистика: total, today, по типам |

---

## Новые модули (Phase B+C)

### session_lock.rs
- Путь: `src-tauri/src/session_lock.rs`
- Статус: ✅ Реализован
- Описание: Слушает WM_WTSSESSION_CHANGE через скрытое HWND_MESSAGE окно. При блокировке ПК очищает буфер обмена и (опционально) историю. Конфиг в `clear_on_lock.json`.
- IPC команды: `get_clear_on_lock_config`, `save_clear_on_lock_config`

### ExcludedAppsConfig (clipboard.rs)
- Путь: `src-tauri/src/clipboard.rs` (struct + load/save)
- Статус: ✅ Реализован
- Описание: Пользовательский blacklist приложений. Клипборд из исключённых приложений не сохраняется. Конфиг в `excluded_apps.json` с настраиваемым таймером автоочистки.
- IPC команды: `get_excluded_apps_config`, `save_excluded_apps_config`, `add_excluded_app`, `remove_excluded_app`

### paste_as_plain_text (commands.rs)
- Путь: `src-tauri/src/commands.rs`
- Статус: ✅ Реализован
- Описание: Читает буфер, переставляет как plain text (strip formatting), симулирует Ctrl+V. Глобальный хоткей Alt+Shift+V.

### QuickPaste (refactored)
- Путь: `src/components/quickpaste/QuickPaste.tsx` (main), `useQuickPasteClips.ts`, `useQuickPasteTools.ts`, `useQuickPasteKeyboard.ts`, `QuickPasteIcons.tsx`, `QuickPasteTypes.ts`
- Статус: ✅ Реализован (рефакторинг из монолитного QuickPaste.tsx)
- Описание: Quick Paste окно. Разбит на 3 хука: clips (загрузка/фильтрация/поиск), tools (19 инструментов, pinned), keyboard (навигация клавиатурой). Иконки вынесены в отдельный файл.
- Зависимости: `fuse.js`, `@tauri-apps/api`, `i18n`
- Моки: нет

### Rust: commands/tools.rs
- Путь: `src-tauri/src/commands/tools.rs` (~550 строк)
- Статус: ✅ Реализован (извлечён из commands.rs)
- Описание: Quick Tools — 19 утилит (UUID, пароль, калькулятор, дата, lorem, цвет, base64, hash, timestamp, counter, case, url_encode, единицы, date_calc, транслит, json_fmt, regex_test)
- IPC: `run_quick_tool`

### Rust: commands/screen.rs
- Путь: `src-tauri/src/commands/screen.rs` (~280 строк)
- Статус: ✅ Реализован (извлечён из commands.rs)
- Описание: Eyedropper с магнифером — пипетка выбора цвета с увеличительным стеклом (WinAPI)
- IPC: `pick_screen_color`

### CollectionsView
- Путь: `src/views/CollectionsView.tsx` + `CollectionsView.css`
- Статус: ✅ Реализован (Phase 2 доработан)
- Описание: Двухпанельный вид коллекций. Левая панель: список коллекций с drag-and-drop, emoji-иконки (20 эмодзи в picker), inline rename (double-click), удаление. Правая панель: заголовок с иконкой и счётчиком, сетка ClipCard с кнопкой удаления клипа из коллекции (MinusCircle). Создание новых коллекций с выбором иконки.
- Зависимости: `ClipCard`, `tauri` API (list/create/delete/rename/updateIcon/addClip/removeClip/getClips), `i18n`
- Моки: нет

---

## Clipnova Notes

### NotesView
- Путь: `src/views/NotesView.tsx` + `NotesView.css`
- Статус: ✅ Реализован
- Описание: Welcome screen / dashboard для заметок. Сетка Quick Actions (новая заметка + последний документ), Template Picker (5 шаблонов: Blank, Meeting, TODO, Daily Log, Code Doc), секции Favorites и All Notes с поиском. При открытии заметки — переключается на NoteEditor.
- Зависимости: `NoteEditor`, `NoteVersionHistory`, `notesStore`, `i18n`, `framer-motion`, `lucide-react`
- Моки: нет

### NoteEditor
- Путь: `src/components/notes/NoteEditor.tsx` + `NoteEditor.css`
- Статус: ✅ Реализован
- Описание: Markdown-редактор с тремя режимами (edit/split/preview). Toolbar (H1, H2, Bold, Italic, Code, Link, List, Checklist, Quote, Divider). Title input. Status bar (слова, символы, время чтения). Auto-save каждые 30 секунд. Ручное сохранение Ctrl+S с версионированием. ClipInsertPreview overlay для вставки клипов. Экспорт в MD/HTML/PDF (Download dropdown). Mermaid-диаграммы через MermaidBlock. Focus Mode (Ctrl+Shift+F) — полноэкранный с floating bar. Alt+Left/Right для переключения фокуса между панелями.
- Зависимости: `react-markdown`, `remark-gfm`, `rehype-highlight`, `mermaid`, `notesStore`, `ClipInsertPreview`, `MermaidBlock`, `i18n`
- Моки: нет

### NoteVersionHistory
- Путь: `src/components/notes/NoteVersionHistory.tsx` + `NoteVersionHistory.css`
- Статус: ✅ Реализован
- Описание: Боковая панель истории версий. Список сохранений (auto/manual) с timestamp. Кнопка "Восстановить" откатывает документ к выбранной версии. Анимированный вход/выход (Framer Motion spring).
- Зависимости: `notesStore`, `i18n`, `framer-motion`, `lucide-react`
- Моки: нет

### MermaidBlock
- Путь: `src/components/notes/MermaidBlock.tsx`
- Статус: ✅ Реализован
- Описание: Компонент рендеринга Mermaid-диаграмм. Принимает код mermaid, рендерит SVG через mermaid.js. Тёмная тема по умолчанию. Показывает ошибки парсинга если диаграмма невалидна.
- Зависимости: `mermaid`
- Моки: нет

### ClipInsertPreview
- Путь: `src/components/notes/ClipInsertPreview.tsx` + `ClipInsertPreview.css`
- Статус: ✅ Реализован
- Описание: Модальное окно предпросмотра клипа для вставки в заметку. Можно выделить часть текста → вставится только выделенный фрагмент. Изображения вставляются как markdown `![image](...)`, код — в ``` блоки.
- Зависимости: `i18n`, `framer-motion`, `lucide-react`
- Моки: нет

### notesStore
- Путь: `src/store/notesStore.ts`
- Статус: ✅ Реализован
- Описание: Zustand store для Notes. CRUD заметок, загрузка/открытие/удаление, toggle favorite/pinned, версионирование (save/list/restore), pendingInsertClip для интеграции с клипами.
- Зависимости: `zustand`, `lib/tauri` (Notes API wrappers)

---

### E2E Smoke Tests
- Путь: `src-tauri/tests/e2e_smoke.rs`
- Статус: ✅ Реализован
- Описание: 5 интеграционных тестов (CRUD, pin/fav/privacy, collections, content update, AI metadata). Плюс 20 MCP smoke тестов (12 UI + 8 IPC) через tauri-plugin-mcp-bridge.

### Tauri MCP Bridge
- Путь: конфиг в `Cargo.toml` + `capabilities/default.json` + `lib.rs`
- Статус: ✅ Реализован
- Описание: MCP Bridge плагин для AI-driven E2E тестирования. Скриншоты, DOM инспекция, IPC мониторинг, взаимодействие с UI. Port 9223.

---

### Clipnova Compose

#### ComposeView
- Путь: src/views/ComposeView.tsx, ComposeView.css
- Статус: ✅ Реализован (полная версия)
- Описание: Визуальный редактор-компоновщик документов из клипов. Три панели:
  - **ClipsPanel** (фильтры All/Today/Favorites, поиск, multi-select, drag, pin-to-block)
  - **Canvas** (блоки с inline-edit, reorder drag, BlockToolbar on hover, SVG connections overlay, ScriptTools, ConnectionCreator, AiActionsPanel + AI auto-connections, keyboard nav Tab/Ctrl+Arrow/Escape, block search Ctrl+F, focus mode double-click, Split ✂ / Merge ⊕, Auto-TOC, zoom 50–200% Ctrl+wheel, minimap с цветовыми блоками, snap-to-grid, auto-layout Kahn's topological sort)
  - **Preview** (live markdown с footnotes [^N], export MD/HTML/PDF/TXT/Rich Text, settings: theme dark/light/sepia, width narrow/wide/full, font scale S/M/L)
- Зависимости: composeStore, clipStore, useI18n, ReactMarkdown, rehype-highlight, remark-gfm, BlockToolbar, ScriptTools, ComposeConnections, AiActionsPanel
- Моки: нет

#### BlockToolbar
- Путь: src/components/compose/BlockToolbar.tsx, BlockToolbar.css
- Статус: ✅ Реализован
- Описание: Тулбар для блоков (показывается при hover). Типографика (Bold/Italic/Underline/Strikethrough, serif/mono). Цвет текста + фон (10 цветов + reset). Трансформации текста (UPPERCASE/lowercase/Title/Sentence/Trim/Reverse/Sort/Dedup). Encode/Decode (Base64, URL, HTML entities). Код-инструменты (line numbers, wrap, minify/beautify). Stats (words/chars/lines). Copy. Pin clip as footnote.

#### ScriptTools
- Путь: src/components/compose/ScriptTools.tsx, ScriptTools.css
- Статус: ✅ Реализован
- Описание: Панель документ-уровневых инструментов: Extract Links, Extract Code, CSV→Table, Number Lines, Flatten, Find & Replace (глобальный), Reading Time.

#### ComposeConnections
- Путь: src/components/compose/ComposeConnections.tsx, ComposeConnections.css
- Статус: ✅ Реализован
- Описание: SVG overlay для стрелок-связей между блоками (bezier кривые). 4 типа: flow/related/contains/contradicts с цветовой кодировкой. ConnectionCreator UI для создания/удаления связей.

#### AiActionsPanel
- Путь: src/components/compose/AiActionsPanel.tsx, AiActionsPanel.css
- Статус: ✅ Реализован
- Описание: AI-панель действий для Compose. 14 действий: Structure, Fix Grammar, → Table, → Summary, → README, → Report, Translate (EN/RU), Simplify, Expand, Tone (Formal/Casual/Technical), Merge + Suggest Connections (AI). Вызывает compose_ai_transform / compose_ai_suggest_connections IPC → Rust → LLM API (Gemini/OpenAI/Anthropic/Ollama). Spinner + error display.

#### TemplatesSnapshots
- Путь: src/components/compose/TemplatesSnapshots.tsx, TemplatesSnapshots.css
- Статус: ✅ Реализован
- Описание: Панель шаблонов и снапшотов. 6 шаблонов (README, Report, Meeting Notes, Blog Post, Tech Spec, Changelog) с {{date}} подстановкой. Снапшоты: сохранение текущего состояния канваса (blocks + connections JSON) в SQLite compose_snapshots, восстановление, удаление.

#### composeStore
- Путь: src/store/composeStore.ts
- Статус: ✅ Реализован
- Описание: Zustand store для Compose: documents CRUD, blocks CRUD, connections CRUD. Все операции через tauri.ts invoke обёртки.
- Зависимости: tauri.ts (ComposeDocument, ComposeBlock, ComposeConnection)

#### ComposeIcon
- Путь: src/components/icons/NavIcons.tsx (ComposeIcon)
- Статус: ✅ Реализован
- Описание: SVG иконка — документ с тремя блоками. Поддержка тем (gradient, special).

#### Rust Backend — Compose
- Путь: src-tauri/src/database.rs, commands.rs, lib.rs
- Статус: ✅ Реализован
- Описание: SQLite таблицы (compose_documents, compose_blocks, compose_connections) + 14 IPC команд (CRUD для documents, blocks, connections). Structs: ComposeDocument, ComposeBlock, ComposeConnection.

---

## Tauri Events

| Событие | Направление | Описание |
|---------|-------------|----------|
| `clip:new` | Rust → Frontend | Новый клип скопирован — real-time обновление UI |
| `clip:url-attached` | Rust → Frontend | URL привязан к клипу из расширения |
| `clip:saved-from-extension` | Rust → Frontend | Клип сохранён из расширения (Save Selection) |

---

### Phase 7 — Advanced Features

#### ThemeStudioView
- Путь: `src/views/ThemeStudioView.tsx` + `ThemeStudioView.css`
- Статус: ✅ Реализован
- Описание: Живой редактор CSS-переменных тем с color picker, выбор базовой темы (37 тем), 6 групп цветов, сохранение/загрузка кастомных тем (localStorage), экспорт CSS, mock-preview.
- Зависимости: `themeStore`, `themes/index`, `lucide-react`, `framer-motion`, `i18n`
- Моки: нет

#### TextExpanderView
- Путь: `src/views/TextExpanderView.tsx` + `TextExpanderView.css`
- Статус: ✅ Реализован
- Описание: CRUD для текстовых шаблонов (trigger → expansion). Поиск, inline-редактирование, тестовая зона, счётчик использований.
- Зависимости: `tauri.ts` (TextExpander IPC), `lucide-react`, `framer-motion`, `i18n`
- Моки: нет
- Backend: `text_expanders` SQLite table, 5 IPC команд

#### ImageToolsView
- Путь: `src/views/ImageToolsView.tsx` + `ImageToolsView.css`
- Статус: ✅ Реализован
- Описание: Canvas-based image editor. 7 инструментов: Crop, Rectangle, Ellipse, Arrow, Text, Freehand Draw, Color Picker. Undo, Clear, Export PNG.
- Зависимости: `lucide-react`, `framer-motion`, `i18n`
- Моки: нет

#### StatsView (Advanced Analytics)
- Путь: `src/views/StatsView.tsx` + `StatsView.css` (enhanced)
- Статус: ✅ Реализован
- Описание: Расширенная аналитика: streak, productivity score, peak day, hourly heatmap (7×24 grid).
- Зависимости: `tauri.ts`, `lucide-react`, `framer-motion`, `i18n`
- Моки: нет

#### VaultSettings
- Путь: `src/components/settings/VaultSettings.tsx`
- Статус: ✅ Реализован
- Описание: PIN set/change/remove UI с валидацией. Интегрирован в Security settings.
- Зависимости: `vaultStore`, `lucide-react`, `i18n`
- Моки: нет

#### vaultStore
- Путь: `src/store/vaultStore.ts`
- Статус: ✅ Реализован
- Описание: Zustand store для Vault Mode — lock/unlock, PIN hash (localStorage), setPin/removePin.
- Зависимости: `zustand`
- Моки: нет

#### WorkflowView (Automation Rules tab)
- Путь: `src/views/WorkflowView.tsx` (enhanced)
- Статус: ✅ Реализован
- Описание: Добавлена вкладка "Automation Rules" с полным CRUD для ClipboardWorkflow rules.
- Зависимости: `tauri.ts` (ClipboardWorkflow IPC), `lucide-react`, `framer-motion`, `i18n`
- Моки: нет
- Backend: `clipboard_workflows` SQLite table, 5 IPC команд

#### ThemeStudioIcon
- Путь: `src/components/icons/NavIcons.tsx`
- Статус: ✅ Реализован
- Описание: SVG palette icon для Theme Studio навигации в sidebar.
- Зависимости: нет
- Моки: нет

#### ComposeView (Bug Fixes — 2026-03-14)
- Путь: `src/views/ComposeView.tsx` + `ComposeView.css`
- Статус: ✅ Исправлен
- Описание: Исправлены 4 критических бага:
  1. **Grey blocks after delete** — focusedBlockId не очищался → все блоки dimmed. Fix: useEffect auto-clear.
  2. **Laggy drag** — updateBlock() на каждый mousemove → full re-render. Fix: direct DOM manipulation during drag, commit on mouseup.
  3. **Image blocks broken** — file:// clip IDs не резолвились. Fix: ComposeImage компонент с resolveImageSrc.
  4. **Resize handles** — CSS улучшен: видимость, grab cursor на заголовках блоков.
- Зависимости: `resolveImageSrc` из `lib/tauri.ts`, `react-resizable-panels`
- Моки: нет

#### Onboarding
- Путь: `src/components/onboarding/Onboarding.tsx` + `Onboarding.css`
- Статус: ✅ Реализован
- Описание: 5-step first-launch tour с Framer Motion анимациями. Step 1 — выбор языка (8 языков). Keyboard nav: Enter/→/← /Escape. Интегрирован в App.tsx после splash + PIN lock.
- Зависимости: `framer-motion`, `lucide-react`, `i18n` (LOCALES, useI18n)
- Моки: нет

#### ClipInsertPreview + NoteEditor (Image Fix — 2026-03-14)
- Путь: `src/components/notes/ClipInsertPreview.tsx`, `src/components/notes/NoteEditor.tsx`
- Статус: ✅ Исправлен
- Описание: Исправлена вставка изображений в Notes. file:// clip IDs теперь резолвятся через backend API (resolveImageSrc / getImageOriginal) перед отображением и вставкой в markdown.
- Зависимости: `resolveImageSrc`, `getImageOriginal` из `lib/tauri.ts`
- Моки: нет

---

## HTTP Bridge (расширение)

| Endpoint | Метод | Описание |
|----------|-------|----------|
| `/health` | GET | Проверка подключения |
| `/clips` | GET | Получить последние клипы |
| `/clip/:id` | GET | Получить клип по ID |
| `/prefs` | GET | Тема и локаль |
| `/clip-url` | POST | Привязать URL к клипу |
| `/save-selection` | POST | Сохранить выделенный текст как новый клип |
| `/clip/:id/pin` | POST | Переключить pin |
| `/clip/:id` | DELETE | Удалить клип |
| `/focus-app` | POST | Фокус на главное окно |
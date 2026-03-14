# Clipnova — Чек-лист разработки

> Статусы: ✅ Готово | 🚧 В процессе | ⬜ Не начато | ⛔ Заблокировано

---

## PHASE 0: Visual Design Approval
> ✅ Завершена. UI одобрен пользователем.

### 0.1 Дизайн-система
- [x] Создан `tokens.css` со всеми CSS-переменными (цвета, радиусы, тени, spacing, z-index)
- [x] Настроены глобальные стили `globals.css` (reset, типография, glassmorphism, scrollbar)
- [x] Подключены шрифты: Inter (UI) + JetBrains Mono (моноширинный)
- [x] 20 тем по 4 категориям (Dark, Light, Gradient, Special) — каждая в отдельном .css
- [x] Система тем: `themes/index.ts`, `themes/types.ts`, авто-применение через `data-theme`

### 0.2 Оболочка приложения (AppShell)
- [x] Реализован `App.tsx` — общий лейаут, роутинг видов, hotkeys
- [x] Реализован `TopBar` — кастомный titlebar, drag region, кнопки окна через Tauri
- [x] Реализован `Sidebar` — левая панель с 7 кастомными SVG иконками + tooltips
- [x] Реализован `ParticleEngine` — 12 типов анимированных эффектов (canvas, 30fps cap)
- [x] Реализован `GradientMesh` — анимированный градиентный фон из 6 блобов
- [x] Scanlines overlay (тогл в настройках)

### 0.3 Главный экран — Mission Control
- [x] Реализована зона **PINNED** — закреплённые клипы (📌)
- [x] Реализована зона **FAVORITES** — избранные клипы (⭐)
- [x] Реализована зона **RECENT** — последние клипы (🕐)
- [x] 3-колоночная masonry-сетка (responsive: 3 → 2 → 1 колонка)
- [x] Состояние loading (спиннер) и empty (анимированная заглушка)
- [x] Реализован `ClipCard` — glassmorphism карточка с mouse-tracking glow
- [x] `ClipCard` для текста — текстовое превью, truncation
- [x] `ClipCard` для ссылок — заголовок + URL
- [x] `ClipCard` для кода — pre/code блок, язык
- [x] `ClipCard` для файлов — иконка, имя, размер
- [x] Клик по карточке → копирование в буфер + анимация "Copied!"
- [x] Badges: тип, pin, favorite, privacy, время, теги

### 0.4 Состояния карточек
- [x] Hover-эффект: карточка "выплывает" (y: -6px через Framer Motion)
- [x] Tap-эффект: scale 0.97
- [x] Stagger animation при первой загрузке (задержка по индексу)
- [x] Mouse-tracking reveal glow (CSS --mouse-x, --mouse-y)

### 0.5 Command Palette (поиск)
- [x] Оверлей появляется по `Ctrl+Space`
- [x] Анимация: spring scale + blur overlay
- [x] Input с иконкой поиска
- [x] Список результатов с кастомными иконками типов
- [x] Навигация стрелками, Enter → копирование, Esc → закрытие
- [x] Пустое состояние с локализованным текстом

### 0.6 Timeline View
- [x] Переключение в режим Timeline из Sidebar
- [x] Горизонтальная лента по дням с навигацией стрелками
- [x] Группировка по часам внутри дня
- [x] Анимация перехода (layout animation Framer Motion)

### 0.7 Settings Panel
- [x] Слайд-панель справа (drawer) с overlay
- [x] Секция: Выбор языка — сетка 4×2 с 8 языками (native name + code)
- [x] Секция: Выбор темы — 20 тем по категориям (Dark/Light/Gradient/Special) с цветовыми превью
- [x] Секция: Интенсивность эффектов — ползунок 0–100%
- [x] Секция: Scanlines — тогл
- [x] Секция: AI Provider (радиокнопки: Gemini / OpenAI / Anthropic / Ollama)
- [x] Секция: API Key поле с show/hide и проверкой
- [x] Секция: Горячие клавиши (3 шортката)
- [x] Секция: Приватность (детекция, пароли, приватный режим)

### 0.8 Полировка и анимации
- [x] Все карточки имеют stagger animation при первой загрузке
- [x] Micro-interactions: hover на иконках sidebar, кнопках
- [x] Кастомные анимированные SVG иконки (13 штук)
- [x] Анимации иконок: float, pulse, rotate, wobble, twinkle, blink, spread, connect, fold
- [ ] Tray-иконка: кастомная SVG иконка Clipnova
- [x] Окно открывается с анимацией (fade + scale)
- [x] Анимированные переходы между видами (AnimatePresence)
- [x] Контекстное меню для карточек (pin, favorite, copy, privacy, delete)

### ⭐ CHECKPOINT: Одобрение внешнего вида
- [x] **Внешний вид одобрен пользователем**

---

## PHASE 1: Clipboard Core + i18n + Icons ✅

### 1.1 Кастомные SVG иконки
- [x] `ClipnovaLogo.tsx` — 3-слойный анимированный логотип
- [x] `NavIcons.tsx` — 7 навигационных иконок для Sidebar
- [x] `TypeIcons.tsx` — 5 иконок типов клипов
- [x] `icons.css` — все keyframes анимаций
- [x] Интеграция в Sidebar, TopBar, ClipCard, CommandPalette

### 1.2 i18n Локализация
- [x] `src/i18n/index.ts` — useI18n() хук, t() функция, zustand store
- [x] 8 локалей: EN, RU, UK, DE, FR, ES, JA, ZH (~85 ключей каждый)
- [x] Автодетекция языка браузера + localStorage персистенция
- [x] Fallback на английский
- [x] Интерполяция параметров `t('key', { count: '5' })`
- [x] Языковая сетка в SettingsPanel
- [x] t() вызовы во всех компонентах: Sidebar, TopBar, ClipCard, MissionControl, CommandPalette, SettingsPanel, App

### 1.3 Rust Backend — Clipboard Monitor
- [x] Реализован `clipboard.rs` — мониторинг через `arboard` каждые 300ms
- [x] Определение типа контента: text / link / code / file (эвристики)
- [x] SHA-256 дедупликация — одинаковый контент не дублируется
- [x] Детекция чувствительных данных (API keys, passwords, tokens)
- [x] Tauri Event: `clip:new` → фронт получает новый клип в реальном времени
- [x] Исключения: не сохранять при активных полях паролей (8 password managers + title detection)
- [x] Image clipboard support (base64 RGBA data URI)

### 1.4 Rust Backend — Storage
- [x] Реализован `database.rs` — SQLite через rusqlite, WAL mode
- [x] Схема БД: единая таблица `clips` с 19 колонками
- [x] Индексы: created_at, content_hash, content_type, pinned, deleted
- [x] Full CRUD: insert, get (с фильтрами), search, delete, toggle, update_tags, clear, stats
- [x] FTS5 индекс для полнотекстового поиска
- [x] Триггеры синхронизации FTS (INSERT/UPDATE/DELETE)
- [x] DB version tracking (таблица db_version)

### 1.5 Rust Backend — IPC Commands
- [x] Реализован `commands.rs` — 9 Tauri IPC команд
- [x] `lib.rs` — инициализация DB, запуск monitor, регистрация handlers
- [x] Все команды возвращают `Result<T, String>`

### 1.6 Frontend — подключение к Tauri
- [x] `types.ts` — Clip, ClipStats TypeScript интерфейсы
- [x] `tauri.ts` — типизированные invoke обёртки для всех 9 команд
- [x] `clipStore.ts` — Zustand store с real-time event listener
- [x] Все компоненты используют реальные данные (не моки)
- [x] `mocks.ts` больше не используется (orphaned)

### 1.7 Source Tracking
- [x] Определение активного приложения при копировании (Windows: WinAPI GetForegroundWindow)
- [x] Сохранение window title как source_app
- [x] Для браузеров: извлечение page title из window title (Chrome/Firefox/Edge/Opera/Brave/Vivaldi)
- [x] Сохранение: source_url (если URL в title), source_title (page title)

---

## PHASE 2: Search & Categories

- [x] Глобальный поиск через SQLite FTS5
- [x] Фильтрация по типу (text / image / link / code / file)
- [x] Фильтрация по источнику (выпадающий список уникальных источников)
- [x] Фильтрация по дате (сегодня / неделя / месяц)
- [x] Keyboard navigation в Command Palette (↑↓ Enter Esc)
- [x] Подсветка совпадений в результатах (жёлтый mark)
- [x] Dedicated Search View
- [x] Экспорт истории (JSON / CSV)

---

## PHASE 3: AI Layer

- [x] Настройка AI провайдеров (Gemini / OpenAI / Anthropic / Ollama) — структура AiConfig
- [x] UI в Settings: выбор провайдера, ввод API ключа, проверка
- [x] `ai.rs` — Rust модуль для AI (оффлайн категоризация)
- [x] Auto-categorization нового клипа (оффлайн rule-based)
- [x] Auto-summary для текста >200 символов (first line)
- [x] Smart Intent Detection — кнопки действий под карточкой (Open URL, Send Email, Copy Code)
- [x] Privacy Guard — детекция паролей / токенов / ключей
- [x] Session Memory — AI Insights панель (статистика, категории, дубликаты)
- [x] Duplicate Detection с AI-схожестью (hash-based)

---

## PHASE 4: Polish & Distribution

- [x] Автозапуск при старте системы (tauri-plugin-autostart)
- [x] Глобальная горячая клавиша для открытия (Ctrl+Shift+V)
- [x] Tray-меню с последними клипами (кастомная иконка)
- [x] Timeline View
- [x] Экспорт истории (JSON / CSV)
- [x] Очистка старых клипов по правилам (7/14/30/90/365 дней)
- [x] Контекстное меню для карточек (pin, favorite, delete, edit tags)
- [ ] Сборка для Windows (NSIS installer)
- [ ] Сборка для Linux (AppImage + .deb)
- [ ] Сборка для macOS (dmg)
- [ ] Auto-update через Tauri updater

---

## PHASE 5: Clipnova Compose — Core ✅

### 5.1 Rust Backend
- [x] SQLite таблицы: compose_documents, compose_blocks, compose_connections, compose_snapshots
- [x] CRUD для документов, блоков, связей, снапшотов
- [x] compose_ai_transform — generic AI text transformation (14 actions)
- [x] compose_ai_suggest_connections — AI анализ и предложение связей

### 5.2 Frontend Store & Wrappers
- [x] composeStore (Zustand) — documents/blocks/connections CRUD
- [x] tauri.ts — типизированные invoke обёртки (ComposeDocument, ComposeBlock, ComposeConnection, ComposeSnapshot)
- [x] ComposeIcon — кастомная SVG иконка для Sidebar

### 5.3 Три панели ComposeView
- [x] **ClipsPanel** — фильтры All/Today/Favorites, поиск, multi-select, drag, pin-to-block
- [x] **Canvas** — блоки с inline-edit, reorder drag, drop из ClipsPanel
- [x] **Preview** — live markdown, export MD/HTML/PDF/TXT/Rich Text, theme/width/scale settings

### 5.4 BlockToolbar
- [x] Типографика: Bold, Italic, Underline, Strikethrough, Serif/Mono
- [x] Цвет текста + фон (10 цветов + reset)
- [x] Трансформации: UPPER/lower/Title/Sentence/Trim/Reverse/Sort/Dedup
- [x] Encode/Decode: Base64, URL, HTML entities
- [x] Code tools: line numbers, wrap, minify/beautify
- [x] Stats: words/chars/lines + Copy + Pin clip

### 5.5 Связи & ScriptTools
- [x] SVG bezier кривые (4 типа: flow/related/contains/contradicts)
- [x] ConnectionCreator UI (create/delete/edit label)
- [x] ScriptTools: Extract Links/Code, CSV→Table, Number Lines, Find & Replace, Reading Time, Flatten

---

## PHASE 6: Compose Enhancements ✅

### 6.1 AI Features
- [x] AiActionsPanel (14 действий: structure, grammar, table, summary, README, report, translate, explain, expand, tone, merge)
- [x] AI Auto-connections (compose_ai_suggest_connections)

### 6.2 Canvas Enhancements
- [x] Keyboard navigation: Tab/Shift+Tab, Ctrl+Arrow reorder, Ctrl+F search, Escape
- [x] Block search with inline count
- [x] Focus block mode (double-click → dim others)
- [x] Split (✂) / Merge (⊕) blocks
- [x] Auto-TOC from markdown headings
- [x] Canvas zoom 50–200% (Ctrl+wheel, +/− buttons, fit-to-screen)
- [x] Minimap (color-coded blocks, SVG connections, click→scroll)
- [x] Snap-to-grid toggle (20px CSS grid)
- [x] Auto-layout (Kahn's topological sort by connections)
- [x] Drag from OS (images, code files, text, generic files)

### 6.3 Extended Block Types
- [x] Table block (TableBlockEditor: interactive cell editing, add/remove row/col)

### 6.4 Preview Enhancements
- [x] Print Preview A4 (210mm, serif, page shadow, @media print)
- [x] Footnote/Tooltip mode toggle (hover popup on [^N] markers)
- [x] Source tracking (auto-attach source_url as citation, source_app as «via»)

### 6.5 BlockToolbar Enhancements
- [x] Line spacing: tight (1.2) / loose (2.0) toggle
- [x] Indent/Outdent blockquote (> prefix)

### 6.6 Templates & Snapshots
- [x] 6 шаблонов: README, Report, Meeting Notes, Blog Post, Tech Spec, Changelog
- [x] Snapshots: save/restore canvas state (SQLite + IPC + UI)

---

## PHASE 7: Advanced Features ✅

### 7.1 Clipboard Workflows
- [x] `clipboard_workflows` SQLite table
- [x] Rust CRUD: create/list/update/delete/run_workflows_on_clip
- [x] IPC commands registered in lib.rs
- [x] TypeScript wrappers (ClipboardWorkflow interface)
- [x] WorkflowView: Automation Rules tab with full CRUD UI
- [x] CSS styling for automation rules panel
- [x] i18n keys (en + ru)

### 7.2 Theme Studio
- [x] ThemeStudioView: live CSS variable editor with color pickers
- [x] Base theme selector (37 themes)
- [x] 6 color groups (Core, Accent, Semantic, Backgrounds, Text, Badges)
- [x] Live preview panel (mock app layout)
- [x] Save/load custom themes (localStorage)
- [x] Export as CSS
- [x] ThemeStudioIcon in NavIcons + sidebar nav item
- [x] i18n keys (en + ru)

### 7.3 Text Expander
- [x] `text_expanders` SQLite table (trigger, expansion, use_count)
- [x] Rust CRUD: create/list/update/delete/expand_trigger
- [x] IPC commands registered
- [x] TypeScript wrappers (TextExpander interface)
- [x] TextExpanderView: full CRUD UI with search, test area, inline editing
- [x] CSS styling
- [x] Sidebar nav item
- [x] i18n keys (en + ru)

### 7.4 Image Tools
- [x] ImageToolsView: Canvas-based image editor
- [x] 7 tools: Crop, Rectangle, Ellipse, Arrow, Text, Freehand Draw, Color Picker
- [x] Live preview with annotation rendering
- [x] Undo, Clear, Export PNG
- [x] File upload + clipboard paste
- [x] CSS styling
- [x] i18n keys (en + ru)

### 7.5 Advanced Analytics
- [x] Enhanced StatsView with streak counter, productivity score, peak day
- [x] Hourly activity heatmap (7×24 grid)
- [x] CSS for heatmap + advanced metrics cards
- [x] i18n keys (en + ru)

### 7.6 Vault Mode
- [x] `vaultStore.ts` — Zustand store for PIN lock/unlock state
- [x] `VaultSettings.tsx` — PIN set/change/remove UI with validation
- [x] Integrated into Security settings panel
- [x] i18n keys (en + ru)

---

## PHASE 8: UI/UX — Onboarding & Accessibility ✅

### 8.1 Onboarding (First Launch)
- [x] `Onboarding.tsx` — 5-step feature tour with Framer Motion animations
- [x] Language selector on step 1 (8 languages, radio buttons)
- [x] Keyboard navigation: Enter/→ next, ←  back, Escape skip
- [x] Back button on steps 2–5, Skip on step 1
- [x] `Onboarding.css` — card, progress dots, language grid, actions
- [x] i18n keys: `onboarding.*` (en + ru, others fall back to en)
- [x] Integrated into `App.tsx` — shows after splash + PIN, before main UI
- [x] `localStorage('clipnova-onboarding-done')` persists completion

### 8.2 Accessibility
- [x] Skip-to-content link (`<a href="#main-content">`) with focus-visible CSS
- [x] `focus-visible` global styles already in `globals.css`
- [x] Sidebar: `role="navigation"`, `aria-label` on `<aside>` and `<nav>`
- [x] TopBar: `role="banner"`, `aria-label` on all icon buttons (Compose, Notes, Settings, window controls)
- [x] ClipCard: `role="listitem"`, `aria-label` with type + truncated content + time
- [x] MissionControl grid: `role="list"`, `aria-label="Clipboard history"`
- [x] CommandPalette: `role="dialog"`, input `role="combobox"` with `aria-expanded/controls/activedescendant`, results `role="listbox"`, items `role="option"` with `aria-selected`
- [x] StatusBar: `role="contentinfo"`, `aria-label`
- [x] ClipCard keyboard: Enter=copy, Delete=remove, Arrow keys=navigate between cards

### 8.3 Bug Fixes (Phase 8)
- [x] Notes: images not inserting (file:// → resolveImageSrc via backend)
- [x] Compose: grey blocks after delete (auto-clear focusedBlockId)
- [x] Compose: laggy block drag (direct DOM manipulation, commit on mouseup)
- [x] Compose: image blocks broken (ComposeImage with resolveImageSrc)
- [x] Compose: resize handles CSS + grab cursor on block headers
- [x] Image architecture verified (originals on disk, thumbnails for preview)
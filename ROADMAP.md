# Clipnova — Полный аудит и план развития

> Дата: 2026-03-14 | Версия: 0.2.0

---

## 📋 ЧАСТЬ 1: ИСПРАВЛЕННЫЕ БАГИ (текущая сессия)

### ✅ Изображения копировались как file:// путь
- **Проблема**: При копировании изображения из контекстного меню и трея, в буфер попадал текст `file://uuid` вместо самой картинки
- **Причина**: `ClipContextMenu.tsx` использовал `navigator.clipboard.writeText()` для ВСЕХ типов, включая изображения. Tray handler в `lib.rs` тоже использовал `clipboard.set_text()`
- **Фикс**: Контекстное меню и tray handler теперь вызывают `copy_image_to_clipboard` для image-клипов → Rust декодирует PNG и передаёт RGBA-данные в буфер обмена через arboard

### ✅ Редактор в QuickPaste (Alt+V) не сохранял изменения
- **Проблема**: Если отредактировать текст в QuickPaste popup, изменения вставлялись, но не сохранялись в базу
- **Причина**: `pasteEdited()` вызывал только `paste_and_close`, без `update_clip_content`
- **Фикс**: Добавлен вызов `invoke('update_clip_content', { id, content })` перед вставкой

### ✅ В коллекции нельзя было добавить клип
- **Проблема**: Раздел Collections существовал, но UI не предоставлял способа добавить клип в коллекцию
- **Фикс**: Добавлен пункт "В коллекцию" в контекстное меню клипа с подменю списка коллекций

### ✅ Бледные/нечитаемые шрифты в тёмных темах
- **Проблема**: `--text-muted` слишком тёмный (30-40% яркости) во всех тёмных темах
- **Фикс**: Повышены значения `--text-muted` до 55-65% яркости в 16 файлах тем

### ✅ Кнопки экспорта/импорта не работали
- **Проблема**: `Blob` + `a.click()` не работает в Tauri WebView
- **Фикс**: Добавлен `rfd` crate, экспорт/импорт теперь используют нативные диалоги OS

### ✅ Настройки — рефакторинг в табы
- **Было**: Один длинный скролл со всеми настройками
- **Стало**: Боковая навигация с 6 вкладками (Оформление, AI, Горячие клавиши, Система, Безопасность, Хранилище)

### ✅ Синхронизация авто-удаления
- **Было**: Две разные настройки с разными интервалами, авто-удаление не работало
- **Стало**: Единый `localStorage` ключ, одинаковые интервалы (off/1d/7d/30d/90d/365d), реальная очистка при запуске и при изменении

---

## 🔍 ЧАСТЬ 2: АУДИТ ВСЕХ ФУНКЦИЙ И РАЗДЕЛОВ

### 2.1 Mission Control (Главный экран)
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Список клипов | ✅ Работает | Подгрузка, фильтрация по типу, поиск |
| Превью справа | ✅ Работает | Рендеринг текста, кода, изображений |
| Редактор клипа | ✅ Работает | Inline edit в детальном модале |
| Копирование | ✅ Исправлено | Теперь корректно для изображений |
| Drag & Drop | ❌ Не реализован | Нет возможности перетаскивать клипы |
| Bulk actions | ⚠️ Частично | Ctrl+Click выбор, удаление — есть; bulk copy, bulk move в коллекцию — нет |
| Контекстное меню | ✅ Дополнено | Добавлен "В коллекцию" |

**Улучшения:**
- Добавить drag & drop клипов в коллекции (из списка на sidebar)
- Bulk-операции: массовое копирование, перемещение в коллекцию, экспорт выделенных
- Виртуализация списка (react-window) для 10,000+ клипов — сейчас всё рендерится
- Предпросмотр ссылок: показывать OG-image и описание inline

### 2.2 QuickPaste (Alt+V Popup)
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Список клипов | ✅ Работает | Fuzzy-поиск через Fuse.js |
| Вставка | ✅ Работает | paste_and_close + simulate Ctrl+V |
| Редактирование | ✅ Исправлено | Теперь сохраняет в DB |
| Трансформации | ✅ Работает | UPPERCASE, lowercase, slug и т.д. |
| Инструменты | ✅ Работает | Генератор паролей, UUID, timestamp и др. |
| Diff | ✅ Работает | Сравнение двух клипов |
| Заметки | ⚠️ Базовый | Простой textarea, только localStorage |
| Изображения | ⚠️ Частично | Превью есть, но нет OCR inline |

**Улучшения:**
- Добавить OCR прямо в popup (кнопка "Извлечь текст" рядом с превью картинки)
- Поиск по тегам/категориям в popup (сейчас только по контенту)
- История вставок (последние 5-10 вставленных) как отдельная вкладка
- Быстрые действия: "Вставить как markdown", "Вставить как код-блок"
- Smart paste: автоматическое форматирование при вставке в разные приложения

### 2.3 Timeline View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Группировка по дням | ✅ Работает | |
| Фильтры по типу | ✅ Работает | |
| Скролл | ✅ Работает | |
| Визуальная ось | ⚠️ Базовый | Простой список без визуальной timeline |

**Улучшения:**
- Настоящая визуальная timeline с осью времени и точками
- Фильтр по источнику (приложение/сайт)
- "Replay" — воспроизвести последовательность клипов (для восстановления workflow)
- Heatmap-полоска активности за день

### 2.4 Calendar View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Сетка дней | ✅ Работает | Показывает количество клипов в день |
| Клик на день | ✅ Работает | Показывает клипы за выбранный день |
| Навигация | ✅ Работает | Переключение месяцев |

**Улучшения:**
- Heatmap-стиль (как GitHub contributions) вместо простых чисел
- Недельный вид (детальнее)
- Статистика за выбранный день внизу

### 2.5 Collections View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Создание коллекции | ✅ Работает | |
| Удаление коллекции | ✅ Работает | |
| Просмотр клипов | ✅ Работает | |
| Добавление клипов | ✅ Исправлено | Через контекстное меню |
| Удаление клипа из коллекции | ❌ Не реализовано | |
| Переименование | ❌ Не реализовано | |
| Иконки/цвета | ❌ Не реализовано | |
| Drag & Drop сортировка | ❌ Не реализовано | |

**Улучшения:**
- Кнопка удаления клипа из коллекции (не из истории)
- Переименование коллекций
- Иконки/цвета/эмодзи для коллекций
- Drag & Drop сортировка внутри коллекции
- "Умные коллекции" — автоматический сбор по правилам (например: "все ссылки с github.com")
- Экспорт коллекции как документ

### 2.6 Snippets View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| CRUD | ✅ Работает | Создание, редактирование, удаление |
| Категории | ✅ Работает | 6 предустановленных категорий |
| Переменные {{var}} | ✅ Работает | С инпутами для заполнения |
| Использование (вставка) | ✅ Работает | Копирует в буфер |
| Поиск/фильтр | ✅ Работает | |

**Улучшения:**
- Пользовательские категории
- Импорт/экспорт сниппетов
- Markdown-подсветка в превью
- Вложенные переменные и условная логика (`{{if condition}}...{{/if}}`)
- Горячие клавиши для быстрой вставки (например Ctrl+1...Ctrl+9 для избранных)

### 2.7 Tools View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Генератор паролей | ✅ Работает | |
| UUID генератор | ✅ Работает | |
| Timestamp конвертер | ✅ Работает | |
| Hash калькулятор | ✅ Работает | |
| URL encoder/decoder | ✅ Работает | |
| Base64 | ✅ Работает | |
| Color picker | ✅ Работает | |
| Lorem Ipsum | ✅ Работает | |
| Regex тестер | ⚠️ Базовый | Только match, нет replace |
| QR код | ✅ Работает | |

**Улучшения:**
- JSON formatter/validator
- Diff-инструмент для двух текстов (side-by-side)
- Конвертер единиц (px↔rem, celsius↔fahrenheit)
- Markdown → HTML конвертер
- Калькулятор (evaluator выражений)
- Counters: слова, символы, строки, sentences

### 2.8 Transform View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Трансформации текста | ✅ Работает | UPPER, lower, capitalize, slug и др. |
| Preset-цепочки | ✅ Работает | Cleanup, Base64, URL slug |
| Preview | ✅ Работает | |

**Улучшения:**
- Пользовательские цепочки трансформаций (сохранение)
- Регулярные выражения: find & replace
- AI-трансформации: "Перефразируй", "Переведи", "Сократи"

### 2.9 Search View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Полнотекстовый поиск | ✅ Работает | SQLite LIKE |
| Фильтры | ✅ Работает | По типу, дате, источнику |
| AI Smart Search | ⚠️ Зависит от AI config | Работает только если AI настроен |
| Semantic Search | ⚠️ Зависит от embeddings | |

**Улучшения:**
- FTS5 индекс для быстрого fulltext поиска
- Поиск по регулярным выражениям
- Сохранённые поисковые запросы
- Фильтр по размеру контента

### 2.10 Stats View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Общая статистика | ✅ Работает | Total, today, по типам |
| Графики | ✅ Работает | Weekly chart |
| Insights | ✅ Улучшено | Streak, productivity score, peak day, hourly heatmap |

**Улучшения:**
- Графики за месяц/год
- Тренды: рост/падение активности
- Топ приложений-источников
- Анализ паттернов: "Вы чаще всего копируете код по вторникам"
- Размер базы данных, место на диске

### 2.11 AI Insights View
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Категоризация | ✅ Работает | Если AI настроен |
| Саммари | ✅ Работает | |
| Related clips | ⚠️ Требует embeddings | |

**Улучшения:**
- AI-рекомендации: "Эти клипы похожи, может объединить?"
- Автоматическое создание коллекций по AI-категориям
- AI-поиск по естественному языку
- Извлечение структурированных данных (email → контакт, адрес → карта)

### 2.12 Settings Panel
| Аспект | Статус | Примечания |
|--------|--------|------------|
| Табы | ✅ Рефакторинг выполнен | 6 вкладок |
| Темы | ✅ Работает | 30+ тем + Theme Studio |
| AI Config | ✅ Работает | 4 провайдера |
| Горячие клавиши | ✅ Работает | |
| Безопасность | ✅ Работает | PIN, исключённые приложения, Vault Mode |
| Хранилище | ✅ Работает | Экспорт/импорт исправлен |

**Улучшения:**
- Превью темы перед применением (мини-скриншот)
- Создание пользовательских тем
- Backup/Restore полных настроек
- Синхронизация настроек между устройствами (через файл)
- Настройка размера шрифта глобально

---

## 🌐 ЧАСТЬ 3: БРАУЗЕРНОЕ РАСШИРЕНИЕ

### Текущее состояние
- Popup с списком клипов, поиском, скриншотами
- Синхронизация темы и языка с основным приложением через HTTP bridge
- 8 языков локализации
- Модальное превью клипа
- Кнопка "Open Clipnova"

### Проблемы
1. ~~**Шрифты бледные**~~ ✅ Исправлено: font-weight 500-800, контрастность увеличена
2. **Нет копирования изображений**: при клике на image-клип просто показывает toast "Open image hint"
3. **Нет возможности добавить в коллекцию** из расширения
4. ~~**Нет контекстного меню**~~ ✅ Исправлено: hover actions (copy, pin, delete) на каждом клипе
5. ~~**Нет сохранения выделенного текста**~~ ✅ Исправлено: Save Selection через context menu + Ctrl+Shift+S shortcut
6. **Локализация неполная**: некоторые строки захардкожены на английском

### Улучшения
- ~~Увеличить контрастность текста~~ ✅ Done (font-weight 500-800)
- ~~Добавить действия на клипах~~ ✅ Done (copy, pin, delete hover actions)
- ~~"Save Selection"~~ ✅ Done (context menu + Ctrl+Shift+S + content script toast)
- Content script: автоматический захват текста при Ctrl+C с информацией об URL
- Inline редактирование перед копированием
- ~~Keyboard shortcuts в popup~~ ✅ Done (manifest commands section)
- Кнопка "Snippet" — быстрая вставка сниппета на странице
- ~~Badge counter~~ ✅ Done (clip count badge в background.js)

---

## 🚀 ЧАСТЬ 4: НОВЫЕ ФУНКЦИИ

### 4.1 📝 Clipnova Notes — Продвинутый блокнот с Markdown

> **Статус: ✅ Реализовано (Phase 3)**

**Концепция**: Полноценный Markdown-редактор, глубоко интегрированный с буфером обмена и историей клипов.

#### Точка входа
- Отдельная красивая иконка-кнопка в стиле приложения на **верхней панели (TopBar) СПРАВА**, рядом со значком настроек (⚙)
- По клику — **правая панель превью заменяется на Clipnova Notes**
- При этом **левый список клипов остаётся** и "понимает", что сейчас открыт Notes:
  - Клик на клип → **увеличенное окно предпросмотра** с кнопкой "Вставить"
  - Можно **выделить часть текста** в предпросмотре → вставится только выделенный фрагмент
  - Изображения вставляются как `![](file://...)`, код — в ``` блоки

#### Welcome Screen (при первом открытии / без открытого документа)
- Красивая меню-сетка из блоков:
  - 📄 **Создать новый документ** (с выбором шаблона)
  - 🕐 **Открыть последний** (быстрый доступ)
  - 📂 **Список всех документов** (с поиском, сортировкой, тегами)
  - 📌 **Избранные заметки**
  - 📋 **Шаблоны** (Meeting Notes, TODO, Daily Log, Code Snippet Doc)

#### Архитектура
```
TopBar:  [...навигация...]  [📝 Notes btn]  [⚙ Settings]

Когда Notes ОТКРЫТ:
┌──────────────┬─────────────────────────────┐
│  Clip List   │     NoteEditor              │
│  (левая)     │  ┌─────────────────────┐    │
│              │  │ Toolbar             │    │
│  При клике   │  ├─────────────────────┤    │
│  на клип →   │  │                     │    │
│  popup с     │  │  Markdown Editor    │    │
│  preview +   │  │  (split: edit|view) │    │
│  [Вставить]  │  │                     │    │
│              │  ├─────────────────────┤    │
│              │  │ Status: words|chars │    │
│              │  └─────────────────────┘    │
└──────────────┴─────────────────────────────┘
```

#### Diff / Version History (Rollback System)
- Каждое сохранение (Ctrl+S) создаёт **версию** в таблице `note_versions`
- Auto-save каждые 30 секунд тоже создаёт версию (помечена как auto)
- **Панель истории версий**: список всех сохранений с timestamp и размером diff
- Клик на версию → показывает diff (зелёный/красный) относительно текущей
- Кнопка **"Восстановить"** — откатывает документ к выбранной версии
- В настройках: **макс. количество сохранённых версий** (по умолчанию 50)

#### Ключевые фичи
1. **Clip-to-Note**: одним кликом создаёт заметку из клипа
2. **ClipPanel интеграция**: клик на клип → увеличенный preview → кнопка "Вставить" (целиком или выделенный фрагмент)
3. **Live Preview**: Split-view с подсветкой синтаксиса кода
4. **Таблицы**: Визуальный редактор таблиц (GUI поверх markdown tables)
5. **Подсветка кода**: 50+ языков через highlight.js/Prism
6. **Диаграммы**: Mermaid-диаграммы inline
7. **Math**: LaTeX/KaTeX для формул
8. **Чеклисты**: `- [ ] task` с интерактивными чекбоксами
9. **Теги и папки**: Организация заметок
10. **Экспорт**: MD, HTML, PDF, Plain text, Copy as formatted
11. **Быстрые заметки**: Ctrl+Shift+N создаёт заметку с текущим буфером обмена
12. **Шаблоны**: Meeting Notes, TODO, Daily Log, Code Snippet Doc и др.
13. **Diff/Rollback**: Полная история изменений с возможностью отката
14. **Focus Mode**: Скрыть всё кроме редактора (Ctrl+Shift+F)
15. **Word Count**: Слова, символы, строки, время чтения в status bar
16. **Автосохранение**: Каждые 30 секунд + ручное Ctrl+S

#### Горячие клавиши
| Клавиша | Действие |
|---------|----------|
| Ctrl+S | Сохранить (с версией) |
| Ctrl+Z | Отменить |
| Ctrl+Shift+Z | Повторить |
| Ctrl+B | Жирный |
| Ctrl+I | Курсив |
| Ctrl+K | Ссылка |
| Ctrl+Shift+K | Код-блок |
| Ctrl+Shift+F | Focus Mode |
| Ctrl+Shift+N | Новая заметка |
| Ctrl+Shift+H | Показать историю версий |
| Ctrl+P | Предпросмотр Markdown |
| Escape | Вернуться к Welcome Screen |

#### Технический стек
- **Редактор**: CodeMirror 6 + markdown extensions — быстрый, тематизируемый, с plugin API
- **Preview**: react-markdown + rehype-highlight + remark-gfm
- **Подсветка**: highlight.js (в preview)
- **Хранение**: SQLite таблицы `notes` + `note_versions`
- **Экспорт**: html-to-pdf, clipboard formatted HTML

#### UI/UX
- Тёмная/светлая тема из основного приложения
- Фокус-режим (только редактор, без sidebar)
- Auto-save каждые 30 секунд + manual Ctrl+S
- Undo/Redo (Ctrl+Z/Shift+Z) — в редакторе
- Drag & drop изображений в редактор
- Keyboard-first: все действия через горячие клавиши
- Плавные анимации переходов (Framer Motion)

### 4.2 🔄 Clipboard Workflows (Автоматизация) ✅
- [x] **Правила**: "Если скопирован email → автоматически добавить в коллекцию 'Контакты'"
- [x] **Цепочки**: "Скопировать → перевести → вставить"
- [x] **Триггеры**: По источнику, по контенту (regex), по типу
- [x] Backend: clipboard_workflows SQLite table, 5 IPC commands
- [x] Frontend: Automation Rules tab в WorkflowView, полный CRUD
- [x] i18n (8 языков)

### 4.3 🔗 Universal Clipboard Sync
- Синхронизация буфера между устройствами (Windows ↔ Android ↔ macOS)
- Через локальную сеть (без облака) или опционально через облако
- P2P протокол или relay-сервер

### 4.4 🎨 Theme Studio ✅
- [x] Визуальный редактор тем: выбираешь цвета → создаётся CSS
- [x] Live preview с 6 группами CSS-переменных
- [x] Сохранение/загрузка кастомных тем (localStorage)
- [x] Экспорт CSS, выбор из 37 базовых тем
- [x] Импорт/экспорт .clipnova-theme файлов (интегрировано в Settings/Appearance)
- [ ] Community themes: галерея тем от пользователей

### 4.5 📊 Advanced Analytics Dashboard ✅
- [x] Productivity score на основе паттернов копирования
- [x] Current streak (дни подряд)
- [x] Peak day определение
- [x] Hourly activity heatmap (7×24 grid)
- [ ] "Какие приложения я использую чаще всего?"
- [ ] Weekly/Monthly email-дайджест с инсайтами

### 4.6 🔒 Vault Mode ✅
- [x] PIN-защита чувствительных клипов (4-8 символов, SHA-256 hash)
- [x] Lock/unlock UI в настройках безопасности (VaultSettings)
- [x] Zustand store (vaultStore) для состояния замка
- [x] i18n (8 языков)
- [ ] Автоматическое определение чувствительных данных
- [ ] Одноразовый просмотр (показал → удалил)
- [ ] Интеграция с системным keychain

### 4.7 🖼️ Image Tools ✅
- [x] Обрезка скриншотов прямо в приложении (Canvas crop)
- [x] Аннотации: стрелки, текст, прямоугольники, эллипсы, freehand draw
- [x] Color picker, undo, clear, export PNG
- [x] Загрузка из файла и вставка из буфера обмена
- [ ] Blur для приватности
- [ ] Сравнение двух скриншотов side-by-side
- [ ] OCR batch processing

### 4.8 ⌨️ Text Expander ✅
- [x] Автозамена коротких кодов: `;email` → `myemail@example.com`
- [x] CRUD для expanders, поиск, тестовая зона, счётчик использований
- [x] Backend: text_expanders SQLite table, 5 IPC commands
- [x] i18n (8 языков)
- [ ] Глобальная работа в любом приложении
- [x] Переменные: `{date}`, `{time}`, `{clipboard}` + глобальные подсказки в UI

---

## 📐 ЧАСТЬ 5: UI/UX УЛУЧШЕНИЯ

### Основное приложение
1. ~~**Виртуализация списков**~~ ✅ Done (react-window)
2. ~~**Анимации переходов**~~ ✅ Done (AnimatePresence page transitions)
3. ~~**Keyboard navigation**~~ ✅ Done (ClipCard arrows, Enter=copy, Delete=remove)
4. **Responsive layout** — нормальное поведение при resize
5. ~~**Accessibility**~~ ✅ Done (ARIA labels, roles, skip-to-content, focus-visible, combobox в CommandPalette)
6. ~~**Onboarding**~~ ✅ Done (5-step tour, language selector, keyboard nav, localStorage persist)
7. ~~**Command Palette**~~ ✅ Done (Ctrl+Space)
8. **Notifications** — система уведомлений о действиях

### QuickPaste Popup
1. ~~**Увеличить ширину**~~ ✅ Done
2. ~~**Категории во вкладках**~~ ✅ Done (Text | Images | Links | Code)
3. ~~**Preview при наведении**~~ ✅ Done
4. ~~**Размеры текста**~~ ✅ Done

### Браузерное расширение
1. ~~**Font weight увеличить**~~ ✅ Done (500 body / 700-800 titles)
2. ~~**Действия на клипах**~~ ✅ Done (hover actions: copy, pin, delete)
3. ~~**Save Selection**~~ ✅ Done (context menu + Ctrl+Shift+S)
4. ~~**Badge**~~ ✅ Done (clip count badge)
5. ~~**Keyboard shortcuts**~~ ✅ Done (manifest commands)

---

## 🗓️ ЧАСТЬ 6: ПРИОРИТИЗАЦИЯ

### Phase 1 — Критические исправления (DONE ✅)
- [x] Копирование изображений как image data
- [x] Сохранение редактирования в QuickPaste
- [x] Добавление клипов в коллекции
- [x] Бледные шрифты в тёмных темах
- [x] Экспорт/импорт через нативные диалоги
- [x] Рефакторинг настроек в табы
- [x] Синхронизация авто-удаления

### Phase 2 — Доработка Collections + расширение (1 неделя)
- [x] Удаление клипа из коллекции (remove_clip_from_collection backend + UI кнопка MinusCircle)
- [x] Переименование коллекций (rename_collection backend + inline double-click rename)
- [x] Иконки/эмодзи для коллекций (icon column + emoji picker с 20 эмодзи)
- [x] Расширение: увеличить font-weight, контрастность (font-weight 500-800 на ключевых элементах)
- [x] Расширение: действия на клипах (copy, pin, delete — кнопки на hover с bridge API)
- [x] Расширение: Save Selection (context menu + bridge /save-selection + toast)
- [x] Виртуализация списка клипов (react-window v2 List + rowComponent, scrollToRow)

### Phase 3 — Clipnova Notes (2-3 недели)
- [x] Backend: таблицы notes + note_versions в SQLite, 11 CRUD + versioning команд
- [x] Frontend: NotesView (welcome screen + dashboard) + NoteEditor + NoteVersionHistory
- [x] Markdown editor с live preview (split/edit/preview modes, react-markdown + remark-gfm)
- [x] ClipPanel — интеграция с клипами: ClipInsertPreview popup с выбором текста и вставкой
- [x] Подсветка синтаксиса кода (rehype-highlight)
- [x] Таблицы, чеклисты (remark-gfm)
- [x] Шаблоны заметок (Blank, Meeting, TODO, Daily Log, Code Doc)
- [x] Version history / diff / rollback panel
- [x] Auto-save каждые 30 секунд + ручное Ctrl+S
- [x] i18n (40+ ключей en + ru)
- [x] Кнопка Notes в TopBar справа рядом с Settings
- [x] Экспорт в MD, HTML, PDF (Download dropdown в toolbar)
- [x] Mermaid-диаграммы (mermaid.js + MermaidBlock компонент)
- [x] Focus Mode полноэкранный (Ctrl+Shift+F, floating bar, ESC exit)

### Phase 4 — Advanced Features (1-2 месяца) ✅
- [x] Clipboard Workflows (правила автоматизации)
- [x] Theme Studio
- [x] Text Expander
- [x] Image Tools (crop, annotate)
- [x] Advanced Analytics
- [x] Vault Mode

### Phase 4.5 — Тестирование и полировка (1-2 недели) 🚧
- [x] Rust cargo test: 33 unit + 5 e2e — all pass
- [x] TypeScript tsc --noEmit — zero errors
- [x] i18n check: все Phase 7 ключи добавлены в 8 локалей
- [x] E2e test fix (create_collection signature)
- [x] Theme Studio: импорт/экспорт .clipnova-theme файлов, интеграция в Settings/Appearance
- [x] Text Expander: переменные `{date}`, `{time}`, `{clipboard}` + глобальные подсказки
- [x] QuickPaste: увеличена ширина, категории во вкладках, preview при наведении, размеры текста
- [x] Браузерное расширение: font-weight, hover actions, Save Selection, badge, shortcuts
- [x] App icons: регенерация иконок для трея/таскбара и расширения
- [x] AI Stats: productivity score, streak, peak day, hourly heatmap
- [x] Security: PIN-защита (VaultSettings), исключённые приложения
- [x] Screenshot tools: crop, annotate, color picker, undo, clear, export
- [x] Notes: исправлена вставка изображений (file:// → resolveImageSrc через backend API)
- [x] Compose: исправлены серые блоки после удаления (auto-clear focusedBlockId)
- [x] Compose: исправлено лаговое перетаскивание блоков (DOM manipulation вместо store update на каждый mousemove)
- [x] Compose: исправлены image-блоки (ComposeImage компонент с resolveImageSrc)
- [x] Compose: улучшены resize-хэндлы панелей (CSS + grab cursor на заголовках блоков)
- [x] Image architecture: верифицировано — backend хранит оригиналы на диске, thumbnails для preview, file:// refs в DB
- [ ] Полное тестирование каждой функции, кнопки, горячей клавиши
- [ ] Написание недостающих unit/integration тестов
- [ ] Исправление всех найденных багов и edge-кейсов
- [ ] Проверка всех тем на корректность отображения
- [ ] Performance-профилирование (большие списки, утечки памяти)
- [ ] Accessibility аудит (keyboard navigation, screen readers)
- [ ] Cross-platform тестирование (Windows, Linux, macOS)
- [ ] Стресс-тест clipboard мониторинга (быстрое копирование, большие данные)
- [ ] Regression тесты после каждого исправления
- [ ] Финальный build + smoke-test перед Phase 5

### Phase 5 — Ecosystem (3+ месяца)
- [ ] Mobile companion app (Android/iOS)
- [ ] Universal Clipboard Sync
- [ ] Community themes marketplace
- [ ] Plugin system

### Phase 6 — Clipnova Compose (флагманская фича)

> Визуальный редактор-компоновщик документов из клипов.
> Три колонки: Панель клипов → Canvas → Live Preview.
> Кнопка **Compose** в Sidebar/TopBar рядом с Notes.
> При открытии — заголовок "ClipNova Compose" (ненавязчиво, не мешает работе).

#### 6.0 — Инфраструктура (✅ done)
- [x] SQLite таблицы: compose_documents, compose_blocks, compose_connections + индексы
- [x] Rust CRUD: create/list/get/update/delete для documents, blocks, connections
- [x] Tauri IPC команды (14 команд) зарегистрированы в lib.rs
- [x] Frontend: composeStore (Zustand) + tauri.ts типизированные обёртки
- [x] ComposeView: three-panel skeleton (ClipsPanel | Canvas | Preview) + CSS
- [x] ComposeIcon в NavIcons.tsx + Sidebar навигация + App.tsx routing
- [x] i18n ключи (en + ru) — 38 строк
- [x] Список документов с создание/удаление/открытие

#### 6.1 — Панель клипов (левая колонка)
- [x] Фильтры: "All", "Today", "Favorites" (быстрые пресеты)
- [x] Фильтры: дата, диапазон, приложение-источник, тип (text/code/link/image), тег
- [x] Быстрые пресеты: "Из Chrome/Edge", "С тегом X", динамические пресеты по тегам и приложениям
- [x] Галочки на клипах (multi-select) + "Добавить все выбранные" на canvas
- [x] Drag & drop из панели на canvas
- [x] Поиск (real-time) по содержимому внутри панели

#### 6.2 — Canvas (центральная колонка)
- [x] Блоки: создание, редактирование inline, удаление, reorder drag
- [x] Drop из панели клипов → автоопределение типа блока
- [x] Toolbar: кнопки быстрого добавления (Text, Code, Separator, Callout)
- [x] Drag & drop свободное размещение блоков (free canvas / xy coords)
- [x] Типы блоков (расширение):
  - 📝 **Text** — inline-редактирование, markdown
  - 💻 **Code** — подсветка синтаксиса, авто-определение языка
  - 🔗 **Link** — URL с превью (OG-тег или просто ссылка)
  - 🖼️ **Image** — миниатюра с масштабированием (convertFileSrc + data URI)
  - 📊 **Chart** — из CSV/данных → bar/line/pie chart
  - 📋 **Table** — интерактивная markdown-таблица (TableBlockEditor: add/remove row/col, inline cell editing)
  - 📌 **Callout** — Info / Warning / Tip / Note (стиль GitHub/Obsidian)
  - 🔢 **Equation** — LaTeX-формулы (KaTeX)
  - 📄 **Separator** — пустой текстовый блок для пользовательского текста между клипами
- [x] Стрелки-связи между блоками:
  - [x] Типы: → flow, ↔ related, ⊂ contains, ≠ contradicts (SVG bezier кривые)
  - [x] Подписи на стрелках (label) + Creator UI
  - [x] Auto-connections — AI предлагает связи по контексту (compose_ai_suggest_connections)
- [x] Операции над блоками: перетаскивание, удаление, inline-редактирование, reorder drag
- [x] Ресайз панелей (react-resizable-panels: clips/canvas/preview)
- [x] Группировка (Section) — секции как цветные фоновые прямоугольники, drag перемещает дочерние блоки, assign/unassign dropdown
- [x] Minimap — миниатюрная карта канваса (цветовые блоки, SVG связи, клик → scroll-to-block)
- [x] Canvas zoom (Ctrl+колесо, +/− кнопки, fit-to-screen 100%, диапазон 50–200%)
- [x] Snap-to-grid (toggle, CSS grid background 20px)
- [x] Auto-layout — топологическая сортировка (Kahn's algorithm) по связям
- [x] Block search — Ctrl+F по всем блокам (inline search bar + count)
- [x] Keyboard-first: Tab между блоками, Ctrl+Arrow перемещение, Escape сброс
- [x] Split & Merge — разбить блок по абзацам (✂) / объединить два блока (⊕)
- [x] Focus block — двойной клик → затемнение всего кроме блока

#### 6.3 — Инструменты блока (✅ done — BlockToolbar)
- [x] **Типографика**: Bold, Italic, Underline, Strikethrough + шрифт (serif / mono)
- [x] **Цвет текста и фон блока** — 10 цветов + reset
- [x] **Межстрочный интервал и отступы** — tight/loose spacing + indent/outdent blockquote (в BlockToolbar)
- [x] **Трансформации**: UPPERCASE / lowercase / Title Case / Sentence case
- [x] **Trim** — убрать пробелы, двойные переносы
- [x] **Reverse** — перевернуть порядок строк
- [x] **Sort A→Z / Z→A** — сортировка строк
- [x] **Deduplicate** — убрать дубли строк
- [x] **Count** — слова / символы / строки (toggle stats bar)
- [x] **Encode/Decode** — Base64, URL-encode/decode, HTML-entities encode/decode
- [x] Для кодовых блоков:
  - [x] Копировать в буфер
  - [x] Minify / Beautify
  - [x] Показать/скрыть номера строк
  - [x] Wrap / No wrap длинных строк

#### 6.4 — Предпросмотр (✅ done)
- [x] Live-рендер canvas → markdown (обновляется мгновенно)
- [x] Экспорт:
  - [x] Markdown (.md)
  - [x] HTML (готовая страница со стилями)
  - [x] PDF (print-to-pdf через window.open+print)
  - [x] Plain Text
  - [x] Rich Text (clipboard API с text/html MIME)
- [x] Визуальные настройки:
  - [x] Тема: dark / light / sepia
  - [x] Ширина: narrow / wide / full
  - [x] Масштаб шрифта: S / M / L
  - [x] Print Preview — A4 (210mm, serif, page shadow, @media print)
- [x] Footnotes — [^N] с определениями внизу документа

#### 6.5 — AI-панель действий (✅ done — AiActionsPanel)
- [x] **Structure** — добавляет заголовки, логический порядок
- [x] **Fix grammar** — исправляет ошибки во всех текстовых блоках
- [x] **→ Table** — превращает список/данные в markdown-таблицу
- [x] **→ Summary** — добавляет TL;DR в начало документа
- [x] **→ README** — форматирует как GitHub README
- [x] **→ Report** — деловой стиль, структура отчёта
- [x] **→ Translate** — English / Russian
- [x] **→ Explain** — упростить технический текст
- [x] **→ Expand** — развернуть каждый пункт списка в абзац
- [x] **→ Tone shift** — Formal / Casual / Technical
- [x] **→ Merge context** — AI объединяет блоки в связный текст

#### 6.6 — Скриптовые инструменты (✅ done — ScriptTools)
- [x] **Extract Links** — вытаскивает все URL в отдельный блок
- [x] **Extract Code** — собирает все кодовые блоки в один
- [x] **Table from CSV** — CSV → markdown-таблица
- [x] **Number lines** — нумерация строк во всех текстовых блоках
- [x] **Find & Replace** — глобальный поиск и замена по всему документу
- [x] **Reading time** — ~время чтения в preview + ScriptTools
- [x] **Flatten** — убрать всё форматирование
- [x] **Auto-TOC** — автоматическое оглавление из заголовков (кнопка в toolbar)

#### 6.7 — "Pin to block" (✅ done)
- [x] Прикрепить клип как сноску к блоку (кнопка Pin в clips panel + toolbar)
- [x] **Footnote mode** — в preview [^N] с определениями внизу, badge [число] на блоке
- [x] **Tooltip mode** — hover popup на [^N] маркерах в preview (CSS ::after tooltip, переключатель Footnote/Tooltip в settings)
- [x] **Source tracking** — авто прикрепление source_url как citation link, source_app как «via»

#### 6.8 — Templates & Snapshots (✅ done)
- [x] Пресеты канваса: README, Report, Meeting Notes, Blog Post, Tech Spec, Changelog (6 шаблонов с {{date}} плейсхолдерами)
- [x] Snapshots — сохранить/восстановить состояние канваса (SQLite compose_snapshots + IPC + UI)
- [x] Drag from OS — перетащить файл из проводника на canvas (изображения, код, текст, generic files)

#### 6.9 — Технический стек (план)
- Canvas: React Flow / custom SVG canvas с drag-and-drop
- Связи: bezier-кривые между блоками (как React Flow edges)
- Предпросмотр: react-markdown + remark-gfm + rehype-highlight + KaTeX
- Charts: lightweight chart lib (Chart.js / recharts)
- Экспорт Rich Text: clipboard API с text/html MIME type
- Состояние: Zustand store `composeStore` с блоками, связями, layout
- Персистенция: SQLite таблица `compose_documents` + `compose_blocks`

---

## 📁 Связанные файлы

| Документ | Описание |
|----------|----------|
| `AGENTS.md` | Инструкции для AI-агентов |
| `APP_MAP.md` | Карта компонентов |
| `CHECKLIST.md` | Чек-лист текущей фазы |
| `AUDIT.md` | Предыдущий аудит |
| `ROADMAP.md` | Этот документ |

# Clipnova — Полный аудит приложения

**Дата:** 2026-03-13  
**Версия:** v0.2  
**Покрытие:** 12 представлений, 25+ компонентов, 2244 строки Rust IPC, 28 тем, 8 локалей, QuickPaste popup

---

## 📋 Оглавление

1. [Общая архитектура](#1-общая-архитектура)
2. [Страница за страницей](#2-страница-за-страницей)
3. [Ключевые компоненты](#3-ключевые-компоненты)
4. [Система i18n](#4-система-i18n)
5. [Бэкенд (Rust / Tauri)](#5-бэкенд-rust--tauri)
6. [QuickPaste (попап)](#6-quickpaste-попап)
7. [Хранилища (Stores)](#7-хранилища-stores)
8. [CSS / UX / Анимации](#8-css--ux--анимации)
9. [Безопасность и приватность](#9-безопасность-и-приватность)
10. [Тестирование](#10-тестирование)
11. [Сводная таблица проблем](#11-сводная-таблица-проблем)
12. [Рекомендации к идеалу](#12-рекомендации-к-идеалу)

---

## 1. Общая архитектура

| Слой | Технология | Файлов | Строк кода (прибл.) |
|------|-----------|--------|---------------------|
| Frontend | React 18 + TypeScript + Vite | ~50 tsx/ts | ~8 000 |
| Styling | Vanilla CSS (BEM) | ~25 css | ~6 000 |
| State | Zustand (2 стора) | 2 ts | ~420 |
| Backend | Rust / Tauri 2.x | 8 rs | ~12 000 |
| i18n | Ручная система (index.ts + JSON) | 9 файлов | 8 локалей |
| Tests | Vitest | 6 файлов | 150 тестов |
| Extension | Chrome Extension | отдельная папка | — |

**Плюсы архитектуры:**
- Чёткое разделение на views/components/stores/lib
- BEM-нейминг в CSS
- Lazy-loading для некритичных views
- Zustand для простого и предсказуемого состояния
- Framer Motion для анимаций
- Lucide для единообразных иконок

**Минусы архитектуры:**
- `SettingsPanel.tsx` (707 строк) — монолит, нужно разбить
- `QuickPaste.tsx` (43KB, ~1000+ строк) — слишком крупный компонент
- `ClipCard.tsx` (506 строк) — большой, но оправданно
- `commands.rs` (92KB, ~2200 строк) — монолит Rust-команд
- Нет ErrorBoundary вокруг каждого view (только общий)

---

## 2. Страница за страницей

### 2.1 Mission Control (`MissionControl.tsx` — 153 строки)

**Статус:** ✅ Работает  
**Реализация:** Дашборд с приветствием по времени суток, статистикой, закреплёнными, избранными и недавними клипами.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🔴 Хардкод русского | Высокая | Строка 63: `{selectedIds.size} выбрано`, `Удалить`, `Снять` — не через i18n |
| 🟡 Фоллбэки на русском | Средняя | `|| 'Удалить?'`, `|| 'Очистить историю'` — фоллбэки должны быть на EN |
| 🟢 Greeting system | OK | Утро/день/вечер/ночь через i18n |
| 🟢 Статистика | OK | total/today/faves/sources всё через `t()` |

**Доработка до идеала:**
- Вынести bulk-action bar в отдельный компонент
- Все строки через `t()`, убрать хардкод

---

### 2.2 Timeline (`TimelineView.tsx` — 149 строк)

**Статус:** ✅ Работает  
**Реализация:** Горизонтальная таймлайн-лента с группировкой по дням и часам.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 AM/PM хардкод | Средняя | `getHourLabel()` всегда показывает EN AM/PM формат, не учитывает локаль |
| 🟡 Нет виртуализации | Средняя | При 1000+ клипов всен рендерятся, будет лагать |
| 🟢 Day labels | OK | «Сегодня», «Вчера», «N дней назад» — через i18n |

**Доработка до идеала:**
- Использовать `Intl.DateTimeFormat` для формата времени по локали
- Добавить виртуализацию (`react-window`) для больших объёмов

---

### 2.3 Search (`SearchView.tsx` — 201 строка)

**Статус:** ✅ Работает  
**Реализация:** Поиск с фильтрами по типу и дате, семантический поиск (AI), экспорт результатов.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Фильтры типов хардкод | Средняя | `TYPE_FILTERS = ['all', 'text', 'image', ...]` отображаются напрямую, не переводятся |
| 🟡 DATE_FILTERS | Средняя | `'today', 'week', 'month'` — лейблы не через i18n |
| 🟢 Экспорт JSON/CSV | OK | Работает через backend |
| 🟢 Семантический поиск | OK | AI-powered через Gemini embeddings |

**Доработка до идеала:**
- Перевести лейблы фильтров через `t()`
- Добавить debounce на поисковый ввод

---

### 2.4 Pinned (`PinnedView.tsx` — 47 строк)

**Статус:** ✅ Работает, минимальный  
**Реализация:** Простой грид закреплённых клипов.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟢 i18n | OK | Все строки через `t()` |
| 🟡 Функциональность | Низкая | Очень базовый — нет сортировки, поиска, drag-reorder |

**Доработка до идеала:**
- Добавить drag-and-drop для изменения порядка
- Фильтр/поиск внутри закреплённых

---

### 2.5 Collections (`CollectionsView.tsx` — 176 строк)

**Статус:** ✅ Работает  
**Реализация:** Боковая панель с коллекциями и контент-область с клипами. Drag-and-drop поддержан.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Верстка иконки папки | Средняя | Пользователь сообщал: «папочка с текстом посередине выглядит криво, куда-то вправо уехала» |
| 🟡 Нет переименования | Низкая | Коллекции можно создать и удалить, но не переименовать |
| 🟢 Drag-and-drop | OK | Перетаскивание клипов в коллекции работает |
| 🟢 i18n | OK | Все строки через `t()` |

**Доработка до идеала:**
- Исправить выравнивание иконки папки в CSS
- Добавить переименование коллекций
- Добавить иконку/цвет для коллекций

---

### 2.6 Snippets / Шаблоны (`SnippetsView.tsx` — 325 строк)

**Статус:** ✅ Работает  
**Реализация:** CRUD для текстовых шаблонов с переменными `{{variable}}`, использование, копирование.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🔴 CATEGORIES хардкод EN | Высокая | `['General', 'Email', 'Code', 'Response', 'Template', 'Personal']` — не переведены |
| 🟡 Нет объяснения | Средняя | Пользователь сообщал: нет объяснения зачем этот раздел |
| 🟡 Выпадающий список | Средняя | Проблема со стилем выпадающего списка (нативный `<select>`) |
| 🟢 Переменные `{{}}` | OK | Извлечение и подстановка переменных работает |

**Доработка до идеала:**
- Перевести категории через `t()` (маппинг `category.general`, `category.email`, etc.)
- Добавить описательный блок вверху страницы
- Кастомный дропдаун вместо нативного `<select>`

---

### 2.7 Stats / Аналитика (`StatsView.tsx` — 140 строк)

**Статус:** ✅ Работает  
**Реализация:** Карточки обзора, столбчатая диаграмма активности по дням, распределение по типам, топ источников.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Type labels не переведены | Средняя | В диаграмме типов показываются сырые `text`, `code`, `link` без i18n |
| 🟢 Анимации | OK | Motion bars с задержкой — приятно |
| 🟢 Данные с бэкенда | OK | `getWeeklyStats()` возвращает статистику |

**Доработка до идеала:**
- Перевести типы через `t('types.text')`, etc.
- Добавить выбор периода (неделя/месяц/год)

---

### 2.8 Calendar (`CalendarView.tsx` — 254 строки)

**Статус:** ✅ Работает  
**Реализация:** Heatmap-календарь с popup деталей по дню. Навигация по месяцам.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Дни недели | Средняя | Хардкод `['Пн', 'Вт', ...]` или `['Mon', 'Tue', ...]` — нужно проверить |
| 🟢 Heatmap | OK | Интенсивность цвета по количеству клипов |
| 🟢 Click для деталей | OK | Показывает клипы за день |

**Доработка до идеала:**
- Использовать `Intl.DateTimeFormat` для названий дней
- Показать количество клипов при наведении (tooltip)

---

### 2.9 AI Insights (`AiInsightsView.tsx` — 162 строки)

**Статус:** ⚠️ Частично работает  
**Реализация:** Статистика сессии, распределение категорий AI, обнаружение дубликатов.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 HTTP 404 для embeddings | Средняя | Пользователь сообщал: `Gemini Embedding API error: HTTP 404` — модель не настроена или устарела |
| 🟢 Duplicate detection | OK | Группировка по content_hash |
| 🟢 Refresh кнопка | OK | Перезагрузка данных |
| 🟢 i18n | OK | Все строки через `t()` |

**Доработка до идеала:**
- Вопрос, зачем нам вообще embeddings модель тут нужна? и куча остальных моделей подтягивающихся при вставке ключа и проверке, нужны только текст+изображение модели и всё
- Исправить URL модели embedding API или сделать fallback
- Добавить действие «удалить дубликаты»
- Показать рекомендации AI

---

### 2.10 Workflow (`WorkflowView.tsx` — 186 строк)

**Статус:** ✅ Работает  
**Реализация:** Конструктор цепочек текстовых трансформаций (uppercase, trim, slugify, base64, etc.)

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 ACTION_IDS не переведены | Средняя | Действия в выпадающем списке показываются как `snake_case` ID |
| 🟢 Presets | OK | 4 пресета (code, clean, encode, slug) через `t()` |
| 🟢 Clipboard integration | OK | Загрузка из буфера обмена |
| 🟢 Copy result | OK | Копирование результата |

**Доработка до идеала:**
- Перевести имена действий
- Добавить drag-and-drop для переупорядочивания шагов
- Сохранение пользовательских пресетов

---

### 2.11 Tools / Инструменты (`ToolsView.tsx` — 177 строк)

**Статус:** ✅ Работает  
**Реализация:** Утилиты: генератор паролей, конвертация единиц, hash, QR, JSON format, цветовой пикер, и др.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Translit placeholder | Низкая | `'Привет мир'` — хардкод русского в placeholder |
| 🟢 Категоризация | OK | Инструменты сгруппированы по категориям |
| 🟢 i18n labels | OK | `labelKey` и `descKey` из i18n |

**Доработка до идеала:**
- Убрать хардкод placeholder

---

## 3. Ключевые компоненты

### 3.1 ClipCard (`ClipCard.tsx` — 506 строк)

**Статус:** ✅ Полнофункциональный  

**Функции:** Отображение клипа, контекстное меню, smart intents (открыть URL, email, QR), drag-and-drop, bulk selection, markdown рендеринг, подсветка кода, множественные визуальные эффекты (rainbow, glow, minimal).

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟢 i18n | OK | Использует `t()` для лейблов контекстного меню |
| 🟡 Мемоизация | Средняя | `memo()` используется, но `useCallback` зависимости можно оптимизировать |
| 🟢 Accessibility | OK | `tabIndex`, `aria-label`, keyboard navigation |

### 3.2 ClipDetailModal (`ClipDetailModal.tsx` — 282 строки)

**Статус:** ✅ Работает  

**Функции:** Полный просмотр клипа, редактирование текста, OCR для изображений, теги, ImageEditor интеграция.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟢 OCR | OK | Через `ocrImage()` бэкенд команду (Tesseract) |
| 🟢 Image preview | OK | Загрузка оригинала через `get_image_original` |
| 🟢 pendingEditImage | OK | Новая интеграция с QuickPaste для автооткрытия ImageEditor |

### 3.3 ImageEditor (`ImageEditor.tsx` — 545 строк)

**Статус:** ⚠️ Работает, но базовый  

**Функции:** Рисование, текст, поворот, ластик, размытие, отмена, сохранение, скачивание.

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Ввод текста | Средняя | Текст вводится через overlay div, но UX не идеален — нет resize на канвасе |
| 🟡 Нет истории (redo) | Низкая | Undo есть, redo нет |
| 🟡 Нет инструмента «стрелка» | Низкая | Нет возможности рисовать стрелки |
| 🟡 Нет инструмента «прямоугольник/овал» | Низкая | Только freehand рисование |
| 🟢 Blur | OK | Размытие области работает |
| 🟢 Save to clip | OK | Сохраняет обратно в клип |

**Доработка до идеала:**
- Добавить geometric shapes (rect, circle, arrow)
- Добавить redo
- Улучшить text editing (resize, перемещение, шрифты)
- Zoom и pan

### 3.4 SettingsPanel (`SettingsPanel.tsx` — 707 строк)

**Статус:** ⚠️ Монолит, частично работает  

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🔴 Theme categories EN | Высокая | `'Dark'`, `'Light'`, `'Gradient'`, `'Special'` — не переведены |
| 🔴 Export/Import кнопки EN | Высокая | `'📥 Export JSON'`, `'📥 Export CSV'`, `'📤 Import JSON'` — хардкод |
| 🔴 cleanupMsg EN | Высокая | `${count} clips cleaned`, `Imported ${count} clips` — не через i18n |
| 🟡 Privacy toggles не сохраняются | Средняя | `sensitiveDetection`, `excludePasswords`, `excludePrivate` — useState но не persist |
| 🟡 «✅ Active» статус | Средняя | Присвоено статически, не отражает реальное состояние |
| 🟡 Ollama URL label EN | Средняя | `'Ollama URL'` — не через i18n |
| 🟡 AI Provider names | Низкая | `'Google Gemini'`, `'OpenAI'`, etc. — бренды, можно не переводить |
| 🟡 HOTKEYS keys EN | Средняя | `'Ctrl + Space'`, `'Ctrl + Shift + C'` — не отражают реальную настройку |

**Доработка до идеала:**
- Разбить на подкомпоненты: `ThemeSettings`, `AiSettings`, `PrivacySettings`, `StorageSettings`, `SecuritySettings`
- Все строки через `t()`
- Персистировать privacy toggles
- Сделать HOTKEYS динамическими

### 3.5 PinLock (`PinLock.tsx`)

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🔴 Хардкод русского | Высокая | `'Неверный PIN-код'` — строка 92, не через i18n |

### 3.6 ConfirmModal

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🔴 Хардкод русского | Высокая | `'Отмена'` — fallback для cancel label |

### 3.7 Sidebar (`Sidebar.tsx` — 106 строк)

**Статус:** ✅ Отлично  
- Все labels через `t()`
- Анимированные tooltips
- Чёткая навигация
- `layoutId` для плавных переходов

### 3.8 TopBar (`TopBar.tsx` — 94 строки)

**Статус:** ✅ Хорошо  

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Ctrl+Space хардкод | Низкая | Показан хинт `Ctrl + Space`, но реальный хоткей настраеваемый |
| 🟢 Window controls | OK | Minimize/maximize/close Tauri API |
| 🟢 i18n | OK | Через `viewLabelKeys` маппинг |

---

## 4. Система i18n

**Реализация:** ручная система в `src/i18n/index.ts` с JSON-файлами для 8 локалей.

### 4.1 Поддерживаемые языки

| Язык | Файл | Размер | Статус |
|------|------|--------|--------|
| 🇷🇺 Русский | `ru.json` | 21KB | ✅ Основной |
| 🇬🇧 English | `en.json` | 16KB | ✅ Полный |
| 🇺🇦 Українська | `uk.json` | 20KB | ✅ Полный |
| 🇩🇪 Deutsch | `de.json` | 16KB | ✅ Полный |
| 🇪🇸 Español | `es.json` | 16KB | ✅ Полный |
| 🇫🇷 Français | `fr.json` | 16KB | ✅ Полный |
| 🇯🇵 日本語 | `ja.json` | 17KB | ✅ Полный |
| 🇨🇳 中文 | `zh.json` | 15KB | ✅ Полный |

### 4.2 Проблемы i18n

| Компонент | Строка | Язык | Проблема |
|-----------|--------|------|----------|
| MissionControl | `выбрано`, `Удалить`, `Снять` | RU | Хардкод |
| MissionControl | `'Удалить?'`, `'Очистить историю'` | RU | Фоллбэк |
| ConfirmModal | `'Отмена'` | RU | Фоллбэк |
| PinLock | `'Неверный PIN-код'` | RU | Хардкод |
| SettingsPanel | `'Dark'`, `'Light'`, `'Gradient'`, `'Special'` | EN | Хардкод |
| SettingsPanel | `'Export JSON'`, `'Export CSV'`, `'Import JSON'` | EN | Хардкод |
| SettingsPanel | `'${count} clips cleaned'` | EN | Хардкод |
| SettingsPanel | `'Imported ${count} clips'` | EN | Хардкод |
| SettingsPanel | `'Ollama URL'` | EN | Хардкод |
| SnippetsView | `CATEGORIES` array | EN | Хардкод |
| TimelineView | AM/PM формат | EN | Не зависит от локали |
| ToolsView | placeholder `'Привет мир'` | RU | Хардкод |
| QuickPaste | placeholder `'Привет мир'` | RU | Хардкод |
| SearchView | Type/Date filter labels | EN | Не переведены |

---

## 5. Бэкенд (Rust / Tauri)

### 5.1 Структура модулей

| Модуль | Размер | Описание |
|--------|--------|----------|
| `commands.rs` | 92KB | Все Tauri-команды (2 200+ строк) |
| `database.rs` | 63KB | SQLite база данных |
| `ai.rs` | 51KB | AI обработка (Gemini, OpenAI, Anthropic, Ollama) |
| `clipboard.rs` | 24KB | Мониторинг буфера обмена |
| `lib.rs` | 14KB | Точка входа приложения |
| `http_bridge.rs` | 14KB | HTTP мост для расширения браузера |
| `quick_paste_window.rs` | 11KB | Управление окном QuickPaste |
| `main.rs` | 0.2KB | Entry point |

### 5.2 Оценка бэкенда

| Аспект | Оценка | Детали |
|--------|--------|--------|
| Обработка ошибок | ⚠️ Средняя | Нет `unwrap()` (хорошо!), но много `catch(() => {})` на фронте |
| Безопасность | ✅ Хорошо | API ключи хранятся зашифрованно, PIN-хэш с солью |
| Производительность | ✅ Хорошо | SQLite с индексами, пагинация |
| Масштабируемость | ⚠️ Средне | `commands.rs` монолит — нужно разбить |
| Документация | ❌ Отсутствует | Нет doc-комментариев на большинстве функций |

### 5.3 Потенциальные проблемы бэкенда

1. **Embedding API 404** — URL модели `embedding-001` может быть устаревшим
2. **commands.rs монолит** — 2200+ строк в одном файле, трудно поддерживать
3. **Нет rate limiting** — AI API вызовы без ограничений
4. **Нет миграций БД** — Изменения схемы могут сломать существующие базы
5. **clipboard.rs** — Polling-based мониторинг (не event-driven на всех платформах)

---

## 6. QuickPaste (попап)

**Статус:** ✅ Работает, недавно улучшен

**Реализация:** 43KB, ~1000+ строк. Popup-окно у курсора по Win+V.

### 6.1 Функции

| Функция | Статус | Детали |
|---------|--------|--------|
| Список клипов | ✅ | С поиском, фильтрацией, нумерацией 1-9 |
| Paste по клику | ✅ | Вставка через Tauri |
| Image thumbnails | ✅ | Новое — миниатюры через `get_image_thumbnail` |
| Image editing | ✅ | Новое — «Edit in app» открывает ImageEditor |
| Инструменты | ✅ | Transform tools (uppercase, trim, etc.) |
| Тема синхронизация | ⚠️ | Через `sync_extension_prefs` |
| Анимации | ✅ | Glassmorphism, fade-in |

### 6.2 Проблемы QuickPaste

| Проблема | Серьёзность | Детали |
|----------|-------------|--------|
| 🟡 Размер файла | Средняя | 43KB — слишком большой компонент |
| 🟡 Translit placeholder | Низкая | Русский хардкод `'Привет мир'` |
| 🟢 focus_main_and_edit_image | OK | Новая команда для интеграции с ImageEditor |

---

## 7. Хранилища (Stores)

### 7.1 clipStore (`clipStore.ts` — ~210 строк)

**Статус:** ✅ Хорошо  

| Аспект | Оценка |
|--------|--------|
| CRUD операции | ✅ fetchClips, deleteClip, updateClipContent, clearHistory |
| Selections | ✅ selectedClipId, selectedIds, bulk operations |
| Events | ✅ `clip:new`, `clip:url-attached` listeners |
| pendingEditImage | ✅ Новый флаг для QuickPaste → ImageEditor |
| Error handling | ⚠️ `console.error` only, нет user-facing ошибок |

### 7.2 themeStore (`themeStore.ts` — ~80 строк)

**Статус:** ✅ Хорошо  
- 20+ тем
- effectIntensity, cardEffect, scanlinesEnabled
- Persist в localStorage

---

## 8. CSS / UX / Анимации

### 8.1 Общее качество

| Аспект | Оценка | Детали |
|--------|--------|--------|
| Тема | ✅ Отлично | 20 тем с CSS variables, glassmorphism |
| Анимации | ✅ Хорошо | Framer Motion, spring transitions |
| Responsive | ⚠️ Средне | Desktop-first, нет mobile layout |
| Scrollbars | ⚠️ | Пользователь сообщал: скроллбар появляется и исчезает на пустых экранах |
| View transitions | ⚠️ | Пользователь сообщал: «интерфейс сжимается к центру скачком» |

### 8.2 Специфические UX проблемы

1. **Скачок при смене view** — контент резко сжимается и разжимается
2. **Scrollbar на пустых экранах** — `overflow: auto` на контейнерах без контента
3. **Collections иконка** — папка с текстом смещена вправо
4. **Native `<select>` в Snippets** — не стилизован под тему

---

## 9. Безопасность и приватность

| Аспект | Статус | Детали |
|--------|--------|--------|
| PIN-lock | ✅ Реализован | Хэш + соль, 4-значный код |
| API ключи | ✅ Зашифрованы | Через Tauri secure store |
| Sensitive detection | ⚠️ UI есть, логика неясна | Toggle в настройках, но не уверен что реально фильтрует |
| Auto-expire sensitive | ✅ Есть | `expire_sensitive_clips` вызывается при запуске |
| Privacy flag | ✅ Работает | Клипы можно пометить как приватные |
| Content hash | ✅ Есть | Для дедупликации |
| CORS | ✅ | HTTP bridge с правильными заголовками |

---

## 10. Тестирование

### 10.1 Текущее покрытие

| Тип | Тестов | Файлов | Статус |
|-----|--------|--------|--------|
| Frontend unit | 150 | 6 | ✅ Все проходят |
| Rust unit tests | 0 | 0 | ❌ Отсутствуют |
| Integration tests | 0 | 0 | ❌ Отсутствуют |
| E2E tests | 0 | 0 | ❌ Отсутствуют |

### 10.2 Что тестируется

- ✅ `clipStore` — CRUD, stress (5000 clips), edge cases
- ✅ `themeStore` — Переключение тем, stress (96 switches)
- ✅ `markdown` — Рендеринг, XSS защита, edge cases
- ✅ `i18n` — Полнота переводов, ключи
- ✅ `stress` — Производительность рендеринга

### 10.3 Что НЕ тестируется

- ❌ Rust бэкенд (commands, database, AI)
- ❌ Компоненты React (render tests)
- ❌ QuickPaste
- ❌ ImageEditor
- ❌ Settings persistence
- ❌ Clipboard monitoring
- ❌ Browser extension
- ❌ E2E flows (copy → paste → edit → save)

---

## 11. Сводная таблица проблем

| # | Компонент | Проблема | Серьёзность | Тип |
|---|-----------|----------|-------------|-----|
| 1 | MissionControl | Хардкод RU: «выбрано», «Удалить», «Снять» | 🔴 Высокая | i18n |
| 2 | ConfirmModal | Хардкод RU: «Отмена» | 🔴 Высокая | i18n |
| 3 | PinLock | Хардкод RU: «Неверный PIN-код» | 🔴 Высокая | i18n |
| 4 | SettingsPanel | Хардкод EN: theme categories | 🔴 Высокая | i18n |
| 5 | SettingsPanel | Хардкод EN: Export/Import buttons | 🔴 Высокая | i18n |
| 6 | SettingsPanel | Хардкод EN: cleanup messages | 🔴 Высокая | i18n |
| 7 | SnippetsView | Хардкод EN: CATEGORIES array | 🔴 Высокая | i18n |
| 8 | SearchView | Фильтры типов/дат не переведены | 🟡 Средняя | i18n |
| 9 | TimelineView | AM/PM не зависит от локали | 🟡 Средняя | i18n |
| 10 | SettingsPanel | Privacy toggles не сохраняются | 🟡 Средняя | Функционал |
| 11 | SettingsPanel | «✅ Active» статический | 🟡 Средняя | UX |
| 12 | SettingsPanel | 707 строк монолит | 🟡 Средняя | Архитектура |
| 13 | QuickPaste | 43KB монолит | 🟡 Средняя | Архитектура |
| 14 | commands.rs | 92KB монолит | 🟡 Средняя | Архитектура |
| 15 | Embedding API | HTTP 404 ошибки | 🟡 Средняя | Функционал |
| 16 | View transitions | Скачок при смене view | 🟡 Средняя | UX |
| 17 | Scrollbar | Мигание на пустых экранах | 🟡 Средняя | UX |
| 18 | Collections | Иконка папки смещена | 🟡 Средняя | UX |
| 19 | Snippets select | Native `<select>` не стилизован | 🟡 Средняя | UX |
| 20 | TopBar | Ctrl+Space хинт не отражает настройку | 🟡 Низкая | UX |
| 21 | Rust tests | 0 тестов бэкенда | 🟡 Средняя | Тесты |
| 22 | ImageEditor | Нет shapes, redo, zoom | 🟡 Низкая | Функционал |

---

## 12. Рекомендации к идеалу

### 📌 Приоритет 1 — Критические исправления

1. **Исправить все хардкод строки (i18n)** — 14 мест с хардкодом RU/EN
2. **Исправить Embedding API 404** — обновить URL модели или добавить fallback
3. **Персистировать privacy настройки** — sensitiveDetection, excludePasswords

### 📌 Приоритет 2 — UX улучшения

4. **Исправить скачок при смене view** — добавить плавный transition для контент-области
5. **Убрать мигание scrollbar** — `overflow: hidden` на пустых экранах или `overflow: overlay`
6. **Исправить верстку Collections** — выравнивание иконки папки
7. **Кастомный dropdown** для Snippets вместо native `<select>`
8. **Динамический hotkey hint** в TopBar

### 📌 Приоритет 3 — Архитектура

9. **Разбить SettingsPanel** на 5-6 подкомпонентов
10. **Разбить QuickPaste** — выделить логику в хуки
11. **Разбить commands.rs** — по модулям (clip_commands, ai_commands, collection_commands)
12. **Добавить Rust тесты** — хотя бы для database и commands

### 📌 Приоритет 4 — Функциональные улучшения

13. **ImageEditor** — добавить shapes (rect, circle, arrow), redo, zoom
14. **PinnedView** — drag-reorder, поиск
15. **SnippetsView** — описание раздела, иконки
16. **Timeline** — виртуализация для больших объёмов
17. **StatsView** — выбор периода
18. **Collections** — переименование, иконки/цвета

### 📌 Приоритет 5 — Качество кода

19. **E2E тесты** — Playwright для основных сценариев
20. **React component tests** — Testing Library
21. **Doc-comments** в Rust коде
22. **Error boundary** вокруг каждого view

---

## 13. Аудит запрошенных функций

### 13.1 Fuzzy Search

**Текущее состояние:** НЕТ fuzzy search. Используется SQLite FTS5 + LIKE fallback.

**Как работает сейчас:**
- `database.rs:270` — `search_clips()` использует FTS5 MATCH с точным префиксным поиском (`"query"*`)
- Если FTS5 не находит — fallback на `LIKE %query%` по content, tags, source_app, source_title, ai_category
- QuickPaste (`QuickPaste.tsx:212-216`) — фронтенд фильтрация через `String.includes()` (точное вхождение)
- Нет нечёткого сопоставления — опечатка `"jаvascript"` вместо `"javascript"` ничего не найдёт

**Рекомендация:** Добавить `fuse.js` на фронтенд для QuickPaste и MissionControl фильтрации. Для бэкенд-поиска — добавить SQLite trigram index или fuzzy matching через Levenshtein distance. Fuse.js — 5 минут работы, огромная разница в UX.

**Приоритет:** ВЫСОКИЙ

---

### 13.2 Paste as Plain Text (Alt+Shift+V)

**Текущее состояние:** НЕТ. Отсутствует полностью.

**Что есть:**
- Alt+V — QuickPaste popup (реализован в `lib.rs:170`, Rust-уровень)
- Ctrl+1..9 — быстрая вставка по индексу (`App.tsx:163`)
- Enter в QuickPaste — вставка через `paste_and_close` (копирует content as-is)
- Smart Paste (→ в QuickPaste) — трансформации текста перед вставкой

**Что нужно:**
- Глобальный хоткей Alt+Shift+V — strip formatting, вставить как plain text
- Реализация: в `lib.rs` зарегистрировать новый shortcut `Alt+Shift+V`
- Новая Rust-команда `paste_plain` — `clipboard.set_text(clipboard.get_text())` → simulate Ctrl+V

**Приоритет:** СРЕДНИЙ

---

### 13.3 Exclude Apps (Blacklist приложений)

**Текущее состояние:** ЧАСТИЧНО реализовано — только password managers, хардкод.

**Что есть (`clipboard.rs:134-157`):**
```
fn is_password_context(process_name, window_title) -> bool
```
- Хардкод-список: `keepass, 1password, bitwarden, lastpass, dashlane, roboform, enpass, nordpass`
- Хардкод ключевых слов в заголовке: `password, пароль, master password, unlock vault, credentials, sign in, log in`
- Если контекст пароля — клип НЕ сохраняется + автоочистка буфера через 30 секунд

**Что отсутствует:**
- Нет пользовательского UI для настройки blacklist
- Нет возможности добавить свои приложения в исключения
- Нет toggle "включить/выключить" исключение
- В SettingsPanel есть UI-toggle `excludePasswords` и `excludePrivate`, но они НЕ персистируются и НЕ передаются в Rust
- Т.е. UI настроек есть, но он не подключён к реальной логике

**Что нужно:**
1. Добавить таблицу `excluded_apps` в SQLite (или JSON конфиг)
2. Rust-команды: `get_excluded_apps`, `add_excluded_app`, `remove_excluded_app`
3. В `clipboard.rs` — загружать blacklist из конфига при старте и проверять process_name
4. UI в SettingsPanel → секция "Исключённые приложения" с add/remove
5. Связать существующие toggles `sensitiveDetection`, `excludePasswords` с реальной Rust-логикой

**Приоритет:** КРИТИЧЕСКИЙ (безопасность)

---

### 13.4 Clear on Lock (Автоочистка при блокировке системы)

**Текущее состояние:** НЕТ. Полностью отсутствует.

**Что есть:**
- `expire_sensitive_clips` — удаляет старые чувствительные клипы по таймеру (24ч), вызывается при запуске
- `clear_history` — ручная очистка через UI/tray
- Нет обработки системных событий блокировки

**Что нужно:**
1. **Windows:** Слушать `WM_WTSSESSION_CHANGE` + `WTS_SESSION_LOCK` через `windows-sys`
2. **macOS:** `NSDistributedNotificationCenter` → `com.apple.screenIsLocked`
3. **Linux:** D-Bus `org.freedesktop.login1.Session` → `Lock` signal
4. При получении события — опционально (настройка в UI):
   - Очистить весь буфер
   - Или очистить только sensitive клипы
   - Или очистить клипы за последние N минут
5. Toggle в SettingsPanel: "Очищать историю при блокировке экрана"
6. Выбор уровня: "Всё" / "Только чувствительные" / "За последний час"

**Приоритет:** ВЫСОКИЙ (безопасность)

---

## 14. QuickPaste — проблемы с цветами и читаемостью

### 14.1 Бледные цвета (--text-muted)

Найдено **14 мест** в `QuickPaste.css` где используется `var(--text-muted)` вместо `var(--text)`:

| Строка | Селектор | Проблема |
|--------|----------|----------|
| 76 | `.qp-toolbar__btn` | Иконки тулбара бледные |
| 136 | `.qp-toolbar__expand` | Кнопка expand бледная |
| 255 | `.qp-tab` | Табы RECENT/PINNED бледные |
| 281 | `.qp-sort-btn` | Кнопка сортировки бледная |
| 306 | `.qp-search__icon` | Иконка поиска бледная |
| 323 | `.qp-search__input::placeholder` | Placeholder бледный |
| 430 | `.qp-item__meta` | Мета-информация клипа (время, источник) бледная |
| 476 | `.qp-item__action` | Кнопки действий на клипе бледные |
| 551 | `.qp-footer` | Подвал с хоткеями бледный |
| 682 | `.qp-diff__line--same` | Строки сравнения бледные |
| 702 | `.qp-footer__hotkeys` | Хинты хоткеев бледные |
| 757 | `.qp-loading` | Индикатор загрузки бледный |
| 780 | `.qp-empty` | Пустое состояние бледное |

### 14.2 border-radius нарушения (не-brutalist)

QuickPaste имеет **множественные** `border-radius` значения, нарушающие brutalist-принцип:
- Корневой контейнер: `border-radius: 14px` (строка 14)
- Элементы списка: `border-radius: 8px`
- Кнопки: `border-radius: 5-7px`
- Поисковая строка: `border-radius: 8px`
- Badges: `border-radius: 3-10px`

**Примечание:** В конце файла есть overrides с `border-radius: 0 !important` (строки 1005-1009), но они применяются только к `.qp-back-btn, .qp-spinner, .qp-color-dot` — не ко всем элементам.

### 14.3 План исправления QuickPaste

1. Заменить все `var(--text-muted)` → `var(--text)` (14 мест)
2. Убрать все `border-radius` (кроме `border-radius: 50%` для спиннера) — заменить на `0`
3. Увеличить `font-size` мета-информации с `9px` на `11px`
4. Обеспечить все 2px solid var(--text) границы на кнопках и input

---

## 15. Обновлённая сводная таблица — ВСЕ проблемы

### КРИТИЧЕСКИЕ (безопасность + core UX)

| # | Тип | Проблема | Где |
|---|-----|----------|-----|
| 1 | Security | Exclude Apps — нет пользовательского blacklist, только хардкод | `clipboard.rs`, `SettingsPanel.tsx` |
| 2 | Security | Clear on Lock — нет автоочистки при блокировке экрана | Отсутствует полностью |
| 3 | UX | QuickPaste — бледные иконки и цвета, плохая читаемость | `QuickPaste.css` (14 мест) |
| 4 | UX | QuickPaste — border-radius нарушает brutalist дизайн | `QuickPaste.css` (30+ мест) |

### ВЫСОКИЕ (функциональность + i18n)

| # | Тип | Проблема | Где |
|---|-----|----------|-----|
| 5 | Feature | Fuzzy Search — нет нечёткого поиска, только exact match | `database.rs`, `QuickPaste.tsx` |
| 6 | Feature | Paste as Plain Text — нет хоткея Alt+Shift+V | Отсутствует |
| 7 | i18n | Хардкод RU в MissionControl, PinLock, ConfirmModal | 3 компонента |
| 8 | i18n | Хардкод EN в SettingsPanel (categories, export, cleanup) | `SettingsPanel.tsx` |
| 9 | i18n | Хардкод EN в SnippetsView (CATEGORIES) | `SnippetsView.tsx` |
| 10 | i18n | SearchView — фильтры типов/дат не переведены | `SearchView.tsx` |
| 11 | Feature | SettingsPanel — privacy toggles не сохраняются | `SettingsPanel.tsx` |

### СРЕДНИЕ (UX + архитектура)

| # | Тип | Проблема | Где |
|---|-----|----------|-----|
| 12 | UX | TopBar nav — текст сливается при длинных русских метках | `TopBar.tsx` |
| 13 | UX | PreviewPanel — overflow в table mode | `App.css`, `PreviewPanel.css` |
| 14 | UX | View transitions — скачок при смене view | `App.css` |
| 15 | UX | Scrollbar мигает на пустых экранах | Глобально |
| 16 | UX | Collections — иконка папки смещена | `CollectionsView.css` |
| 17 | UX | Snippets — native select не стилизован | `SnippetsView.tsx` |
| 18 | Arch | `commands.rs` — 2200+ строк монолит | `src-tauri/src/commands.rs` |
| 19 | Arch | `SettingsPanel.tsx` — 707 строк монолит | `src/components/settings/` |
| 20 | Arch | `QuickPaste.tsx` — 43KB монолит | `src/components/QuickPaste.tsx` |
| 21 | Tests | 0 Rust тестов для бэкенда | `src-tauri/src/` |
| 22 | i18n | TimelineView — AM/PM не зависит от локали | `TimelineView.tsx` |

### НИЗКИЕ (nice-to-have)

| # | Тип | Проблема | Где |
|---|-----|----------|-----|
| 23 | Feature | ImageEditor — нет shapes, redo, zoom | `ImageEditor.tsx` |
| 24 | Feature | PinnedView — нет drag-reorder, поиска | `PinnedView.tsx` |
| 25 | Feature | Collections — нет переименования | `CollectionsView.tsx` |
| 26 | Feature | StatsView — нет выбора периода | `StatsView.tsx` |
| 27 | UX | Embedding API 404 ошибки | `ai.rs` |
| 28 | UX | TopBar Ctrl+Space хинт не динамический | `TopBar.tsx` |

---

## 16. План доработки (порядок выполнения)

### PHASE A — Немедленные исправления (1-2 дня) ✅ DONE

| # | Задача | Сложность | Время | Статус |
|---|--------|-----------|-------|--------|
| A1 | QuickPaste: заменить --text-muted → --text (14 мест) | Простая | 15 мин | ✅ |
| A2 | QuickPaste: убрать border-radius, применить brutalist стиль | Простая | 30 мин | ✅ |
| A3 | QuickPaste: увеличить font-size мета-инфо | Простая | 10 мин | ✅ |
| A4 | Fuzzy Search: добавить `fuse.js` в QuickPaste фильтрацию | Средняя | 1 час | ✅ |
| A5 | Исправить все хардкод i18n строки (PinLock, ConfirmModal, SettingsPanel, TopBar, TransformView + 8 языков) | Средняя | 2 часа | ✅ |

### PHASE B — Безопасность (2-3 дня) ✅ DONE

| # | Задача | Сложность | Время | Статус |
|---|--------|-----------|-------|--------|
| B1 | Exclude Apps: JSON конфиг + Rust IPC + SettingsPanel UI + 8 языков | Средняя | 4 часа | ✅ |
| B2 | Связать SettingsPanel privacy toggles с Rust-логикой (excluded apps config) | Средняя | 2 часа | ✅ |
| B3 | Clear on Lock: session_lock.rs + WTS_SESSION_LOCK + UI toggle + 8 языков | Сложная | 4 часа | ✅ |
| B4 | Paste as Plain Text: Alt+Shift+V глобальный хоткей + Rust команда | Средняя | 2 часа | ✅ |

### PHASE C — UX/UI улучшения (3-4 дня) ✅ DONE

| # | Задача | Сложность | Время | Статус |
|---|--------|-----------|-------|--------|
| C1 | Плавные view transitions (AnimatePresence + motion.div) | Простая | 30 мин | ✅ |
| C2 | Fix scrollbar мигание (scrollbar-gutter: stable) | Простая | 15 мин | ✅ |
| C3 | Fix Collections иконка | Простая | 15 мин | ⏭️ Minor |
| C4 | Кастомный dropdown для Snippets (заменён native select) | Средняя | 1 час | ✅ |
| C5 | ShortcutCheatsheet i18n + Alt+Shift+V plain paste | Простая | 30 мин | ✅ |
| C6 | Перевести фильтры SearchView (уже используют t()) | Простая | — | ✅ |
| C7 | Перевести категории SnippetsView (уже используют t()) | Простая | — | ✅ |

### PHASE D — Архитектура (5-7 дней)

| # | Задача | Сложность | Время |
|---|--------|-----------|-------|
| D1 | Разбить SettingsPanel на 5 подкомпонентов | Средняя | 3 часа |
| D2 | Разбить QuickPaste — вынести логику в хуки | Средняя | 4 часа |
| D3 | Разбить commands.rs на модули | Средняя | 3 часа |
| D4 | Добавить Rust unit тесты (database, commands) | Средняя | 4 часа |
| D5 | ErrorBoundary вокруг каждого view | Простая | 1 час |

### PHASE E — Дополнительные функции (по желанию)

| # | Задача | Сложность | Время |
|---|--------|-----------|-------|
| E1 | ImageEditor: rect, circle, arrow tools | Сложная | 6 часов |
| E1a | ImageEditor в PreviewPanel: кнопка OCR | Простая | 30 мин |
| E1b | ImageEditor: развернуть на весь экран (fullscreen mode) | Средняя | 1 час |
| E2 | PinnedView: drag-reorder | Средняя | 2 часа |
| E3 | Collections: переименование + иконки | Средняя | 2 часа |
| E4 | StatsView: выбор периода | Простая | 1 час |
| E5 | Timeline: виртуализация (react-window) | Средняя | 2 часа |
| E6 | E2E тесты (Playwright) | Сложная | 8 часов |

---

## 17. Темы — полный список (28 штук)

| # | Тема | Тип | Файл |
|---|------|-----|------|
| 1 | Deep Space | Dark | `deep-space.css` |
| 2 | Cyberpunk | Dark/Neon | `cyberpunk.css` |
| 3 | Synthwave | Dark/Gradient | `synthwave.css` |
| 4 | Dracula | Dark | `dracula.css` |
| 5 | Monokai | Dark | `monokai.css` |
| 6 | Nord | Dark | `nord.css` |
| 7 | One Dark | Dark | `one-dark.css` |
| 8 | Tokyo Night | Dark | `tokyo-night.css` |
| 9 | Gruvbox | Dark | `gruvbox.css` |
| 10 | Catppuccin | Dark | `catppuccin.css` |
| 11 | Rose Pine | Dark | `rose-pine.css` |
| 12 | Solarized | Dark | `solarized.css` |
| 13 | Everforest | Dark | `everforest.css` |
| 14 | Matrix | Dark/Special | `matrix.css` |
| 15 | Hologram | Dark/Special | `hologram.css` |
| 16 | Lava | Dark/Gradient | `lava.css` |
| 17 | Ocean | Dark/Gradient | `ocean.css` |
| 18 | Aurora | Dark/Gradient | `aurora.css` |
| 19 | Obsidian | Dark | `obsidian.css` |
| 20 | Forest | Dark | `forest.css` |
| 21 | Sunset | Gradient | `sunset.css` |
| 22 | Sakura | Light/Pink | `sakura.css` |
| 23 | Cream | Light | `cream.css` |
| 24 | Cloud Nine | Light | `cloud-nine.css` |
| 25 | Daylight | Light | `daylight.css` |
| 26 | Ice Crystal | Light/Blue | `ice-crystal.css` |
| 27 | Snowfall | Light | `snowfall.css` |
| 28 | Acrylic | Light/Glass | `acrylic.css` |

**Примечание:** В `styles/themes/index.ts` зарегистрировано 20 тем (первоначальные). 8 дополнительных (acrylic, cloud-nine, cream, daylight, ice-crystal, obsidian, sakura, snowfall) — файлы есть, но нужно проверить что они зарегистрированы в index.ts.

---

> **Общая оценка: 7/10** — Приложение функционально богатое с 70+ Rust IPC-командами, 28 темами, AI-интеграцией, OCR, семантическим поиском, и Chrome-расширением. Основные проблемы: отсутствие fuzzy search, пользовательского blacklist приложений, автоочистки при блокировке, paste as plain text, а также 14 i18n хардкодов и QuickPaste с бледными цветами. Фаза A (QuickPaste + fuzzy + i18n) и Фаза B (безопасность) — приоритетны.

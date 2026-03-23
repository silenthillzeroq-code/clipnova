# ClipNova Android — Kotlin + Jetpack Compose

> **Дата:** 2026-03-22
> **Стек:** Kotlin + Jetpack Compose + Room + Hilt
> **Цель:** Нативное Android-приложение — clipboard manager, кастомная клавиатура, cross-device sync, P2P connect

---

## 1. Технический стек

| Слой | Технология | Зачем |
|------|-----------|-------|
| **Язык** | Kotlin 2.x | Стандарт Android, coroutines, null safety |
| **UI** | Jetpack Compose | Декларативный, полный контроль над дизайном |
| **Навигация** | Compose Navigation | Single Activity |
| **DI** | Hilt | Стандарт от Google для Android |
| **БД** | Room + SQLite | ORM с Compose-совместимыми Flow |
| **Сеть** | Ktor Client | P2P sync, file transfer |
| **Сервисы** | NSD + mDNS | Обнаружение устройств в сети |
| **Крипто** | Tink / AndroidKeyStore | E2E, Vault encryption |
| **IME** | InputMethodService | Кастомная клавиатура |
| **Clipboard** | ClipboardManager | Мониторинг буфера обмена |
| **Background** | Foreground Service | Clipboard monitoring, sync |
| **Биометрия** | BiometricPrompt | Vault unlock |
| **Шрифты** | IBM Plex (bundled) | Система шрифтов desktop-версии |
| **Rust bridge** | UniFFI (опционально) | Для переиспользования crypto/sync logic из desktop |
| **Минимальный API** | 29 (Android 10) | Clipboard privacy rules |
| **Target API** | 35 (Android 15) | |

---

## 2. Архитектура

### 2.1 Модули

```
clipnova-android/
├── app/                          # Main Application
├── core/
│   ├── database/                 # Room DB, DAOs, entities
│   ├── clipboard/                # ClipboardManager wrapper, monitoring
│   ├── crypto/                   # Encryption, Vault key management
│   ├── sync/                     # P2P sync protocol, device pairing
│   ├── theme/                    # 36 тем + Spatial Brutalism design system
│   ├── i18n/                     # 8 языков
│   └── common/                   # Extensions, utils
├── feature/
│   ├── buffer/                   # Главный экран — история буфера
│   ├── synced/                   # Синхронизированные клипы
│   ├── filedrop/                 # Быстрый обмен файлами
│   ├── connect/                  # P2P контакты и чат
│   ├── vault/                    # Хранилище паролей
│   ├── settings/                 # Настройки
│   └── capture/                  # Smart Capture (OCR из камеры)
├── keyboard/                     # Кастомный IME (InputMethodService)
├── service/
│   ├── clipboard/                # Foreground Service — clipboard monitoring
│   ├── sync/                     # Sync background service
│   └── filetransfer/             # File transfer service
└── widget/                       # Quick Settings Tile, Widget, Notification
```

### 2.2 Архитектурный паттерн

```
UI (Compose) → ViewModel → UseCase → Repository → DataSource (Room / Network / Clipboard)
```

- **MVVM + Clean Architecture** (стандарт Google)
- Repository pattern — единая точка доступа к данным
- ViewModels выживают при rotation
- Flows/StateFlows для реактивного UI

### 2.3 Database (Room)

```kotlin
@Entity(tableName = "clips")
data class ClipEntity(
    @PrimaryKey val id: String,
    val content: String,
    val contentType: String,        // text, code, link, image, file
    val sourceApp: String?,         // PackageName источника
    val sourceAppLabel: String?,    // Human-readable имя приложения
    val sourceUrl: String?,         // URL если из браузера (из HTML clip)
    val htmlContent: String?,       // HTML из clipboard (сохраняет ссылки!)
    val mimeType: String?,
    val imageUri: String?,
    val isPinned: Boolean = false,
    val isFavorite: Boolean = false,
    val isPrivacy: Boolean = false,
    val collectionId: String? = null,
    val deviceSource: String,       // "local" | "desktop" | device_id
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null     // soft delete
)

@Entity(tableName = "vault_entries")
data class VaultEntry(
    @PrimaryKey val id: String,
    val title: String,
    val username: String?,
    val encryptedPassword: ByteArray,
    val url: String?,
    val notes: String?,
    val category: String?,
    val isFavorite: Boolean = false,
    val autoTypeProfile: String = "username_tab_password",
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "contacts")
data class ContactEntity(
    @PrimaryKey val deviceId: String,
    val name: String,
    val publicKey: ByteArray,       // X25519 public key
    val lastSeen: Long,
    val isPaired: Boolean = false,
    val sharedClipboard: Boolean = false
)

@Entity(tableName = "messages")
data class MessageEntity(
    @PrimaryKey val id: String,
    val contactId: String,
    val content: String,
    val type: String,               // text, clip, file
    val fileUri: String?,
    val isIncoming: Boolean,
    val createdAt: Long,
    val isRead: Boolean = false
)
```

---

## 3. Дизайн-система: Spatial Brutalism на Compose

### 3.1 Система тем (из реального кода desktop-версии)

36 тем, каждая определяет 17 цветовых переменных:

```kotlin
data class ClipNovaColors(
    val bgMain: Color,
    val bgPanel: Color,
    val bgEditor: Color,
    val border: Color,
    val textMain: Color,
    val textMuted: Color,
    val textInvert: Color,
    val accent1: Color,          // Основной акцент
    val accent2: Color,          // Опасность/горячий акцент
    val accent3: Color,          // Предупреждение/тёплый
    val accent4: Color,          // Успех/холодный
    val accent1Text: Color,      // Текст на accent1 фоне
    val accent2Text: Color,
    val accent3Text: Color,
    val accent4Text: Color,
    val danger: Color,
    val success: Color,
)
```

**Полный каталог тем:**

| # | ID | Группа | Характер |
|---|-----|--------|----------|
| 01 | `dark-default` | Dark | Индустриальный брутализм ← **дефолт** |
| 02 | `terminal-green` | Dark | VT100 зелёный терминал |
| 03 | `terminal-amber` | Dark | IBM янтарный терминал |
| 04 | `cyberpunk` | Dark | Неон, Найт-Сити |
| 05 | `nord` | Dark | Скандинавский минимализм |
| 06 | `dracula` | Dark | Вампирский пурпур |
| 07 | `monokai` | Dark | Sublime Text классика |
| 08 | `midnight-blue` | Dark | Ночной электрический синий |
| 09 | `blood-red` | Dark | Красные рамки, агрессивный |
| 10 | `deep-space` | Dark | Космический голубой |
| 11 | `obsidian` | Dark | Минимализм, белые линии |
| 12 | `catppuccin-mocha` | Dark | Catppuccin Mocha (darkest) |
| 13 | `catppuccin-macchiato` | Dark | Catppuccin Macchiato |
| 14 | `catppuccin-frappe` | Dark | Catppuccin Frappé |
| 15 | `tokyo-night` | Dark | Tokyo Night |
| 16 | `light-default` | Light | Газетный брутализм |
| 17 | `paper` | Light | Бежевая бумага |
| 18 | `newspaper` | Light | Чёрно-белая газета |
| 19 | `blueprint` | Light | Технический чертёж |
| 20 | `sepia` | Light | Старая фотография |
| 21 | `arctic` | Light | Ледяной белый |
| 22 | `rose-quartz` | Light | Розовый кварц |
| 23 | `catppuccin-latte` | Light | Catppuccin Latte |
| 24 | `synthwave` | Special | 80-е, неоновый закат |
| 25 | `forest` | Special | Тёмный лес |
| 26 | `high-contrast` | Special | Макс. доступность |
| 27 | `coffee` | Special | Тёмный эспрессо |
| 28 | `thermal-paper` | Low-Fatigue Light | Термобумага |
| 29 | `tracing-paper` | Low-Fatigue Light | Калька |
| 30 | `manila-folder` | Low-Fatigue Light | Манильская папка |
| 31 | `phosphor-fade` | Low-Fatigue Dark | Фосфорное затухание |
| 32 | `vga-silt` | Low-Fatigue Dark | VGA ил |
| 33 | `submarine` | Low-Fatigue Dark | Подводная лодка |
| 34 | `e-ink` | Low-Fatigue Mid | E-ink дисплей |
| 35 | `cardboard` | Low-Fatigue Mid | Картон |
| 36 | `concrete` | Low-Fatigue Mid | Бетонная стена |

### 3.2 Типографика (5 шрифтов IBM Plex)

```kotlin
object ClipNovaTypography {
    // Логотип, названия разделов — MONO BOLD UPPERCASE
    val display = TextStyle(
        fontFamily = ibmPlexMono,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        letterSpacing = 2.sp
    )
    // Заголовки панелей — SANS CONDENSED BLACK UPPERCASE
    val panelTitle = TextStyle(
        fontFamily = ibmPlexSansCondensed,
        fontWeight = FontWeight.Black,
        fontSize = 15.sp,
        letterSpacing = (-0.15).sp
    )
    // Кнопки, навигация — SANS BOLD UPPERCASE
    val ui = TextStyle(
        fontFamily = ibmPlexSans,
        fontWeight = FontWeight.Bold,
        fontSize = 12.sp,
        letterSpacing = 0.72.sp
    )
    // Код, ID, данные — MONO REGULAR
    val data = TextStyle(
        fontFamily = ibmPlexMono,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp
    )
    // Длинный текст (>80 символов) — SERIF MEDIUM
    val content = TextStyle(
        fontFamily = ibmPlexSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 13.sp,
        lineHeight = 20.sp
    )
}
```

### 3.3 Правила Spatial Brutalism (адаптация для мобилки)

```kotlin
object BrutalismTokens {
    // Геометрия
    val borderWidth = 3.dp          // Desktop: 4px, Mobile: 3dp
    val borderHeavy = 5.dp          // Desktop: 6px
    val cardGap = 3.dp              // Desktop: 4px

    // Тени — ТОЛЬКО solid, blur = 0 ВСЕГДА
    fun cardShadow(color: Color) = Offset(6f, 6f)  // Desktop: 8px
    fun buttonShadow(color: Color) = Offset(3f, 3f) // Desktop: 4px

    // Формы — border-radius ЗАПРЕЩЁН
    val shape = RectangleShape       // Всегда!
    // Исключение: статус-индикаторы ≤ 10dp → CircleShape

    // Анимации
    val snapDuration = 100           // hover/tap
    val fastDuration = 200           // переходы
    val panelDuration = 500          // деформация панелей
    val brutalEasing = CubicBezierEasing(0.25f, 1f, 0.5f, 1f)
}
```

### 3.4 Tap-инверсия (мобильный аналог hover)

На desktop: hover → translate + background инверсия.
На mobile: **tap → scale pulse + background инверсия + haptic**

```kotlin
@Composable
fun BrutalCard(
    onClick: () -> Unit,
    content: @Composable () -> Unit
) {
    val interactionSource = remember { MutableInteractionSource() }
    val isPressed by interactionSource.collectIsPressedAsState()

    val offsetX by animateDpAsState(if (isPressed) (-3).dp else 0.dp)
    val offsetY by animateDpAsState(if (isPressed) (-3).dp else 0.dp)
    val bgColor by animateColorAsState(
        if (isPressed) theme.border else theme.bgPanel
    )
    val textColor = if (isPressed) theme.textInvert else theme.textMain

    Box(
        modifier = Modifier
            .offset(offsetX, offsetY)
            .drawBehind {
                // Solid shadow (blur = 0)
                if (isPressed) {
                    drawRect(
                        color = theme.border,
                        topLeft = Offset(6.dp.toPx(), 6.dp.toPx()),
                        size = size
                    )
                }
            }
            .border(3.dp, theme.border, RectangleShape)
            .background(bgColor)
            .clickable(interactionSource, null) { onClick() }
    ) {
        CompositionLocalProvider(LocalContentColor provides textColor) {
            content()
        }
    }
}
```

### 3.5 Swipe-действия

Брутальные полосы при свайпе на карточке клипа:
- **→ Swipe right** = Pin (accent-3 фон, жёлтый)
- **← Swipe left** = Delete (danger фон, красный)
- **Длинный свайп** = Share / Send to contact

---

## 4. Функционал: полный список

### 4.1 📋 Менеджер буфера обмена (Core)

**Clipboard Monitoring:**
- `ClipboardManager.addPrimaryClipChangedListener`
- Foreground Service с persistent notification (Android 10+ требует)
- Запись: text, HTML (сохраняет ссылки!), URI (файлы, изображения), MIME type
- Source app detection: `ClipDescription.label` + `UsageStatsManager` для active app
- Source URL extraction: парсинг `htmlText` на `<a href>`, `<base>`, `SourceURL`
- Автоматическая категоризация: text / code / link / image / file
- Дедупликация по content hash
- Privacy flag для чувствительных данных
- Soft delete

**Buffer UI (главный экран):**
- Masonry grid 2 колонки (как на desktop, но адаптированный)
- Фильтры по типу: All / Text / Code / Links / Images / Files
- Сортировка: Newest / Oldest / Source App / Type
- Поиск (FTS5 в Room)
- Calendar View
- Группировка по времени / источнику / файлу
- Bulk actions (multi-select)

### 4.2 ⌨️ Кастомная клавиатура (ClipNova Keyboard)

**InputMethodService — полностью нативный:**

```kotlin
class ClipNovaIME : InputMethodService() {
    override fun onCreateInputView(): View {
        // ComposeView с полной темой Spatial Brutalism
        return ComposeView(this).apply {
            setContent {
                ClipNovaKeyboardUI()
            }
        }
    }
}
```

**UI клавиатуры:**
```
┌─────────────────────────────────────────┐
│ 🔍 Поиск в истории...                   │
├───────────┬─────────────┬───────────────┤
│ Текст,    │ https://    │ fn main() {   │  ← Последние 3 клипа
│ скопиро...│ github.com  │   println!... │
├───────────┼─────────────┼───────────────┤
│ 📸 Камера │ 📁 Файлы    │ 🔐 Vault      │  ← Быстрые действия
├───────────┴─────────────┴───────────────┤
│    📋 БУФЕР    │ ⭐ ИЗБРАННОЕ │ 📌 PIN    │  ← Вкладки
└─────────────────────────────────────────┘
```

**Функции клавиатуры:**
- Тап по клипу → instant paste через `InputConnection.commitText()`
- Поиск по истории буфера (inline, без переключения)
- Вкладки: последние / избранные / pinned / по типу
- Кнопка камеры → OCR → вставка
- Кнопка Vault → поиск пароля → вставка
- **Полноценная тема** — та же тема что и в главном приложении (sync)
- Swipe-жесты на клипах

### 4.3 🔄 Cross-Device Clipboard Sync

**Обнаружение:**
- Android NSD (Network Service Discovery) — mDNS/DNS-SD
- PC запускает mDNS service `_clipnova._tcp.local`
- Телефон обнаруживает автоматически

**Pairing:**
1. PC показывает QR-код с публичным ключом
2. Телефон сканирует → KEY exchange (X25519)
3. Оба устройства сохраняют paired keys
4. После pairing — автоматическое соединение при обнаружении

**Sync Protocol:**
```
TCP + TLS (noise protocol)
─────────────────────────
Clip event on PC → encrypt(clip_data) → TCP → Phone
Phone receives → decrypt → save to local DB → notification
```

**UI:**
- Раздел «Synced» с бейджами: 💻 Desktop / 📱 Phone
- Push-нотификация при получении: «📋 Получен с ПК: "текст..."» — тап = скопировать
- Настройки: sync text only / + images / + files / всё
- Wi-Fi only mode (экономия трафика)

### 4.4 📁 File Drop (быстрый обмен файлами)

**С ПК на телефон:**
1. ПК: правый клик на файле → «Send to Phone» или drag на иконку ClipNova
2. Файл шифруется → TCP → телефон
3. Телефон: нотификация «📁 Получен: photo.jpg (2.4 MB)» → тап = открыть / сохранить
4. Сохранение: `Downloads/ClipNova/` (настраивается)

**С телефона на ПК:**
1. Share sheet → ClipNova → выбрать «📤 Отправить на ПК»
2. Файл шифруется → TCP → ПК
3. ПК: toast + файл в настроенной папке

**Фишки:**
- Progress bar в нотификации
- Resume при обрыве
- Chunked transfer (~50-100 MB/s по Wi-Fi 5/6)
- Batch отправка (несколько файлов)
- Любые типы: фото, видео, музыка, документы, APK, ZIP

### 4.5 👥 P2P Connect (контакты и чат)

**Обнаружение контактов:**
- Автоматически по mDNS: все устройства с ClipNova в одной сети
- QR-код для pairing вне сети (обмен публичными ключами)
- Контакт = устройство (свой телефон, ПК друга, коллеги)

**Quick Share:**
- Скопировал текст → появилась нотификация с контактами → тап = отправить
- Системный Share sheet → ClipNova → выбрать контакт
- Из клавиатуры: долгий тап на клипе → выбрать контакт

**Мини-чат:**
- Текстовые сообщения
- Отправка клипов из истории
- Отправка файлов
- Offline-first: сообщения доставятся когда оба в сети

**Shared Clipboard:**
- Включить с контактом → всё скопированное видно обоим
- Индикатор в шторке: «🔗 Shared clipboard с [Имя]»

**Безопасность:**
- X25519 key exchange при pairing
- XChaCha20-Poly1305 для шифрования сообщений
- Zero servers, zero accounts
- Ключи хранятся в AndroidKeyStore

### 4.6 🔐 Vault Mobile

- Синхронизация с desktop Vault (через sync protocol)
- **Biometric unlock:** отпечаток / Face Unlock вместо master password
- Поиск записей
- Copy password (auto-clear через 10 сек)
- **AutoFill Service** — Android предлагает ClipNova credentials в полях логина
- **Vault в клавиатуре** — тап на 🔐 в IME → поиск → вставка пароля
- Генератор паролей

### 4.7 📸 Smart Capture

- Кнопка камеры в клавиатуре → сфотографировать текст → OCR → вставить в поле
- Фото QR-кода → ссылка в буфер
- Фото визитки → контактная информация (позже)
- OCR через ML Kit (Google, работает offline)

### 4.8 🎤 Voice to Clip

- Зажать кнопку микрофона → надиктовать → Speech-to-Text → клип → sync с ПК
- Используем Android SpeechRecognizer (offline модели)

### 4.9 📊 Cross-Device Stats

- Статистика копирований: за день / неделю / месяц
- Тепловая карта продуктивности
- Какое устройство активнее
- Самые копируемые приложения
- Синхронизация статистики с ПК

### 4.10 🔔 Notification & Quick Settings

**Persistent notification (clipboard service):**
```
┌─────────────────────────────────────┐
│ 📋 ClipNova                    ▸ X │
│ Последнее: "текст..."              │
│ [📋 Вставить] [📌 Pin] [👥 Share]  │
└─────────────────────────────────────┘
```

**Quick Settings Tile:**
- Тап = включить/выключить clipboard monitoring
- Долгий тап = открыть приложение

### 4.11 🔗 Universal Links & Deep Integrations

- `clipnova://clip/{id}` — открыть клип
- Android App Links для share
- Intent receivers для всех MIME types
- Widget на домашнем экране (последние клипы)

---

## 5. Переиспользование из desktop ClipNova

| Что | Как переиспользовать | Формат |
|-----|---------------------|--------|
| **Темы (36 штук)** | Конвертировать CSS переменные в Kotlin `ClipNovaColors` data class | Автоматическая конвертация |
| **i18n (8 языков)** | Конвертировать JSON → Android strings.xml или JSON loader | Скрипт конвертации |
| **Crypto (Rust)** | Через UniFFI или портировать на Tink | По выбору |
| **Sync Protocol** | Общая спецификация, нативная Kotlin реализация | Документ протокола |
| **DB Schema** | Концептуально тот же, Room entities | Миграция схемы |
| **Иконки** | Lucide → те же иконки доступны для Compose | Compose Icons |

---

## 6. Пошаговый план реализации

### Phase 0 — Setup (1 неделя)

- [x] Создать проект в Android Studio (Empty Compose Activity) *(single-module, не multi-module)*
- [x] Настроить модульную структуру (`core/data`, `core/ui`, `feature/buffer`, `feature/settings`, `service/clipboard`, `keyboard`)
- [x] Настроить Hilt DI *(ClipNovaApplication, DatabaseModule, @HiltViewModel, @AndroidEntryPoint)*
- [x] Настроить Room database *(ClipEntity, ClipDao, ClipDatabase, ClipRepository)*
- [x] Подключить IBM Plex шрифты (4 семейства: Mono, Sans, SansCondensed, Serif — 14 файлов)
- [x] Написать систему тем: `ClipNovaColors`, `ClipNovaTypography`, `BrutalismTokens`
- [x] Портировать все 36 тем как Kotlin data objects *(Color.kt — 423 строки)*
- [x] Написать `ClipNovaTheme` Composable (аналог CSS `[data-theme="..."]`)
- [x] Базовый BrutalCard, BrutalButton, BrutalTextField — компоненты *(+ BrutalTopBar, SwipeToDismiss, ClipDetailSheet)*

### Phase 1 — Clipboard Core (3-4 недели)

- [x] **Clipboard Service** — Foreground Service + `ClipboardManager` listener *(ClipboardService.kt — 240+ строк)*
- [x] Запись всех форматов: text, HTML, URI, MIME type
- [x] Source app detection *(ClipDescription.label + UsageStatsManager getForegroundApp())*
- [x] Source URL extraction (парсинг HTML clipboard — href, SourceURL)
- [x] Room entities + DAOs + Repository для clips *(полная реализация с Flow)*
- [x] **Buffer Screen** — masonry grid 2 колонки *(LazyVerticalStaggeredGrid)*
- [x] Фильтры (All / Text / Code / Link / Image / File / Pinned / Favorites)
- [x] Поиск *(LIKE-поиск в DAO + BrutalTextField UI + combine в ViewModel)*
- [x] Clip Detail screen *(ModalBottomSheet с метаданными и действиями)*
- [x] Swipe-actions (pin, delete, share) *(SwipeToDismiss компонент)*
- [x] Multi-select + bulk actions *(long-press, чекбоксы, bulk bar: Select All/Pin/Fav/Delete)*
- [x] Privacy flag, soft delete *(в entity, DAO — реализовано)*
- [x] Clipboard notification с последним клипом + quick actions *(Copy, Pin)*
- [x] Persistent notification: service running indicator
- [x] Quick Settings Tile *(ClipNovaTileService — toggle мониторинга)*
- [x] **Settings Screen** — тема (36 тем с picker), clipboard preferences *(SettingsScreen.kt)*
- [x] Автоматическая дедупликация *(SHA-256 hash в ClipRepository)*

### Phase 2 — Клавиатура (6-8 недель)

#### P0 — Базовый набор (приоритет #1, ~3 недели)

- [x] **InputMethodService** — основа IME *(ClipNovaKeyboardService.kt — lifecycle, ComposeView)*
- [x] **ComposeView** внутри IME с поддержкой ClipNovaTheme *(themeId из SharedPreferences)*
- [x] **QWERTY layout** — 19 языков + smart switching *(LanguageRegistry + LanguagePickerPopup)*:
  - [x] 🌐 тап = цикл по избранным языкам (настраиваемые favorites)
  - [x] 🌐 зажать = popup со всеми 19 языками + ★ управление избранными
  - [x] Языки: RU, EN, UK, DE, FR, ES, PT, IT, TR, PL, NL, SV, CS, RO, HU, AR, JA, KO, ZH
  - [x] Каждый язык — полная нативная раскладка (QWERTY/AZERTY/QWERTZ/арабская)
  - [x] Favorites сохраняются в SharedPreferences
- [x] **Быстрый набор** — low latency, key preview, animated press *(KeyView.kt — 44dp keys)*
- [x] **Haptic feedback** — микро-вибрация на нажатие *(TextHandleMove + LongPress)*
- [x] **InputConnection** — commitText, deleteSurroundingText, setSelection, performEditorAction
- [x] **ClipNova-panel** над клавишами *(ClipNovaPanel.kt)*:
  - [x] Последние клипы (лента из Room, горизонтальный scroll)
  - [x] Pin / Favorites доступ в один тап
  - [x] Быстрый поиск по истории *(ClipNovaPanel.kt — debounced 300ms, BasicTextField, animated search bar)*
  - [x] Instant paste через `InputConnection.commitText()`
  - [x] Source label у каждого клипа
- [x] **Курсор через пробел** — свайп по spacebar = перемещение курсора *(KeyView drag)*
- [x] **Gesture delete** — свайп ← по backspace = удаление слова *(deleteSurroundingText)*

#### P1 — Комфорт (~2 недели)

- [x] **Number row** — опциональный ряд цифр *(KeyboardSettings.showNumberRow, toggle)*
- [x] **Long-press symbols** — долгое нажатие = спецсимвол *(symbol hints на каждой клавише)*
- [x] **One-handed mode** — сдвиг клавиатуры влево/вправо *(HandMode.LEFT/RIGHT/FULL, 80% width)*
- [x] **Resize** — настраиваемая высота *(HeightMode: COMPACT 0.8x / NORMAL 1.0x / EXPANDED 1.2x)*
- [x] **Темы** — синхронизация темы с приложением *(SharedPreferences → ClipNovaTheme themeId)*
- [x] **Emoji picker** *(EmojiPickerView.kt — 5 вкладок)*:
  - [x] 😀 Unicode Emoji — 9 категорий, 1000+ эмодзи
  - [x] ᕕ( ᐛ )ᕗ Kaomoji / ASCII Art — 7 категорий, 100+ каомодзи
  - [x] 🕐 Недавние — последние 40 использованных
  - [x] 🎬 GIF — placeholder для Tenor API
  - [x] 🎨 Кастомные — 43 SVG brutalism emoji *(BrutalEmojiRegistry.kt → 7 DIR-категорий)*
  - [x] ᕕ Brutalism ASCII Art — 44 шт *(FACES.SYS, ACTION.BAT, GLITCH.LOG, TECH.DIR)*
- [/] **Smart Tab Row** *(SmartTabRow.kt)*:
  - [x] 📋 Клипы (Clip Stack) — по умолчанию
  - [/] 💡 Подсказки (autocorrect suggestions) — placeholder
  - [x] 😀 Эмодзи — открывает EmojiPickerView
  - [/] 🔧 Инструменты (voice, OCR, translate, templates) — placeholder
- [x] **Toolbar presets** — 3 пресета: Minimal / Standard / Pro *(KeyboardSettings.ToolbarPreset)*

#### P2 — Умный ввод (~2 недели)

- [/] **Автокоррект** *(AutocorrectEngine.kt — Levenshtein, словари EN/RU/UK)*:
  - [x] OFF — без исправлений
  - [/] SUGGEST — подсказки в suggestion strip *(SuggestionStrip.kt)*
  - [/] AUTO-FIX — автозамена + undo strip (3 сек на откат)
  - [x] **Пользовательский словарь** *(UserDictionary.kt)*:
    - [x] Добавление/удаление личных слов (мат, сленг, имена)
    - [x] Автокоррект НИКОГДА не трогает пользовательские слова
    - [x] Опечатки в личных словах → предложение правильного
    - [x] Частотность: чем чаще используешь — тем выше приоритет
    - [x] Auto-learn: клавиатура запоминает новые слова (опционально)
    - [x] Export/Import JSON
    - [x] Диалог добавления слова *(AddWordDialog.kt)*
    - [x] Inline-чип «📖 → словарь?» после undo *(AddWordChip)*
- [x] **Контекстные профили** *(ContextProfile.kt — 8 профилей из EditorInfo)*:
  - [x] Чат (MessagingStyle) — мягкий автокоррект, эмодзи на виду
  - [x] Браузер / Email — строгий автокоррект
  - [x] Code / Terminal — автокоррект OFF, monospace, Tab/indent
  - [x] Числовое поле — numpad layout
  - [x] Password — без подсказок, без обучения
  - [x] URL — без автокорректа
  - [x] Search — Enter = 🔍
- [x] **Voice typing** *(VoiceInputManager.kt + VoiceInputView.kt — SpeechRecognizer, RMS waveform)*
- [x] **Templates / Snippets** *(TemplateEngine.kt + TemplatePickerView.kt — 7 шаблонов, {переменные}, shortcuts, JSON)*
- [x] **Code mode** *(ContextProfile.CODE — авто-Tab, monospace, number row, bracket hints)*

#### P3 — Wow-фичи (~2-3 недели)

- [/] **Swipe / Glide typing** — архитектура задокументирована *(SwipeTypingPlaceholder.kt)* — реализация ~2-3 нед
- [x] **Handwriting** *(HandwritingManager.kt + HandwritingView.kt)* — canvas с гайд-линиями, strokes, ML Kit Ink, 14 скриптов
- [/] **OCR-to-paste** *(OcrManager.kt + OcrView.kt)* — ML Kit Text Recognition API contract, 4-state UI
- [/] **Inline translate** *(TranslateManager.kt + TranslateView.kt)* — 15 языков, offline модели ~30MB, toolbar UI
- [x] **Source-aware paste** *(SourceAwarePaste.kt)* — иконка/имя приложения, кнопка «открыть источник», URL detect
- [/] **Cross-device paste** — интегрировано в Phase 3 SyncManager
- [/] **Privacy-first** — Vault AES-256-GCM, sync LAN-only, без облака
- [/] **Vault Autofill** *(VaultManager.kt + ClipNovaAutofillService.kt + VaultPickerView.kt)*:
  - [x] AES-256-GCM шифрование через Android Keystore
  - [/] AutofillService — автозаполнение логинов во всех приложениях
  - [x] Импорт из Google / Chrome / Bitwarden / 1Password
  - [/] Кнопка 🔐 на клавиатуре → поиск и вставка логина/пароля
- [x] **Onboarding Screen** *(OnboardingScreen.kt)* — 3 шага: приватность, фичи, настройка клавиатуры
- [x] **Gesture Controller** *(GestureController.kt)* — курсор H/V, swipe-delete слова, minimize

### Phase 3 — Cross-Device Sync (4-5 недель)

- [/] **SyncManager** *(SyncManager.kt)* — полная архитектура:
  - [x] NSD discovery (mDNS/Bonjour) — обнаружение устройств в LAN
  - [x] TCP server/client — порт 52842
  - [x] JSON протокол: PING/PONG, CLIP_PUSH/ACK, PAIR_REQUEST
  - [x] QR-код pairing — генерация и сканирование
  - [x] Paired device management — добавление/удаление/статус
  - [x] Sync settings: авто-синк, Wi-Fi only, чувствительные данные
- [x] **SyncSettingsView** *(SyncSettingsView.kt)*:
  - [x] Статус (6 состояний), список спаренных устройств
  - [x] Кнопки «Найти» и «QR-код»
  - [x] Toggle-настройки, статистика синхронизации
- [x] **Synced Screen** *(SyncedClipsScreen.kt)* — клипы с бейджами 💻📱📋, groupBy device, unread badge
- [x] **Push notifications** *(SyncNotificationManager.kt)* — 4 типа: clip received, pairing, batch sync, connection
- [x] **File Drop** *(FileDropManager.kt)* — 64KB chunks, progress, FILE_OFFER/ACCEPT/COMPLETE, 100MB лимит
- [x] Progress в нотификации + resume при обрыве *(встроено в FileDropManager)*
- [/] Share sheet receiver (Send to PC) *(ShareReceiverActivity.kt — ACTION_SEND/SEND_MULTIPLE, transparent overlay, save+send actions)*
- [x] Настройки sync *(SettingsScreen.kt)* — 12 новых toggle: Vault, Sync, Keyboard
- [ ] **Desktop side** — добавить sync server в Rust backend ClipNova Windows

### Phase 4 — P2P Connect (3-4 недели)

- [x] mDNS discovery контактов *(P2PManager.kt — NSD discovery, resolve, auto-detect)*
- [x] QR-pairing для устройств вне сети *(P2PManager.generatePairingQrContent/processPairingQr)*
- [x] Контакт-лист экран *(ConnectScreen.kt — online/offline indicators, discovered devices, pair button)*
- [/] **Quick Share** — нотификация с контактами после копирования *(ShareReceiverActivity — paired device list)*
- [x] **Мини-чат** — текст, клипы, файлы *(ChatScreen.kt — message bubbles, input bar, clip/file buttons)*
- [/] E2E encryption (AES-256-GCM via KeyStore) *(P2PCrypto.kt — placeholder for X25519+XChaCha20)*
- [x] Shared Clipboard mode *(ContactEntity.sharedClipboard + P2PManager.toggleSharedClipboard)*
- [x] Offline queue + delivery при reconnect *(P2PManager.offlineQueue + flushOfflineQueue)*
- [x] Unread badge на контактах *(ContactEntity.unreadCount + ConnectScreen badge UI)*
- [x] Bottom navigation bar *(MainActivity.kt — Buffer/Synced/Connect/Settings tabs)*
- [x] Room entities (ContactEntity, MessageEntity) + DAOs *(P2PEntities.kt, P2PDao.kt, ClipDatabase v2)*
- [x] DatabaseModule — ContactDao + MessageDao Hilt providers

### Phase 5 — Vault & Security (2-3 недели)

- [x] Room entities для Vault *(VaultManager.kt — SharedPreferences encrypted JSON, Credential data class)*
- [x] CRUD записей *(VaultManager — add/update/delete/toggleFavorite/search)*
- [x] Encryption через Tink + AndroidKeyStore *(AES-256-GCM via KeyStore, getOrCreateKey)*
- [/] **Biometric unlock** (BiometricPrompt) *(BiometricHelper.kt — BIOMETRIC_STRONG + DEVICE_CREDENTIAL)*
- [ ] Sync Vault с desktop (encrypted) *(depends on desktop sync server)*
- [/] AutoFill Service (Android Credential Manager) *(ClipNovaAutofillService.kt — registered in manifest)*
- [x] Password generator *(PasswordGenerator — random/PIN/memorable/passphrase, strength meter)*
- [/] Secure copy (auto-clear 10 сек) *(SecureCopy — IS_SENSITIVE flag, Handler postDelayed clear)*
- [/] Vault в клавиатуре *(VaultPickerView.kt — search + credential list + paste buttons)*
- [x] **VaultScreen** *(VaultScreen.kt — 3-state UI, credential cards, password generator panel, biometric toggle)*
- [x] Import from Google/Chrome/Bitwarden/1Password *(VaultManager — CSV/JSON parsers)*
- [x] Export encrypted JSON backup *(VaultManager.exportEncryptedJson)*
- [x] Bottom nav VAULT tab *(MainActivity.kt — 5 tabs: Buffer/Synced/Connect/Vault/Settings)*

### Phase 6 — Extra Features (2-3 недели)

- [/] **Smart Capture** — OCR из камеры (ML Kit) *(OcrManager.kt + OcrView.kt — из Phase 3)*
- [x] **Voice to Clip** — SpeechRecognizer *(VoiceInputManager.kt + VoiceInputView.kt — из Phase 2)*
- [x] **Stats Screen** — графики, тепловая карта *(StatsScreen.kt — overview cards, 7-day bar chart, type distribution, top apps, hourly heatmap)*
- [x] **Home Screen Widget** — последние клипы *(ClipNovaWidgetProvider.kt — 3 clips, copy-on-tap, dark Spatial Brutalism style)*
- [x] Calendar View *(CalendarScreen.kt — month grid heatmap, day navigation, clip list per day)*
- [x] Collections (группировка клипов) *(CollectionsScreen.kt + CollectionEntity.kt — collection grid, move clips, create/delete, 5 defaults)*
- [x] Text Expander (аббревиатуры) *(TextExpander.kt — shortcuts, dynamic vars {date}/{time}/{clipboard}, CRUD, JSON import/export)*

### Phase 7 — Polish (2-3 недели)

- [ ] Все 36 тем проверены визуально
- [ ] Все 8 языков проверены
- [x] Accessibility (TalkBack, content descriptions) *(AccessibilityHelper.kt — clip/tab/credential/contact descriptions + heading semantics)*
- [ ] Performance: startup < 500ms, scroll 60fps
- [x] Battery optimization (Doze, App Standby) *(BatteryOptimization.kt — OEM deep links Samsung/Xiaomi/Huawei/Oppo/OnePlus, Settings интеграция)*
- [ ] Onboarding flow (permission requests, pairing guide)
- [x] App icon в стиле Spatial Brutalism *(ic_launcher_foreground.xml из app-icon.svg — brackets + lightning, ic_launcher_background.xml — dark #111111)*
- [x] Dark/Light/System auto-detect *(Theme.kt — themeId "system" resolves via isSystemInDarkTheme(), кнопка в Settings)*
- [x] Edge-to-edge UI (navigation/status bar colors) *(enableEdgeToEdge() уже в MainActivity)*
- [x] ProGuard/R8 настройка *(proguard-rules.pro + R8 enabled + isShrinkResources = true)*
- [ ] Подготовка к Play Store

---

## 7. Ключевые технические решения

### 7.1 Clipboard Monitoring на Android 10+

С Android 10 приложения не могут читать clipboard в background. Решения:

**Стратегия A: Foreground Service (основная)**
- Persistent notification «ClipNova работает»
- `ClipboardManager.addPrimaryClipChangedListener` — работает в foreground service
- При clipboard change → сразу читаем все форматы → сохраняем

**Стратегия B: Accessibility Service (дополнительная)**
- Если пользователь разрешит → более глубокий мониторинг
- Доступ к active window, package name, source contexts
- ⚠️ Google Play может ограничить — нужно обоснование

**Стратегия C: InputMethodService (через клавиатуру)**
- IME-приложения имеют доступ к clipboard всегда
- Если пользователь установил ClipNova как клавиатуру → полный доступ

### 7.2 Source App Detection

```kotlin
fun getSourceApp(clip: ClipData, context: Context): SourceInfo {
    // 1. ClipDescription.label — имя приложения-источника
    val label = clip.description.label?.toString()

    // 2. UsageStatsManager — какое приложение активно
    val usageStats = context.getSystemService(UsageStatsManager::class.java)
    val recentApps = usageStats.queryUsageStats(...)

    // 3. HTML content — ссылки из браузера
    val htmlText = clip.getItemAt(0).htmlText
    val sourceUrl = parseSourceUrl(htmlText)  // <a href>, <base>, SourceURL

    return SourceInfo(
        appLabel = label,
        packageName = recentApps.firstOrNull()?.packageName,
        sourceUrl = sourceUrl
    )
}
```

### 7.3 HTML Clipboard = ссылки с сайтов

Когда пользователь копирует текст с сайта, Android clipboard содержит `htmlText`:

```html
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<span style="...">Скопированный текст</span>
<!-- Если скопировал ссылку: -->
<a href="https://github.com/example">example repo</a>
```

ClipNova парсит это и сохраняет:
- Чистый текст
- HTML разметка (для rich paste)
- Все ссылки из HTML
- Source URL страницы

### 7.4 Sync Protocol (совместимый с desktop)

```
┌──────────────────────────────────────────┐
│ ClipNova Sync Protocol v1                │
├──────────────────────────────────────────┤
│ Transport: TCP + Noise Framework (IK)    │
│ Serialization: Protocol Buffers          │
│ Discovery: mDNS (_clipnova._tcp.local)   │
├──────────────────────────────────────────┤
│ Message types:                           │
│   HELLO        → handshake, capabilities │
│   CLIP_SYNC    → новый клип              │
│   CLIP_ACK     → подтверждение           │
│   FILE_OFFER   → предложение файла       │
│   FILE_ACCEPT  → подтверждение           │
│   FILE_CHUNK   → часть файла             │
│   FILE_DONE    → завершение              │
│   CONTACT_MSG  → сообщение контакту      │
│   PAIR_REQUEST → запрос на pairing       │
│   PAIR_CONFIRM → подтверждение pairing   │
└──────────────────────────────────────────┘
```

---

## 8. Экраны приложения (навигация)

```
Bottom Navigation:
┌───────┬────────┬────────┬────────┬────────┐
│  📋   │   🔄   │   📁   │   👥   │   ⚙️   │
│ Буфер │ Synced │ Files  │Connect │Settings│
└───────┴────────┴────────┴────────┴────────┘

📋 Буфер (главный)
├── Buffer Matrix (masonry grid)
├── Clip Detail (bottom sheet)
├── Search (top bar)
├── Calendar View
└── Collections

🔄 Synced
├── Клипы по устройствам
├── Paired devices list
└── Pairing flow (QR)

📁 Files
├── Полученные файлы
├── Отправленные
└── Transfer progress

👥 Connect
├── Контакты
├── Chat (per contact)
├── Quick Share
└── Shared Clipboard toggle

⚙️ Settings
├── Appearance (тема, шрифт)
├── Clipboard (monitoring, filters)
├── Sync (devices, Wi-Fi only)
├── Security (Vault, PIN, biometric)
├── Keyboard (height, layout)
├── Storage (cleanup, export)
└── About

Standalone:
├── 🔐 Vault (from Settings or Keyboard)
├── 📸 Camera OCR
└── 🎤 Voice to Clip
```

---

## 9. Вопрос по проекту

Да, имеет смысл создать пустой проект через Android Studio, чтобы получить:
- Gradle wrapper + build.gradle.kts
- AndroidManifest.xml
- Compose-ready Activity
- Подписи и конфигурацию

**Рекомендуемые настройки:**
- **Template:** Empty Compose Activity
- **Package name:** `com.clipnova.app` (или `dev.clipnova`)
- **Min SDK:** 29 (Android 10)
- **Target SDK:** 35 (Android 15)
- **Build configuration language:** Kotlin DSL (build.gradle.kts)
- **Kotlin version:** latest stable (2.x)

---

*ClipNova Android Strategy — 2026-03-22*

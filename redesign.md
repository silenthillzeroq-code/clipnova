CLIPNOVA — Design System Specification v1.0
1. Общая концепция
Editorial Terminal — интерфейс профессионального инструмента с редакционным характером. Строгая сетка, монопространственная типографика, нулевые скругления, акцентный диапазон оранжевый→красный. Никакого glassmorphism, никаких мягких теней. Каждый элемент выглядит как часть рабочего инструмента, а не декоративного дашборда.

2. Типографика
Заголовки и логотип: Space Grotesk Bold или Syne ExtraBold — широкий гротеск с характером, не Inter, не Roboto.

Системные метки, ID, время, статусы: JetBrains Mono или Berkeley Mono — моноширинный, читается как код.

Контент (текст клипов): Instrument Serif Italic для длинных текстов — редакционная цитатная подача. Для обычного текста Space Grotesk Regular.

Правила:

CLIPNOVA, EXTRACT_PAYLOAD, [ARTICLE] — всегда uppercase + letter-spacing: 0.1em

Цифры (счётчики, размеры, время) — всегда моноширинный

Размер тела: 13px для таблицы, 15px для превью-панели

Line-height строгий: 1.4, не больше

3. Цветовая система
Акцентный диапазон: оранжевый → красный, каждая тема берёт свою точку:

text
--accent:        основной акцент (кнопки, теги, активный элемент)
--accent-hover:  +10% яркости
--accent-dim:    20% opacity от accent (фон тегов)
--danger:        всегда красный, независимо от темы (FLUSH, delete)
--terminal-fg:   цвет текста в терминале — меняется с темой
--terminal-bg:   фон терминала — всегда темнее основного фона
30 тем → акцентные цвета:

Тема	--accent	--terminal-fg
Default	#FF3300	#FF6B35
Deep Space	#FF4444	#FF6666
Obsidian	#E53E3E	#FC8181
Cyberpunk	#FF0080 → розовый	#FF69B4
Tokyo Night	#F7768E	#FF9E9E
Dracula	#FF5555	#FFB86C
Aurora	#FF6B6B	#FFA0A0
Monokai	#F92672	#FD971F
Catppuccin Frappé	#E78284	#EF9F76
Catppuccin Macchiato	#ED8796	#F5A97F
Catppuccin Mocha	#F38BA8	#FAB387
Nord	#BF616A	#D08770
Gruvbox Dark	#FB4934	#FE8019
One Dark	#E06C75	#D19A66
Rosé Pine	#EB6F92	#F6C177
Solarized Dark	#DC322F	#CB4B16
Everforest	#E67E80	#E69875
Cloud Nine	#FF4500	#FF6B35
Snowfall	#E53E3E	#FC8181
Sakura	#F687B3	#FBB6CE
Daylight	#DD6B20	#ED8936
Cream	#C05621	#DD6B20
Catppuccin Latte	#D20F39	#E64553
Gruvbox Light	#CC241D	#D65D0E
Solarized Light	#CB4B16	#DC322F
Sunset (gradient)	#FF4500 → #FF0080	#FF6B35
Ocean (gradient)	#FF3366	#FF6B9D
Forest (gradient)	#FF5722	#FF8A65
Synthwave	#FF0080	#FF69B4
Matrix	#FF3300 на зелёном	#00FF41
Hologram	#FF3366	#CC44FF
Lava	#FF4500	#FF6B35
Ice Crystal	#FF3366	#87CEEB
4. Анимации — острые и хлёсткие
Принцип: быстрый вход, мгновенный выход. ease-out везде, никакого ease-in-out.

css
/* Базовые тайминги */
--t-instant:  80ms   /* hover эффекты */
--t-snap:    150ms   /* появление элементов */
--t-smooth:  250ms   /* смена панелей, слайды */
--t-slow:    400ms   /* только для крупных переходов */
Конкретные анимации:

Поиск выдвигается вправо: width: 0 → 420px, opacity: 0 → 1, 150ms cubic-bezier(0.2, 0, 0, 1) — резкий вход, без пружины

Выбор строки в таблице: мгновенная подсветка + правая панель translateX(20px) → translateX(0) за 150ms

Смена темы: CSS transition на всех переменных 200ms — весь интерфейс перекрашивается одновременно включая терминал

EXTRACT_PAYLOAD кнопка: при hover — scaleX(1.02) + 1px смещение тени вниз-вправо за 80ms; при click — scaleX(0.98) flash 80ms

Теги [ARTICLE] [SYNTAX]: при hover строки — opacity: 0.7 → 1 + tiny scale(1.05) за 80ms

Новый клип появляется: строка вставляется сверху с opacity: 0, translateY(-8px) → translateY(0) за 200ms — не прыжок, а скольжение

Терминальный курсор: blink 1s step-end, цвет = --terminal-fg текущей темы

Статус-бар: при изменении статуса — текст fade через opacity: 0 → 1 за 150ms

Resize handle: при hover — ширина хэндла 4px → 6px + цвет --accent, transition 80ms

Панель сравнения открывается: height: 0 → 50% или width: 0 → 50% за 250ms cubic-bezier(0.2, 0, 0, 1)

5. Resizable Panels
Реализация: react-resizable-panels (лёгкая, без зависимостей).

Разделители (ResizeHandle):

В покое: 1px линия цвета border

При hover: 4px, цвет --accent, cursor col-resize / row-resize

При drag: 6px + subtle glow box-shadow: 0 0 8px var(--accent)

Double-click на хэндле — сброс к дефолтным пропорциям (50/50 или 40/60)

Пропорции по умолчанию:

Список / Превью: 42% / 58%

Минимум списка: 280px

Минимум превью: 360px

Сохранение: пропорции сохраняются в localStorage на ключ clipnova.panel.ratio

6. Режим сравнения (Diff Mode)
Триггер: кнопка [DIFF] в превью-панели при выборе текстового клипа, или Ctrl+D.

Поведение:

Превью-панель делится горизонтально: верхняя половина — текущий клип, нижняя — второй клип для сравнения

Второй клип выбирается кликом в список при активном Diff Mode (курсор меняется на crosshair)

Между панелями резизируемый хэндл

Визуализация diff:

Удалённые строки: фон rgba(var(--danger-rgb), 0.15), текст --danger с зачёркиванием

Добавленные строки: фон rgba(var(--accent-rgb), 0.15), текст --accent

Изменённые слова inline: подсветка фоном без зачёркивания

Номера строк слева в моноширинном шрифте

Заголовки панелей: [A] TX-0042 • 14:22 и [B] TX-0041 • 13:05

Библиотека: diff-match-patch (Google, нет зависимостей) для вычисления diff.

7. Подсветка синтаксиса по теме
Библиотека: shiki — поддерживает темы через CSS переменные, идеально для динамической смены.

Маппинг токенов на CSS переменные темы:

css
--sh-keyword:    var(--accent)          /* if, const, return */
--sh-string:     var(--accent-dim-2)    /* "строки" */
--sh-comment:    var(--text-muted)      /* // комментарии */
--sh-number:     var(--accent-hover)    /* 42, 3.14 */
--sh-function:   var(--text-primary)    /* bold */
--sh-operator:   var(--text-secondary)  /* =, +, => */
--sh-type:       var(--accent)          /* italic */
Для каждой темы — один JSON файл с маппингом. При смене темы — shiki перерендеривает или CSS переменные пересчитываются автоматически.

8. Стиль обычного текста
Текстовые клипы в превью-панели:

Заголовок (первая строка или первые 60 символов): Space Grotesk Bold, 18px, uppercase

Тело: Space Grotesk Regular, 15px, line-height 1.6

Длинные цитаты (>200 символов): Instrument Serif Italic, 16px — редакционная подача

Ссылки: --accent цвет, underline только при hover

Код инлайн: JetBrains Mono, фон --terminal-bg, padding 2px 6px

9. Дополнительно — что стоит добавить
Keyboard-first навигация: ↑↓ по строкам таблицы, Enter — фокус на превью, Escape — назад в список, Ctrl+C — копировать выбранный клип без клика.

Sound design (опционально): тихий tick при выборе строки, whoosh при открытии поиска, click при EXTRACT_PAYLOAD — через Tauri play_sound или Web Audio API с volume: 0.1. Отключается в настройках.

Статус-бар анимация: при новом клипе — CLIP_CAUGHT: TX-XXXX мигает зелёным 2 секунды, потом возвращается в SYNC: OK.

Фавикон и трей-иконка: логотип Clipnova в оранжевом акценте — один и тот же SVG. В трее при активной записи — красная точка поверх иконки.
# ClipNova Android Keyboard Blueprint

Product blueprint for the keyboard rewrite in `E:/Clipnova/ANDROID`.

This document is the source of truth for the next keyboard rebuild pass.
It replaces ad-hoc tweaks with a single coherent UX model.

## Core Product Goal

Build a keyboard that feels:

- as fast and predictable as Gboard
- fully offline for core typing flows
- safer for clipboard and password handling
- meaningfully better than stock keyboards because it is deeply integrated with ClipNova

## Non-Negotiable Principles

- No fake tabs, fake tools, or dead-end routes in the visible keyboard UI.
- `Shift` only changes letter case. It must never open symbol layers.
- `123` always opens the first symbol layer.
- Symbol mode must always have a visible path back to letters.
- Panel interactions must be one-step reversible with `Back`.
- The keyboard must stay visually stable across `ru`, `en`, and other common layouts.
- Latency matters more than decorative animation.

## Final Shell Model

The keyboard has 3 vertical zones:

1. Overlay utility strip
2. Optional panel surface
3. Main key deck

The strip and panel live above the key deck, not as full-screen takeovers.
This keeps the user's hands in one place for `type -> clip -> emoji -> continue typing`.

## Top Utility Strip

The strip becomes icon-first, not text-first.

Primary visible actions:

- Clipboard
- Emoji
- Suggestions
- Templates
- Vault
- Translate or Voice, context-dependent later
- More
- Keyboard settings

Rules:

- Icons only in the default state
- Active state highlighted with theme accent
- Overflow opens a compact tools sheet
- No text tabs wasting horizontal space

## Panels

Panels remain above the keys because this is actually useful for rapid mixed input.

Panel rules:

- Default height fits inside keyboard bounds when possible
- Can expand upward only when content truly needs it
- Must never fully hide where the main typing deck is
- Back closes the current panel first
- Reopening another panel swaps in place instead of stacking

## Language System

Quick language switching is a favorites ring.

Default quick ring:

- English
- App language if the app exposes its own locale later
- Until then: English + effective device/app locale

Language button behavior:

- Tap: cycle through favorite languages only
- Long-press: open language manager popup

Language manager popup:

- Full list of built-in layouts available immediately, no downloads
- Favorites section pinned at top
- Tap language: switch immediately
- Star/pin language: add to quick cycle ring
- Remove from ring: allowed as long as at least one language remains
- Optional fast pins for a few extra languages without making them part of the cycle ring

Important UX rule:

- Quick cycle ring and full language library are different things
- The user should not have to download layouts or hunt through settings

## Layout Geometry

Current Russian layout is too dense for mobile use.

Rewrite target:

- stable mobile geometry
- larger keycaps
- larger glyphs
- consistent row rhythm

Design decision:

- Do not force full desktop `ЙЦУКЕН` width onto a cramped phone row
- Prefer a mobile-optimized `10 / 10 / 9` shape with less common letters available via long-press

For Russian/Ukrainian specifically:

- keep the layout recognizable
- move low-frequency letters such as `ъ`, `ё`, and possibly `э/х` to long-press where appropriate
- prioritize key size and accuracy over textbook completeness on the base layer

## Symbol System

The keyboard uses two explicit symbol decks:

1. `123`
2. `#+=`

Behavior:

- `123` from letters -> primary symbols
- `#+=` from primary symbols -> extended symbols
- `ABC` from any symbol deck -> letters

Long-press philosophy:

- Keep the current fast model for letters: one alternate symbol on long-press inserts directly
- Do not build Gboard-style horizontal symbol carousels yet
- If a key needs many alternates, that belongs in the symbol deck, not in a complex chooser

This keeps long-press fast and muscle-memory-friendly.

## Main Bottom Row

Canonical bottom row model:

- `123` or `ABC`
- language switch
- punctuation key
- space
- punctuation key
- backspace or enter cluster depending on row

Rules:

- labels must never overflow or visually jump between locales
- the language key should prefer short codes or an icon, not full text labels
- spacebar may show current language subtly, but not at the cost of readability

## Suggestions

Suggestions move to a proper compact assistant surface.

What it does:

- live suggestions while typing
- tap to replace current word
- auto-fix mode with explicit undo
- add-to-dictionary from the same surface
- per-language user dictionary

What it must not do:

- dominate half the screen
- look like a separate app inside the keyboard
- animate slower than typing

## Emoji

Emoji panel rules:

- standard emoji
- kaomoji
- ClipNova custom SVG emoji
- recent items

Custom emoji behavior:

- render real SVG previews
- insert a valid fallback text or emoji now
- later upgrade to rich content insertion where host apps support it

The fake `filename label as emoji` behavior is forbidden.

## ClipNova-Only Advantages

These are the features that make the keyboard worth existing:

- clipboard shelf with source-aware recent clips
- quick paste from pinned clips
- slash-template expansion
- vault fill from keyboard
- secure handling in password fields
- context-aware quick bar by field type later
- trackpad-style space hold

## Security Model

Password and sensitive fields must change keyboard behavior automatically.

Sensitive-field rules:

- disable auto-learn
- disable persistent suggestion history
- do not surface clipboard previews aggressively
- vault actions remain available but explicit

Clipboard/Vault rules:

- secure copy must never flow back into history
- vault insertion should avoid leaking secrets into panels or logs

## Motion And Performance Rules

This is a keyboard, not a dashboard.

Rules:

- no heavy expand/collapse choreography
- transitions must feel near-instant
- panel swaps should be a short fade/slide only if they do not add perceived lag
- key press response must always beat animation polish

Performance budget:

- interaction should feel immediate even on mid-range Android devices
- opening emoji, suggestions, and tools must not stall the main key deck

## Visual Direction

Keep the ClipNova visual identity, but simplify the typing surface:

- clearer contrast
- fewer text labels in chrome
- stronger hierarchy on active states
- bigger glyphs on keys
- calmer top strip
- more obvious primary vs secondary actions

The keyboard should feel brutalist and sharp, but not crowded.

## Proposed Build Order

### Phase 1: Navigation And Layout Foundation

- Replace text tabs with icon utility strip
- Introduce canonical mode model: letters / `123` / `#+=`
- Fix back navigation stack
- Rebuild key geometry for `en`, `ru`, `uk`

### Phase 2: Typing Quality

- Rebuild suggestion strip and assistant panel
- Normalize shift behavior
- Normalize symbol transitions
- Tune key sizes, glyph sizes, and contrast

### Phase 3: ClipNova Superpowers

- Clipboard shelf redesign
- Templates in quick access
- Vault panel redesign
- Rich custom emoji path planning

### Phase 4: Advanced Offline Features

- voice typing polish
- contextual tool exposure
- offline translate and OCR only after real implementation exists

## Immediate Decisions Locked In

- Keep overlay panels above the keys
- Move to icon-first strip
- Keep direct long-press alternate symbol insertion
- Use favorites ring for language cycling
- Make all popular layouts available immediately
- Rebuild symbol navigation instead of patching the current one
- Prefer one large coherent rebuild over hundreds of micro-patches

## Current Reality Check

What is already worth preserving from the existing code:

- stable IME service lifecycle fixes
- theme refresh plumbing
- language favorites state model
- autocorrect/user dictionary foundation
- clipboard/template/vault integration hooks

What should be treated as replaceable UI:

- current tab chrome
- current key geometry
- current symbol deck UX
- current Russian mobile layout
- current toolbar wording and density

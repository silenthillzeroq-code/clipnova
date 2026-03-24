# ClipNova Android Keyboard Roadmap

Execution roadmap for the keyboard in `E:/Clipnova/ANDROID`.

This document is intentionally separate from:

- `E:/Clipnova/ANDROID_KEYBOARD_BLUEPRINT.md` - product vision and UX north star
- `E:/Clipnova/ANDROID_RECOVERY_PLAN.md` - truth tracker for verified work and critical fixes

This roadmap is the living development plan for the keyboard itself:

- where we are going
- which sections exist
- what "good" looks like for each section
- which steps come next
- where future ideas should be written down before implementation

## How To Use This Document

- Use `[x]` only for end-to-end work that is implemented and verified on-device.
- Use `[/]` for work that is integrated but still needs polish, device validation, or edge-case cleanup.
- Use `[ ]` for anything not done yet.
- Put new ideas into `Idea Inbox` first, then move them into a section or phase when they become active work.
- Do not delete old ideas silently. Move them to `Rejected / Deferred` with a short reason if needed.

## Product North Star

ClipNova Keyboard should become:

1. A fast offline keyboard first.
2. A safer keyboard than stock keyboards for clipboard and secrets.
3. A better writing tool because touch accuracy, correction, templates, and context all work together.
4. A uniquely useful ClipNova surface because clipboard, vault, and snippet workflows are native, not bolted on.
5. A keyboard that feels calm, stable, and lightweight on mid-range and older Android phones.

## Non-Negotiable Rules

- No visible fake tools, fake tabs, placeholder routes, or dead controls.
- No heavy feature is allowed to slow down the hot typing path.
- Password and sensitive fields must automatically switch to safer behavior.
- All core typing flows must work fully offline.
- The keyboard must feel good in `ru`, `en`, and `uk` before expanding wider.
- New smart features must help without breaking muscle memory.

## Keyboard Architecture Direction

The keyboard should evolve in layers.

### Hot Path

This is allowed on every key press:

- touch disambiguation
- cheap key-neighbor scoring
- current-word context refresh
- fast offline correction / reranking
- lightweight punctuation hygiene

This path must stay extremely cheap and predictable.

### Warm Path

This runs on word boundaries, after punctuation, or after short pauses:

- next-word prediction
- stronger autocorrect confidence updates
- reversible auto-space logic
- phrase-level rewrite suggestions

### Slow Path

This must stay outside normal typing:

- offline voice input
- translation
- OCR
- long rewrite / style transforms
- heavy grammar analysis

## Device Tiers

### Low Tier

- touch decoder
- fast offline correction
- user dictionary
- punctuation hygiene

### Mid Tier

- all low-tier features
- stronger reranking
- better phrase prediction
- richer emoji / template / clipboard UX

### High Tier

- all mid-tier features
- small on-device language model for reranking / next-word prediction
- optional offline voice
- richer assistant features that remain outside the hot path

## Section Map

The keyboard currently has these product sections:

1. Typing Core
2. Top Strip And Navigation
3. Clipboard
4. Suggestions And Autocorrect
5. Templates
6. Emoji And Custom Emoji
7. Languages And Layouts
8. Vault
9. Tools And Keyboard Settings
10. Future AI / Voice / Context Systems

## Phase Roadmap

## Phase 0 - Stability, Truth, Performance

- [/] IME startup stability and repeated open/close reliability
- [/] Panel switching, back behavior, and same-icon close behavior
- [/] CPU-side performance cleanup on typing and panel surfaces
- [ ] Full device pass for old / mid / newer phones
- [ ] Explicit performance budget and regression checklist

Exit criteria:

- keyboard never crashes on open
- panel interactions feel immediate
- no obviously broken section remains visible

## Phase 1 - Typing Core Becomes Trustworthy

- [/] Better touch accuracy through adaptive disambiguation, vertical fat-finger bias, context-aware same-row hitbox expansion, and early per-user touch-profile learning
- [/] Better non-word autocorrect without manual tapping
- [/] Punctuation hygiene for `ru / en / uk`
- [/] Current-word resync after backspace and mid-word edits
- [/] Pending auto-space for obviously completed words
- [ ] Explicit undo surface for auto-inserted space / punctuation changes
- [/] Stronger correction for one-letter misses and common neighbor slips
- [/] Per-language heuristic rule retrieval for `ru / en / uk`
- [ ] Better handling for mixed-script and transliterated input

Exit criteria:

- obvious typos recover automatically
- punctuation and capitalization feel helpful, not annoying
- editing an existing word does not break correction logic

## Phase 2 - Layout Quality And Input Comfort

- [/] Larger keycaps and larger secondary symbols
- [/] Repeat delete on held backspace
- [/] Finalize standard mobile layouts for `ru / en / uk`
- [/] Finish symbol decks so they feel canonical and predictable
- [/] Compact split-mode panel shell keeps the keyboard visible and usable while `Clips / Emoji / Templates / Vault / Tools / Suggestions` stay open above it
- [ ] Key height / one-hand / compact modes feel production-ready
- [/] Better visual centering of glyphs and secondary hints
- [/] Dedicated number row now remaps duplicate top-row digit hints into symbol hints on the letter layer
- [/] Secondary hints now keep their lower-row coverage, but use a lighter accent-led hierarchy so the keyboard stays readable without stripping useful symbols
- [ ] Trackpad-style space hold
- [/] Better haptics / press feedback tuning where supported
- [/] Unified key gesture pipeline for fast typing reliability and fewer missed taps
- [/] Preview feedback no longer waits on delayed popup teardown and is now cleaned up inside the same pointer pipeline as the key press

Exit criteria:

- layouts feel normal instead of experimental
- symbols are readable at a glance
- one-handed and height modes are real comfort features

## Phase 3 - Clipboard Becomes The Keyboard's Superpower

- [/] Current clipboard surfaced directly inside the IME
- [/] `Recent / Pinned / Favorites` clip modes inside the panel
- [/] Clipboard section must feel instant and dependable in real use
- [/] Real source-aware clip cards with better metadata hierarchy
- [/] Better search, filtering, and quick actions from the panel
- [ ] Image clip handling with graceful host-app fallback
- [/] Better secure handling in sensitive fields
- [ ] Smart paste actions by field type later

Exit criteria:

- copying something always gives a useful result in the keyboard
- pinned / favorite clips feel like real tools, not lists
- secure clip behavior is trustworthy

## Phase 4 - Templates Become A Real Snippet Workspace

- [/] Template browser / composer / editor foundation
- [/] Shortcut-triggered compose sessions
- [/] Recent clip quick fills and remembered fill values
- [ ] Create / edit / duplicate / delete flow fully device-verified
- [/] Better template browsing: favorites, recents, sorting, grouping
- [/] Typed fields: text, date, time, clipboard, choice, toggle
- [/] Multi-step fill flow optimized for quick thumb usage
- [/] Save filled values back into template defaults where useful
- [/] Import / export / backup-safe template management
- [ ] Better "insert" versus "send" handling in chat apps

Exit criteria:

- user can create their own templates easily
- templates can be filled fast without leaving the keyboard
- template insertion feels better than other snippet keyboards

## Phase 5 - Emoji And Language UX

- [/] Swipe between emoji categories / neighboring tabs
- [/] Basic custom emoji rendering and fallback behavior
- [/] Quick language cycle plus pinned language shortcuts
- [/] Docked emoji mode now keeps recent/fallback emoji available for repeated insertions without forcing the full picker open every time
- [ ] Emoji scroll and picker motion feel fully smooth
- [ ] Remove broken emoji assets / unsupported glyph cases completely
- [ ] Better recent / favorite emoji behavior
- [ ] Better custom emoji organization and search
- [ ] Language manager with clear ring vs pinned distinction
- [ ] Long-press language button UX polish
- [ ] More polished kaomoji and symbols browsing

Exit criteria:

- emoji browsing feels playful and fast
- language switching is instant and understandable
- no broken emoji cell remains visible

## Phase 6 - Vault And Sensitive Workflows

- [/] Vault panel rethemed into keyboard visual language
- [ ] End-to-end vault fill flows verified on device
- [ ] Stronger secret handling inside keyboard UI
- [ ] Better masked preview / reveal policies
- [ ] Secure copy / insert behavior fully validated in sensitive contexts
- [ ] Autofill-adjacent flows made practical from the keyboard

Exit criteria:

- vault feels native inside the keyboard
- secrets are usable without leaking into history or previews

## Phase 7 - Smart Assistance And Personalization

- [/] Per-user touch offset adaptation
- [/] Frequency-based personal lexicon growth
- [ ] Better phrase and next-word suggestions
- [ ] Pending auto-space and reversible smart completion
- [ ] Soft next-letter assistance without moving keys aggressively
- [ ] Per-app or per-field quick bar adaptation
- [ ] Device-tiered smart stack

Future advanced work:

- [ ] SymSpell-like compound correction layer
- [ ] Small on-device LM for reranking and next-word prediction
- [ ] Offline voice input behind a dedicated action
- [ ] Contextual rewrite tools outside the hot typing path

Exit criteria:

- smart features feel invisible until they help
- no smart layer makes typing feel slower or unpredictable

## Section Details

## 1. Typing Core

Goal:

- best possible offline tap-to-text quality

Done / Active:

- [/] adaptive touch foundation exists
- [/] stronger typo recovery exists
- [/] punctuation hygiene exists
- [/] merged-word splitting now handles stronger 2-word and 3-word phrase cases
- [/] merged-word recovery now also supports one high-confidence rescued segment inside a split phrase, so fast-typed compounds do not have to be perfect to recover
- [/] merged-word and compound phrase suggestions can now surface directly in the normal suggestion strip before the word is committed
- [/] short-word guards and related-locale protection now block reckless auto-fixes
- [/] auto-learn now resists promoting single suspicious typos into trusted words
- [/] SymSpell-like delete-key retrieval and a richer offline `ru / en / uk` lexicon are now integrated
- [/] shape-aware candidate scoring and a growing typo regression corpus now protect broader misspelling classes
- [/] language-rule buckets now recover broader typo families like `тся / тса`, English doubled-letter slips, and Ukrainian `і / и` confusion without adding heavy models
- [/] pending auto-space is now wired into the live typing flow with rollback when the next letter continues the same word
- [/] user-selected autocorrect mode now survives IME reopen instead of being overwritten by context defaults on every start
- [/] `KeyView` now uses a single direct tap pipeline for normal keys plus a dedicated drag-aware path only for `space / backspace`, reducing gesture contention in the hot path
- [/] normal-key tap handling now tolerates short upward drift and clears preview synchronously so fast rolling taps into the row above can still register
- [/] merged-word splitting is now allowed in `SEARCH` contexts too, instead of being disabled exactly where users often test fast phrases like `какдела`
- [/] adaptive touch now treats cross-row corrections much more conservatively and only allows them near real row edges
- [/] secondary hint chips now visually separate thin symbols from the main glyph instead of letting them blend into the key label
- [/] lower letter rows can now hide visual hint noise while still keeping long-press actions available

Still needed:

- [ ] better confidence model for auto-fix versus suggestion-only behavior
- [ ] pending auto-space
- [ ] stronger phrase-level correction
- [ ] stronger per-language word frequency tuning

## 2. Top Strip And Navigation

Goal:

- zero-confusion icon-first control surface above the deck

Done / Active:

- [/] icon-first strip exists
- [/] same-icon tap can close an open section
- [/] panel tabs now feed a shared compact split-shell instead of pushing the IME toward full-screen height
- [/] panel shell now has explicit `hidden / docked / expanded` behavior, clip-search input is routed by the IME service instead of a panel-local field state, and `Clips / Emoji` now keep useful docked strips instead of collapsing into a dead summary box

Still needed:

- [ ] final icon set and spacing polish
- [ ] better active state contrast across all themes
- [ ] overflow / more-menu strategy if the strip grows
- [ ] device-validate hidden/docked/expanded shell behavior so tab presses, back, clip search, host typing handoff, and docked-strip actions feel like one coherent mechanism

## 3. Clipboard

Goal:

- the best keyboard clipboard workflow, not just a history list

Done / Active:

- [/] current clipboard can surface directly in the IME
- [/] panel modes for `Recent / Pinned / Favorites` exist
- [/] live clipboard now merges with stored metadata so `pin/star` actions persist correctly
- [/] search can include the live clipboard, and the panel now has explicit `SYNC`
- [/] sensitive fields now hide clipboard previews instead of exposing raw text
- [/] image clips now surface field-compatibility feedback instead of failing silently
- [/] source-aware detail/cards now surface stronger metadata cues
- [/] search now has fast suggestion chips plus stronger empty-state guidance
- [/] selected clips now support real paste variants like `RAW / LINE / QUOTE / BLOCK` with live preview plus direct `SEND` for text clips
- [/] docked clipboard mode now keeps recent/live clips directly tappable while the deck stays usable, and clip selection survives the jump from docked strip back into the expanded detail panel

Still needed:

- [ ] current clipboard reliability audit on multiple Android versions
- [ ] richer clip metadata polish and multi-device validation
- [ ] faster search validation and broader error-state coverage
- [ ] image-first handling
- [ ] stronger device validation for sensitive-field behavior
- [ ] field-aware smart paste defaults instead of manual variant selection only
- [ ] long-press quick actions on docked clip cells

## 4. Suggestions And Autocorrect

Goal:

- stop obvious mistakes automatically without feeling aggressive

Done / Active:

- [/] non-word rescue is much better than before
- [/] current-word resync survives edits and backspace
- [/] runtime mode overrides now clamp only restricted contexts like password / URL / code fields without destroying the saved user mode

Still needed:

- [ ] better phrase suggestions
- [ ] clearer undo / revert UX
- [ ] stronger confidence thresholds by language
- [ ] better learning from accepted / reverted fixes

## 5. Templates

Goal:

- a full snippet workspace that beats phone snippet tools

Done / Active:

- [/] browser + composer + editor exist
- [/] direct in-keyboard field editing exists
- [/] shortcut-triggered compose sessions exist
- [/] grouped browser sections now surface favorites, recents, and the full library
- [/] typed fields now have real UI support for text, date, time, clipboard, choice, and toggle flows
- [/] draft fields can now save and clear per-template defaults from inside the fill flow
- [/] clipboard-driven template import / export exists for JSON backup and restore

Still needed:

- [ ] complete device validation for create / edit / save / delete
- [ ] richer template grouping polish and device validation
- [ ] deeper typed-field actions and generated values
- [ ] import / export validation on real devices and across app restarts
- [ ] better preview and final send UX

## 6. Emoji

Goal:

- fun, fast, visually clean emoji and custom emoji flow

Done / Active:

- [/] emoji category swipe exists
- [/] custom emoji render path exists

Still needed:

- [ ] fully smooth list motion
- [ ] broken asset cleanup
- [ ] stronger recent / favorite logic
- [ ] better custom emoji management

## 7. Languages And Layouts

Goal:

- instant multi-language typing without clutter

Done / Active:

- [/] quick-cycle favorites exist
- [/] pinned languages exist in the language picker

Still needed:

- [/] stronger layout polish for `ru / en / uk`
- [ ] clear visual distinction between quick-cycle and pinned-only languages
- [ ] better language button long-press and discoverability
- [ ] more device-tested layout comfort

## 8. Vault

Goal:

- secure secrets flow inside the keyboard without leaking data

Done / Active:

- [/] vault surface is integrated into keyboard theming

Still needed:

- [ ] complete unlock / fill / copy device pass
- [ ] stronger masked states and safer previews
- [ ] better insertion affordances for login / password contexts

## 9. Tools And Settings

Goal:

- comfort and power controls that belong in a keyboard

Done / Active:

- [/] number row / hand mode / height / toolbar preset hooks exist

Still needed:

- [ ] settings UX pass so they feel purposeful, not debug-like
- [ ] better grouping of comfort controls
- [ ] more obvious user benefit for each toggle

## 10. AI / Voice / Context

Goal:

- smart help that stays out of the way

Planned direction:

- [ ] fast correction engine improvements first
- [ ] personalization second
- [ ] tiny on-device LM later
- [ ] offline voice behind explicit action
- [ ] never put heavy inference in the hot typing path

## Verification Matrix

Before marking a keyboard item complete, verify:

- [ ] opens without crashing
- [ ] survives repeated open / close cycles
- [ ] works on at least one real device
- [ ] does not regress typing latency
- [ ] respects sensitive / password field behavior when relevant
- [ ] matches theme correctly
- [ ] has no fake button, fake state, or dead route

## Idea Inbox

Write new ideas here first before they become active work.

### Active Ideas

- [ ] Pending auto-space after obviously completed words, with a short reversible window.
- [ ] Soft next-letter assistance through hitbox bias and subtle visual lift, without moving keys aggressively.
- [ ] Trackpad-style cursor control on space hold.
- [ ] Better clipboard-driven quick replies and smart paste actions.
- [ ] Long-press smart-paste menu on clip cards for plain text, quoted paste, digits-only extraction, and other safe transforms.
- [ ] Typed template fields: date, time, clipboard, choice, toggle, generated values.
- [ ] Snippet aliases / trigger expansions like `/mail` or `!em` that resolve instantly on space.
- [ ] Custom emoji as rich content where host apps support it.
- [ ] Better per-app tool ordering on the top strip.
- [ ] Shift-plus-space selection mode so the space trackpad can expand a text selection instead of only moving the caret.
- [ ] Swipe-delete scrub on Backspace with progressive word deletion before release.
- [ ] Two-finger undo / redo gestures kept outside the hot path and guarded by clear thresholds.
- [ ] Device-tiered smart stack: low / mid / high behavior profiles.
- [ ] SymSpell-like compound correction layer for split / merged words.
- [ ] Small on-device language model only for reranking and next-word prediction.
- [ ] Offline voice input behind a dedicated icon, never in the hot path.
- [ ] Terminal-shell polish: blinking block cursor, live telemetry text, and calm section headers that can idle without stealing focus.
- [ ] Key ghosting and spring-based key return so brutalist keycaps feel mechanical without making the deck sluggish.
- [ ] Optional mechanical key sounds plus differentiated haptic profiles for letters, Enter, Backspace, and section opens.

### Deferred / Parked Ideas

- [ ] Full grammar auto-punctuation by meaning.
  Reason: useful later, but too risky before touch accuracy, correction, and phrase confidence are stronger.

- [ ] Large local LLM in the main typing loop.
  Reason: wrong cost / latency trade-off for a keyboard.

## Current Focus

If priorities do not change, the next keyboard batches should be:

1. Device-validate the new explicit `hidden / docked / expanded` shell model so clip search, same-tab presses, back behavior, and host-typing handoff all feel like one mechanism.
2. Device-validate the unified key gesture pipeline under fast typing and tune any remaining missed-tap edge cases, especially lower-row to upper-row rolling taps and any repeatable wrong-letter substitutions.
3. Autocorrect device validation and remaining confidence tuning around merged-word splits, pending auto-space, the language-rule layer, and the restored mode-persistence flow, with special attention to `SEARCH` fields.
4. Clipboard section device validation, image-first handling, and smarter long-press paste actions.
5. Template section completion, trigger aliases, and final send UX.
6. Emoji / language motion polish.

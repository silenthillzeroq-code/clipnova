# ANDROID Recovery Plan

Truth-based execution tracker for `E:/Clipnova/ANDROID`.

## Rules For Marking Progress

- Mark `[x]` only when the code is implemented end-to-end, builds, and the user-facing flow actually works.
- Leave `[ ]` if any part is placeholder, TODO, unverified, or still broken on device.
- Use `Status: IN PROGRESS` under an item while work is active.
- Add the verification result directly under the item after finishing it.

## Audit Baseline

- [x] Reality audit completed on `2026-03-22`
  Verification: code audit completed, `:app:compileDebugKotlin` passed, `:app:lintDebug` failed, keyboard crash path and P0 security issues identified.
- [x] Keyboard planning stack documented
  Verification: `ANDROID_KEYBOARD_BLUEPRINT.md` remains the UX north star and `ANDROID_KEYBOARD_ROADMAP.md` now tracks keyboard phases, section goals, feature ideas, and honest completion states.

## Phase 0 — Truth Reset

- [ ] Update `ANDROID.md` so statuses match real implementation instead of optimistic claims.
  Status: IN PROGRESS - downgraded false `[x]` markers in keyboard, sync, vault, and OCR sections; broader pass through the rest of the document is still pending.
- [ ] Remove or relabel every placeholder feature currently marked as completed.
  Status: IN PROGRESS - obvious placeholder-backed claims were relabeled, but the document still needs a full end-to-end sweep before this can be closed.
- [x] Add this recovery plan to the active working loop and update it only after verification.
  Verification: `ANDROID_RECOVERY_PLAN.md` created and updated after successful compile/lint validation in this turn.

## Phase 1 — P0 Security

- [ ] Vault biometric unlock requires a real system biometric prompt before unlocking.
  Files: `app/src/main/java/com/clipnova/app/ui/VaultScreen.kt`, `app/src/main/java/com/clipnova/app/vault/VaultSecurity.kt`, `app/src/main/java/com/clipnova/app/vault/VaultManager.kt`, `app/src/main/java/com/clipnova/app/MainActivity.kt`
  Status: IN PROGRESS — `VaultScreen` now routes biometric unlock through `BiometricHelper.authenticate(...)`, but device validation and deeper crypto-bound hardening are still pending.
  Verification target: successful prompt unlocks vault; cancel/failure leaves vault locked.

- [ ] Secure copy from Vault must never flow back into clipboard history, logs, or preview notifications.
  Files: `app/src/main/java/com/clipnova/app/vault/VaultSecurity.kt`, `app/src/main/java/com/clipnova/app/service/ClipboardService.kt`, `app/src/main/java/com/clipnova/app/data/ClipRepository.kt`
  Status: IN PROGRESS — secure clips are now tagged and filtered by `ClipboardService`, and content logging was reduced, but device verification is still pending.
  Verification target: copied vault secret is available to paste, but does not create a saved clip or visible preview.

- [x] Android backup / device transfer must be disabled or explicitly exclude all sensitive local data.
  Files: `app/src/main/AndroidManifest.xml`, `app/src/main/res/xml/data_extraction_rules.xml`, `app/src/main/res/xml/backup_rules.xml`
  Verification: `android:allowBackup` disabled and backup extraction rules replaced with explicit excludes for database/shared preferences/files/external storage; build and lint passed.

- [ ] Clipboard monitoring toggle must be respected on app launch and after permission flow.
  Files: `app/src/main/java/com/clipnova/app/MainActivity.kt`, `app/src/main/java/com/clipnova/app/ui/SettingsScreen.kt`
  Status: IN PROGRESS — `MainActivity` startup now checks `monitoring_enabled` before launching the service; relaunch/device verification is still pending.
  Verification target: disabling monitoring prevents service autostart on next launch.

## Phase 2 — P0 Keyboard Stability

- [ ] `ClipNovaKeyboardService` must survive IME startup even when database or optional engines fail.
  Files: `app/src/main/java/com/clipnova/app/keyboard/ClipNovaKeyboardService.kt`
  Status: IN PROGRESS — device logcat captured the crash root cause: `IllegalStateException: ViewTreeLifecycleOwner not found` during Compose IME attach; `ClipNovaKeyboardService` now installs lifecycle / view model / saved-state owners on the IME window decor view, but device retest is still pending.
  Verification target: invoking the keyboard does not crash the app; failure falls back without process death.
  Latest checkpoint: keyboard rewrite foundation is installed on the connected device with explicit `letters / 123 / #+=` routing, icon-first utility strip, and Vault panel wiring; the spacebar crash root cause in `TemplateEngine` was fixed and the slow clip/suggestion panel expand animation was removed, so a fresh manual retest is the remaining gate before marking this done.

- [ ] Compose IME lifecycle must handle repeated open/close cycles cleanly.
  Files: `app/src/main/java/com/clipnova/app/keyboard/ClipNovaKeyboardService.kt`
  Status: IN PROGRESS — `onFinishInputView` and safer lifecycle transitions were added, but repeated device focus testing is still pending.
  Verification target: repeated focus changes do not leak, freeze, or crash the IME.

- [ ] Keyboard search / recent clips integration must be lazy and safe, not a hard startup dependency.
  Files: `app/src/main/java/com/clipnova/app/keyboard/ClipNovaKeyboardService.kt`
  Status: IN PROGRESS — clip observer/search now start only after repository init succeeds; needs manual IME validation.
  Verification target: keyboard opens even if Room init fails; clip panel degrades safely.

## Phase 3 — Build Integrity

- [x] Fix all current lint blockers.
  Files: `app/src/main/java/com/clipnova/app/sync/FileDropManager.kt`, `app/src/main/java/com/clipnova/app/widget/ClipNovaWidgetProvider.kt`, `app/src/main/res/layout/widget_clipnova.xml`
  Verification: `FileDropManager` no longer uses API 35-only `removeLast()`, widget layout no longer uses unsupported `<View>` for `RemoteViews`, and `./gradlew.bat --no-daemon :app:lintDebug` passed.

- [ ] Add focused automated tests for P0 fixes.
  Files: `app/src/test/...`
  Status: IN PROGRESS - biometric authorization policy unit tests and secure copy / vault biometric instrumented tests were added earlier, and keyboard unit coverage now verifies punctuation cleanup, sentence capitalization, merged-word splits, first-stage touch disambiguation behavior for `ru/en/uk`, template draft filling, grouped browser behavior, remembered template field defaults, template export/import round-trips, clipboard search-suggestion generation, the new layout/symbol normalization helpers for `ru/en/uk` plus canonical `123 / #+=` deck structure, earlier autocorrect hardening around short-word guards / related-locale protection / typo-resistant auto-learn, the new SymSpell-like delete-key retrieval pass with a richer offline `ru/en/uk` lexicon for stronger misspelling recovery, an explicit regression batch for broader real-world typos using shape-aware candidate scoring, a newer language-rule regression layer covering Russian `тся / тса` families, English double-letter recovery, and Ukrainian `і / и` confusion, the newest compound recovery pass for merged phrases with one rescued broken segment such as `ты обиделась`, and direct compound split suggestions in the normal suggestion strip before commit.
  Verification: `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.model.KeyboardLayoutTest --tests com.clipnova.app.keyboard.model.KeyboardStateTest`, `./gradlew.bat --no-daemon clean :app:testDebugUnitTest --tests com.clipnova.app.keyboard.engine.AutocorrectEngineTest`, the latest `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.engine.AutocorrectEngineTest`, and the newest `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.engine.TextHygieneEngineTest --tests com.clipnova.app.keyboard.engine.AutocorrectEngineTest` passed in the referenced turns; earlier `./gradlew.bat --no-daemon :app:compileDebugAndroidTestKotlin` passed for prior keyboard fixes.
  Verification target: tests cover secure copy filtering and vault unlock guardrails.
  Latest addendum: the new persistent touch-personalization layer now has dedicated regression coverage through `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.engine.TouchAccuracyEngineTest --tests com.clipnova.app.keyboard.engine.TouchPersonalizationProfileTest`.
  Latest addendum: the new personal-frequency lexicon layer now has dedicated regression coverage through `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.engine.UserDictionaryTest --tests com.clipnova.app.keyboard.engine.AutocorrectEngineTest`.

## Phase 4 — Feature Honesty And Completion

- [ ] Rebuild the keyboard shell around the approved blueprint instead of patching the old text-tab UI.
  Status: IN PROGRESS - the keyboard now has explicit mode routing (`letters / 123 / #+=`), rebuilt EN/RU/UK foundations, a compact icon utility strip, Vault tab wiring, and larger/faster keycaps. The latest pass also normalized RU/UK into standard mobile JCUKEN rows, enlarged secondary keycap symbols, added repeat-delete on held backspace, moved emoji/category strips to lazy scrolling, added a first-stage `TextHygieneEngine` for punctuation spacing / sentence capitalization / high-confidence merged-word splitting in `ru/en/uk`, introduced a first adaptive touch layer that resolves edge taps through spatial scoring plus lightweight prefix scoring before the character is committed, replaced the old shallow suggestion matcher with weighted typo ranking that now considers keyboard-neighbor substitutions, transpositions, prefix/suffix coherence, richer offline `ru/en/uk` candidate lists, and high-confidence non-word auto-fix on commit even while the UI stays in suggestion mode, split language management into quick-cycle favorites plus separately pinned popup shortcuts, split Templates and Settings into separate tabs, fixed the Android regex crash that was disabling the template engine at runtime, rebuilt the Templates tab into a real browser + composer + authoring workspace with persisted custom templates, shortcut validation, built-in/custom placeholder insertion, remembered fill values, recent-clip quick fills, direct in-IME editing for both draft fields and template authoring, live shortcut-triggered compose sessions that consume a typed shortcut only while the fill session is active and restore it if the session is canceled, grouped template sections for favorites/recents/library, draft-level save/clear default actions, clipboard-driven template JSON import/export, stronger clipboard metadata hierarchy, quick search chips based on apps/domains/types, and more explicit clipboard empty/search states. The clipboard pass now merges the live clipboard with stored metadata so `pin/star` on the current buffer persist correctly, prepends the live clipboard into search results when relevant, adds explicit `SYNC`, hides previews in sensitive fields, gives image clips clear host-field compatibility feedback instead of silent failure, and adds real text paste variants (`RAW / LINE / QUOTE / BLOCK`) with live preview plus direct `SEND` from the selected clip. Vault also stays rethemed to match the active keyboard theme instead of using a hardcoded foreign layout. Recent turns add a dedicated layout/symbol normalization batch plus autocorrect hardening: top-row-referenced visual inset math for shorter decks, more predictable secondary hints in `ru/en/uk`, canonicalized `123` and `#+=` symbol rows, better secondary-symbol placement/readability in `KeyView`, protection against reckless short-word auto-fixes, related-locale guards for `ru/uk`, stricter auto-learn rules so single suspicious typos do not become trusted dictionary entries, a SymSpell-like delete-key retrieval layer backed by a richer offline `ru/en/uk` lexicon so longer and less prefix-friendly misspellings now have real candidates instead of an empty strip, new word-shape / consonant-backbone scoring so ranking handles broader typo classes more intentionally instead of relying only on raw edit distance, and a new language-rule retrieval layer so `ru/en/uk` can rescue typo families like `учитса`, `adress`, and `привит` without adding heavy runtime models. The newest typing-core pass extends merged-word recovery from only 2-word joins into stronger 2-word and 3-word phrase splits like `как дела` / `давно не виделись`, wires pending auto-space into the live input flow with rollback when the next letter clearly continues the same word, and fixes a real regression where IME startup was overwriting the saved autocorrect mode back to the context default on every open. The old in-key preview bubble experiment has now been replaced with a root-level overlay implementation, key feedback now uses a dedicated keyboard haptic path with explicit Battery Saver diagnostics on-device, and `KeyView` now runs a single direct tap pipeline for normal keys plus a dedicated drag-aware path only for `space / backspace`, removing the earlier gesture contention that likely contributed to missed taps during fast typing.
- [ ] Reclassify keyboard placeholder features: suggestions, tools, OCR, translate, handwriting, swipe.
  Status: IN PROGRESS - visible Suggestions and Tools tabs were replaced with working autocorrect/template/layout panels, the GIF tab is no longer shown in the emoji picker, and custom SVG emoji now render from assets instead of plain text labels; OCR, translate, handwriting, and swipe still need a finish-or-downgrade pass.
- [ ] Finish or downgrade Vault Autofill claims until save flow and unlock path are real.
- [ ] Finish or downgrade Sync / P2P security claims until transport and pairing are real.
- [ ] Replace hardcoded/high-risk privacy claims in docs with verified statements only.

## Phase 5 — Production Readiness

- [ ] Device-test keyboard on repeated invoke / dismiss cycles.
- [ ] Device-test keyboard theme sync, back-dismiss behavior, suggestion flow, and custom emoji insertion.
  Status: IN PROGRESS - refreshed debug builds with the new keyboard shell were installed to the connected test phone, and a device-side `gfxinfo` pass showed the lag is CPU-side (`Slow UI thread` / `High input latency`, not GPU), so the latest performance pass narrowed adaptive-touch work to edge taps only, removed full-word editor resync from every normal character input, cached user-dictionary prefix lookups, cached base dictionary ranks/prefix buckets, shared a single SVG image loader across custom emoji cells, and replaced the default picker fling with a stronger IME-tuned spline fling so short fast swipes keep moving after release instead of snapping to a halt. The current codebase also now includes grouped template sections, typed field chips, save/clear default field actions, clipboard-driven template JSON import/export, a stronger clipboard metadata/search UX pass with source-aware cards, age labels, quick search chips, better empty/search guidance, real clipboard paste variants with live preview and direct send, the new layout/symbol normalization batch with canonicalized decks plus stronger secondary-symbol placement, and fresh autocorrect hardening around short-word replacements, typo-resistant auto-learn, SymSpell-like delete-key retrieval, a richer offline `ru/en/uk` lexicon, the new language-rule retrieval layer for broader typo families, stronger 2-word and 3-word merged-phrase recovery, the new one-broken-segment compound recovery for merged phrases, direct compound split suggestions in the normal strip before commit, live pending auto-space rollback, restored autocorrect mode persistence across IME reopen, and a new feedback pass that now uses direct vibrator pulses plus an in-tree key preview overlay instead of a separate `Popup` window. The newest hot-path batches also replace generic `detectTapGestures` on normal keys with a more permissive keyboard-specific pointer pipeline, clear preview synchronously on release/drag, re-enable merged-word splitting inside `SEARCH` fields, tighten adaptive-touch so cross-row corrections only happen near true row edges instead of pulling repeatable letters into a wrong neighbor, add a vertical fat-finger centroid bias so upper rows stop dropping downward as easily, introduce context-aware same-row hitbox expansion for strong next-letter continuations, remap top-row long-press hints away from duplicate digits when the dedicated number row is enabled, preserve lower-row symbol hints, and restyle secondary hints through a lighter accent-led hierarchy so thin symbols like brackets and pipes stay readable without covering the whole keyboard in identical hint boxes.
  Latest checkpoint: `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.model.KeyboardLayoutTest`, `./gradlew.bat --no-daemon :app:compileDebugKotlin`, `./gradlew.bat --no-daemon :app:lintDebug`, and `./gradlew.bat --no-daemon :app:installDebug` all passed sequentially after the latest visual-density pass, and `adb logcat -c` was run after install; this remains open until on-device readability and comfort are both confirmed.
  Latest addendum: hot-path touch accuracy now also includes a persistent per-user row/zone touch profile that learns bounded bias from confident rescues; `./gradlew.bat --no-daemon :app:compileDebugKotlin`, `./gradlew.bat --no-daemon :app:lintDebug`, `./gradlew.bat --no-daemon :app:installDebug`, and `adb logcat -c` all completed after integrating this layer.
  Latest addendum: autocorrect now also uses a persistent personal-frequency lexicon for committed words, so base-dictionary words can gain user-specific rank and prefix priority without needing to become fake custom dictionary entries.
  Latest addendum: the shell now runs a shared compact split-mode host so open sections cap their height and the typing deck compresses instead of letting `Clips / Emoji / Templates / Vault / Tools / Suggestions` occupy the full IME height; `./gradlew.bat --no-daemon :app:compileDebugKotlin`, `./gradlew.bat --no-daemon :app:lintDebug`, and `./gradlew.bat --no-daemon :app:installDebug` passed after this integration, but device UX validation is still pending.
  Latest addendum: the shell model has now been pushed further into explicit `hidden / docked / expanded` behavior, with host typing collapsing expanded panels back to docked summaries and clip-search input still owned by `ClipNovaKeyboardService` instead of panel-local state; `./gradlew.bat --no-daemon :app:testDebugUnitTest --tests com.clipnova.app.keyboard.model.KeyboardStateTest`, `./gradlew.bat --no-daemon :app:compileDebugKotlin`, `./gradlew.bat --no-daemon :app:lintDebug`, `./gradlew.bat --no-daemon :app:installDebug`, and `adb logcat -c` all passed after this batch, but device UX validation of the new shell model is still pending.
  Latest addendum: the shell now also distinguishes deck-origin typing from panel-origin insertion, so expanded panels dock only when the user actually resumes keyboard typing; `Clips` and `Emoji` now keep real docked strips instead of dead text summaries, expanded clip selection survives the jump from docked strip into the full detail panel, and the clip row now stays visible above the detail card inside the expanded clipboard view. `./gradlew.bat --no-daemon :app:compileDebugKotlin`, `./gradlew.bat --no-daemon :app:lintDebug`, `./gradlew.bat --no-daemon :app:installDebug`, and `adb logcat -c` all passed after this integration, but full device UX validation of the docked-strip behavior is still pending.
- [ ] Device-test Vault unlock, secure copy, and Autofill flows.
- [ ] Device-test sync privacy behavior and per-device targeting.
- [ ] Finalize `ANDROID.md` and this checklist with only verified `[x]` items.

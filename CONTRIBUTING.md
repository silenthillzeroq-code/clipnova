# Contributing

Thanks for taking an interest in ClipNova.

## Before you start

- For small fixes, quality improvements, or documentation updates, a pull request is usually fine.
- For larger changes, new features, or architectural changes, please open an issue first so the approach can be discussed before a lot of work starts.

## Local setup

### Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://rustup.rs/) stable
- [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) for Windows

### Run the app

```bash
npm install
npm run tauri dev
```

### Production build

```bash
npm run tauri build
```

### Local AI sidecar

The Local AI worker source is included in this repository, but the compiled binary is not stored in Git.

If your change needs packaged Local AI builds, compile the worker first and copy it into `src-tauri/binaries` before running the production build.

## What makes a good contribution

- Fix a real bug, improve a real workflow, or make the product clearer and more stable.
- Keep behavior complete and production-ready. Avoid demo data, placeholders, and fake UI states.
- Match the existing app style and keep the UX consistent.
- Update documentation when the public behavior changes.

## Code expectations

- Use the existing project structure instead of introducing parallel patterns.
- Keep TypeScript types strict.
- Do not hardcode user-facing UI strings when they belong in localization.
- If you add a new i18n key, add it to all 8 locale files.
- Avoid unrelated refactors in the same change.

## Validation

Before opening a pull request, run the checks that make sense for your change:

```bash
npm run typecheck
npm run test -- --run
cargo check --manifest-path src-tauri/Cargo.toml
```

If your change affects the Local AI sidecar or a separate Rust crate, run the relevant `cargo check` or tests there too.

## Pull requests

- Keep pull requests focused.
- Explain the problem, the change, and anything that still needs manual verification.
- Include screenshots or short recordings for visible UI changes when possible.

## Security

Please do not include secrets, local databases, logs, or personal workspace files in pull requests.

If you find a security-sensitive issue, avoid posting exploit details publicly before there is time to review and fix it.

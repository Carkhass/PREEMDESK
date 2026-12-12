# Contributing to Preemdesk

Thanks for considering contributing to Preemdesk!

## Getting Started

Requirements: **Node.js ≥ 22**.

```sh
git clone https://github.com/Carkhass/PREEMDESK.git
cd PREEMDESK
npm install
npm run dev
```

Without a `config/preemdesk.yaml`, the first run writes a blank one and shows the welcome screen. Open `/?demo=1` for the
full layout on mock data—no homelab services needed to hack on the UI or widgets.

## Before Opening a Pull Request

Run the exact three checks enforced by CI:

```sh
npm run lint   # Prettier formatting check
npm run check  # SvelteKit sync + svelte-check (0 errors, 0 warnings)
npm test       # Full node:test suite
```

To auto-format your changes:

```sh
npm run format
```

## Guidelines

- **JavaScript + JSDoc**: no TypeScript compilation step; types are checked via JSDoc + `svelte-check`.
- **Single source of truth**: configuration lives in `preemdesk.yaml` (secrets in `.env`), validated by Valibot
  (`src/lib/config/schema.js`) and documented in `src/lib/config/key-docs.js` + `key-docs.en.js`.
- **i18n (FR + EN)**: wrap user-facing strings in `t('…')` (French text as key) and add the English translation in
  `src/lib/i18n/ui.en.js` (verified automatically by `tests/i18n.test.js`).
- **Adding a new data source**: follow [docs/sources.md](docs/sources.md) and add its English strings in
  `src/lib/sources/sources.en.js`.
- **Never expose secrets or internal addresses** to the browser, error messages, or logs.

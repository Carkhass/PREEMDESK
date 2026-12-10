# Writing a New Source (Integration)

🇬🇧 **English** · 🇫🇷 [Lire en français](sources.md)

A *source* is a service that Preemdesk polls server-side (Proxmox, Sonarr, Frigate…). Adding a new one only touches a
handful of files. Below is a walkthrough based on Lidarr (albums in Counters, Calendar, and Releases).

## 1. The Source Descriptor: `src/lib/sources/<name>.js`

Everything describing the source lives in one file. The rest of Preemdesk discovers it automatically: settings catalog,
YAML schema, connection test, alert severities, YAML editor hover docs, cards, and tile metrics.

```js
import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'lidarr', // key under `providers:` in YAML
	name: 'Lidarr',
	group: 'Médias', // section in "+ ADD AN API" (translated automatically)
	help: 'Albums et sorties.',
	fields: urlAndKey('LIDARR_KEY'), // form fields; secret goes into .env under this name
	schema: KeyedService, // Valibot schema accepted in YAML
	docs: { '': 'Albums, sorties et calendrier.' }, // hover docs; '' = the source itself
	probe: (values) => ({
		// lightest request proving the service responds and accepts the key
		url: `${values.url}/api/v1/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'calendar', 'releases'], // widgets fed by this source
	metrics: ['lidarr.albums', 'lidarr.wanted'] // metrics available to Services tiles
};
```

`common.js` provides common shapes (`KeyedService`: URL + API key, `LoginService`: URL + credentials) and shared fields
(`OPEN_FIELD`, `INSECURE_FIELD`). The `Source` typedef at the top of `common.js` documents optional properties:

| Field | When to use |
|---|---|
| `severity` | Default alert severity: `critical`, `warning`, or `info`. |
| `accept` | Service returns HTTP 200 even on auth failure (e.g. qBittorrent, Unraid GraphQL): inspect body and return an error message. |
| `machine` | Host can be connected to: shows up in the Terminal machine picker. |
| `frame: false` | Service refuses iframe embedding: links open in a new browser tab instead of the in-app browser. |

Descriptors are also read client-side (for the Settings UI). Server-only logic goes into `<name>.server.js` and is
registered in `src/lib/sources/index.server.js`: non-HTTP probes (`probe`, e.g. NUT) or cleanup after testing
(`afterProbe`, e.g. Pi-hole closing its test session).

Also add the English `help` and `docs` entries in `src/lib/sources/sources.en.js` (verified automatically by
`tests/i18n.test.js`).

## 2. The Registry: `src/lib/sources/index.js`

Add one import and one entry in `SOURCES`. The order defines the catalog order and the source order in multi-source
cards.

## 3. Fetching & Mapping the API

Place the logic in the domain module it serves rather than a standalone file: `media.js` for Counters/Calendar/Now
Playing, `network.js` for DNS filters, etc. For Lidarr:

- Counters fetch `/api/v1/artist` and `/api/v1/wanted/missing` and add a tile in `mapCounters`;
- Calendar fetches `/api/v1/calendar`, feeding `mapCalendar` and `mapReleases`;
- Its tile metrics (`lidarr.albums`…) join the `metrics` object returned by `mapCounters`.

Rules that apply to every source:

- **One error must never break the whole card**: in `media.js`, `safe()` returns `undefined` and the tile displays `—`.
- **Fetch as little as possible.** Polling heavy lists every 2 minutes loads the homelab network: prefer totals
  (`pageSize=1` + `totalRecords`) or summary stats (`statistics.albumCount`) over full lists.
- **Never include secrets in error messages**: `jsonClient` only reports the service name and HTTP status code.
- **Never send raw credentials or internal addresses to the browser**: only ready-to-render display data.
- **Wrap all user-facing strings in `t('…')`** (French key + English entry in `src/lib/i18n/ui.en.js`).

If a brand-new widget is needed, add its component under `src/lib/widgets/<card>/`.

## 4. Example Config: `config/preemdesk.example.yaml`

Add a commented line under `providers:`, and list its metrics under `metric` (in `services`). That is the only
hand-written help text; the descriptor drives everything else.

## 5. Demo Data: `src/lib/providers/mock.js`

Without a live source, cards display demo data. Mock data is organized by **card**, not by source: if your integration
adds a new tile or entry type, add a localized (`pick(fr, en)`) sample there too.

## 6. Tests

- `tests/sources.test.js` automatically validates every descriptor: unique ID, fields and docs present in schema, known
  cards, and a working probe.
- `tests/i18n.test.js` automatically verifies that every `t('…')` key and every source descriptor has an English
  translation.
- Add a `node:test` unit test for your mapper: normal response, display formatting, and failing/missing fields (`—`,
  never `NaN`).
- Run `npm run lint`, `npm run check`, and `npm test`, then test against a real instance using the **TEST** button in
  Settings.

## What You Don't Need to Touch

`schema.js`, `config/sources.js`, `probe.server.js`, `key-docs.js`, `alerts.js` (severities), `instances.js`
(`CARD_SOURCES`), the Settings metric list, `frame.js`, and `terminal/machines.js` all read directly from the source
descriptors.

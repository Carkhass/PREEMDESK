# Security Policy

## Security Model

Preemdesk is designed for self-hosted homelabs and enforces defense-in-depth by default:

- **Server-side secrets**: all upstream API keys and credentials live in `.env` (or `*_FILE` Docker secrets) and are
  never sent to the browser.
- **Two zones (`lan` vs `outside`)**: visits from outside `zones.lan` (or through Cloudflare) are restricted to
  display-only mode (no `/settings`, no shell, no writes, no `/mcp`, no `/metrics`, no cameras or notes unless
  explicitly enabled via `zones.outside`). Unknown visits fail closed to `outside`.
- **Trusted proxies**: `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto` and `auth.header` are only trusted
  when the direct peer IP belongs to `zones.proxies`. By default, `zones.proxies` matches private LAN ranges and
  loopback so reverse proxies work out of the box (without an explicit `zones.proxies`, forwarded private addresses are
  ignored for login rate limiting, and a per-endpoint global cap applies). On shared or untrusted LANs, set
  `zones.proxies` to your reverse proxy's exact IP (or `[]` if you do not use one).
- **Separate page access and admin privileges**: page login (`PREEMDESK_AUTH_PASSWORD` / `auth.header`) is separate
  from admin authentication (`PREEMDESK_PASSWORD_HASH` / `PREEMDESK_PASSWORD`), which protects `/settings`, the
  interactive shell, Black Box logs and the AI assistant. Set `auth.edit: admin` on shared LANs to also require an
  admin session for layout, notes, alert mutes and wallpaper edits.
- **Interactive shell**: opt-in per unlock with the admin password, auto-locks on idle, and can be disabled completely
  with `PREEMDESK_TERMINAL=off` or `PREEMDESK_READONLY=1`.

> If you expose Preemdesk outside your local network, always place it behind authentication (`PREEMDESK_AUTH_PASSWORD`,
> Cloudflare Access, Authelia, Authentik, etc.). Zones do not replace authentication.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately via **GitHub Security Advisories** ("Report a vulnerability" in the
repository's **Security** tab). Include:

- A clear description of the issue and its impact
- Steps to reproduce (or a minimal PoC)
- Affected version / commit

We will acknowledge your report promptly and coordinate a fix before public disclosure.

<div align="center">

<img src="assets/icon.png" alt="DhanDiary app icon" width="96">

# DhanDiary

**Personal finance made simple.**

An offline-first mobile app for tracking income, expenses and spending.

[![Website](https://img.shields.io/badge/Website-DhanDiary-2563EB?style=for-the-badge)](https://dhandiary.netlify.app/)
[![Android](https://img.shields.io/badge/Android-Indus%20Appstore-3DDC84?style=for-the-badge)](https://www.indusappstore.com/apps/finance/dhandiary/com.ellowdigital.dhandiary/?page=details&id=com.ellowdigital.dhandiary)

![Expo](https://img.shields.io/badge/Expo-SDK%2054-000020?style=flat-square)
![React Native](https://img.shields.io/badge/React%20Native-61DAFB?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square)

</div>

---

## Overview

- Income and expense tracking, categories, history and spending charts.
- Offline-first SQLite storage, exports and sharing.
- Optional biometric authentication, account and cloud-sync integrations (configuration and platform dependent).

> **Cloud security release blocker:** Read [issue #54](https://github.com/EllowDigital/DhanDiary/issues/54) before enabling online features. Local/offline development is recommended until the affected cloud flows are remediated.

## Quick start

Requires Node.js 20.19.4+, npm, and Expo Go or a native development environment.

```bash
git clone https://github.com/EllowDigital/DhanDiary.git
cd DhanDiary
git switch dev
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`), then start offline/local development:

```bash
npx expo start
```

Some native modules require a development build rather than Expo Go.

## Developer commands

| Command | Purpose |
| :--- | :--- |
| `npm run android` / `npm run ios` | Native development (iOS requires macOS) |
| `npm run web` | Web target |
| `npm test` | Jest tests |
| `npm run check` | Formatting, lint and TypeScript checks |
| `npm run typecheck` / `npm run lint` | Individual checks |

See [package.json](package.json) for scripts. Some tests require service-specific configuration. Work on `dev` and open pull requests to `master`.

## Architecture

| Path | Responsibility |
| :--- | :--- |
| `App.tsx`, `src/navigation/` | Entry point and navigation |
| `src/components/`, `src/screens/` | UI and screens |
| `src/db/`, `src/sync/` | Local SQLite and synchronization |
| `src/api/`, `src/services/` | Optional Neon and Clerk integrations |
| `db/schema.sql`, `scripts/` | Database schema and maintenance |
| `__tests__/` | Regression tests |

## Security and privacy

Cloud mode is experimental for self-hosting. Direct Neon calls and legacy account-deletion paths still accept secret-like client configuration; move these flows behind trusted backend authorization before production. Never put production `NEON_URL`, database passwords, Clerk secret keys, `DELETE_API_KEY` or server secrets in mobile bundles. `EXPO_PUBLIC_*` and public Expo config are visible to clients; only use intended publishable keys (for example `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`). Keep migration database credentials local and use separate test databases, never real financial records.

Keep `.env` untracked. Audit Git history and rotate any exposed credentials before making a repository public. Optional analytics requires reviewing event payloads and updating privacy disclosures; do not claim tracker-free operation without auditing the configuration.

## Contributing & license

Read [Contributing](CONTRIBUTING.md), [Code of Conduct](CODE_OF_CONDUCT.md), [Security](SECURITY.md) and [Maintenance](MAINTENANCE.md). Use [Issues](https://github.com/EllowDigital/DhanDiary/issues) for reproducible bugs and report security concerns privately.

Licensed under the [MIT License](LICENSE); third-party packages and assets retain their own terms. Contributions welcome.

---

<div align="center">
<sub>Developed by <a href="https://github.com/EllowDigital">EllowDigital</a></sub>
</div>

<div align="center">

<img src="assets/icon.png" alt="DhanDiary app icon" width="96">

# DhanDiary

**Personal finance made simple.**

An offline-first mobile application for tracking income, expenses and spending.

[![Website](https://img.shields.io/badge/Website-DhanDiary-2563EB?style=for-the-badge)](https://dhandiary.netlify.app/)
[![Android](https://img.shields.io/badge/Android-Indus%20Appstore-3DDC84?style=for-the-badge)](https://www.indusappstore.com/apps/finance/dhandiary/com.ellowdigital.dhandiary/?page=details&id=com.ellowdigital.dhandiary)

![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)
![Expo](https://img.shields.io/badge/Expo-SDK%20migration-000020?style=flat-square)
![React Native](https://img.shields.io/badge/React%20Native-61DAFB?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square)

[Website source](https://github.com/EllowDigital/DhanDairy-Web) · [Features](#features) · [Quick start](#quick-start) · [Architecture](#architecture) · [Contributing](#contributing)

</div>

---

## Overview

DhanDiary brings personal income and expense tracking, transaction history and spending summaries together in a mobile workspace. Its local-first storage supports everyday record keeping without a constant internet connection. Optional online integrations are subject to configuration and security review.

## Features

| Capability         | Description                                                                    |
| :----------------- | :----------------------------------------------------------------------------- |
| Transactions       | Income, expenses, categories and transaction history                           |
| Insights           | Spending summaries and charts                                                  |
| Local storage      | SQLite-backed offline workflows                                                |
| Export             | Supported export and sharing utilities                                         |
| Access             | Optional biometric authentication, subject to platform support                 |
| Online integration | Optional account and synchronization flows; see the security restriction below |

> **Release status:** This repository is public and MIT-licensed. Credential rotation, history review and cloud security remediation are still required; public visibility is not a security certification. See [release checklist](docs/OPEN_SOURCE_RELEASE.md) and [issue #54](https://github.com/EllowDigital/DhanDiary/issues/54). Do not enable direct database access in a client or use the legacy deletion service in production.

## Quick start

Requires Node.js 20.19.4+, npm and an Expo-compatible development environment. Some native modules require a development build rather than Expo Go. The merged Expo SDK 58 dependency update needs coordinated native dependency validation; do not assume the current native build is compatible.

```bash
git clone https://github.com/EllowDigital/DhanDiary.git
cd DhanDiary
git switch dev
npm ci
```

Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; macOS/Linux: `cp .env.example .env`). Keep direct Neon access disabled and use only synthetic financial records.

```bash
npx expo start
```

## Developer commands

| Command                              | Purpose                                 |
| :----------------------------------- | :-------------------------------------- |
| `npm run android` / `npm run ios`    | Native development (iOS requires macOS) |
| `npm run web`                        | Web target                              |
| `npm test -- --runInBand`            | Jest regression tests                   |
| `npm run check`                      | Formatting, lint and TypeScript checks  |
| `npm run typecheck` / `npm run lint` | Individual checks                       |
| `npx expo install --check`           | Expo dependency compatibility           |

Some integration tests require separately configured development services. Never connect test scripts or migrations to production.

## Architecture

| Path                              | Responsibility                                     |
| :-------------------------------- | :------------------------------------------------- |
| `App.tsx`, `src/navigation/`      | Entry point and navigation                         |
| `src/components/`, `src/screens/` | UI and screens                                     |
| `src/db/`, `src/sync/`            | Local SQLite and synchronization                   |
| `src/api/`, `src/services/`       | Optional Neon and Clerk integrations               |
| `db/schema.sql`, `scripts/`       | Database schema and maintenance                    |
| `server/`                         | Legacy server example; not approved for production |
| `__tests__/`                      | Regression tests                                   |

## Security and privacy

Treat mobile bundles and public Expo configuration as inspectable. Never embed database passwords, Neon connection strings, Clerk secret keys or shared deletion keys. Keep migration credentials local to trusted server-side tooling. Use a separate test database and synthetic records.

Cloud self-hosting is not production-ready. Direct database access and legacy account-deletion flows require a trusted API with per-user authorization. Optional analytics must be reviewed for data minimization and disclosed accurately. See [SECURITY.md](SECURITY.md).

## Contributing

Contributions to documentation, tests, accessibility and offline features are welcome. Work on `dev`; reviewed changes move to `master`. External contributors can use a fork after public release.

- [Contribution guide](CONTRIBUTING.md) and [Code of conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md) and [Maintenance guide](MAINTENANCE.md)
- [Open-source release checklist](docs/OPEN_SOURCE_RELEASE.md) and [Roadmap](ROADMAP.md)

Report reproducible bugs through [GitHub Issues](https://github.com/EllowDigital/DhanDiary/issues). Report security concerns privately.

## License

Project code is licensed under the [MIT License](LICENSE). Third-party dependencies, assets and trademarks retain their respective terms. The license does not grant access to production services or user records.

---

<div align="center">
<sub>Developed and maintained by <a href="https://github.com/EllowDigital">EllowDigital</a></sub>
</div>

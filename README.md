# DhanDiary — Personal Finance Made Simple

DhanDiary is an offline-first personal finance app for tracking income and expenses, reviewing transaction history, and understanding spending from a lightweight mobile interface.

- **Live web landing/app:** https://dhandiary.netlify.app/
- **Android app listing:** [Indus Appstore](https://www.indusappstore.com/apps/finance/dhandiary/com.ellowdigital.dhandiary/?page=details&id=com.ellowdigital.dhandiary)
- **Source code:** https://github.com/EllowDigital/DhanDiary
- **Maintainer:** [@devsarwan](https://github.com/devsarwan) · EllowDigital

> **Open-source project:** Contributions are welcome. Cloud features are under security review; see [security release blocker #54](https://github.com/EllowDigital/DhanDiary/issues/54) and read the security notes below before configuring cloud features or deploying your own instance.

## Features

- Income and expense tracking
- Offline-first transaction storage using SQLite
- Transaction history, categories, and spending summaries/charts
- Optional online account and cloud-sync integrations
- Export and sharing utilities
- Optional biometric authentication support
- Jest tests, TypeScript checks, ESLint, and Prettier tooling

Feature availability depends on local configuration and platform support.

## Technology stack

- React Native, Expo SDK 54, and TypeScript
- SQLite through `expo-sqlite`
- Optional Neon Serverless PostgreSQL integration
- Clerk integration for authentication-related flows
- React Navigation
- Jest, ESLint, Prettier, and TypeScript

## Security before running cloud mode

**Do not put production credentials in the app or in Git.** Mobile app bundles can be inspected, including configuration values supplied at build time.

The current codebase still includes direct Neon client calls and legacy account-deletion paths that accept secret-like values from client configuration. Treat cloud mode as **experimental for self-hosting** until those flows are moved behind a trusted backend with server-side credentials and appropriate per-user authorization.

- Never place a production `NEON_URL`, database password, Clerk secret key, `DELETE_API_KEY`, or other server secret in an Expo app configuration or mobile build.
- `EXPO_PUBLIC_*` variables and values placed under Expo's public app configuration must be treated as visible to the client. A Clerk **publishable** key is designed to be public; a Clerk secret key is not.
- Use a separate development database with test data. Do not run migration or backfill scripts against production when following these development instructions.
- Keep `.env` untracked. See [Security Policy](SECURITY.md) for reporting and handling sensitive information.
- Before publishing a repository with existing Git history, audit historical commits and remove any previously committed credentials from history. Rotate any exposed credentials as well.

## Getting started

### Prerequisites

- Node.js `>=20.19.4` (see `package.json`)
- npm
- Expo Go or an Android/iOS development environment, depending on the features you want to test

### Install

```bash
git clone https://github.com/EllowDigital/DhanDiary.git
cd DhanDiary
npm ci
```

Create your local environment file:

**macOS/Linux**
```bash
cp .env.example .env
```

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

Start with offline/local development first:

```bash
npx expo start
```

Use the terminal instructions to open the app in Expo Go or a configured emulator. Some native modules and production-only functionality require a development build; Expo Go may not support every feature.

### Optional services

- For Clerk-powered flows, create your own Clerk development application and set your own publishable key in `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.
- For migrations and database scripts, use a dedicated development Neon database and set `NEON_URL` only in your local environment. Do **not** enable direct Neon access in a production mobile bundle.
- Do not add credentials to source files, screenshots, issues, pull requests, or commits.

The current app's cloud architecture is under security review. Do not use a production database or real personal financial information when experimenting with cloud integrations.

## Useful commands

```bash
npm start             # Start Expo
npm run android       # Run Android native development build
npm run ios           # Run iOS native development build (macOS required)
npm run web           # Start web target
npm test              # Run Jest tests
npm run typecheck     # TypeScript checks
npm run lint          # ESLint
npm run format:check  # Prettier check
npm run check         # Formatting, linting, and type checks
```

Run tests and checks locally before submitting a change. Some checks or integration tests may require service-specific configuration.

## Project layout

```text
App.tsx                 App entry and root setup
src/components/         Reusable UI components
src/screens/            App screens
src/navigation/         Navigation setup
src/db/                 Local SQLite persistence and sessions
src/api/                Neon client integration
src/sync/               Cloud sync operations
src/services/           Authentication, sync, and app services
db/schema.sql           PostgreSQL schema
scripts/                Maintenance and database scripts
__tests__/              Jest tests
assets/                 App icons and images
```

## Privacy notes

DhanDiary stores transaction data locally and includes optional online integrations. The repository also contains an analytics helper: if you configure an analytics endpoint, review exactly which events and payloads are sent, and update your privacy disclosures accordingly. Do not describe a custom deployment as tracker-free unless you have audited its configuration and behavior.

Review the in-app privacy policy and applicable service-provider terms before using cloud features with real users.

## Contributing

Contributions are welcome. Please read:

- [Contributing guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)

Open an issue to discuss significant changes before investing in a large pull request. Never submit private financial data or credentials.

## License

DhanDiary is licensed under the [MIT License](LICENSE). This license applies to the project code owned by its licensors; third-party packages and assets remain subject to their own licenses.

## Support

Please use GitHub Issues for reproducible bugs and feature requests. For security-sensitive reports, follow [SECURITY.md](SECURITY.md) rather than posting details publicly.

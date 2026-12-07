# Contributing to DhanDiary

Thank you for your interest in contributing! Bug reports, fixes, tests, documentation, accessibility improvements, and ideas are welcome.

## Before you start

1. Read the [README](README.md) and [Security Policy](SECURITY.md).
2. Search existing issues before opening a new one.
3. For significant changes, open an issue first to discuss the approach.
4. Never include secrets, production database URLs, customer data, or screenshots containing personal financial information.

## Local development

DhanDiary is built with React Native, Expo SDK 54, TypeScript, SQLite for local storage, and optional Neon PostgreSQL integration.

1. Install a supported Node.js version (see `package.json`).
2. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/EllowDigital/DhanDiary.git
   cd DhanDiary
   npm ci
   ```

3. Copy `.env.example` to `.env` and configure only services you own or are authorized to use. Do not use production credentials.
4. Start the development server:

   ```bash
   npx expo start
   ```

Some online features require a separately configured Clerk application and a dedicated development database. Do not point migrations or test scripts at production data.

## Quality checks

Run the checks available in the project before submitting:

   ```bash
   npm test
   npm run typecheck
   npm run lint
   npm run format:check
   ```

Please mention any checks you could not run in your pull request.

## Pull requests

- Keep each pull request focused and reasonably small.
- Explain the problem, the solution, and how you tested it.
- Add or update tests when behavior changes.
- Update documentation and database setup instructions when needed.
- Do not commit generated build output, local databases, credentials, or unrelated formatting changes.
- Be respectful and constructive in code reviews.

## Reporting bugs

Include the app/platform, steps to reproduce, expected behavior, actual behavior, and relevant sanitized logs. Never post passwords, access tokens, database URLs, personal data, or unredacted exports.

## Branches and licensing

Base contributions on `dev`. Maintainers promote reviewed changes from `dev` to `master`. Once public, external contributors may use forks and open PRs against `dev`. Submit only code and assets you have the right to contribute under the [MIT License](LICENSE), preserving third-party notices. Check the [release gate](docs/OPEN_SOURCE_RELEASE.md) before proposing deployment changes. No production services or credentials are required for ordinary offline contributions.

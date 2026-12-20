# DhanDiary dependency maintenance

## Development setup

Use Node.js 24 LTS (24.3.0 or newer in the 24.x line) and npm to match CI. See [package.json](package.json) for all supported Node.js versions.

DhanDiary 2.5.4 targets Expo SDK 58 (`~58.1.3`), React 19.3.0 and React Native 0.88.2. Keep React, React DOM, the native runtime, Expo modules, Babel and Jest presets compatible with the same SDK. Upgrade `@rneui/base` and `@rneui/themed` together.

## Install and update

- For a fresh checkout or CI, run `npm ci`. It replaces `node_modules` with the versions in [package-lock.json](package-lock.json) and fails if the manifest and lockfile disagree.
- After editing dependency ranges, run `npm i`. Review the changes to both dependency files and commit them together.
- Use `npm outdated` to identify updates. Check the [Expo SDK reference](https://docs.expo.dev/versions/latest/) before changing pinned versions. The newest registry release may target a different SDK.
- For Expo-managed libraries, use `npx expo install <package>`. To correct SDK mismatches, run `npx expo install --fix` and review the diff.

## Verify dependency changes

After updating the lockfile, stop Metro and any native builds before testing a clean install.

```bash
npm ci
npm ls --depth=0
npx expo install --check
npm audit
npm run check
npm test -- --runInBand
```

`npm run check` runs formatting, lint and TypeScript checks. Use `npx expo-doctor` for additional project diagnostics.

Review [npm audit findings](https://docs.npmjs.com/cli/commands/npm-audit/) and deprecations separately. Run `npm explain <package>` to find the dependency that introduced a warning. Prefer an update to that dependency and rerun the checks. An audit covers known advisories in the dependency tree and cannot establish application security or native compatibility.

## Installation errors

- **EALLOWREMOTE** means npm blocked a remote package URL. Excel exports use the registry package `xlsx-js-style`. If npm still requests the SheetJS CDN tarball, check that the manifest and lockfile both contain the updated dependency set. Keep npm's remote package restrictions enabled.
- **EPERM on Windows** can occur when a process holds a file in `node_modules` open. Stop the relevant watcher, development server or build, then retry the install. Keep the lockfile.

## Before release

Update `app.json` (version and native build numbers), `package.json`, and the root version entries in `package-lock.json` together. `app.config.js` inherits release versioning from `app.json`. Run `npm run check:version` to catch mismatches before merging into `master`.

PR #79 began the Expo 58 migration. After changing native dependencies, rebuild the app and test on supported devices. Use synthetic records to exercise offline storage, Excel export and any enabled sign-in and sync flows.

Review open dependency pull requests individually and complete the [public release checklist](docs/OPEN_SOURCE_RELEASE.md) before publishing a production build.

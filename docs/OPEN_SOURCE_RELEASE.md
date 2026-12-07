# Open-source release gate

**Status: public repository; security clearance incomplete.** This is a maintainer checklist, not a certification. See issue #54. Restrict access while credential rotation and history remediation are outstanding. Do not publish sensitive evidence in issues or pull requests.

## 1. Credentials and history

- [ ] Rotate all potentially exposed database, authentication, API and signing credentials using the respective service consoles. Revoke old credentials and review access logs and permissions.
- [ ] In a restricted local clone, scan all branches, tags and commit history using a maintained secret scanner (for example Gitleaks). Review findings privately; do not upload scanner reports containing secrets.
- [ ] Prepare a reviewed history rewrite or clean public snapshot without inherited sensitive history. Coordinate with collaborators; retain a restricted backup and verify any rewritten refs and clones.
- [ ] Review pull requests, issues, release assets, workflow artifacts and caches for sensitive material. A clean Git tree alone does not make existing GitHub metadata safe to publish.
- [ ] Confirm no private records, database exports, credentials, signing material or client-owned assets will be released. Re-scan the exact publication candidate.

## 2. Application security

- [ ] Move privileged PostgreSQL operations behind a trusted server-side API, with credentials kept out of all mobile and web bundles.
- [ ] Replace shared-key and client-admin-secret account deletion with authenticated self-service deletion; derive identity from a verified session/token on the server, not user-supplied IDs.
- [ ] Enforce ownership and least privilege for every data operation; test attempts to access another user's records.
- [ ] Review local data storage, exports, backups and analytics for privacy, and update disclosures to match verified behavior.
- [ ] If an offline-only edition is chosen instead, remove or disable insecure cloud paths throughout the candidate and verify offline behavior; do not silently delete user records or release a breaking production update.

## 3. Quality and rights

- [ ] Review all rights to code, dependencies, fonts, artwork and other assets; preserve required third-party notices.
- [ ] Run npm ci, npm run check, npm test -- --runInBand and npx expo install --check.
- [ ] Verify guest/offline workflows on supported devices, and authentication, migration, sync and deletion if enabled. Use only synthetic records.
- [ ] Review dependency advisories and outstanding dependency PRs; document accepted risks with rationale.
- [ ] Review README setup, contributing guide, code of conduct, security reporting and supported release policy.
- [ ] Confirm branch protection, minimal Actions permissions, secret scanning/push protection where available and a private vulnerability reporting channel. Do not expose privileged workflows to untrusted fork code.

## 4. Publication

- [ ] Obtain maintainer sign-off on the exact commit and publication method.
- [ ] Confirm sensitive history and GitHub metadata are not included. If they cannot be reliably sanitized, publish a clean repository instead.
- [ ] Verify the public view only after the above gates are complete; public visibility has already been enabled, so treat historical credential exposure as urgent.
- [ ] Publish release notes that accurately describe available features and limitations; invite genuine contributions.

Keep production credentials, user data and internal analytics infrastructure private. Public source does not imply production access. Do not claim security readiness or program eligibility until independently verified.

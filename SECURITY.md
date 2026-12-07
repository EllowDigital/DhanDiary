# Security Policy

## Scope

DhanDiary handles sensitive personal-finance information. Security reports are welcome for issues in this source repository and its documented setup.

## Reporting a vulnerability

Please do not publish exploitable vulnerabilities, credentials, private user data, or production database details in a public issue.

Report security concerns privately to the maintainers through a contact channel listed in the repository profile or README. Include the affected component, impact, reproduction steps, and any proposed mitigation. Redact all tokens, database URLs, email addresses, and personal financial records.

## Important cautions

- Never commit production secrets or private user data.
- Client-side application code and Expo public configuration must be treated as visible to users.
- Do not place Neon database passwords, Clerk secret keys, API keys, or shared deletion keys in a mobile app bundle.
- Use a separate development database and separate credentials for local testing.
- Rotate any credential that may have been exposed. Removing it from the latest commit is not enough if it remains in Git history.
- Review database access rules and authorization before connecting a self-hosted or public deployment.

## Supported versions

Security fixes are currently considered for the latest development version. Maintainers will update this policy if formal release support is introduced.

## Public release gate

Security clearance remains blocked until the checks in [Open-source release gate](docs/OPEN_SOURCE_RELEASE.md) are verified. The legacy direct database and account-deletion integrations are not approved for production. Do not post raw secret-scanner findings or database records in public issues. Enable a private vulnerability reporting channel and restrict public access while remediation remains incomplete.

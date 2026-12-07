# Legacy account deletion server

**Do not deploy this example in production.** It is retained for migration reference only. A shared deletion key is not sufficient authorization, and the existing client-supplied identity model requires remediation.

A replacement service must verify the user's authentication token with the identity provider, derive the target identity from that verified token, apply per-user authorization to all affected records, rate-limit requests and keep admin credentials exclusively on the server. Validate deletion and failure handling with synthetic data.

Never bundle Clerk admin credentials or shared deletion keys in a mobile application. See [security policy](../SECURITY.md), [release gate](../docs/OPEN_SOURCE_RELEASE.md) and issue #54.

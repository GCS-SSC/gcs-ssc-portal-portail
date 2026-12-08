# Publication versioning

This server-side workspace extracts canonical JSON hashing and the publish decision from GCS-SSC's `server/utils/system-publication.ts` at commit `64266b3eb4f4fe5cae5648b4e1f16f32fa0d2c3c`. It preserves the host's key ordering, array ordering, and SHA-256 hash. See the [source license](LICENSE).

Call `planPublication` with the locked publication head and validated working definition. The plan rejects a retired head, reuses the current version for identical content, or returns a snapshot to store as an immutable revision at the next version. The returned snapshot is detached from the working input. Include any published policy settings in the definition so changes to those settings produce a new version.

The caller owns authorization, schema validation, locks, version writes, transition history, and delivery. To adopt this package in GCS-SSC, map the locked `Common_Publication` row and joined version to `PublicationHead`. Keep reference checks before the call and use the existing transaction to apply the result. The host can use `hashPublicationDefinition` for its existing metadata comparisons.

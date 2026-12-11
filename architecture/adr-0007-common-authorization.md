# ADR 0007. Evaluate grants in the common authorization package

## Decision

Use `gcs-common-authorization` to evaluate whether a grant covers a subject, action, and scope. The evaluator compares the subject and action before calling the consumer's scope coverage function. The package also provides the host's global, agency, program, and entity hierarchy. It has no database or framework dependency.

Admin and Portal use the package's `/portal` policy entry point through their existing access guards. Admin expands its agency roles into read and write permissions. Portal verifies organization membership before evaluating the grant's agency, record kind, record key, and submission subject. Agreement grants use an exact record key. Opportunity grants apply to opportunities with the same agency and subject. Organization ownership governs membership management. Integration key validation, operation checks and connection scope stay in the Admin adapter.

GCS-SSC owns its role normalization, protected subjects, assignment and approval rules, persistence, and server adapters. Its adoption uses the common grant evaluator and scope helpers through a pinned shared-package revision. Each build resolves its packages without a sibling checkout.

## Adoption acceptance

| Actor and entry | Conditions and decisions | Observable result |
| --- | --- | --- |
| Admin root or agency grantee enters a protected Admin route | Compare an assigned agency with another agency. Exercise a viewer write, an editor write, and root-only access. | The authorized write persists. Denial returns 403 and leaves the record unchanged. Root can read audit history. |
| Portal member enters a published subject or submission route | Exercise matching grants, the wrong organization, agency, agreement or subject, a missing grant and a revoked grant. Check contributor edit and manager submit. | Only authorized changes persist. Recheck live policy on retry and on final submission. Organization ownership alone confers membership management. |
| Integration caller enters an Admin integration route | Exercise valid, revoked and insufficient-operation keys against the configured connection. | Only allowed operations can write or read scoped records. |
| Host user enters a protected GCS-SSC route | Exercise global, agency, program and entity boundaries, role action restrictions, assigned work, approvals and revocation. | The host preserves its route and persistence outcomes using the same pinned package revision as Admin and Portal. |

Run the shared policy tests and the built Admin and Portal PostgreSQL and seeded browser journeys. Verify the host adoption separately through its authorization suites and built runtime. See [Verification](verification.md).

# ADR 0007. Evaluate grants in the common authorization package

## Decision

Use `gcs-common-authorization` to evaluate whether a grant covers a subject, action, and scope. The evaluator compares the subject and action before calling the consumer's scope coverage function. It has no database or framework dependency.

The Admin and Portal integration uses the package's declarative authorization service through the existing access guards. Each app declares rules and injects facts in its `server/auth/` adapter. The workspace [Admin contract](../shared/auth/admin.ts) and [Portal contract](../shared/auth/portal.ts) own action maps, role types, and Portal subject normalization. The common package exposes generic authorization only. Admin evaluates agency read and write grants and its root relationship. Portal verifies organization membership before loading the exact grant for the organization, agency, record kind, record key, and submission subject. Agreement grants use an exact record key. Opportunity grants apply to opportunities with the same agency and subject. Organization ownership governs membership management. Admin declares a separate policy for integration credentials with their own principal loader and evaluates key operations through the service. Only the [connection check](app-boundaries.md#http-api-v1) accepts a key.

## Adoption acceptance

| Actor and entry | Conditions and decisions | Observable result |
| --- | --- | --- |
| Admin root or agency grantee enters a protected Admin route | Compare an assigned agency with another agency. Exercise a viewer write, an editor write, and root-only access. | The authorized write persists. Denial returns 403 and leaves the record unchanged. Root can read audit history. |
| Portal member enters a published subject or submission route | Exercise matching grants, the wrong organization, agency, agreement or subject, a missing grant and a revoked grant. Check contributor edit and manager submit. | Only authorized changes persist. Recheck live policy on retry and on final submission. Organization ownership alone confers membership management. |
| Bearer key holder opens the connection check | Exercise a valid key and retry after revocation. | Only connection metadata is visible before revocation. No key grants business access. |

Run the shared policy tests and the built Admin and Portal PostgreSQL and seeded browser journeys. See [Verification](verification.md).

## Shared service integration

Admin and Portal use the service from the pinned package checkout. The app adapters own their database clients, Better Auth instances, H3 error mapping, and audit attribution. Portal’s typed readers in `portal/server/auth/facts.ts` load membership and the exact subject grant on the connection supplied by `portal/server/auth/access.ts`. The shared service invokes the fact loader and evaluates the rule. The applicant workflow resolves the trusted publication target and owns the write transaction.

| Consumer | Facts and current enforcement | Integration inputs |
| --- | --- | --- |
| Admin session | `admin/server/auth/access.ts` resolves identity, reads the root row, and loads the exact user and agency grant for non-root agency requests. Identity accepts any signed-in user. Root alone manages access and reads audit, and root can read or write any existing agency. Viewer reads, editor and administrator read and write. The guard checks agency existence after the decision. | Session principal with actor and root status, the requested action, the exact scoped grant when applicable, and optional agency data for the authorized result. Preserve 401 for missing identity, 403 for insufficient authority, and 404 for an authorized lookup of a missing agency. |
| Admin integration | `requireIntegrationAccess` validates the Bearer format, hashes the token, loads an active key and requires `connection:read`. | The principal supplies the key, agency and connection IDs. Missing, malformed, invalid or revoked keys receive 401. A denied operation receives 403. |
| Portal membership and invitations | `portal/server/auth/access.ts` checks membership by exact user and organization. Only the owner manages members, invitations and grants. `portal/server/auth/organizations.ts` locks the organization and checks ownership again inside the transaction. Invitation acceptance uses identity, token hash and recipient email to identify the organization. The transactional update also requires the same organization, an unexpired invitation and no earlier acceptance or revocation. | A session principal, exact organization membership, and a distinct invitation target if the reviewed contract models invitation acceptance. Keep the conditional update and membership insert atomic. Wrong recipient, expired, revoked and replayed invitations share the 404 response. Organization ownership grants membership management. Neither app defines a support or impersonation principal. |
| Portal business | `portal/server/domain/applicant.ts` resolves publication heads by organization and context, then checks the trusted agency, kind, record and subject for each candidate inside its transaction. The grant lookup uses organization, user, agency, kind, record key and subject. Agreement keys are exact. Opportunity keys are empty and cover that agency and subject. Viewer views, contributor edits, manager submits. Owners still need a subject grant. | Resolve candidates in app queries and pass a single trusted target per decision. Return the matched subject role for Claim and Forecast publication responses. Keep per-candidate 403 filtering, 404 for absent publication, and 409 when multiple authorized agencies require an explicit selector. Preserve filtering in catalogue and activity views. |

The service calls the principal and fact loaders in the caller's execution context. Guards with a transaction call `authorizeFresh` so both loaders use the same transaction and reload authority. Both `server/auth/request.ts` modules memoize the Better Auth lookup by H3 event and recheck the exact active session row with `FOR SHARE` when given a transaction. The scoped grant, membership and active key reads also take share locks. The Admin root read is fresh in the transaction and currently has no row lock. The apps own transaction creation, lock order, cross-database writes, atomic invitation consumption, conditional updates, and response mapping.

Admin's access policies call the typed readers in `admin/server/auth/facts.ts` for root status, the scoped agency grant, and the active integration key. The agency existence check runs after an allow decision. Each reader takes the database connection selected by the policy callback.

Information-request follow-ups use the ordinary policy decisions. `portal/server/domain/follow-ups.ts` calls the applicant workflow with `view` to read and `submit` to respond. Those lifecycle and record checks remain in the owning domains. Keep the existing access-profile and organization-detail SQL projections that filter lists and disclose members and grants according to the actor's role.

The disposable PostgreSQL replay in `scripts/testing/runtime.ts` exercises production routes with the configured runtime roles. Admin starts as a viewer, reads the assigned agency, and is denied a write or a read of another agency. After promotion, the editor saves a form. A second save waits on the agency transaction lock after passing the route guard. Root revokes the grant before releasing that lock. The write must return 403 and leave the form revision unchanged. Portal starts with a signed-in invitee and no membership. The invitee cannot consume a revoked invitation, then joins with a valid replacement and cannot replay it. With membership in place, grants for another organization, agency, record kind, agreement or subject do not authorize the selected agreement. A contributor edits and reviews the draft, receives 403 on submit, and cannot submit after grant revocation. Restoring manager access permits submission of the same draft and repeated submission returns the saved receipt. Concurrent ownership changes and invitation expiry still need dedicated parity cases.

## Portal submit transaction acceptance

The Portal boundary pilot extends the adoption checks on `POST /v1/business/organizations/{organizationId}/submissions/{draftId}` using a reviewed Agreement draft.

| Actor and starting state | Action | Response and persisted result |
| --- | --- | --- |
| Organization owner without a subject grant, or contributor with a reviewed draft | Submit with the current review token | 403. The draft remains available at the same revision. |
| Manager whose exact grant is being revoked | Submit while the revocation holds the grant row lock. Let the request reach the transactional grant lookup, then commit the revocation. | 403. A retry remains denied until the grant is restored. The draft remains at the reviewed revision and no receipt is written. |
| Manager with the exact grant restored | Resubmit the same reviewed draft, then retry | The first request writes a receipt. The retry returns that receipt and creates no duplicate submission. |

# Administration state and organization links

The [Administration scope](admin-scope.md) approves form development and explicit organization links and records current verification status and its limits. App-owned source implements local state and recovery.

## Owned records and boundaries

- Administration owns fictional Portal-organization projections, internal GCS organizations, read-only GCS agreements/claims/forecasts, form drafts/revisions, and local link decisions. [Organization fixtures](../admin/app/data/organizations.ts) and [form fixtures](../admin/app/data/forms.ts) are app-owned.
- Portal and internal GCS organization identities are distinct. A matching name or similar identifier never creates a link. Source schemas brand those identities separately and validate unique records and source relationships.
- Administration reads no Portal runtime, services, or browser storage. Its Portal-organization projections are independent fictional records.
- Form financial context and the linked-organization fixture share a fictional agreement identity only. The form capture is detached; no store join or link-triggered rewrite connects the two.
- Claim and Forecast source records provide read-only context. They create no separate form editors, subjects, review controls, or upstream management workflow.

## Explicit organization links

- A Portal organization has zero or one committed GCS target in this demo. Several Portal organizations may share a target. Production cardinality and reconciliation rules remain unresolved.
- Selection changes an unsaved candidate. Link or Change commits only after a confirmation names the Portal organization and new target; Change also names the previous target. Cancel retains the selection without changing committed context.
- Unlink confirms removal of the local relation. It deletes neither organization nor any GCS agreement, claim, forecast, form, answer, or attachment metadata.
- Choosing the committed target leaves its relation and timestamp unchanged. A prior-target check rejects stale confirmation rather than overwriting a changed relation.
- Related GCS records derive from the committed link, never from the candidate. Missing records, blank/invalid selection, not-linked state, linked/no-source-record state, and empty list results have local recovery paths.
- A local link neither synchronizes data nor verifies identity or grants business access. It changes no upstream fixture or separate Portal demo.

## Implemented schemas and state ownership

- [Organization domain](../admin/app/domain/organizations.ts) derives models from strict Zod schemas. The normalized envelope is `{ version: 1, links }`; each link contains `portalOrganizationId`, `gcsOrganizationId`, and `linkedAt`. Source records stay outside persistence.
- Restore checks exact fields, distinct identity namespaces, known fixture references, valid ISO instants, and at most one relation per Portal organization. Repeated GCS targets remain valid. GCS agreements reference their organization; claims and forecasts reference an agreement.
- The change command receives `expectedGcsOrganizationId` and returns changed, unchanged, stale, or invalid. Its detail projection supplies complete committed GCS context. No separate audit-history framework or shared business store is added.
- [Organization state](../admin/app/composables/useOrganizations.ts) owns saved relations and storage status across routes. [Form state](../admin/app/composables/useForms.ts) owns its catalogue, draft saves, immutable published definitions, and storage status. Components hold unsaved selections or definitions and call those commands.
- [Demo coordination](../admin/app/composables/useAdminDemo.ts) owns only common dirty/discard decisions, exact-key removal, and `resetGeneration`. The layout imports no domain fixtures. Each feature applies a new generation to active or cached state so old records cannot return after Reset.

## Persistence and recovery

| Owned key | Saved content |
| --- | --- |
| `gcs-ssc-admin-forms-demo-v1` | Version-1 form catalogue, saved draft definitions, stable identity allocation, and published definitions. |
| `gcs-ssc-admin-organizations-demo-v1` | Version-1 committed organization links only. |

- Persistence serves explicit local resume. Locale, credentials, live sessions, unsaved edits, Preview answers, file bytes, source records, and unrelated storage are not serialized by these stores.
- Form restoration validates supported definitions, financial-source consistency, unique form IDs, published revision order, timestamps, and question allocation beyond current/historical IDs. Organization restoration uses its own relation schema.
- Invalid JSON or schema leaves stored bytes untouched and uses fictional state with a recovery explanation. Forms offers explicit catalogue recovery; global Reset restores both features. Writes do not silently replace corrupt data before that choice.
- Denied storage keeps usable in-memory state across routes and shows temporary-state feedback. A failed durable write retains local work and does not claim durable success; reload can lose temporary changes.
- Reset names local form drafts, published versions, and organization links. One accepted confirmation removes only the two owned keys, clears dirty state, and advances the generation. Feature stores restore seeds in memory even if storage removal is denied; the shell reports the persistence limit. Reset does not trigger a second discard prompt.
- A header-language change updates `?lang` without remounting the pathname-keyed record or validating untouched fields. Preview content language is independent. Path changes use the dirty guard; cancellation retains edits, candidate selection, errors, and identity. Native exits use the browser's unsaved-work warning.
- The earlier temporary prototype's keys are separate historical artifacts. The current app does not restore them or touch Portal's persistence namespace.

## Snapshots and read-only context

- Published form revisions are detached definition snapshots. Later draft changes preserve them. No Admin recipient-submission workflow is introduced; temporary Preview answers and attachment metadata are discarded independently.
- Read-only GCS context displays stable identities, references, titles, statuses, and exact integer minor-unit amounts. A committed link chooses which source records are displayed; it never changes them.
- Form, organization, or definition identity changes reset dependent editing/preview state after any required discard decision. Locale-only changes preserve current work.

## Intended future shared GCS database

- A durable Portal/internal-GCS organization relation belongs to the intended shared GCS database architecture. GCS remains the upstream source of internal organizations, agreements, claims, and forecasts.
- Real services must authorize all reads/writes and define production relation cardinality and reconciliation. The local envelopes are not a production schema or database-access contract.
- Current local form revisions and links remain independent from Portal state. This static demo implements no connector, database call, automatic source refresh, or cross-app synchronization.

## Verification and remaining proof

- Domain tests cover relation cardinality, no-op/stale decisions, committed context, immutable source fixtures, schema rejection, saved-state reload, corrupt/denied storage, and reset boundaries. Form tests separately cover definitions/revisions. Test counts and command outcomes belong in delivery evidence.
- Built-static verification must cover link/change/unlink, dirty Cancel/Discard, reset/recovery/reload, both languages, keyboard/focus, narrow layouts, direct entry/Back, and console/request inspection. [Administration scope](admin-scope.md) records configured commands; [Verification](verification.md) owns the coordinated proof rules.

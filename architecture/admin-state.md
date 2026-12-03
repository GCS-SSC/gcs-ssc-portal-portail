# Administration state and organization links

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

The [Administration scope](admin-scope.md) owns the approved journeys and verification status.

## Approved agency and access state

- Admin seeds fictional manual and extension agencies and simulated personas. Root delegates agency administration across tenants. Each agency administrator manages staff and works with records for their own tenant. Persona selection survives reload in the same browser tab and is cleared on sign-out or Reset demo.
- Manual setup stores the locally authored catalogue, opportunities, agreements, and context. Extension setup uses read-only simulated upstream records. Both pathways store local opportunity forms and named bilingual agreement-form sections scoped to streams.
- Persist saved configuration and delegation in Admin-owned storage. Validate saved data on restore. Provide visible recovery for corrupt or unavailable storage. Reset signs out and restores all seeded demo records without touching Portal or unrelated storage.
- The seeded manual agency retains the organization-link workspace and its fictional Portal and GCS projections. Other agencies have no organization-link fixtures.

## Portal setup

- Portal setup displays access guidance for root and the active agency profile for agency administrators. Manual agency administrators edit both display names, both welcome texts, and one contact email. Save validates required values, lengths, and email format. Cancel restores the last saved or seeded profile.
- The seeded extension agency displays its fictional provided profile in read-only form. Additional extension agencies show an unavailable-profile message until they have a provided fixture.
- Portal setup state keeps a versioned map keyed by manual agency ID in `gcs-ssc-admin-portal-setup-demo-v2`. Corrupt saved data requires Reset demo before editing. Failed writes leave saved settings available in the current session and show a storage warning. Reset clears this key and restores starting profiles with the other demo settings.

## Owned records and boundaries

- Administration owns fictional Portal-organization projections, internal GCS organizations, read-only GCS agreements/claims/forecasts, form drafts/revisions, and local link decisions. [Organization fixtures](../admin/app/data/organizations.ts) and [form fixtures](../admin/app/data/forms.ts) are app-owned.
- Portal and internal GCS organization identities are distinct. A matching name or similar identifier never creates a link. Source schemas brand those identities separately and validate unique records and source relationships.
- Administration reads no Portal runtime, services, or browser storage. Its Portal-organization projections are independent fictional records.
- The manual form financial context and linked-organization fixture share a fictional agreement identity. The form capture stays detached from link state.
- Claim and Forecast source records provide read-only context. They create no separate form editors, subjects, review controls, or upstream management workflow.

## Explicit organization links

- Only the seeded `801` owns the existing Portal/GCS organization fixtures and local links. Its list and detail paths retain their existing IDs and actions. Other agencies receive localized empty-state guidance. Root receives Workspace guidance. Non-owning views and link commands do not expose the manual fixture, its stored links, or its derived GCS context.

- A Portal organization has zero or one committed GCS target in this demo. Several Portal organizations may share a target. The [approved production verification flow](gcs-integration-flow.md#verify-organization-links) defines agency-scoped links, correction, and reconciliation.
- Selection changes an unsaved candidate. Link or Change commits only after a confirmation names the Portal organization and new target; Change also names the previous target. Cancel retains the selection without changing committed context.
- Unlink confirms removal of the local relation. It deletes neither organization nor any GCS agreement, claim, forecast, form, answer, or attachment metadata.
- Choosing the committed target leaves its relation and timestamp unchanged. A prior-target check rejects stale confirmation rather than overwriting a changed relation.
- Related GCS records derive from the committed link, never from the candidate. Missing records, blank/invalid selection, not-linked state, linked/no-source-record state, and empty list results have local recovery paths.
- A local link neither synchronizes data nor verifies identity or grants business access. It changes no upstream fixture or separate Portal demo.

## Implemented schemas and state ownership

- [Organization domain](../admin/app/domain/organizations.ts) derives models from strict Zod schemas. The normalized envelope is `{ version: 1, links }`; each link contains `portalOrganizationId`, `gcsOrganizationId`, and `linkedAt`. Source records stay outside persistence.
- Restore checks exact fields, distinct identity namespaces, known fixture references, valid ISO instants, and at most one relation per Portal organization. Repeated GCS targets remain valid. GCS agreements reference their organization; claims and forecasts reference an agreement.
- The change command receives `expectedGcsOrganizationId` and returns changed, unchanged, stale, or invalid. Its detail projection supplies complete committed GCS context. No separate audit-history framework or shared business store is added.
- Organization state owns saved relations and storage status across routes. Form state owns its catalogue, draft saves, immutable published definitions, simulated editor handoff, local organization types, and storage status. Components hold unsaved selections or definitions and call those commands.
- Demo coordination owns only common dirty/discard decisions, exact-key removal, and `resetGeneration`. The layout imports no domain fixtures. Each feature applies a new generation to active or cached state so old records cannot return after Reset.

## Persistence and recovery

| Owned key | Saved content |
| --- | --- |
| `gcs-ssc-admin-forms-demo-v2` | Manual seed agency's version-1 form catalogue, stream sections, draft definitions, identity allocation, published definitions, collaborator assignments, and local organization types. |
| `gcs-ssc-admin-agency-forms-demo-v2` | Form catalogues, collaborator assignments, local organization types, and stream sections keyed by agency ID for other agencies. |
| `gcs-ssc-admin-organizations-demo-v2` | Version-1 committed organization links only. |
| `gcs-ssc-admin-tenancy-demo-v2` | Funding organizations and simulated administrator and staff access. |
| `gcs-ssc-admin-funding-demo-v2` | Manual funding and agreement records keyed by agency. |
| `gcs-ssc-admin-portal-setup-demo-v2` | Manual Portal profiles keyed by agency. |
| `gcs-ssc-admin-actor-demo-v1` | Selected simulated persona for the current tab, held in session storage. |

- Persistence serves explicit local resume. Locale, credentials, live sessions, unsaved edits, Preview answers, file bytes, source records, and unrelated storage are not serialized by these stores.
- Form restoration validates supported definitions, financial-source consistency, unique form IDs, published revision order, timestamps, and question allocation beyond current/historical IDs. Organization restoration uses its own relation schema.
- Invalid JSON or schema leaves stored bytes untouched and uses fictional state with a recovery explanation. Form recovery replaces the current catalogue and preserves sibling entries when the agency map can be read. Global Reset clears all owned feature keys.
- Denied storage keeps usable in-memory state across routes and shows temporary-state feedback. A failed durable write retains local work and does not claim durable success; reload can lose temporary changes.
- One accepted Reset clears the Administration-owned keys and dirty state and advances the generation. Feature stores restore seeds in memory even if storage removal is denied. The shell reports the persistence limit.
- A header-language change updates `?lang` without remounting the pathname-keyed record or validating untouched fields. Preview content language is independent. Path changes use the dirty guard; cancellation retains edits, candidate selection, errors, and identity. Native exits use the browser's unsaved-work warning.
- The earlier temporary prototype's keys are separate historical artifacts. The current app does not restore them or touch Portal's persistence namespace.

## Snapshots and read-only context

- Published form revisions are detached definition snapshots. Later draft changes preserve them. No Admin recipient-submission workflow is introduced; temporary Preview answers and attachment metadata are discarded independently.
- Read-only GCS context displays stable identities, references, titles, statuses, and exact integer minor-unit amounts. A committed link chooses which source records are displayed; it never changes them.
- Form, organization, or definition identity changes reset dependent editing/preview state after any required discard decision. Locale-only changes preserve current work.

## Verification and remaining proof

- Domain tests cover relation cardinality, no-op/stale decisions, committed context, immutable source fixtures, schema rejection, saved-state reload, corrupt/denied storage, and reset boundaries. Form tests separately cover definitions/revisions. Test counts and command outcomes belong in delivery evidence.
- Built-static verification must cover link/change/unlink, dirty Cancel/Discard, reset/recovery/reload, both languages, keyboard/focus, narrow layouts, direct entry/Back, and console/request inspection. [Administration scope](admin-scope.md) records configured commands; [Verification](verification.md) owns the coordinated proof rules.

The static Admin shell owns one confirmation dialog. Organization links kept in memory remain available across route changes when browser storage is unavailable. Recovery retains corrupt storage until the user resets or explicitly replaces it. Historical form envelopes without sections map to the manual stream when imported.

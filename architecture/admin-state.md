# Administration state

Admin stores staff identity, agencies, grants, key metadata and agency-only configuration in its own database. Staff manage the shared funding records, opportunities, forms and publications in the Portal database using a restricted role. Better Auth owns the session. The authorized agency in the URL scopes each workspace. Changing agency clears record-dependent state. See [Administration scope](admin-scope.md).

## Funding and forms

- [Catalogue edits](admin-funding.md) submit the displayed revision. A stale save leaves the stored catalogue intact. Reload before retrying. Each opportunity belongs to the agency and references its applicable streams. The [relational listing](implementation-plan.md#edit-shared-funding) holds its dates, bilingual metadata, agency reference and ordered selections. UTC instants accept up to six fractional digits. Saves and reads remove trailing fractional zeros so a retry matches the stored value.
- Each opening of the opportunity summary editor starts with fresh controls and the saved values, or empty fields for creation. Cancel and Escape return focus to the opener. Events from dismissed controls cannot change the next draft. Validation and save errors keep edits in place for retry.
- [Form publication](admin-forms.md) pins revisions and the selected recipient. Draft edits leave issued definitions intact. Publication commits in one Portal transaction. A failed write leaves the previous publication available.

## Application setup and release

- [AP-1–3 and PB-1–4](funding-opportunity-setup.md) use `GET` and `PUT /v1/business/agencies/:agencyId/opportunities/:opportunityId/application`. Agency readers can inspect setup. Agency writers can save, publish and unpublish under the agency lock. An unscheduled opportunity accepts setup and form release. An untouched application starts at revision zero.
- Admin appends staff-only revisions to `business.application_setups`. Each command supplies the expected setup revision, opportunity revision, ordered questionnaire pins and acknowledgement. An unfinished questionnaire stays in `workingDefinition` outside the library. Repeating the last identical command as the same editor returns the saved result. A stale edit requires reload.
- Release requires the exact bilingual eligibility statement, a current acknowledgement and one to twelve distinct, valid questionnaire pins. The server records the actor, time and required field-set version. Increment that version and update the field-set test when required checks change. A published setup is read-only until unpublish. Release alone grants no applicant access.
- The [working questionnaire](../admin/app/domain/applicationBuilder.ts) permits unfinished sections. Its [question schema](../packages/portal-portail-forms/src/application.ts) excludes Claim, Forecast and dependent choices even in drafts. Every selected definition must pass shared validation, contain at least one section and satisfy `applicationQuestionSchema` for every question. Each section needs a question, which may be inside a [group or subgroup](admin-forms.md#designer-restoration-acceptance-cases). Setup and listing publication both enforce this for library revisions. Agreement questionnaires retain their own rules.
- Agency readback keeps the latest library revisions in `forms` and returns the selected setup’s exact revisions separately in `pinnedForms` when present. Resolve by form ID and revision in setup order, even before the first publication. Opportunity history includes the latest 100 publications and every link’s current head, deduplicated in descending sequence order.
- Listing confirmation rechecks the selected organization, complete listing, exact eligibility, application revision and ordered pins under the publication lock. An identical publication ID and command replay the original result. The Portal publication pins the opportunity and application revisions and carries `intakePaused`.
- Unpublish appends an editable Admin revision. When this release has an audience, select an organization and its current publication ID. A new paused publication keeps its organization and definitions, leaving other recipients unchanged. Portal commits before Admin, so a failed Admin commit can leave a paused publication. Retrying that unpublish recognizes the existing pause. Reopening requires both confirmations.

## Portal organizations

[Direct publication](admin-funding.md#direct-publication-to-portal-organizations) uses the Portal organization ID and funding context ID. Admin stores no copy of the directory. Portal independently checks membership and [subject access](portal-permissions.md).

## API keys

Root opens Access → API keys or the agency’s scoped list. Issue a key with a connection ID, copy its one-time token and close the dialog. Reload shows metadata only. Cancel revocation to retain access or confirm it to invalidate the token. Verify conflicts, invalid agency references, denial for staff, and rejection of revoked tokens against the [connection check](app-boundaries.md#http-api-v1).

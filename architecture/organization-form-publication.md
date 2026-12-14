# Organization form publishing proposal

The requested journey lets an agency editor design and publish a form for an organization without selecting an agreement. The editor can make the form a prerequisite for selected submission types at the publishing agency or publish it for optional use. The [publication workspace](../workspaces/publication/README.md) provides reusable versioning primitives. The Admin and Portal journeys below are proposed.

## Author and publish

- An authorized agency editor opens an organization form in the Admin Forms library, selects an organization within the agency's authorized audience, and creates or edits a draft. Leaving before saving discards edits. Saving makes the draft available to resume.
- The editor publishes the exact saved draft with the selected submission types. The editor can select claims, forecasts, funding applications, and agreement forms. An empty selection means the form is optional. The published snapshot pins the form definition, target organization, agency, and selected types. Editing the working draft leaves the published snapshot available until a later publication succeeds.
- Publishing identical content and settings reuses the current version. Publishing a changed definition or selection creates a new version. A stale draft, invalid form, or denied organization fails before publication. Retry after a lost response or interrupted transaction without appending a duplicate version.
- The Admin app authors and publishes through its restricted role in the shared Portal database. Portal uses published revision references to serve forms and evaluate required submissions.

## Complete the form and submit

- An authorized organization user opens the form from their organization workspace, saves and resumes a draft, reviews it, and submits through the shared final submission interface. The receipt pins the form version and answers. Test direct entry, reload, validation, denied access, cancellation, and exact retry.
- Apply a prerequisite when the submission matches the published form’s organization, publishing agency, and one of its selected types. An optional form remains available without imposing a prerequisite. A matching submission stays in draft when the prerequisite fails. Completing the organization form allows the applicant to retry the dependent submission. Both receipts remain independently readable.
- Apply the prerequisite inside the [shared final submission transaction](adr-0005-unified-portal-submission.md), before writes. Provide a localized error and a link to the outstanding organization form. Allow users to complete an organization form without checking that form as its own prerequisite.
- Confirm who can submit the organization form and whether an earlier version or a withdrawn receipt satisfies a requirement. Use those decisions to define the authorization and evidence checks.

## Verification

- Unit tests cover unchanged and changed publications, retirement, and the prerequisite decision across selected and unselected types, agencies, and organizations.
- PostgreSQL integration covers authorized publication and its replay, agency and organization isolation, version pinning, blocked submissions without a receipt or export, and successful follow-up after the prerequisite is satisfied.
- Built browser journeys cover Admin authoring, publication, the optional path, and applicant recovery after a prerequisite block. Exercise direct entry, reload, keyboard and focus, narrow layouts, and both languages.

## Opportunity audiences

The [funding opportunity contract](funding-opportunity-setup.md) defines OP-3, LS-3 and PB-2 separately from the standalone organization form proposal above.

- Readers and editors open Opportunities → Overview → Audience and publication. Inspect each recipient’s pinned listing, application, questionnaires and effective time. Without a saved schedule, finish the listing first.
- Editors choose an organization from the [shared Portal directory](admin-funding.md#direct-publication-to-portal-organizations) and review the saved listing, application order, destination and schedule. Correct incomplete tasks or return to the application. Back and Cancel retain saved work. Confirmation publishes only to the selected organization and returns to Overview.
- Check an uncertain result by publication ID or retry the same command. A conflict requires refreshed records and renewed review. A failed read after confirmation must never repeat the write. Test distinct audiences, unavailable recipients, pause and both schedule boundaries against the published snapshot.

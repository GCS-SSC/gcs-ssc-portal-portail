# Administration scope

## Seeded development sign-in

- A signed-out developer opens Administration at `/` and uses the bilingual GC Design Select above the existing credentials. The picker stages the root administrator, agency administrator, editor, or viewer. Sign in creates a Better Auth session and opens the Home agency picker. Sign out returns to sign-in.
- The three staff accounts have grants on Community Access Agency. The viewer can read the catalogue. Both the editor and agency administrator can change agency records under the current server policy. Staff provisioning and grant management require root access.
- Editing credentials returns to manual entry. A failed sign-in keeps the form and focuses the error. Selecting a persona again restores the seeded credentials. Reload restores the root prefill. Production sign-in uses manual credentials.
- Verify role-scoped reads and denials, retry, sign-out, and French keyboard selection on a narrow viewport. Existing authorization unit tests own the underlying policy.

## Header navigation acceptance

These cases follow [N1](admin-workflow-audit.md#complete-staff-tasks-in-the-existing-screens), [record references](adr-0004-record-identifiers.md) and the existing [Admin shell](ui-conventions.md#composition-and-navigation). Keep the GCDS controls, spacing, menus and role checks. Navigation writes no business data.

- Signed-in staff can switch languages by keyboard or open the alternate link directly. Translate the page name, retaining the supplied path identity, query values, repeated keys and fragment. Header destinations and parent links carrying browser references keep their values. Only links made from internal IDs generate new Sqids.
- From Access → API keys as root, or Funding, Configuration and Opportunities as authorized staff, direct entry with a raw, wrong-kind or repeated reference stays invalid after switching and reloading. Use the existing return link to recover or Back to revisit the previous page. A valid reference reopens the same record. Switching in place keeps an unsaved draft on that record, while reload restores persisted data.
- Below 48rem, select Funding catalogue from the agency Workspace or Opportunities from a detail page using Menu and Enter. Even when only the query changes, close Menu and move focus to the destination content. Selecting the current destination closes Menu too, including equivalent encodings of the same agency reference. Loading the catalogue must preserve focus on the main landmark. Back restores the previous address. Keep cancellation and page-specific focus behavior for other controls.
- After sign-out fails, staff on the sign-in page can retry sign-out or sign in again. Keep the retry after invalid credentials or a failed session or profile read, prevent overlapping sign-in and sign-out requests and clear the old failure on successful sign-out or verified sign-in. Home and subsequent sign-in screens must not offer a retry for an earlier session. Exercise both languages at narrow widths.

## Scope and history

The approved 2026-11-11 demo established agency delegation, funding setup, forms and organization links. The later [shared directory request](admin-funding.md#direct-publication-to-portal-organizations) supersedes the organization linking workflow. [Historical verification](delivery-status.md) describes that simulation. The manual-only runtime uses [PostgreSQL state](admin-state.md). The former external setup is [deferred](../deferred.md). Staff provisioning remains root-only. Portal setup is unavailable in the current workspace.

## Production Access workspace

The request to combine current Portal conventions with the old back office establishes a record list and focused task views for root administrators.

- Enter at Access with an authenticated root session. The default Agencies view lists records and links to Create funding agency. Accounts, Agency roles, and API keys are separate selections in the shared Portal work navigation.
- Section links encode the selection in the URL. Direct entry, reload, and browser history recover that selection. Unknown selections show Agencies. The current section is announced and navigation moves focus to its heading.
- Accounts, role changes, and key issuance and revocation retain their existing inputs, persistence, feedback, and authorization. An agency’s key link opens its named workspace and preselects that agency for issuance. An invalid, raw, wrong-kind, or unavailable agency reference shows an error and a return link. A staff account created in this visit is preselected when moving to Agency roles. Non-root sessions cannot enter the workspace.
- Audit and Access Log expose local links to both existing views using the same navigation component. Existing server journeys cover persistence and authorization. Browser coverage exercises section links, direct entry, cancellation, and return from successful creation.

### Protect unfinished Access entries

[Admin workflow N1](admin-workflow-audit.md#complete-staff-tasks-in-the-existing-screens) applies to root opening Staff accounts or API keys at `/en/access` or `/fr/acces` with `?view=accounts` or `?view=keys`, directly or from another section, optionally scoped by an agency Sqid.

- Start empty. Any entered name, email, password or unissued connection ID needs protection, including incomplete or rejected input. An agency selection alone sets scope. In global API keys, changing the selected agency while a connection ID is entered uses the same warning. Cancel restores the old agency and ID. Discard selects the new agency with an empty ID. Neither choice issues a key. Clearing all entered text removes the warning. Switching language in place keeps the draft and scope without prompting.
- Before a section, query, agency or page change, including Back and sign-out, show the existing localized discard dialog once. Focus Cancel. Cancel or Escape restores focus and retains the fields. Discard clears the draft and its errors, even when the same section remains mounted, then follows the destination. Neither choice writes an account, grant or key.
- Request the native warning on reload or close while dirty or writing. Cancelling keeps the draft. Leaving releases it. Keep passwords in the current form only and clear them on discard or creation. Block exits during a write. A confirmed creation or issuance leaves no draft warning and follows [Access recovery](#recover-after-an-access-change). Keep the one-time token out of draft state.
- Check both languages, keyboard focus and narrow screens. Keep [agency corrections](#correct-an-agency) and [role proposals](#delegate-access-for-an-agency) independently scoped. Staff and invalid agency references still have no writable form.

### Recover after an Access change

[Admin workflow A3](admin-workflow-audit.md#complete-staff-tasks-in-the-existing-screens) covers signed-in root at `/en/access` or `/fr/acces`, including direct entry and agency-scoped links. Keep the existing header, section links, forms, confirmations and root-only guards.

- After a confirmed write, show success even if the next read fails. Explain which information could not be refreshed and offer Try again in the workspace. Each retry reads only the failed resource, including after another failure. Hide stale accounts, grants and keys and keep write actions unavailable until recovery. Section navigation, Back and language changes never retry or replay the change. Leaving or reloading requires no discard of a saved change. On fresh entry load persisted data normally.
- Staff accounts, Agency roles and API keys refresh with `GET /v1/access`. Clear a created account’s inputs and preselect that person in Roles for the same agency. Keep the exact pair after saving or removing a grant and show the current stored role or a blank choice after recovery. Changing identity clears unrelated feedback. A failed write instead keeps the form for correction. Identify an email already in use or a connection ID belonging to another agency.
- Opening Agencies and going Back during recovery restores the confirmed pair only in its original scope. A cancelled revocation leaves any existing issuance error intact. When two profile requests overlap, only the newest request for the current session may apply its result, regardless of completion order.
- Show a newly issued token only in the existing dialog. Closing it or pressing Escape clears the value even during a failed refresh. Never restore it on retry, navigation or reload. Return focus to issuance after a successful refresh or to recovery after a failed one. Recover the key metadata and the selected agency. Cancelling revocation leaves the key active. Confirming it once recovers an inactive row with no revoke action.
- Agency creation and correction return to Agencies with the saved identity and refresh only `GET /v1/access/me`. Keep the Edit focus target for a correction. Restore the directory actions after recovery. If root signs out during a retry, a late profile response must leave a subsequent staff session and its agency list untouched. Verify one persisted change, keyboard focus, narrow English and French layouts and the absence of additional writes for each recovery path.

### Delegate access for an agency

[Admin workflow A2](admin-workflow-audit.md) extends [OP-3](funding-opportunity-setup.md#1-open-and-manage-an-opportunity). A signed-in root administrator manages roles for the entire owning agency.

- Enter from Workspace → Access, the agency’s roles link in Agencies or the opportunity summary. The latter two open `/en/access` or `/fr/acces` with `?view=roles&agency=<G-Sqid>`. Browser Back returns to the originating page. Carry this agency through Staff accounts and Agency roles, including direct entry, reload and language changes. Show the fixed agency and its existing grants or an empty message. Global Access without an agency still lets root choose one. GCDS Select 1.7.0 re-enables required selects, so the fixed agency is disabled and the global agency choice is required.
- Staff accounts are global. Creation alone grants no access. Select the new account on moving to Agency roles in the same visit. Reload requires choosing a person again. Show the stored role for the selected pair or a blank choice. Changing the pair resets feedback and the proposed role. Leave without saving via navigation or cancel a proposed change. Confirm before discarding unsaved changes.
- Show the selected staff name and email and the localized agency name as Select hints so long choices remain identifiable on narrow screens. A confirmed discard resets the proposed role even if the destination keeps the same agency and section.
- Save the selected grant, change it or explicitly remove it using `PUT /v1/access/grants`. Verify the list and stored pair after each change. Leave other users and agencies untouched. Retain failed choices for retry. Missing selections cannot save. Check keyboard focus and narrow English and French screens.
- Raw, repeated, empty, wrong-kind or unavailable agency references on Accounts or Roles offer a return to Agencies without a writable form or substitute agency. Deny staff the management link, direct Access pages and grant writes.

### Agency source at creation

The user requires the existing source selector and a visible source tag for each agency. Source is descriptive metadata only. Staff manage funding manually for both values under the same permissions. Root can issue and revoke [API keys](admin-state.md#api-keys) for either source. Keys allow only the connection check. Neither selection enables business data exchange or synchronization.

- Signed-in root opens Agencies at `/en/access` or `/fr/acces` and chooses Create funding agency. Direct entry with `?view=new-agency` opens the same form. Enter both names and the shared acronym, then keep Manual (Manuel) by default or choose Connected (Connecté).
- Submit to persist `manual` or `connected` with the agency in Admin PostgreSQL. Return to Agencies with confirmation. Verify the localized source tag on the list and on the authorized Home card after reload and language changes. Exercise both choices by keyboard at narrow widths and check focus on return.
- Cancel returns to Agencies without saving. Reloading an unsaved form starts a fresh draft with Manual selected. Validation or write failures keep the draft available for correction and retry. Verify that an unsupported source sent to `POST /v1/access/agencies` creates no agency.
- Deny non-root access to the creation view and direct creation requests for either source. Verify that no record is written and Home still shows only authorized agencies.

### Correct an agency

[Admin workflow A1](admin-workflow-audit.md) lets signed-in root correct the directory entry from Agencies at `/en/access` or `/fr/acces`.

- Choose Edit on a named row or enter `?view=edit-agency&agency=<G-Sqid>` directly. Focus the heading. Show the saved acronym and both names in the creation form with read-only source and reference. A language switch keeps the draft. Reload restores saved values. A missing, repeated, raw, wrong-kind or unavailable reference offers a return to Agencies and no editor, including after language changes.
- Trim and require 1–24 characters for the acronym and 1–255 per name. Focus the invalid field and retain a failed draft for correction or retry. Root sends the names and acronym plus their original values in `expected` to `PUT /v1/access/agencies/:agencyId`. Reject stale values with 409 and reload to review the current record. Deny staff the form and the write.
- Save updates only those fields in Admin, records `agency.rename`, refreshes the profile and returns to the named row with confirmation and focus on Edit. Preserve that focus when the refreshed sort order moves the row, unless the user has moved elsewhere. Retry a failed profile read separately. Check Home and the Workspace header, both languages and narrow keyboard use. Identity, source, grants, other agencies and published snapshots stay unchanged.
- Cancel or Escape returns focus to Edit without saving. Other navigation away from a dirty form prompts to discard. Stay or Escape in the dialog keeps the draft. Confirm continues to the chosen destination. A dirty reload uses the browser warning.

### Correct agency validation errors

- Under the [forms and feedback conventions](ui-conventions.md#forms-and-feedback), root opens Create or Edit from Agencies or enters either form directly. Leave untouched fields quiet until submission. An invalid submission writes nothing and focuses the first invalid field.
- While correcting the draft, remove each inline error and the field’s invalid state as soon as its trimmed value is valid. Keep errors for remaining invalid fields, including whitespace-only entries. Clear the validation alert after the last correction without moving focus or resubmitting. Translate outstanding feedback in place.
- Check both forms at narrow widths in English and French. Save persists the corrected agency only after explicit submission. Cancel or Escape leaves the directory unchanged. Preserve separate request failures and [recovery after a successful write](#recover-after-an-access-change).

## Production agency selection

After sign-in, staff land on Home and see cards for their authorized funding agencies. Opening a card takes them to that agency’s Workspace and sets its reference in the URL. The Workspace Funding task opens the catalogue. [Opportunities](admin-funding.md#workspace-opportunities) is a separate agency task. A user with no agencies sees an empty state. Root administration stays available from the Administration menu.

Funding pages require an explicit authorized agency reference. Direct entry with a valid reference restores that agency, while missing or invalid references offer a path back to Home. The header search slot displays the selected agency’s full name on desktop and acronym on mobile in a bordered label beside a Change link to Home. Choosing a different card starts a separate agency context. The picker and header change no business data.

Each agency has a shared acronym of 1 to 24 characters and a full name in each interface language. Root administrators provide the acronym when creating an agency. The Admin profile returns it to authorized users. The cards link on the acronym and show the localized full name. Cards share a height and wrap long names at narrow widths.

## Opportunity entry and summary

Acceptance cases from [OP-1 through OP-3](funding-opportunity-setup.md#1-open-and-manage-an-opportunity) apply to staff in an authorized agency.

- From Workspace or Funding, open Opportunities, filter, page and follow a title. Direct entry and reload at `/en/opportunities` or `/fr/appels-de-propositions` with agency and opportunity Sqids restore the localized overview. Reject raw, repeated, wrong-kind and unavailable identities. Return to the same filters and page, focusing the originating result when present.
- Editors, agency administrators and root can add bilingual names, a unique agency reference, applicant support email and streams grouped by program. With no streams, follow Funding to create one. Cancel leaves data unchanged. Invalid or duplicate input retains the draft for retry. Save opens one persisted opportunity across all selections without requiring dates. Summary changes preserve its identity, schedule and listing information.
- Readers can inspect summary, listing, application, audience and reports. Only root can follow the agency-wide roles link. Section and task queries restore work after reload. Return from eligibility to application, from sections to overview and from overview to the catalogue. Failed reads offer retry. Verify keyboard focus, narrow layouts and both languages.

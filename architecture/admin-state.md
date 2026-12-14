# Administration state

Admin stores staff identity, agencies, grants, key metadata and agency-only configuration in its own database. Staff manage the shared funding records, opportunities, forms, links and publications in the Portal database using a restricted role. Better Auth owns the session. The authorized agency in the URL scopes each workspace. Changing agency clears record-dependent state. See [Administration scope](admin-scope.md).

## Funding and forms

- [Catalogue edits](admin-funding.md) submit the displayed revision. A stale save leaves the stored catalogue intact. Reload before retrying. Each opportunity belongs to the agency and references its applicable streams. A shared opportunity revision holds its dates, metadata and stream references.
- [Form publication](admin-forms.md) pins revisions and the selected link. Draft edits leave issued definitions intact. Publication commits in one Portal transaction. A failed write leaves the previous publication available.

## Explicit organization links

Authorized staff select a configured agreement or opportunity and search Portal organizations through the restricted database role. Only an explicit save commits the mapping. Cancel preserves the prior link. Unlink requires confirmation and leaves the organization and submitted evidence intact. Changing a link requires explicit republication for the new mapping. Portal independently checks membership and [subject access](portal-permissions.md).

## API keys

Root opens Access → API keys or the agency’s scoped list. Issue a key with a connection ID, copy its one-time token and close the dialog. Reload shows metadata only. Cancel revocation to retain access or confirm it to invalidate the token. Verify conflicts, invalid agency references, denial for staff, and rejection of revoked tokens against the [connection check](app-boundaries.md#http-api-v1).

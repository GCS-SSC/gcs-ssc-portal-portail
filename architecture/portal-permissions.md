# Portal permissions

These approved rules apply to both visible controls and local state commands. They demonstrate authorization behavior but provide no production security boundary.

## Current People and profile preview

The demo editor prototypes one access level per person, agreement, and subject for the agreement itself, its Claims, and its Forecasts. The fictional owner can assign or remove access. These in-memory selections drive the People table. In this session-only preview, the organization owner can invite a fictional person by name and simulate acceptance. Accepted members begin with No access for each agreement subject. The current owner can transfer ownership to an existing member after confirmation. This changes organization roles only. Record access and actions continue to use the independent workspace preview fixtures. Funding application permissions are deferred. The agreement-scoped grant rules below describe the existing full-Portal contract.

## Business grants

| Level | Allowed actions |
| --- | --- |
| Viewer | Read records and submitted history. |
| Contributor | Viewer actions, plus create, edit, and delete drafts and prepare information-request responses. |
| Manager | Contributor actions, plus submit and send information-request responses. Withdraw only while Submitted. |

- Application grants cover one organization and subject across opportunities.
- Agreement grants cover one organization, agreement, and subject.
- A submission bundle has one assigned subject shared by its ordered forms. Question types never determine access.
- Any grant on an agreement subject makes that agreement overview visible. Subjects without grants remain hidden.
- Organization switching changes the active record scope. Direct links cannot expose another organization's records or bypass a missing subject grant.

## Membership management

- Organization owners and admins manage profiles, membership, invitations, and grants.
- Membership roles confer no business access. Owners and admins require explicit subject grants themselves.
- New organizations begin with an owner membership and empty business records. They do not inherit another organization's grants or submissions.
- Invitations work locally and create or select a fictional persona by person ID. Acceptance switches to that intended persona; an accepted invitation cannot be replayed, including after removal.
- People and invitations store IDs and fictional names, with no email-address or password fields. Sign-in aliases are derived from person IDs at runtime. Registration collects a name; invitations collect a name or select an existing person. No email is sent.
- Removing membership also removes that person's grants for the organization. Membership changes preserve an organization owner.

Unit verification covers grant combinations, organization isolation, owner/admin access without grants, and agreement-subject visibility.

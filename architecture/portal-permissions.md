# Portal permissions

Portal authenticates through Better Auth. The server checks organization membership and the requested action through [shared authorization](adr-0007-common-authorization.md). Changing a URL or revealing a hidden control cannot grant access.

## Business grants

| Level | Allowed actions |
| --- | --- |
| Viewer | Read records and submitted history. |
| Contributor | Viewer actions, plus create, edit and cancel drafts. |
| Manager | Contributor actions, plus submit and send information-request responses. Withdraw only while Submitted. |

- Application grants cover one organization, agency and subject across opportunities in that agency.
- Agreement grants cover one organization, agency, agreement and subject.
- A submission bundle has one assigned subject shared by its ordered forms. Question types never determine access.
- Any grant on an agreement subject makes that agreement overview visible. A visible section link alone does not permit access to subject records.
- Organization switching changes the active record scope. Direct links cannot expose another organization's records or bypass a missing subject grant.

## Membership management

- The organization owner manages members, invitations and grants from [People and profile](portal-navigation.md#routes). Transfer ownership to an existing member to change who manages the organization. The former owner remains a member. Neither role grants business access.
- A new organization starts with its creator as owner and no inherited records or grants.
- Enter the recipient’s email and create an invitation link. The recipient signs in with the matching account and accepts the invitation to join as a member. The link expires after seven days. Reissuing revokes the previous pending link. Used, revoked and expired links cannot grant membership.
- Removing membership also removes that person's grants for the organization. Membership changes preserve an organization owner.

Verify grant combinations, organization isolation, owner access without grants and agreement-subject visibility. The earlier design allowed a separate organization administrator. The current membership roles are owner and member.

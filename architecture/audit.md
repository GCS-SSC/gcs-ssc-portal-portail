# Production audit and access logs

The implementation request adopts the GCS-SSC evidence model. Each app owns its database migrations, evidence audience and authorization. The shared package owns PostgreSQL row capture and the PostgreSQL execution adapter. Automated verification uses fictional records in disposable databases.

[ADR 0006](adr-0006-shared-kysely-audit-runtime.md) defines the approved Kysely driver migration and the cross-app adoption checks. The sections below describe the current production runtime.

## Acceptance cases

- A signed-in Portal owner enters People and profile and changes membership. The committed change records the organization, member key, old and new role and verified actor. Cancellation, denial and a failed or rolled-back change leave no committed row event. Reloading the page or retrying the action does not synthesize evidence for a no-op.
- An authorized Admin user publishes to a linked organization. Admin owns its publication evidence, and Portal owns its publication row evidence. The same request ID correlates writes across the restricted publisher connection. A retry records only new committed changes.
- An Admin root user enters Audit or Access Log directly or through the production Admin shell. The root user can filter, paginate and inspect permitted details, then dismiss the detail and return focus to the selected row. Anonymous and non-root users receive no evidence. Portal exposes neither reader. Empty filters, zero results, database failure, retry, and reload must work in English and French at narrow and wide widths.
- Audit history records committed changes. Access history also records observed query failures and confirmed rollbacks. Unacknowledged commits retain an unknown outcome. Credentials, answer bodies, attachment metadata, query arguments, and result rows stay out of access evidence.

## Row capture

Each app installs the same versioned PostgreSQL migration and registers explicit table policies. Keys and safe captured fields are supplied separately. The trigger stores both the prior and next audience where a row moves between scopes. Portal resolves export and follow-up ownership through the owning submission at capture time. Updates store changed allowlisted values. Numeric keys and captured values use exact decimal strings. Statement rollback removes its evidence together with the row change. Runtime roles can perform their granted business writes without write access to the audit schema. The restricted publisher has no audit read grant. Database-origin records carry the database login where no verified application identity is set.

## Access capture and readers

- Each production app's PostgreSQL client observes its SQL execution, including Better Auth and Admin's restricted Portal connection. The accepted SQL surfaces use promise or callback execution. Query evidence contains the operation keyword, database target, timing, row count and independent query and transaction outcomes. Statements, parameters and results are excluded.
- Nitro supplies a request ID and response lifecycle. After the server verifies identity, queries carry the user or integration key identifier. Pre-authentication work is anonymous. A worker query can lack a request ID and application actor. Change events still record the PostgreSQL login.
- Each process queues up to 2,000 events with UUID event IDs. A bounded background flush writes up to 100 eligible events at a time to the independent access database. Open HTTP responses and checked-out transactions defer persistence. Outages, overflow and process loss can leave gaps. Rows are visible after a flush.
- Fresh Admin and Portal databases store row event IDs, access event IDs and app-generated request IDs as UUIDs. Actor IDs and business record keys use their owning contracts. Request correlation spans independent databases, so those columns have no foreign keys. Both readers paginate by timestamp and UUID.
- Admin shows separate Audit and Access Log pages. The source filter selects the owner database for Audit and the executing app for Access Log. Access details identify the database target. Each page uses a GC Design System table with a Filters button, applied-filter count, cursor navigation and a read-only detail dialog. Escape or Cancel closes the filter dialog without applying changes. The first reader policy is root-only for both source apps. Scoped reader grants and separate input visibility require an explicit policy before exposing evidence to other roles.
- Search and filters run before cursor pagination. Search matches literal text in identifiers and event metadata. It excludes captured change values. Dates are inclusive UTC calendar days. Invalid dates, reversed ranges and malformed request IDs return a validation error. Cancel preserves the applied filters.
- Runtime grants make change and access evidence append-only for application roles. Owners can run `SELECT audit.expire_events()` hourly in each database. Each call deletes at most 1,000 expired events, with defaults of 365 days for changes and 30 days for access. Schedule this operation with the deployment's database maintenance runner. Use a reviewed retention interval where it differs from these defaults.


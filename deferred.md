# Deferred work

This backlog records pending host work and form designer follow-ups. The approved [initial integration scope](architecture/gcs-integration-flow.md) includes current-state sync, verified links, financial receipts, and Funding Intake.

## GCS-SSC host and SDK

GCS publishes complete Opportunity and Agreement snapshots and imports Claim, Forecast, and Intake receipts through the scoped integration API. The connector retains staged evidence while delivery is pending. [Current exchange](architecture/gcs-integration-flow.md).

| Capability | Remaining work |
| --- | --- |
| Paged context publication and recovery | Accept larger complete snapshots and additional host record types. Add a recovery contract if the durable submission cursor expires. |
| Verified Proponent links | Add scoped GCS candidate search and link commands with agency-wide uniqueness and audited correction. |
| Financial status and return pickup | Expose the Portal-visible submission state and revision. Atomically reserve a return for a proponent before enabling edits. A racing staff withdrawal or stale revision resolves to an explicit conflict. Publishing a correction keeps the earlier evidence and targets the same source submission. |
| Information requests and attachments | Project external threads and eligible attachments for the exact agreement record and linked proponent. Accept a reply to a specific question with replay protection. Keep internal notes and files private. Define native record attachment transfer separately from replies and upload-question answers. |
| General agreement forms | Keep submitted evidence in GCS extension-owned storage. Add a GCS view for this evidence in a later release. |
| Funding Intake | Complete the Portal exchange for applicant Requests, attachments, returns, and resubmissions. [Intake lifecycle](architecture/gcs-integration-flow.md#review-and-revise-a-funding-application). |

## Form designer parity

The approved designer scope is tracked in the [form designer decisions](architecture/admin-form-designer-proposals.md). Carry these items forward when their contracts are approved.

| Feature | Remaining design |
| --- | --- |
| Rating, ranking, and scales | Support rating, keyboard-accessible ranking, Likert, NPS, slider and constant-sum questions. Define answer formats, available scales and validation. |
| Repeat enhancements | Add nested repeat authoring, minimum instance counts and repeating blocks driven by an earlier selection. |
| Dynamic prompts and choices | Insert previous answers into a prompt and filter choices based on prior selections using stable references. Define how clearing a source affects downstream answers. |
| Quotas and embedded metadata | Enforce response quotas atomically and define how authored context, such as invitation cohorts, becomes an input to rules. |
| Templates and duplication | Add reusable templates and copy actions for forms, pages and fields. Allocate new identities and preserve valid references. |
| Author accessibility checker | Add an author-facing check for issues such as missing accessible labels and descriptions and hard-to-navigate structures. Accessible rendering and navigation apply to current features. |
| File storage and retention | Decide production byte storage, residency, scanning, access, retention, deletion and restore for attachments and answers. Submission evidence keeps attachment metadata independently of that policy. |

## GCDS currency input

The currency control currently sets the native input value on blur when localized formatting produces the same reactive value as the previous edit. Verify whether the supported GCDS input API can synchronize that case directly. Remove the native write only after a browser test proves repeated equivalent edits still normalize on blur.

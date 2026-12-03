# Deferred work

This backlog records pending host work and form designer follow-ups. The approved [initial integration scope](architecture/gcs-integration-flow.md) includes current-state sync, verified links, financial receipts, and Funding Intake.

## GCS-SSC host and SDK

The Portal and Admin implementation targets the capabilities below. The descriptions below identify pending work. The extension retains staged evidence when a required capability is unavailable. [Implementation plan](architecture/implementation-plan.md).

| Capability | Contract for the future host |
| --- | --- |
| Scoped context projection | Implement the proposed `projectPortalAgencyContextV1` capability for authorized agency snapshots. Include approved program and Stream context, agreements, proponents, budget and balance revisions, Stream field definitions, and funding opportunities with stable source identities and retirement markers. Honor host visibility and return only Portal-facing fields. |
| Agreement Submissions receipt | Expose the existing Claim and Forecast receipt through the public extension SDK with scoped service authority. Verify the linked agreement, proponent, Stream, active assignment, and caller under the host write transaction. First receipt creates the Submission and native draft together. Exact replay returns the stored result. Corrections update the same linked draft. |
| Financial status and return pickup | Expose the Portal-visible submission state and revision. Atomically reserve a return for a proponent before enabling edits. A racing staff withdrawal or stale revision resolves to an explicit conflict. Publishing a correction keeps the earlier evidence and targets the same source submission. |
| Information requests and attachments | Project external threads and eligible attachments for the exact agreement record and linked proponent. Accept a reply to a specific question with replay protection. Keep internal notes and files private. Define native record attachment transfer separately from replies and upload-question answers. |
| General agreement forms | Keep submitted evidence in GCS extension-owned storage. Add a GCS view for this evidence in a later release. |
| Funding Intake | Initial release. Import linked applications through the native Intake operation and add protected Submitted status, Requests, return and resubmission, and History. See the [Intake contract](architecture/gcs-integration-flow.md#import-native-casework). |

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

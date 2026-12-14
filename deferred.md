# Deferred work

## External exchange

The manual-only decision supersedes the earlier [integration requirements](architecture/implementation-evidence.md). External catalogue synchronization, verified external identities, native Intake, Claim and Forecast imports, acknowledgments, shared badges, reviewer exchanges and attachment transfer are deferred. Neither app requires a host or SDK. The [connection check](architecture/app-boundaries.md#http-api-v1) grants no business access.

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

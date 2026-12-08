# ADR 0005. Use one endpoint for final Portal submissions

## Context

Claims, forecasts, funding applications, and other forms enter through different Portal workspaces. A submission prerequisite can span those workspaces. For example, an organization may need to submit one form before it can submit a separate form.

## Decision

Use `POST /v1/business/organizations/:organizationId/submissions/:draftId` for every final Portal submission. Portal resolves and authorizes the requested scope and checks it against the persisted draft. The shared transaction validates the reviewed draft, saves the submission or correction, writes the immutable export, and advances the draft to its submitted revision.

Enforce future cross-form prerequisites in that transaction, after review validation and before any submission or correction write. Use the authorized scope and persisted submission evidence when evaluating a rule. An exact replay returns the existing receipt before prerequisite evaluation. This preserves recovery when a submission commits but the response is lost.

## Consequences

Each workspace keeps its own draft and review journey and sends the final write through the same endpoint. Portal owns the submission decision and its evidence. Admin owns publication, and the GCS extension consumes the resulting export through the Admin integration API.

Prerequisite rules are future work. A required organization form will apply to the submission types the editor selects for that organization and publishing agency. The [organization form publishing proposal](organization-form-publication.md) tracks the submission evidence needed to satisfy the rule.

## Verification

The production runtime suite covers all four subjects, authorization denial, stale reviews, corrections, and receipt replay against disposable PostgreSQL. Browser journeys cover the existing review and receipt screens. See the [Portal submission contract](portal-state.md#production-submission-lifecycle) and [verification commands](verification.md).

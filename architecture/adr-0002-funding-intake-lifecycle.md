# ADR 0002. Keep Funding Application revisions on one Intake

Accepted 2026-12-03.

## Context

The initial integration must import Funding Applications and let staff request information or return an application. Reviewers need a working copy, a record of what the applicant originally sent, and prior versions after a return.

## Decision

Import one application into one native Intake in the owning agency's protected, read-only Submitted status. Keep manual creation in Draft. Use immutable source identity and export evidence for exact retry checks. Apply authorized Portal resubmissions to the same Intake and move it back to Submitted, with prior versions in History.

Share the Claims Additional component through Common and render pinned application definitions in Intake. Add renderers for Portal-only fields within the review workspace. Allow staff edits only in authorized writable states. Use explicit request and return actions for Submitted and reuse common Requests and History facilities across submission types.

## Consequences

The host must enforce status and assignment permissions on writes and distinguish a legitimate revision from a conflicting replay. Staff can review the original and earlier versions after a revision. The working application can evolve in writable states while the original export stays intact. See the [Intake import and workspace contract](gcs-integration-flow.md#import-native-casework).

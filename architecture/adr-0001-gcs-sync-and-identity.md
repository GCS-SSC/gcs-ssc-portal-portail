# ADR 0001. Recover GCS context by reconciling current state

Accepted 2026-12-03.

## Context

An agency can start using Portal years after it starts using GCS. It can also disable the extension while GCS records change and Portal submissions accumulate. Existing Portal organizations need to be matched to existing GCS proponents before agreements are visible or casework is imported.

## Decision

Use a full authorized agency snapshot on initial enablement and reconcile current state on re-enable or staff request. Live changes keep that state current. Stable source IDs and revisions support repeat delivery. Confirm absence against a complete scan before retiring a record. Pull applicant submissions through the durable Admin feed and recover outstanding items by stable ID if the saved feed position expires.

Keep organization verification explicit and agency-scoped. Staff verify from GCS, and Portal Admin owns the stored link. Corrections are audited and earlier submissions retain their original identity.

## Consequences

The host needs an authorized snapshot capability and the extension needs durable progress and receipt state. Admin needs a way to recognize a completed snapshot and recover outstanding submissions. Agencies can recover eligible current records without replaying every historical GCS event. See the [integration flow](gcs-integration-flow.md#first-enablement-and-recovery).

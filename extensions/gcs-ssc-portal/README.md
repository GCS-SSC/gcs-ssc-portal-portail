# GCS–SSC Portal extension

Load this package as a GCS–SSC host extension. The host supplies a compatible `@gcs-ssc/extensions` version in the `0.4.x` line. The package checks target the installed `0.4.0` pin. Enable the extension for the GCS Agency and let the host apply its migrations. Enable the host's level 1 queue to pull exports.

Set the server-only `GCS_SSC_PORTAL_CONNECTIONS` environment variable to a JSON array. Each entry needs `hostAgencyId`, Admin `agencyId`, Admin `connectionId`, `origin`, and `token`. Issue the token for that exact Admin Agency and connection. The worker uses `submissions:read` and `submissions:ack`. Keep the connection ID bound to the same Admin source and GCS Agency when rotating its token. Use HTTPS outside local development.

## Host routes

- `GET /api/extensions/gcs-ssc-portal/agencies/<agencyId>/status` reports recent delivery outcomes, retryable reasons, and acknowledgments. The host checks Agency Manager authority. The response contains delivery metadata.
- `POST /api/extensions/gcs-ssc-portal/agencies/<agencyId>/publish-context` sends the agency snapshot when the host implements `projectPortalAgencyContextV1` on its authorized transaction context. Supply `{connectionId,batchId}`. The host supplies the source revision. The current SDK returns an explicit unavailable response. Use an agency-wide connection and a `context:write` grant.
- `POST /api/extensions/gcs-ssc-portal/agencies/<agencyId>/opportunities/<opportunityId>/publish-context` sends one active Funding Opportunity to Admin. Supply `{connectionId,batchId,sourceRevision}` and use a connection with `context:write` and the matching native `opportunityId`. The host checks Program update authority for that opportunity. Use a dedicated Admin connection because each batch replaces the source snapshot for its connection. Opportunity bounds preserve the published UTC dates and times.

## Delivery and recovery

The worker commits each immutable export and its item rows before processing. It acknowledges general agreement and funding evidence after commit. The retained export includes attachment metadata supplied by Admin.

Claim, Forecast, pickup, and reply evidence stay eligible for retry when the SDK lacks the linked Agreement Submission operations. The worker keeps these outcomes pending locally and delays the Admin acknowledgment. It checks the exact export and live link again before a future host write. A linked native receipt and the extension outcome commit together, then the worker sends the Admin acknowledgment. It retries a lost acknowledgment with the same payload and IDs. A permanently unmapped export can receive a blocked acknowledgment.

The pinned host can project one funding opportunity through scoped dispatch. Full Agency context export, the general agreement form view, and native Intake creation are deferred.

When the host exposes financial follow-up projection, the queue reads external Requests and return history for acknowledged Claim and Forecast receipts. It publishes events through the current Admin link and revision fence. Stable command IDs make retries safe after an acknowledgment is lost.

## Verify the package

Obtain a package archive from the installed public SDK build. From this package directory, run `bash tests/package-contract.sh /path/to/gcs-ssc-extensions-0.4.0.tgz`. The script installs dependencies in a temporary directory, checks types, and runs package tests against the supplied SDK.

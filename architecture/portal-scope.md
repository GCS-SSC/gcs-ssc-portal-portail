# Portal scope

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

The user approved the standalone Portal UX demo. This document records requirements; source and verification establish delivery status.

On 2026-11-11, the user additionally approved Administration form development and explicit Portal-organization/internal-GCS-organization linking. [Administration scope](admin-scope.md) owns that later amendment. It supersedes the original Administration placeholder and form-authoring deferral for those Administration tasks; the Portal requirements and other exclusions remain. [Delivery status](delivery-status.md) separates verified results from unfinished coverage.

## Journeys

- Home lists memberships so applicants can open or switch organizations. The organization overview shows draft submissions, recent activity and entry points to Agreements and Funding. Notifications shows actionable information requests.
- Agreements supports search, overview, financial context, available forms, and submission history grouped by assigned subject.
- Funding supports opportunity discovery, eligibility requirements, deadlines, Start or Continue application, and application history. Closed opportunities retain readable submissions and block new applications and submission.
- Organizations supports simulated registration and sign-in, organization creation and switching, profile editing, people, local invitations, and scoped grants. Invitations work locally; identity email addresses and passwords are not stored.
- Submission workspaces support ordered forms, progress, Save draft, review, Submit, receipt, read-only submitted answers, status history, and information-request responses.
- Fixtures cover two organizations, several agreements and opportunities, multiple personas, and empty, draft, review, follow-up, completed, and withdrawn scenarios.

## Delivery stages

1. Shell, localization, and organization access.
2. Agreement and funding lists and details.
3. Configurable forms and financial fields.
4. Submission lifecycle and follow-up.
5. Integration polish and complete journey verification.

Each stage must preserve independent static generation for both apps. The final review checks both languages, keyboard and focus, narrow financial entry, history, reset, direct entry, reload, and static hosting without application APIs.

## Boundaries

- Portal owns its GCDS shell, English and French interface, fictional fixtures, browser-safe models, and local state.
- The original Portal-only plan deferred Administration and form authoring. The [Administration scope](admin-scope.md) supersedes that placeholder and owns the approved Admin journey. Reviewer controls, authentication services, server routes, APIs, database connections, and external integrations remain deferred.
- The approved login reference is the sibling `gcs-ssc-portal` page, including its top bar and spacing. Signed-in design combines suitable GCDS sibling patterns with GOV.UK funding discovery patterns.
- Claims and Forecasts are agreement-scoped submissions with dedicated routes and subject grants. Agreement setup supplies their fiscal context. The shared renderer supports Claim and Forecast financial fields and renders optional custom questions within each workflow. [Agreement financial submissions](portal-forms.md#agreement-financial-submissions)
- The sibling `gcs-ssc` is a future extension or API integration point. See [App boundaries](app-boundaries.md).

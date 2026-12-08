# ADR 0003. Preserve the approved Portal UI and share its composition

Accepted 2026-12-03.

## Context

The Portal UI was approved at commit `4dcf84b5bd0419f3671000bcf1c530208ca9fadf`. Connecting it to the production routes replaced layouts and removed controls. The UI tuning requested during that work applied to Administration.

## Decision

Use that commit as the Portal presentation reference. Preserve its layouts, navigation, hierarchy, and interaction states while wiring authorized data to its SFCs. Obtain explicit approval for a Portal layout or interaction change. A database field that has not been published may produce a localized empty state in the existing control or tab.

Keep app-specific shells and data controllers. Use the shared sign-in, breadcrumbs, catalogue browse and result SFCs at their owning views. The approved Stakeholder Portal directory is the Home reference for organization switching. The organization overview retains the original tasks and activity presentation. The Admin funding path reuses the catalogue for all programs in the selected agency, streams inside the program disclosure, and agreements and opportunities within a stream.

Seed both apps through the development launcher. Keep persona credentials limited to the seeded local dev flow. Exercise both sign-ins and their permissions against the seeded databases. Production build verification also checks the absence of the picker.

## Verification

The composition lint checks the required shared components, breadcrumb slot, organization directory, persona picker placement, visible checkbox labels, and the native catalogue search form. Browser journeys check catalogue search and filtering, disclosure and breadcrumb navigation, the four Portal opportunity filter groups and six tabs, organization switching, and populated and empty data states. Compare the assembled views with the approved reference in a real browser for layout changes. Verify both languages and desktop and narrow screens. Use the [verification commands](verification.md) and [UI conventions](ui-conventions.md).

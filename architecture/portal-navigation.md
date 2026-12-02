# Portal navigation

The rebuild serves `/`, `/home`, `/agreements`, `/notifications`, `/people-and-profile`, `/funding`, and seeded agreement, claim, and forecast pages as static files. It also generates the preview index at `/preview/journey`. Sign-in opens Home, and direct entry uses the default fictional identity. Legacy agreement query links redirect to the corresponding record page. The following table describes the approved routes for the full Portal and the mock application route.

- The journey map groups Funding into discovery, application and return paths. Its funding state index links to catalogue and history empty states, denied access, unavailable and closed opportunities, application validation, save and submit errors, storage notices, review, receipt and read-only examples. Funding pages use the same preview switcher as Agreements. Explicit application workspace previews use fictional responses and session-local actions.

- The GCDS Funding submenu links to **Funding opportunities** at `/funding` and **Your applications** at `/funding/applications`. The former `?view=applications` link redirects to the applications page.
- The catalogue page owns search, filter and URL state. `CatalogueSearchSidebar.vue` renders the filter controls and count, and `CatalogueResult.vue` renders each opportunity. The catalogue filters opportunities as you type. Keyword, applicant, location, funding organization, maximum award band and sort selections live in the query. Detail sections also use the query and preserve the catalogue selections for the return link.
- Seeded detail and application URLs are generated as static files. Closed opportunities show their deadlines and link to existing applications when available. The simulated designer-authored examples use the same Funding detail and application routes. Opportunity details show the active fictional applicant organization and the demo date used for eligibility.

## Design preview

- The shared layout shows a floating **Preview state** control with a Journey map link. On pages declaring `designPreview` in Nuxt page metadata, the control also shows the state selector. The page owns its choices and fixture overrides. The selector preserves language and writes the selected fixture to `?preview=`; it never changes the signed-in demo identity.
- The Agreements catalogue uses the shared search sidebar and result components. Search matches agreement details, and filters group the records by program, stream, and funding organization. The filter groups start collapsed. Results show the reference and agreement value. Agreements offers the populated list, no search results, none assigned, and subject access required. An unknown agreement link returns to the list. The detail route has its own preview options and retains the current record when switching. Clear search returns the no-results fixture to the populated list. Assignment and access notices are simulated. The recovery links use the implemented Home and Agreements routes.
- Agreement detail previews Work, Profile, Viewer read only, Contributor limited actions, Partial subject access, No claims yet, and Inaccessible agreement. The agreement route opens Profile by default. Select Claims or Forecasts to open that subject’s list on the same record route. Both lists show draft or submission actions appropriate to the selected demo access. Claim history identifies records by precomputed six-character uppercase Sqids with a `1-` prefix and includes both reporting months and the parenthesized fiscal year in each title. Forecast history titles use a Sqids ID, fiscal year, and version. Exact reporting dates appear below. The inaccessible view shows the access notice and uses the shared breadcrumb for navigation. Claim actions open the claim workspace. Forecast actions open the forecast workspace. Budget Submissions remains a visual label. Other Forms opens the fictional progress check-in from the Community connections agreement. [Figma Agreement states](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3470-38222)
- The [Figma Claim page](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3502-50068) has an agreement-scoped workspace at `/agreements/:id/claims`. Start a claim opens Progress, the first step of a blank draft. Home records, claim history, and the claim request link to the corresponding preview with the record ID in `?claim=`. Claim preview options cover draft, correction, review, receipt, read-only answers, information requests, withdrawal, and versioned review and resubmission. The primary Claim and Forecast receipts show the simulated confirmation followed by Status history and withdrawal controls. Captured additional questions and status history are sections reused across record previews. The shell adds the parent agreement to the breadcrumb trail.
- Claim fixture selection and sample identities live in `portal/app/preview/claim.ts`. In-workspace controls carry local edits between mock steps. Choosing a preview or reopening the route restores its fixture. Saves, attachments, submission and withdrawals are simulated in memory. Open Claim and Forecast conversations accept additional simulated replies after sending. Withdrawal previews open a native confirmation dialog with cancel, Escape, and a simulated withdrawn outcome.
- The [Forecast designs](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3502-50067) use the agreement-scoped workspace at `/agreements/:id/forecasts`. Preview states cover the main design flow with quarterly amounts, project details, validation, review, receipts, submitted answers, resuming drafts with their original budget options and amounts, messages, withdrawal, and versioned revisions. The agreement sidebar opens the matching Manager, Contributor, or read-only example. Editing, saves, attachments, and submissions are simulated in memory.
- Home task links open Agreements, a Funding preview placeholder, and People and profile. The journey map links to those destinations, Notifications, Profile, People, Invitations, Transfer ownership, the permission editor, and the selected agreement’s Profile, Communications and Revisions.
- The journey map connects Home to the first two desktop columns, People and Profile and Other. The selected agreement connects to the Claims and Forecasts columns. Other includes Funding and Notifications. The map links the entry pages to the primary Claim and Forecast paths, starting with each subject’s list, including representative branches and an expandable index of all preview states. Links preserve interface language and use the agreement selected on the map or carried from the originating page.
- To remove the review tool, remove the layout switcher, journey map route and preview context bindings, page metadata and fixture overrides, and the preview modules. Keep the underlying list, search, notice, and overview views. [Figma Agreements states](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3470-39271)

## Agreement communications

- The agreement sidebar opens Communications for the selected agreement. The searchable table lists the subject, topic, status, and last message date. Pending conversations come first, with newest activity first within each status. Contributor previews can prepare replies, and Viewer previews can read conversation history. The separate Revisions sidebar view gives Managers a table of returned submissions with links to the revision workflow.
- Links opened from Communications or Revisions offer a return link to the originating view on the same agreement. Communications stays available after a reply clears an item from Notifications.

## Notifications

- The signed-in top navigation links to `/notifications`. Its badge counts pending fixture requests, and the page lists the same requests across subjects.
- A successful simulated reply clears the associated pending notification for the current demo session. Draft saves and opening a request keep it pending. Other Forms and Budget Submissions retain simulated request dialogs until those workspaces exist.

## People and profile

- The signed-in header links to `/people-and-profile`. Profile shows the active fictional identity, and organization membership role, with a link to agreement permissions. People opens at `?section=people`. The owner uses Edit in the People table to open a person’s editor below it. Save and Cancel close the editor in place. The journey map can preload the editor with `?section=people&person=:id`. Other demo personas get the read-only table.
- People selects an agreement through `?agreement=:id`. The editor identifies the selected agreement, and its selections cover the agreement itself, all its claims, and all its forecasts respectively. Simulated saves update the permissions table for the current session. Reset demo restores the original fixtures. Claim and Forecast workspace permissions continue to come from their design previews.
- The Settings sidebar opens Invitations at `?section=invitations` and Transfer ownership at `?section=ownership`. Transfer ownership shows the current owner. From these views the owner can create a name-only invitation, simulate its acceptance, or confirm a transfer to an existing member. Acceptance signs in as the new member for the current session. Transfer makes the former owner a member and leaves business permissions intact. Reset demo restores Alex as owner and clears invitations.

## Breadcrumbs

- Use the shared `DemoBreadcrumbs` SFC in the Portal layout for views with a parent. Render the trail in the header’s `breadcrumb` slot before the main landmark so the skip link bypasses it, following the [published Basic page markup](https://github.com/cds-snc/gcds-examples/blob/main/templates/english/basic/basic-page-template.html). Use the [GCDS Basic page template](https://design-system.canada.ca/en/page-templates/basic/) as the reference for spacing above the trail. Leave space between the trail and the page heading following the Canada.ca account page reference.
- Start at Portal Home and link to each parent in order. Exclude the current page and preserve the active language in each link. Home and sign-in have no trail.
- Keep the trail consistent across list, empty, and error states at the same level. Agreements shows Home. An agreement overview shows Home › Agreements.
- Include the same trail in new or updated Figma frames. Use the [Agreements list](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3288-30945), [empty results](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3288-35451), and [agreement overview](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3288-34657) as references.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Simulated sign-in using the approved GCS login composition. |
| `/register` | Simulated account registration. |
| `/home` | Current organization's tasks, drafts, and activity. |
| `/notifications` | Pending requests across agreement subjects. |
| `/agreements` and `/agreements/:id` | Search and agreement overview with subject sections. |
| `/agreements/:id/forms/:formId` | Open a published designer-authored agreement form. The Community connections check-in is seeded. |
| `/agreements/:id/claims` | Static Claim workspace mockups for the selected agreement. |
| `/agreements/:id/forecasts` | Static Forecast workspace mockups for the selected agreement. |
| `/preview/journey` | Preview index with links to Portal journeys and individual mock states. |
| `/funding` and `/funding/:id` | Opportunity catalogue and requirements. |
| `/funding/applications` | Searchable application catalogue for the current demo person. Results link by application ID and title and show the opportunity and status below. The default persona has ten example applications, including archived calls linked from history. The mock ID uses a stable six-character reference prefixed by `1-`. |
| `/funding/:id/apply` | Static application editor, review, receipt, and read-only answers for a seeded opportunity. |
| `/submissions/:id` | Ordered forms, review, receipt, requests, and read-only history. |
| `/organizations` and `/organizations/new` | Organization selection and creation. |
| `/organizations/:organizationId/settings` | Profile, people, invitations, and scoped grants. |
| `/invitations/:id` | Local invitation acceptance. |

- Business links carry `?organization=<id>` so direct entry can restore an authorized organization. The shell restores only a current persona's membership context.
- `lang=en` or `lang=fr` selects the interface language. Locale links preserve the current path, organization query, unrelated query values, and hash.

## Approved navigation contract for the full Portal

- Sign-in uses the approved sibling GCS login composition. The account flow identifies all sign-in and registration as simulated.
- Signed-in navigation separates Home, Agreements, Funding, and Organizations. Agreement sections group available forms and history by assigned subject.
- Agreement details retain the full reference, title, description and financial values before granted subject groups. Each subject keeps its access level, available templates and Create actions, then nested submission history. History record titles use H5 beneath the H4 history heading; ungranted subjects remain hidden and Viewer access remains read only.
- Funding opens with an Opportunities section, catalogue search and availability filtering. An early Your applications link targets `#applications-heading` below the catalogue; the empty history links back to `#opportunities-heading`. These in-page links retain query context and focus their headings. Application rows lead with the opportunity name; localized updated dates precede secondary full record IDs. IDs and record routes remain unchanged.
- Opportunity details lead with the translated title and availability. Deadline and the existing Start or Continue application action precede secondary maximum funding in the narrow layout; eligibility, ordered form requirements and application history remain visible. Closed opportunities explain why submission is unavailable.
- Closed opportunity details describe historical application requirements. Existing drafts use View draft rather than a preparation action; submitted answers and history stay readable.
- The shared shell identifies the organization. Submission headers retain the linked agreement/opportunity name, agreement reference when present, bundle title, subject, and access level. Status sits beside the official GCDS Details disclosure, which holds the full record ID, full grant scope, and saved time. Receipts label the same stable record ID.
- Ordered form navigation keeps every configured title and its readiness visible, followed by Review. Narrow layouts wrap these links with a 44px minimum height and omit the duplicate aggregate readiness count. The selected form and Review retain their native form boundaries and heading focus targets.
- Review's ordered Summary keeps its real mounted H3 destinations before opening the selected editor. Edit/Previous/Continue still focus the editor H2. The editor's local correction links use safe mounted destinations associated with full question/row/budget/period identity, then focus their current invalid control or honest group/H2 fallback. Only explicit link activation starts bounded focus; correction, locale updates and cancelled attempts do not steal focus or change form order.
- Information requests precede immutable original answers. Respond links include `#requests-heading`; after the requested record renders, focus moves to that named heading. Respond and the visible request/answer/history section links have a 44px minimum clickable height. Original answers and status history retain their own in-page links.
- Organization settings keep the active organization in the shell, with brief local-save guidance before the profile. Early People and Permissions links target `#people-heading` and `#permissions-heading`, retain query/locale context and focus their mounted H2s. Permissions is visible only to owners/admins with the matching management section; People remains available to members. Both links wrap naturally with a 44px minimum clickable height. Profile edits and grant selections survive same-record hash/locale changes. The membership/business-access distinction sits beside Person, followed by scope/role facts at those controls. Person, scope, and subject selections expose their complete localized option labels through official Select hints without saving the selection.
- Organization context survives navigation and locale changes. Record identity belongs in the URL; browser Back and Forward restore the selected record and section.
- Route changes reset record-specific selection and validation. Same-record language changes retain draft answers. Ordinary internal header clicks use Vue Router so the submission's unsaved-change confirmation also covers header navigation; hrefs and native modified-click behavior remain available.
- Dirty submission answers, attachment selections, and follow-up response edits prompt before leaving. Cancelling keeps the persona and edits. Sign-out commits only after successful navigation to sign-in. Confirmed Reset restores the examples and returns to sign-in without a second stale discard prompt.
- Native reload and external navigation use a browser-controlled `beforeunload` warning only while the workspace is dirty. Save and unmount remove that listener. Browser wording and warning availability follow browser rules; this is not autosave.
- Mobile navigation closes through the official component's focus-out behavior: internal navigation and sign-out hand focus to the main landmark before changing the route or account. Escape retains the component's menu-button focus behavior; the shell and page are not remounted to close the menu.

## Section-link behavior

- An early Forms and submissions link follows the accessible agreement H1 and targets the subject-collection H2 at `#forms-heading`. It retains path/query context and wraps with a 44px minimum clickable height. Financial context remains before granted subject groups.
- Agreement, Funding, and Settings retain mounted-H2 hash/direct-entry/Back/Forward handling. Local capture-phase guards request heading focus for ordinary repeated activation when the selected hash is unchanged. Modified/non-primary, download, and non-self-targeted activations retain native handling; an already-cancelled activation remains cancelled. The guard neither cancels navigation nor changes the URL, and makes no claim about a future later-bubble cancellation handler.
- Existing locale/query handling, first activation, permissions, record identity, profile drafts, and grant selections remain. Settings keeps Permissions conditional on its management section. Both Funding section links, Your applications and the empty-history Find funding return, use the scoped 44px minimum-height treatment. Built verification must measure both clickable rectangles, wrapping, and the added H1-to-search/search-position geometry.

## Static entry

- Portal uses `ssr: false` and `nuxt generate`. No application server or API is required after generation.
- `portal/nuxt.config.ts` derives agreement and claim prerender entries from the fictional agreement fixtures. The current rebuild generates Home, Agreements, each seeded agreement overview and its Claim and Forecast workspaces, plus the journey map. Nuxt also generates the root entry.
- Browser-created records cannot have generated HTML ahead of time. The static host must serve existing files first and fall back to the generated SPA entry for application routes.
- A reload on a browser-created record restores it from local state after the SPA loads. Missing, reset, or inaccessible records need an explicit recovery view.
- Administration and Portal each publish their own `.output/public/` directory at an independent origin root. Directory names do not imply URL prefixes.

The route table matches the implemented page tree. Browser verification must cover direct entry and reload on both seeded and locally created records; generated entries alone do not prove host fallback behavior.

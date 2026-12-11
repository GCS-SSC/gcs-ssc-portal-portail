# Portal navigation

## Choose an organization

The requested Stakeholder Portal reference places one bordered panel per organization on the signed-in landing page. Portal Home (`/home`) uses that composition with the membership name, role, management link and an Open organization action. The current membership list provides identity and role. The organization overview (`/organization-overview?organization=<id>`) provides Agreements, Funding, People and profile, drafts and recent activity using the existing scoped APIs.

| Actor and starting state | Entry and transitions | Result and exits |
| --- | --- | --- |
| Signed-in member with one or more memberships | Sign in or follow Home from an internal page. Open an organization by mouse or keyboard, or follow its management link. | The overview or profile carries the selected organization in the URL. Reload and language changes keep it. Home clears the selection and allows choosing another organization. No records are written. |
| Signed-in applicant with no memberships or creating another organization | Follow Create an organization from Home. Submit the existing name form or cancel. | Success creates a membership and opens its overview. Cancel returns to the directory without a write. Validation or a failed save stays on the form for retry. |
| Signed-in member opening an unavailable overview or unable to load memberships | Open an invalid or inaccessible organization URL, or retry after a directory load failure. | Unavailable links return to Home. A failed list read offers retry. The server retains authorization for every organization read and write. |

The desktop Home header centers Sign out in the navigation bar. GC Design System Top Navigation 1.7.0 aligns its menu containers to the bottom and exposes no alignment part for that row. Home supplies the bottom spacing for its account-only menu. The browser check compares the rendered button and bar centers.

Run `bun run test:e2e portal-layouts.spec.ts -g "switches organizations"` against the built Portal with multiple memberships, in English and French, at desktop and 320px widths. Run `applicant-journeys.spec.ts` with the same harness for empty, cancel and create. Check direct entry, reload, keyboard focus and Home from a scoped page. Existing PostgreSQL-backed tests cover membership scope and organization creation. The selection is a link to an existing authorized resource and introduces no independent unit logic.

## Public Portal landing

The requested Stakeholder Portal design is the reference for the public root. Visitors can start registration, sign in, or read how to join an existing organization. The three onboarding steps appear in a row on desktop and stack on narrow screens. Signed-in applicants can open their organization directory from the primary action. The signed-in directory remains at `/home`.

The registration and sign-in links open the existing access shell at `/?mode=signup` and `/?mode=signin`. The language toggle retains the mode. Back returns to the landing page. Invitation links retain their existing destination and sign-out opens the sign-in mode. The landing page performs no writes. The built browser journey exercises keyboard registration entry, Back, sign-in, both languages, and the desktop and narrow layouts.

## Production UI reference

- Commit `4dcf84b5bd0419f3671000bcf1c530208ca9fadf` owns the approved Portal presentation. Use its route layouts and reusable SFCs with authorized Portal data. The static mock data and simulated mutations are examples for verification.
- Keep the Nuxt layout as the shared shell. Keep catalogue result and filter components presentation-only. Agreement and opportunity screens supply records, labels, filters, and actions from the live organization context.
- A signed-in applicant enters Home, opens an organization, and then opens Agreements or Funding opportunities. Search updates the results while typing, clear restores the list, and opening a result carries organization, agency and catalogue context. The Funding menu includes Your agreements and Your applications. Applicants can search saved drafts and submitted records under Your applications.
- The organization activity endpoint returns record summaries only after checking the matching subject access. It includes drafts for users with edit access and submitted history for users with view access. The organization overview shows up to three from each group. Your applications searches and filters the application summaries independently of the opportunity catalogue.
- The top navigation is ordered Home, Notifications, Funding, and Profile. The Profile dropdown opens Profile, People, Invitations, Transfer ownership, and Create an organization. The pages use the main content width. Only owners see Invitations and Transfer ownership. Direct links retain the selected organization. Opening a destination closes the mobile drawer and returns scrolling to the page. Owners can edit one subject grant at a time below the People table, open the invitation form, or open the ownership transfer confirmation. Members see their own access. Explicit application and agreement grants remain separate from organization membership.
- Verify keyboard entry, English and French, direct links, empty results, and the 320px layout against the built app. Verify invitation, scoped activity, grant readback and dismissal of the transfer dialog with real accounts.

The design instructions came from [Implement Portal](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/c338de3f-3133-42b3-9d0d-98665e07114d) and [Build Funding Application Journey](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/6e6efcb1-ef41-420c-b0a2-43e49dea9b7c). The cutover in `f4a7c65` removed the UI SFCs when it retired static entry points. The visual tuning request in [Choose Audit Log Architecture](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/2bd129d9-4047-4082-8ce8-e62231507704) applied to Administration with Portal as its reference.

The agreement sidebar follows the static reference order. Signed-in applicants enter through an agreement profile or a direct section URL using their authorized organization and agency. Claims and Forecasts remain visible on every accessible agreement. Where a financial workflow is unavailable, the section explains that it is unconfigured. Existing authorized submission links open their receipts. Communications lists live conversations, and Revisions lists returned submissions. Budget Submissions opens a localized placeholder page. The GC Design System side navigation groups published categories and links under Other forms. The group opens on direct category entry. On narrow screens the component exposes the agreement links through its Menu button. The Portal closes the mobile drawer before leaving an agreement view so GC Design System 1.7.0 releases the page scroll lock. Verify keyboard expansion, category navigation and reload. This navigation writes no stored records.

Verify this journey from the owner’s agreement profile by moving to Claims, Forecasts, each placeholder, and back to Profile. Verify direct entry, reload, keyboard activation, both languages, narrow layout, and an agreement without financial forms. An unknown or inaccessible agreement shows the existing unavailable state. Navigation changes no persisted records. Existing subject API authorization applies to every read and write. Starting or resuming a Claim or Forecast opens the full-width draft workspace. Its breadcrumb and identity link return to the scoped agreement, and its back link returns to the corresponding financial history.

- A signed-in applicant opens Funding, selects any of the four reference filter groups, opens a result and navigates the six opportunity tabs. Search and filters persist when returning to the list and on reload. Options within a group match any selection, while active groups narrow results together. Clearing restores the full authorized list. Browsing changes no stored records.
- Opportunity publications may include bilingual summary, applicant categories, locations, funding organization, objectives, supporting information and maximum funding in CAD cents. The Portal shows unavailable information when a publisher omits it. No fictional metadata is inferred for published records.
- Users with multiple memberships switch organizations from Home. A direct link with an unavailable organization can return to Home to choose an accessible organization. Funding and agreement detail pages keep the organization from the authorized route context.

### Layout audit

The reference and runtime builds use the same source for `DemoAccountButton`, `DemoBreadcrumbs`, `DemoMain`, `DemoPageHeading`, `DemoTaskLink`, `DemoTaskPanel`, `DemoTopNav`, `CatalogueSearchSidebar`, and `PortalHomeRecord`. The shared `DemoSignIn` owns the heading and form width for both apps. Each app supplies its credential form through the slot. The catalogue result row adds wrapping for long issued identifiers.

| Surface | Assembly and remaining differences |
| --- | --- |
| Sign-in and account creation | Shared sign-in shell and existing GCDS credential controls. Runtime credentials and account creation replace the simulated sign-in controls. |
| Home and organization overview | Home lists authorized memberships. The organization overview places the task panel directly beneath the organization name and retains the record rows. |
| Agreement catalogue, opportunity catalogue, application history | One `CatalogueBrowse` SFC assembles the search, sidebar, sort and result regions. The owning views supply their filters, sorting controls, and links. Funding metadata and certain sort options depend on published data. |
| Agreement details and Other forms | Reference heading, sidebar and profile grid. Other forms use the published disclosure and a direct category route. Communications and Revisions show financial follow-ups. Budget Submissions shows a placeholder. |
| Opportunity details | Reference back link, summary layout and tab panel. Eligibility, objectives and supporting-information tabs lack published content. |
| Claim, Forecast, Other forms and funding application | Shared form renderer and currency control. Claim and Forecast reuse the column filter and table/editor composition. Runtime list, draft and receipt headers and the step sequence still differ from the reference on some routes. |
| Notifications | Reference request row and action placement. The header does not yet display the reference pending-count badge. |
| People, Profile, Invitations and Transfer ownership | Top navigation dropdown and full-width views, owner-only actions and inline permission editor. The editor saves one subject at a time. |

Run `bun run test:e2e portal-layouts.spec.ts` against both builds and disposable PostgreSQL. It exercises the route inventory in 1280px English and 320px French Chromium, including populated and closed opportunities, saved drafts, a submitted claim, and an incoming request.

For local verification, run `bun run dev --app portal --seed` once and select **Portal Layout Workshop** after signing in. The additive fixture provides the same records, with owner, contributor and viewer access on local dev listeners. Repeat seeds preserve edited drafts and existing publication and receipt snapshots.

## Seeded development sign-in

- The requested local persona journey starts signed out at `/?mode=signin` or a protected Portal route on a dev listener backed by the local seed database. The existing sign-in shell keeps its heading and actions. An initially open Choose a demo person disclosure below the sign-in form lists each fictional owner, contributor, and read-only member by name and email. Changing the selection stages the matching sign-in fields. The disclosure can be collapsed without clearing the selection. The standard Sign in action creates a Better Auth session and opens Home or resumes the requested route. Sign out returns to the picker.
- The owner manages the organization. Both member personas can read the seeded agreement and opportunity. The contributor can edit drafts and the read-only member cannot. Application and agreement submission authority stays with the owner.
- Manual sign-in and account creation remain available. The selector is hidden in account creation. Bad credentials keep the user at sign-in with its existing retry message. Reload while signed out restores owner prefill. Production sign-in uses manual credentials.
- Verify keyboard persona selection, French at narrow width, sign-in retry, sign-out and role-scoped reads and writes against the seeded dev server. Verify picker absence against the production build. No new unit policy cases are needed because the roles use the existing authorization policy.

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

The rebuild serves `/`, `/home`, `/agreements`, `/notifications`, `/people-and-profile`, `/funding`, and seeded agreement, claim, and forecast pages as static files. Sign-in opens Home, and direct entry uses the default fictional identity. The following table describes the approved routes for the full Portal and the mock application route.


- The GCDS Funding submenu links to **Funding opportunities** at `/funding`, **Your applications** at `/funding/applications`, and **Your agreements** at `/agreements`. The former `?view=applications` link redirects to the applications page.
- The catalogue page owns search, filter and URL state. `CatalogueSearchSidebar.vue` renders the filter controls and count, and `CatalogueResult.vue` renders each opportunity. The catalogue filters opportunities as you type. Keyword, applicant, location, funding organization, maximum award band and sort selections live in the query. Detail sections also use the query and preserve the catalogue selections for the return link.
- Seeded detail and application URLs are generated as static files. Closed opportunities show their deadlines and link to existing applications when available. The simulated designer-authored examples use the same Funding detail and application routes. Opportunity details show the active fictional applicant organization and the demo date used for eligibility.

## Design preview

- The shared layout shows a floating **Preview state** control on pages declaring `designPreview` in Nuxt page metadata. The page owns its choices and fixture overrides. The selector preserves language and writes the selected fixture to `?preview=`; it never changes the signed-in demo identity.
- The Agreements catalogue uses the shared search sidebar and result components. Search matches agreement details, and filters group the records by program, stream, and funding organization. The filter groups start collapsed. Results show the reference and agreement value. Agreements offers the populated list, no search results, none assigned, and subject access required. An unknown agreement link returns to the list. The detail route has its own preview options and retains the current record when switching. Clear search returns the no-results fixture to the populated list. Assignment and access notices are simulated. The recovery links use the implemented Home and Agreements routes.
- Agreement detail previews Work, Profile, Viewer read only, Contributor limited actions, Partial subject access, No claims yet, and Inaccessible agreement. The agreement route opens Profile by default. Select Claims or Forecasts to open that subject’s list on the same record route. Both lists show draft or submission actions appropriate to the selected demo access. Claim history identifies records by precomputed six-character uppercase Sqids with a `1-` prefix and includes both reporting months and the parenthesized fiscal year in each title. Forecast history titles use a Sqids ID, fiscal year, and version. Exact reporting dates appear below. The inaccessible view shows the access notice and uses the shared breadcrumb for navigation. Claim actions open the claim workspace. Forecast actions open the forecast workspace. Budget Submissions remains a visual label. Other Forms opens the fictional progress check-in from the Community connections agreement. [Figma Agreement states](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3470-38222)
- The [Figma Claim page](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3502-50068) has an agreement-scoped workspace at `/agreements/:id/claims`. Start a claim opens Progress, the first step of a blank draft. Home records, claim history, and the claim request link to the corresponding preview with the record ID in `?claim=`. Claim preview options cover draft, correction, review, receipt, read-only answers, information requests, withdrawal, and versioned review and resubmission. The primary Claim and Forecast receipts show the simulated confirmation followed by Status history and withdrawal controls. Captured additional questions and status history are sections reused across record previews. The shell adds the parent agreement to the breadcrumb trail.
- Claim fixture selection and sample identities live in `portal/app/preview/claim.ts`. In-workspace controls carry local edits between mock steps. Choosing a preview or reopening the route restores its fixture. Saves, attachments, submission and withdrawals are simulated in memory. Open Claim and Forecast conversations accept additional simulated replies after sending. Withdrawal previews open a native confirmation dialog with cancel, Escape, and a simulated withdrawn outcome.
- The [Forecast designs](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3502-50067) use the agreement-scoped workspace at `/agreements/:id/forecasts`. Preview states cover the main design flow with quarterly amounts, project details, validation, review, receipts, submitted answers, resuming drafts with their original budget options and amounts, messages, withdrawal, and versioned revisions. The agreement sidebar opens the matching Manager, Contributor, or read-only example. Editing, saves, attachments, and submissions are simulated in memory.
- Home task links open Agreements, a Funding preview placeholder, and People and profile.

## Agreement communications

- The agreement sidebar opens Communications for the selected agreement. The searchable list shows a short heading for each conversation type, with the full subject below it alongside status and the last message date. Pending conversations come first, with newest activity first within each status. Contributor previews can prepare replies, and Viewer previews can read conversation history. The separate Revisions sidebar view gives Managers a list of returned submissions with links to the revision workflow.
- Links opened from Communications or Revisions offer a return link to the originating view on the same agreement. Communications stays available after a reply clears an item from Notifications.

## Notifications

- The signed-in top navigation links to `/notifications`. Its badge counts pending fixture requests, and the page lists the same requests across subjects.
- A successful simulated reply clears the associated pending notification for the current demo session. Draft saves and opening a request keep it pending. Other Forms and Budget Submissions retain simulated request dialogs until those workspaces exist.

## People and profile

- The signed-in header links to `/people-and-profile`. Profile shows the active fictional identity, and organization membership role, with a link to agreement permissions. People opens at `?section=people`. The owner uses Edit in the People table to open a person’s editor below it. Save and Cancel close the editor in place. A demo deep link can preload the editor with `?section=people&person=:id`. Other demo personas get the read-only table.
- People selects an agreement through `?agreement=:id`. The editor identifies the selected agreement, and its selections cover the agreement itself, all its claims, and all its forecasts respectively. Simulated saves update the permissions table for the current session. Reset demo restores the original fixtures. Claim and Forecast workspace permissions continue to come from their design previews.
- The Settings sidebar opens Invitations at `?section=invitations` and Transfer ownership at `?section=ownership`. Transfer ownership shows the current owner. From these views the owner can create a name-only invitation, simulate its acceptance, or confirm a transfer to an existing member. Acceptance signs in as the new member for the current session. Transfer makes the former owner a member and leaves business permissions intact. Reset demo restores Alex as owner and clears invitations.

## Breadcrumbs

- Use the shared `DemoBreadcrumbs` SFC in the Portal layout for views with a parent. Render the trail in the header’s `breadcrumb` slot before the main landmark so the skip link bypasses it, following the [published Basic page markup](https://github.com/cds-snc/gcds-examples/blob/main/templates/english/basic/basic-page-template.html). Use the [GCDS Basic page template](https://design-system.canada.ca/en/page-templates/basic/) as the reference for spacing above the trail. Leave space between the trail and the page heading following the Canada.ca account page reference.
- Start at Portal Home and link to each parent in order. Exclude the current page and preserve the active language in each link. Home and sign-in have no trail.
- Keep the trail consistent across list, empty, and error states at the same level. Agreements shows Home. An agreement overview shows Home › Agreements. Agreement sections, Other forms categories and individual Other forms add the scoped agreement profile as the next parent.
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
| `/funding` and `/funding/:id` | Opportunity catalogue and requirements. |
| `/funding/applications` | Searchable application catalogue for the current demo person. Results link by application ID and title and show the opportunity and status below. The default persona has ten example applications, including archived calls linked from history. The mock ID uses a stable six-character reference prefixed by `1-`. |
| `/funding/:id/apply` | Static application editor, review, receipt, and read-only answers for a seeded opportunity. |
| `/submissions/:id` | Ordered forms, review, receipt, requests, and read-only history. |
| `/organizations` and `/organizations/new` | Organization selection and creation. |
| `/organizations/:organizationId/settings` | Profile, people, invitations, and scoped grants. |
| `/invitations/:id` | Local invitation acceptance. |

- Business links carry `?organization=<id>` so direct entry can restore an authorized organization. The shell restores only a current persona's membership context.
- The `/en` and `/fr` prefixes select the interface language. French page segments are translated. Locale links preserve the record, organization, filters, and fragment. Root entry opens `/en`.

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

## Server entry

Nuxt serves Portal at its own origin root. Direct links and reloads resolve records through the organization-scoped API. A missing or inaccessible record shows an unavailable state. Verify direct entry and reload with records persisted in PostgreSQL. [Runtime setup](production-runtime.md)

Production agreement navigation uses a GCDS Details disclosure for **Other forms**. Its links lead to category lists and uncategorized workspaces. Category routes use stable category IDs, and form routes use the existing Portal form ID codec. Authorization and run limits follow the [Other forms journey](admin-forms.md#other-forms-distribution-journey).

### Live agreement follow-ups

Communications and Revisions reuse the Forecast history record component. An agreement member opens either section from the agreement sidebar or a scoped URL. Communications shows authorized financial conversation threads, including resolved ones, with pending threads first. Revisions shows open returns for financial subjects the applicant can submit. Search and filters narrow both views by keyword, topic, status, or date. Communications opens a full-width conversation for the selected submission revision without the agreement sidebar. Agreement workspaces include the scoped agreement profile in the breadcrumb trail. The [request conversation preview](https://3004.613868.xyz/portal/agreements/community-connections/claims?claim=CLM-1029&preview=respond) defines the thread and reply layout. The live SFC carries over the preview’s heading hierarchy, message rows and responsive reply field from snapshot `70ea013` and binds them to authorized request history. Authorized applicants can send replies to outstanding requests, refresh the thread, open the submission receipt, or return to Communications. Revisions opens the matching returned revision by keyboard or pointer. The standalone view uses the static returned screen’s heading, changes-requested notice and action layout. Applicants can request pickup, open a confirmed correction, view the original submission, or return to Revisions. Reload reads the current projection. Empty, denied and failed reads use localized feedback. Existing receipt commands own replies, pickup and correction, and retain their revision, link and role checks. The extension relays queued financial commands when the host exposes the matching operation.

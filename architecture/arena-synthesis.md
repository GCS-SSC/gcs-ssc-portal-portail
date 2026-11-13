# Portal arena synthesis

Two isolated HTML candidates explored the same signed-in Portal task. Candidate A provides the content direction. Both candidates are disposable prototypes; production uses the Portal's typed domain, local state, adapted survey runtime, and official GCDS components.

## Comparison

The coordinator's rubric had five criteria, each scored from one to five by an independent judge.

| Criterion | A | B |
| --- | ---: | ---: |
| Task clarity and action priority | 5 | 4 |
| Subject and permission fidelity, lifecycle clarity | 4 | 3 |
| Accessible bilingual responsive financial workflows | 2 | 2 |
| Government/GCDS coherence and approved sibling reference | 3 | 3 |
| Extensible boundaries and content hierarchy | 4 | 4 |
| Total | 18 | 16 |

The judge recommended A because its actionable information request, resumable drafts, and record hierarchy expose the next task clearly. These scores are expert judgments, not user research or usability measurements. Claude and Grok providers were unavailable, so both candidates and the separate judge ran on Codex.

## Selected ideas

- A supplies Home's request-first action priority, plain record rows, deadline-led opportunity details, and local ordered-form navigation.
- B supplies explicit persona and subject-access explanations, populated from real grants rather than prototype-specific conditions.
- B also supplies the same-record relationship between the immutable original submission, information request, response area, and appended follow-up history.
- Both candidates converge on stable Home, Agreements, Funding, and Organizations destinations, subject-owned agreement sections, and restrained government content.
- The user separately approved the sibling `gcs-ssc-portal` login page, including top bar and spacing. That reference fixes the shell direction independently of the candidates.

## Rejected patterns and verification limits

- Both prototypes overflowed at 390px in French financial entry. Neither financial layout was accepted for production. Production must stack editable fields, constrain grid minimums, and pass 390px and 320px checks without document overflow.
- Prototype shell approximations, hand-drawn branding, hidden mobile filters, destructive confirmations using native `confirm()`, hard-coded totals, permission branches, and locale resets were rejected. This does not exclude the native unsaved-navigation warning.
- A's submitted-answer destination did not prove frozen history. B exposed protected content to an admin without grants. Production must enforce the approved domain rules rather than copy either simulation.
- Both prototypes rendered desktop and narrow views without reported console messages. That evidence establishes only that the prototypes rendered. It does not establish Portal journey, accessibility, static-host, or UX acceptance.
- Integrated verification and the iterative review thresholds remain separate requirements in [Verification](verification.md).

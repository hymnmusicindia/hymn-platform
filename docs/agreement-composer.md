# Agreement composer

New template purchases use one beat licence with optional split-sheet, production and session clauses. Producer royalty and additional-payment clauses remain configurable from the persistent clause rail. The base is INR 100; each selected option costs INR 50. Ancillary accounting language is included with the payment clauses.

`agreementQuote` drives the displayed total. The create endpoint computes the frozen amount from validated input, and checkout verifies that stored amount. The `20261213000000_agreement_optional_clauses` migration checks new prices against selected options while retaining older purchase prices under their existing terms version. Apply this migration before deploying the new purchase flow.

Execution fields open the shared draw/type/upload editor. Builder marks are previews and never create a server signature. Paid agreements retain separate, account-bound private signing invitations, explicit consent, immutable signatures, document hashes and server timestamps. Signature, initials, name, signed date, email and agreed-text fields can be placed independently across clause content, the heading and the footer and assigned to either party. The preview and PDF share normalized positions; the PDF retains the signing audit record. Saved field layouts form part of the document hash. A version check prevents stale saves, and the first invitation locks the layout for both parties.

AI agreements record the tool, plan/licence, generation date, receipt PDF or HTTPS evidence link, terms link and human contributions. Acknowledgement of rights and approval limitations is required. Receipts and templates do not establish rights the parties do not hold. Sources checked 13 December 2026: https://suno.com/terms and https://help.suno.com/en/articles/9601665-what-rights-do-i-have-with-a-paid-subscription .

The current DNM v3.3 documentation at https://direnotemedia.com/dnm_api describes `suno_receipt_url` and `license_receipt_url` as single PDF URL strings, not arrays. Distribution therefore retains one proof PDF. Agreement downloads bundle evidence appendices and internal links into a single PDF. Do not advertise higher approval rates without supporting comparative evidence.

My agreements lists all owned document versions and uploaded evidence metadata. Document downloads remain payment-gated. Original uploaded evidence is accessible only to its owning account/guest access context; neither the library nor another user's workroom exposes file bytes.

Validation: `scripts/verify-agreement-composer-isolated.ts`, `scripts/verify-agreement-composer-browser.cjs`, `scripts/verify-agreement-signing-browser.cjs` and `scripts/verify-agreement-studio-browser.cjs`.

The template composer edits the agreement directly. Legal names, email, address, title, dates and deal terms are highlighted controls inside the corresponding clauses; repeated references use the same input state. Every required control is labelled Mandatory. A blank-field count and next-blank action guide completion. Original, AI and licensed sources are selected above the document. AI evidence is completed in its disclosure clause, with final confirmations and attachments below the agreement.

The clause rail stays beside the document on desktop and above it on narrow screens. The document scrolls independently, keeping clause buttons and current pricing available. Signature layout tools are optional and initially closed. Invalid fields are focused before checkout, and closed commercial-term sections are expanded when necessary. Payment values are read directly from the form so invalid values cannot submit an older valid state. Browser checks cover 320, 390, 768, 1100 and 1440 pixel widths in light and dark themes, including keyboard navigation, same-position clause controls during document scrolling, live values, evidence, signature previews and checkout.

Design references: [W3C form instructions](https://www.w3.org/WAI/tutorials/forms/instructions/) for explicit mandatory labels and contextual instructions; [NN/g reducing cognitive load in forms](https://www.nngroup.com/articles/4-principles-reduce-cognitive-load/) for visible progress, grouping and secondary tools kept out of the primary editing task.

Paid, delivered agreements appear in the owning account’s My Library Agreements tab. Release uploads can select the latest PDF through HYMN Cloud using the existing private document download and upload flows. Cloud agreements are supporting evidence for AI releases and never replace the mandatory AI-tool receipt. Guest workrooms remain scoped to their current browser access context.

Workspace regression checks: `npm run test:agreement-workspace`, `node scripts/verify-agreement-studio-browser.cjs`, `node scripts/verify-user-library-browser.cjs`, and `npm run test:release-document-upload`. On a full workspace drive, `node --import tsx scripts/verify-agreement-composer-isolated.ts --system-temp` runs the disposable PostgreSQL fixture in the system temp directory.

The source selector distinguishes original music, AI-generated music and licensed third-party material. The full-width editable document replaces the separate details form and preview. First-party signature tools request a local preview mark before placing a new field; recorded execution still requires the signing workflow and consent. Promotional HYMN copy is an unnumbered document footer. Legacy delivered documents keep their stored data and hashes, with their promotional text presented as a footer.

Invited signers can fill only assigned text fields and sign their assigned signature fields. They cannot add, remove or reposition fields. The server validates allowed field IDs and requires assigned text responses, and records those answers with the immutable consent text. Existing signatures without responses remain compatible. Layouts stay locked after invitations.

Static image URLs use descriptive filenames; `lib/image-redirects.json` preserves old URLs through permanent redirects. User-uploaded files and artist identities are not renamed.

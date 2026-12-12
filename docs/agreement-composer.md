# Agreement composer

New template purchases use one beat licence with optional split-sheet, production and session clauses. Producer royalty and additional-payment clauses remain configurable in Terms. The base is INR 100; each selected option costs INR 50. Ancillary accounting language is included with the payment clauses.

`agreementQuote` drives the displayed total. The create endpoint computes the frozen amount from validated input, and checkout verifies that stored amount. The `20261213000000_agreement_optional_clauses` migration checks new prices against selected options while retaining older purchase prices under their existing terms version. Apply this migration before deploying the new purchase flow.

Execution fields open the shared draw/type/upload editor. Builder marks are previews and never create a server signature. Paid agreements retain separate, account-bound private signing invitations, explicit consent, immutable signatures, document hashes and server timestamps. Signature marks render within Execution in the preview and PDF; the PDF retains the signing audit record.

AI agreements record the tool, plan/licence, generation date, receipt PDF or HTTPS evidence link, terms link and human contributions. Acknowledgement of rights and approval limitations is required. Receipts and templates do not establish rights the parties do not hold. Sources checked 13 December 2026: https://suno.com/terms and https://help.suno.com/en/articles/9601665-what-rights-do-i-have-with-a-paid-subscription .

The current DNM v3.3 documentation at https://direnotemedia.com/dnm_api describes `suno_receipt_url` and `license_receipt_url` as single PDF URL strings, not arrays. Distribution therefore retains one proof PDF. Agreement downloads bundle evidence appendices and internal links into a single PDF. Do not advertise higher approval rates without supporting comparative evidence.

My agreements lists all owned document versions and uploaded evidence metadata. Document downloads remain payment-gated. Original uploaded evidence is accessible only to its owning account/guest access context; neither the library nor another user's workroom exposes file bytes.

Validation: `scripts/verify-agreement-composer-isolated.ts`, `scripts/verify-agreement-composer-browser.cjs`, `scripts/verify-agreement-signing-browser.cjs` and `scripts/verify-agreement-studio-browser.cjs`.

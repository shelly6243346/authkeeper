# AuthKeeper

AuthKeeper is an authorization desk for small, independent ABA clinics. It keeps every client's insurance-approved hours in one place, flags authorizations before they expire, and gets the re-authorization packet ready before care is interrupted. A person on the team approves anything that would go to a payer or a family.

The live demo is a static site. Clients, payers, and hours are fictional sample data stored in the browser. Draft letters are on-device templates, labeled AI draft (demo). Nothing is submitted.

![AuthKeeper dashboard with fictional sample authorizations](docs/screenshot.png)

## Pain point

In a small ABA clinic the authorization list often lives in a spreadsheet, a payer portal, and one person's inbox. End dates slip past the lead time a payer expects. Direct-therapy hours run out weeks early, or a block of approved hours is still unused when the authorization closes. The re-auth week becomes a hunt for the treatment plan, assessment scores, progress summary, and two signatures. When the packet is late, the child loses sessions. That gap is an operations failure, and the family feels it as cancelled care.

## Target users

Independent ABA clinics with roughly 5 to 60 clients, often one to three people covering the front office: a BCBA-owner, an office manager, an authorization coordinator. The BCBA still owns clinical judgment. AuthKeeper is the desk for the person who has to notice the deadline and assemble the packet. It is not a full clinical record and not a billing system.

## Why it's fundable now

Payers and clinics are already paying to get authorizations unstuck, and ABA is where that pain is sharpest. The products drawing capital tend to be broad platforms. A small independent clinic still needs a lighter desk that watches hours and deadlines without replacing the whole clinical system.

[Silna Health](https://www.silnahealth.com/resources/introducing-silna-health/) announced $27 million — a $5 million seed and a $22 million Series A co-led by Accel and Bain Capital Ventures — for an AI prior-authorization and care-readiness platform. A March 9, 2026 [Breaking News ABA](https://breakingnewsaba.com/business/silna-uses-ai-to-revolutionize-the-process-of-obtaining-aba-authorizations-and-it-is-mind-boggling) article calls ABA "ground zero" for authorization pain and reports that AnswersNow cut authorization turnaround from 29 days to under seven with Silna.

[Hi Rasmus](https://www.globenewswire.com/news-release/2026/09/03/3356143/0/en/hi-rasmus-raises-50-million-from-updata-partners-to-accelerate-its-mission.html), an ABA-first clinical platform, announced a strategic investment from Updata Partners on September 3, 2026. It serves 1,000+ organizations.

The same shift is showing up for small operators. YC-backed [Async](https://www.ycombinator.com/launches/SWv-async-specialized-ai-agents-that-automate-costly-work-for-small-businesses) deploys AI agents for small businesses, including coordinating scheduling for ABA therapy appointments. [TheraDriver](https://app.dealroom.co/companies/theradriver), backed by Eniac Ventures, uses AI scheduling for ABA providers and analyzes staff availability together with client authorizations.

Those bets serve large providers or a wide clinical platform. AuthKeeper is the lightweight, affordable authorization-and-utilization desk for the small independent clinic: hours, lead times, and the packet, with a human approving anything that leaves the building.

## Features

- Dashboard with active authorizations, auths expiring within 30 days, at-risk utilization, and packets marked ready, plus an attention list sorted by urgency.
- Authorizations for 15 fictional clients: payer, service codes (97153 direct therapy, 97155 protocol modification, 97156 parent training), authorized vs. scheduled vs. used hours, dates, a burn-rate bar, and a projection such as "on pace to run out 3 weeks early" or "will leave 40 hours unused." Search, filters, and a client detail drawer.
- Re-auth pipeline from Not started through Collecting docs, Ready to submit, Submitted, Approved, and Denied. Move a card by dragging it or with the stage menu. Each card shows days until expiry.
- Packet checklist per payer (treatment plan, assessment scores, progress summary, BCBA signature, parent signature, diagnosis code) with a completeness percent and the missing items listed.
- On-device template drafts for a progress summary and a reauth cover letter. They are marked AI draft (demo). Staff can edit them and approve them. Approval is written to the activity log and nothing is sent.
- Editable payer rules: lead time, required documents, and notes. Those rules drive reminders and the checklist.
- Staff reminders (for example, start a reauth when the end date is inside that payer's lead time) and an activity log.
- Settings for clinic name, staff, and the extra reminder buffer, plus Reset sample data. State stays in local storage.

Sample dates are day offsets from the day you open the demo, so the board stays current.

## How to run

No build step, no server, and no API key.

Open `index.html` in a browser (from disk, or from any static host). The live demo is `app/index.html`.

GitHub Pages, once this repository is published from the `main` branch root:

https://shelly6243346.github.io/authkeeper/

Pages use relative paths, so the same files work from disk and from that project URL. A Google Fonts stylesheet is linked for Fraunces and Outfit. If that request fails, the pages fall back to Georgia and a system sans serif.

Reset sample data is in the demo banner and under Settings. It restores the fictional clinic. A waitlist signup on the marketing page is stored separately in this browser and is not cleared by that reset. Please do not type real patient information into the demo.

## Next steps

- Host a production version only after a Business Associate Agreement is in place where HIPAA applies, with access controls and hosting chosen for real records. This demo makes no compliance claim.
- Import authorizations from the clinic's practice-management export instead of typing them in.
- Keep a named BCBA review step on every draft before anyone on staff can mark it approved.
- Export the packet as a file the clinic uploads through the payer channel they already use. The product should not pretend to file it.
- Deliver reminders by email only after there is a real account system. Until then they stay on the desk.
- Tie scheduled hours to the clinic's calendar so the burn projection uses the week that is actually booked.

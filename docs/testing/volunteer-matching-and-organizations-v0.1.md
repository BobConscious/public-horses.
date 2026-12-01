# Volunteer matching and organization pages

Version 0.1 · November 24, 2026

The team interviewed eight fictional personas about a community yoga project. Their answers describe what to test with real volunteers and organizers. [Synthetic personas](synthetic-user-avatars-v1.0.md)

| Persona | What would help |
| --- | --- |
| Nia, local volunteer | Show a nearby task, the start time, and the time needed. Let me check the fit before I sign in. |
| Val, remote skills volunteer | Give me one result I can deliver online. Show the deadline and effort. Let me choose the skills I share. |
| Ari, returning helper | Let me use my interests to find a second act. Keep my garden entries private. |
| Devon, organization coordinator | Put the offer under the right request. Show the person’s name, when they can help, and how I can reply. |
| Jamie, individual organizer | Let a volunteer tell me which task they chose. I need a reply channel to confirm the details. |
| Robin, direct giver | Show which supplies the organizer accepts. Let me go straight to the organizer’s link. |
| Tess, referral partner | Give me a page I can share that shows who runs the program and which requests are open. |
| Casey, reviewer | Show the exact listing and organization details under review. Keep review sources and volunteer replies private. |

## What we built

1. Guests can filter the board by way to help, city, service setting, and available time. A volunteer can save a private profile for Time and Skills. The profile can include interests, city or online preference, maximum minutes, availability, and skills.
2. Matches show why a listing fits. Help type and service setting filter the list. A time limit uses the published estimate. Interests put related opportunities first. The volunteer checks the posted schedule with the organizer.
3. Organizers can choose to receive Time and Skills offers in the workspace. The form shows the name, reply email, availability, and message the volunteer will share. The organizer reads the offer on the request and can reply by email. The volunteer can withdraw the offer.
4. Organization pages use a name, purpose, area served, and official website. Open opportunities come from reviewed listings. A profile edit stays private until a reviewer approves a listing that uses it.
5. Devon still uses the organizer’s page to check current availability. She confirms the next step with the volunteer and records fulfillment after the work is complete. [Devon’s workspace interview](devon-organizer-workspace-v0.1.md)

## Rehearsal cases

| Case | Pass condition |
| --- | --- |
| Local Time | A guest can find a Philadelphia task within 90 minutes. The same task appears in a saved local profile. A 105-minute task stays outside the results. |
| Online Skills | Val sees the 45-minute guide edit. The longer task and the task without an estimate stay outside the results. |
| Consent and access | Devon sees the chosen reply email, time, and note. A guest, a different organizer, and an unrelated reviewer cannot read the offer. A retry creates one offer. Withdrawal removes it from the workspace. |
| Organization review | The guest sees the approved purpose, area, website, and open requests. A purpose edit stays private until independent review of the new listing. |
| Closure | An ended request stops taking new offers. Closing a request leaves fulfillment empty. |

## Local results

The desktop and phone browser rehearsals passed the local and online match cases. The test volunteer changed the reply details before sending. Devon saw those details and could use the reply link. Withdrawal removed the offer from the organizer’s records. The edited organization page updated after approval from a separate account.

The automated tests checked private access, duplicate offers, expired or closed requests, and records from earlier database versions. The full test suite and production build passed. The rehearsal ran on localhost with fictional records.

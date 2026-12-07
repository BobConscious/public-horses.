# First-time volunteer flow verification v1.1

This record covers the [v1.1 plan](../plans/first-time-volunteer-flow-v1.1.md). The rehearsal used fictional organizers, reviewers, and volunteers in a local production build. Tests used separate browsers and a controlled clock.

| Gate | Local result |
| --- | --- |
| Discover and publish | Pass. A reviewer published the greeter photo and first-timer details. A guest opened map and swipe at 320 px and reached signup by keyboard. The action stayed visible inside the swipe card. |
| Join and return | Pass. The form asked for name and phone. A retry kept one place. A reload returned to the waiting pass. A database restart preserved the guest pass. An unissued cookie could not join. Guests could not open organizer or reviewer routes. |
| Bring or meet a buddy | Pass. A hold consumed one seat. Tests rejected double claims, reused links, released links, expired links, and links for other shifts. A released link let the visitor switch to ordinary signup. A returning volunteer matched a confirmed newcomer. |
| Check in | Pass. The organizer saw the arrival without refreshing the roster. A retry kept the original arrival time. Private contact details cleared from the roster after sign-out. |
| Check out | Pass with simulated motion. One signal left attendance pending. A second signal completed the same checkout. Other accounts and expired attempts failed. The organizer confirmed service after a volunteer denied motion permission. |
| Return to the garden | Pass. Each verified volunteer got one private receipt and seed. The 72-hour reminder opened the exact seed. Watering cleared the reminder. Correcting attendance removed verification and preserved the private journal. |
| Test physical phones | Pending. The browser test sent sample motion events. A device test still needs to check motion and permissions on two phones. |

The production build and all 46 automated tests passed. The local browser rehearsal reported no application errors. The current hosted demo uses temporary storage. The rehearsal did not use a hosted deployment.

# First-time volunteer flow v1.0

Status for this version is local implementation and testing. See the [first invitation research note](../research/first-invitation-and-return-v1.0.md) for the product hypothesis.

## Before the shift

Keep the list, map, and swipe views open to visitors. Let a visitor enter a name and phone number after choosing **I’ll help**. Give the visitor a private pass in this browser. The organizer can confirm the place in the shift roster.

Let organizers describe the social setting on an opportunity. Require one of **Quiet / Solo-Friendly**, **Side-by-Side**, and **Social / Group** before publishing a new scheduled shift. Ask for the exact meeting point, what to wear, whether experience is needed, and the greeter’s name and photo. Show the shift end in its local time and make clear that volunteers can leave then. Use the listing photo for the greeter. The existing listing review covers the public text and photo.

## Arrival

Let a volunteer share a link that holds one extra place. The friend enters their own details. The link can be used once. The volunteer can release an unused place. Keep each person’s contact details private to the organizer.

**Pair me up** asks for a welcome from a returning volunteer. A returning volunteer with verified service for the same organizer can opt in. Match confirmed volunteers who are available. Show the greeter as the meeting contact while a match is pending.

**I’m here** marks arrival for the organizer. Keep the arrival visible in their roster and refresh it while the roster is open.

## Checkout and return

The organizer can confirm service with one tap. The organizer can also open **Tap phones** for a specific volunteer. Each person opens that checkout and enables motion on their own phone. When both phones detect a gentle bump within a short window, the server confirms that shift. The phones send consent signals. Motion data stays on each phone. This gesture uses browser motion sensors. It requires a secure context and may need permission on each phone. [MDN device motion event](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicemotion_event)

Use the same attendance record for the receipt, the organizer’s report, and the verified service seed. The server creates the receipt and seed in the same transaction. Repeated confirmation leaves one record and one seed. A volunteer can return to the garden from the pass. After 72 hours, show a reminder to recall one moment or person they helped. Remove it after the first watering.

## Access and recovery

Scope each pass and seed to the volunteer. Scope roster actions to the organizer who owns the listing. A guest pass grants access to the volunteer’s shifts and garden. Keep it separate from organizer and reviewer sessions. The guest uses the same browser to return. Ask the organizer to confirm service if the phone gesture is unavailable. Preserve existing published listings and service records during the data update.

## Acceptance gates

| Gate | Required evidence |
| --- | --- |
| Open discovery | A guest opens map and swipe without an account. A reviewed shift shows the social setting, arrival details, clothing, experience, greeter photo, and hard stop. |
| Private commitment | A guest requests a place with two fields. A retry keeps one place. A different visitor cannot read or change the pass. |
| Welcome | A friend claims one held spot. A returning volunteer can accept a pair. The organizer sees a confirmed volunteer’s arrival. |
| Checkout | A different organizer cannot verify the shift. A single motion signal leaves attendance pending. Two current signals verify once. The organizer can also confirm from the roster. |
| Garden | Attendance produces one private seed and receipt. A reminder appears at 72 hours and clears after watering. |

The engineer records the local evidence. The Readiness and Evidence Reviewers check the gates. Check supported motion sensors with two physical phones during the pilot.

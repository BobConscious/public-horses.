# First-time volunteer flow v1.1

This version resolves the Readiness and Evidence holds on the [first plan](first-time-volunteer-flow-v1.0.md). It covers local use. See the [first invitation research note](../research/first-invitation-and-return-v1.0.md) for the product hypothesis.

## Before the shift

Keep map and swipe browsing open to guests. **I’ll help** opens a form for a name and phone number. The browser receives a private cookie before it sends the request. A retry with the same cookie keeps one place. The cookie grants access to the volunteer’s shifts and garden. Organizer and reviewer actions require a member account with the correct access.

New shifts must show a social setting, the exact meeting point, what to wear, experience needed, and a hard stop. The organizer uploads a photo of the person who will greet volunteers. The listing reviewer checks the photo and public details. Existing published shifts retain their original flow.

## Arrival

**Bring a buddy** holds one extra seat until the shift starts. The friend uses the link to request that seat with their own name and phone. The organizer confirms each person’s place. Only one friend can claim the seat. The volunteer can release an unused hold.

**Pair me up** asks for a returning volunteer. The returning volunteer must opt in and have verified service with the same organizer profile. Both volunteers need confirmed places. Each sees their buddy’s name and the meeting point. The organizer sees the contact details. The greeter meets the volunteer if a match is pending.

**I’m here** marks arrival from two hours before the start until the hard stop. The organizer sees the arrival in the open roster. The pass shows the result. The app uses no location data for check-in.

## Checkout and return

The organizer can use **Confirm service** or open **Tap phones** on a confirmed volunteer’s row. For **Tap phones**, both people open that checkout and enable motion. They gently touch the phone cases. The server checks that both signals name the same attempt and arrive within eight seconds of each other. A single signal cannot confirm service. The server discards the attempt after two minutes. The organizer can reopen it after a missed tap or use **Confirm service**. Motion readings stay on each device. [MDN device motion event](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicemotion_event)

Checkout counts whole minutes from the scheduled start or a later check-in. It stops counting at checkout or the hard stop, whichever comes first. The organizer can correct the minutes in the impact report. A correction to zero removes verified attendance and the watering reminder. The private seed and journal stay with the volunteer.

The server saves verified minutes and one private seed in the same transaction. The receipt and report use the same minutes. After 72 hours, **My shifts** and **My garden** ask the volunteer to recall one moment or person they helped. The reminder clears after the first watering.

## Acceptance gates

| Gate | Required evidence |
| --- | --- |
| Discover and publish | A guest browses map and swipe. A new shift cannot publish without the required details and greeter photo. The published shift shows them on the listing. |
| Join and return | A lost-response retry keeps the same pass. The same browser returns to the pending pass and later sees confirmation. Guests cannot join drafts, use organizer routes, or access another volunteer’s pass or garden. |
| Bring or meet a buddy | A hold consumes one place. Test two claim attempts, a released link, an expired link, and a link from another shift. Confirm the pairing of two eligible volunteers on the same shift and the privacy of their contact details. |
| Check in | A confirmed volunteer marks arrival. A retry keeps the first timestamp. The open organizer roster shows the arrival. |
| Check out | One signal leaves attendance pending. Two signals complete one checkout. Reject stale checkout attempts and other accounts. Verify the host fallback after denied motion or an expired attempt. |
| Return to the garden | Verify one receipt and one seed, the 72-hour reminder, and the first watering. An attendance correction removes verification while preserving the journal. |
| Test physical phones | Check sensor and permission behavior on two real phones. Keep this pilot gate separate from browser simulation. |

The guest returns in the same browser. Arrival and watering reminders appear in the app. A hosted pilot needs shared, durable storage so another server can read the same passes and checkout attempts.

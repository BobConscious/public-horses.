# Quick shift composer v1.0

Help a returning organizer publish a complete shift in under a minute. Ask for parking, the entrance photo, and clothing when they set up a venue. Reuse those details each time. Keep the volunteer arrival details from the [first-time volunteer flow](first-time-volunteer-flow-v1.1.md).

## Organizer flow

1. Open **Quick shift** in **My projects**. Choose a saved venue or duplicate a past shift. A copy keeps the task and defaults and asks for a new date.
2. Hold **Speak shift** and describe the work. Show the words as the browser hears them. Fill in the task, date, start, hard stop, places, and gear. Show the exact values before publishing. The organizer can type the same request or edit the fields directly.
3. Choose the social setting. Start new shifts with **No experience needed**. The volunteer card shows the stop time from the schedule and says they can leave at that time.
4. Use the saved greeting or record up to 10 seconds in the card preview. Offer a greeter photo when video is unavailable. Publish from the preview.

Venue setup saves a public arrival pin, exact entrance instructions, a doorway photo, and clothing. The organizer also sets their venue time zone and greeter. The directory still groups listings by city when the organizer chooses one. The volunteer opens the exact pin and sees the doorway on the shift page and pass.

## Technical decisions

- An authenticated organizer can publish a quick shift for a venue that belongs to their profile. Standard listings still use the listing review queue. The server checks the schedule, first-time details, capacity, and media before publishing. The organizer must check the public preview.
- Store venue details and asset references with the published shift. Editing the venue affects future shifts. A retry of the same publish request returns the same shift.
- Browser speech recognition supplies the live transcript. The browser may use its speech service. Public Horses extracts fields from text in the composer. It saves the confirmed card. [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- The browser records the greeting after an explicit camera action. The camera stops after 10 seconds. The organizer can save the greeting with the venue for reuse. [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)

## Acceptance gates

| Gate | Evidence |
| --- | --- |
| Save and reuse | Create a venue with a pin, door photo, and clothing. Reuse it after reloading the workspace. Check the inherited details and verify that later edits leave prior listings intact. |
| Capture and edit | Use the example about mulching elderberries. Verify the date in the venue time zone, four places, gloves, and 10:00 AM hard stop. Check typed input, missing values, and denied microphone access. |
| Greet and publish | Verify the recording and saved greeting controls, the public arrival card, and successful one-tap publication. Check recording denial and the photo option. |
| Privacy and retries | Reject another organizer’s venue or media. Keep media private until a shift publishes. A repeated publish creates one shift. |
| Posting time | Time a local browser rehearsal with the venue and greeting already saved. Measure real posting time with organizers and supported phones in a pilot. |

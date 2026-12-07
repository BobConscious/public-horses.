# Quick shift composer verification v1.1

This record covers the [v1.1 plan](../plans/quick-shift-composer-v1.1.md). The rehearsal used fictional organizers and guests in separate browsers. It used sample photos, injected speech results, a simulated camera, and a test map destination.

| Gate | Result |
| --- | --- |
| Save and reuse | Pass. An organizer saved a venue with a pin, doorway photo, clothing, and greeter. The venue and its details survived reload and a file-backed database read. |
| Voice and typing | Pass. At 320 px, hold-to-speak filled the elderberry task, local date, 9:00 AM start, 10:00 AM stop, four places, and gloves. After microphone denial, the organizer typed a request and supplied times that the request left ambiguous. |
| Greeting | Pass. A canceled recording released the camera and microphone. A second recording stopped at 10 seconds and played for a guest. Camera denial led to a separate greeter photo. The server rejected the wrong media type and a 12-second clip. |
| Publish and repeat | Pass. One tap published from the preview. Concurrent requests with the same key returned one listing. Changed details with the same key returned a conflict. A copy used the edited venue, required a new date, and started with an empty roster. The original listing kept its first venue and media. |
| Volunteer arrival | Pass. A guest opened the exact arrival pin from the listing and the shift pass. Both views showed parking directions, clothing, the doorway photo, and the stop time. |
| Permissions | Pass. Another account could not read the private venue or its media. Another profile on the same account could not post from the venue. Failed publication left no saved greeting behind. A standard listing still entered the review queue. |
| Time on a phone | Pending a real organizer trial. The scripted route from saved venue and speech result to publication fit within one minute. A real trial will measure dictation, permission prompts, and time spent checking the card. |

All 48 automated tests passed. The production build and browser rehearsal passed. The browser reported no application errors.

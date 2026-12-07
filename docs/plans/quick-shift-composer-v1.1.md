# Quick shift composer v1.1

This version adds the gates raised in review of [v1.0](quick-shift-composer-v1.0.md). The engineer owns the build and local checks. Readiness and Evidence review each result.

## Organizer flow

Open **Quick shift** in **My projects**. Pick a saved venue or duplicate the last shift. A copy carries over the task and defaults. Choose a new date. The new roster starts empty.

Hold **Speak shift**, or type in the same box. Check the suggested task, date, local times, headcount, and gear. Change any field before publishing. The app asks for a time when the request leaves AM or PM unclear.

Choose the social setting. **No experience needed** starts selected for a new shift. The card uses the schedule end as its hard stop.

Use the saved greeting, record a short video, or take a greeter photo. The doorway photo shows where to go. The greeter media shows who to meet. Check the public preview and tap **Publish shift**.

## Access, storage, and recovery

Save the venue under one organizer profile. Show that the exact pin, entrance photo, and greeter will be public. The server derives the listing profile from the venue and checks that it matches the organizer in the composer. Another user or organizer profile cannot reuse the venue or supply a reference to its media. Quick shifts publish directly. The standard listing editor still sends drafts for review.

The app keeps a snapshot of the venue and media with each published shift. Later edits apply to new shifts and copies. Media stays private to the venue owner until a published shift references it. The server checks video type, size, presence of a video track, and playback length. The browser stops recording after 10 seconds and releases the camera and microphone on stop, cancel, or exit. A greeter photo can stand in for a video. The doorway photo remains a separate asset.

Explain before recording that the browser may use a speech service. Use the recognition results to fill the card in the browser. Keep the audio and raw transcript out of the Public Horses database. [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)

Scope the publish key to the signed-in organizer account. Store its payload hash and the published shift in one transaction. A matching retry returns the same shift. A changed payload with a reused key returns a conflict. Failed validation leaves the venue, greeting, and directory intact.

## Acceptance gates

| Gate | Required evidence |
| --- | --- |
| Venue setup | Save an exact pin, parking directions, a door photo, and clothing. Reload and reuse them. |
| Voice and keyboard | Rehearse the elderberry request on a narrow screen. Check the date in the venue time zone, the 10:00 AM stop, capacity, and gear. Check an ambiguous time and type a request when microphone permission is denied. |
| Publish and repeat | Publish with video. Check concurrent retries and a changed payload. Copy at phone width. Verify the original snapshot, current venue details on the copy, a new date, and an empty roster. |
| Arrival | A guest opens the exact pin from both the published listing and the pass. Verify the door photo, clothing, parking, and permission to leave at the hard stop. |
| Media fallback | Deny camera access and use a photo. Reject a malformed or long clip. A failed publish must leave no new public or saved greeting. |
| Permissions | Reject cross-account and cross-profile requests. Check that venue media is private and that the standard listing still needs a reviewer. |
| Posting time | Record a local rehearsal with a saved venue and greeting. Measure normal posting time on real phones with organizers before claiming the one-minute target. |

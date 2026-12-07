# Volunteer experience v1.0

## Volunteer journey

1. Open **Serve** to browse the board, map, or swipe view. A first-time shift shows the meeting point, clothing, social setting, experience, and hard stop.
2. Choose **I’ll help** and enter a name and phone number. Return in the same browser to open **My shifts**. Share a buddy hold or ask to meet a returning volunteer.
3. Use **I’m here** to mark arrival. A confirmed volunteer can play a 60-second arrival breath in the ten minutes before the shift. Check-in remains available.
4. The organizer confirms service from the roster. Both people can also open the same checkout and gently tap their phone cases. Browser motion and permission support vary. The roster offers one-tap confirmation.
5. Open the hours receipt or try the optional 30-second release. The release stays available for a day or until dismissal.
6. Choose a quality when planting the verified seed. Water it when ready. Look for a reminder three days after confirmation. **Community** shows public organization gardens and in-person events. A private invitation appears after three verified shifts and four waterings when a current event is available.

## Organizer journey

Open **My projects** from the header menu. In **Quick shift**, save the venue pin, entrance photo, clothing, and greeter once. Choose the venue or duplicate the last shift. Speak or type the details and check the card. Add or reuse a greeting and publish directly from the preview. The standard editor and review queue remain available for other listings.

The preview offers a photo when camera recording is unavailable. A supported browser can use its speech service when the organizer chooses dictation. The app saves the completed card. The raw speech transcript stays in the composer.

Open the shift roster to confirm places, see arrivals, and confirm service. Open **Community invitation** to publish or withdraw the organization’s current in-person event. Use its official event link.

## Verification

| Flow | Local evidence |
| --- | --- |
| Guest shift pass, buddy, attendance, and reminder | [First-time volunteer flow](../testing/first-time-volunteer-flow-v1.1.md) |
| Saved venue, dictation, greeting, and repeat shift | [Quick shift composer](../testing/quick-shift-composer-v1.1.md) |
| Audio, garden quality, and local invitations | [Practice around service](../testing/service-practice-bookends-v1.1.md) |

Run `npm test` and `npm run build` before deploying. The local browser tests used fictional data. Phone motion, camera and microphone permissions, and organizer posting speed still need a trial on real phones.

## Protected preview

Use the PR’s generated Vercel URL and sign in with an authorized Vercel account. Check direct links to **My shifts**, **Garden**, and **Community**. Verify the Community data endpoint and the two audio files. Use fictional accounts and locations for any write tests.

Each preview function instance stores its own records in memory. Records can differ across instances or disappear after a restart. Use the [file-backed pilot host](../pilot-hosting.md) for return visits, restart tests, and real service records.

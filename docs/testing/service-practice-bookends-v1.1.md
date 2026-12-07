# Practice around service verification v1.1

This record covers the [v1.1 plan](../plans/service-practice-bookends-v1.1.md). The rehearsal used a local production build, fictional participants, separate browser sessions, and a controlled clock. The browser played the bundled synthetic narration. The rehearsal used a test destination for the event link.

| Gate | Result |
| --- | --- |
| Navigation | Pass. At 320 px, the bottom bar showed Serve, Garden, and Community in order. The header menu gave the organizer access to My projects. |
| Arrival | Pass. The button appeared ten minutes before the confirmed shift. It stayed silent until pressed. Check-in worked before playback. The 60-second audio played, paused, and stayed available across the start time. The text opened on request. |
| Release | Pass. Both confirmation methods enabled the prompt. The volunteer downloaded the receipt before playing the 30-second audio. Dismissal stopped playback and survived reload. The server rejected a different volunteer and expired the prompt at 24 hours. Editing an older report kept its prompt expired. |
| Garden | Pass. The volunteer chose a quality while planting, changed it during watering, and reopened it after reload. The watering dialog showed two sentences and a source link. An older seed took a new quality. A same-day retry kept the count and quality. Another volunteer could not water the seed. |
| Milestone | Pass. Three shifts and three waterings left the invitation hidden. It appeared at three and four. Earlier and harvested seeds counted. A correction to two verified shifts removed eligibility and preserved the private journal. The public Community response stayed the same. |
| Community | Pass. The list began closed at phone width. Keyboard controls opened and closed it. The event link reached the address the organizer entered. The public garden link worked before the volunteer qualified. |
| Organizer permissions | Pass. A second account, a personal profile, and a private organization could not publish. Invalid dates and insecure URLs failed. A withdrawn invitation left the list. The event expired at midnight in its time zone. |

All 51 automated tests and the production build passed. The browser rehearsal reported no application errors. The local migration check preserved an older seed, its flower, and its journal.

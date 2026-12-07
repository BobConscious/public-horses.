# Public Horses

Public Horses is a yogic volunteer platform. Where service is a practice.

Post a specific way to help or find an opportunity you can fulfill. Record your service and reflect on it in a private garden. A member can post and fulfill opportunities with one account.

## Mission and team

Read the [mission and participant journey](docs/mission.md) for the project’s purpose. Use the [agent guide](AGENTS.md) and [team roster](docs/agent-team.md) to assign work, review it, and run a private rehearsal.

Use the [pilot acceptance plan](docs/pilot-acceptance.md) to test the service path. Use the [pilot hosting guide](docs/pilot-hosting.md) to test sign-in, durable storage, and recovery.

Use the [pilot plan v1.1](docs/plans/service-board-learning-v1.1.md) and [private request card](docs/operations/pilot-request-card-v1.0.md) for the next test. The [research](docs/research/service-platform-benchmark-v1.0.md) and [team debate](docs/decisions/service-board-pilot-debate-v1.0.md) give the basis for the plan.

Read the [first invitation and return research](docs/research/first-invitation-and-return-v1.0.md) for the volunteer experience.

Use the [synthetic user avatars](docs/testing/synthetic-user-avatars-v1.0.md) to prepare fictional users and test the service journey.

Use the [problem map](docs/plans/service-board-problem-map-v0.1.md) and [development scope](docs/plans/service-board-development-scope-v0.1.md) to trace the product decisions. The [organizer workspace](docs/testing/devon-organizer-workspace-v0.1.md) and [volunteer matching](docs/testing/volunteer-matching-and-organizations-v0.1.md) records describe the pilot workflows and synthetic cases.

## Brand and UI

Read the [brand kit](docs/brand-kit.md) and [UI library guide](docs/ui-library.md). Open `/design-system` to use the live examples and download the logo files and CSS tokens.

## Run the demo

Use Node.js 24.14 or later in the 24 series.

```sh
npm ci
npm run demo
```

Open [the local demo](http://127.0.0.1:4173). It uses six example listings and its own database. The listings include help setting up a chair yoga class and a monthly meditation. Create two local accounts to rehearse organizer and reviewer roles.

Open [the interactive demo](http://127.0.0.1:4173/experience) to try sample requests based on four Yogi Corps projects. The requests, replies, and results are practice records. Demo actions stay in the current browser tab. [Archived Yogi Corps profiles](https://web.archive.org/web/20240913061355/https://www.yogastudiesinstitute.org/YCS)

Choose **Organization garden** in the interactive demo to see three completed events for the fictional Community Yoga Crew. The organization profile loads the plots and volunteer counts from the database.

In My garden, click or tap a plot to walk to it. You can also walk with the arrow keys or WASD and press E to interact. Use the garden plot list to reach the same controls directly. Before you water a seed, return to your intention and practice gratitude.

See the [walkthrough](public/walkthrough/index.html) or [slide PDF](public/walkthrough/Public-Horses-Walkthrough.pdf) for the organization workspace, the service board, and the private garden.

```sh
npm run reviewer -- --demo reviewer@example.org
npm test
npm run build
```

The reviewer command grants access to an existing account. Run `npm run dev` for an empty catalog and omit `--demo` when assigning review access there.

## Private Vercel preview

Enable Vercel Authentication on the preview project before deploying. Open the deployment URL that Vercel generates. Use a test account to try the workspace and garden. Vercel can clear preview records when it restarts the function.

See the [volunteer experience release guide](docs/releases/volunteer-experience-v1.0.md) for the new journeys, browser requirements, and preview checks.

For a demo at the stable project URL, select **All Deployments** under Vercel Authentication. Stage the build with `vercel deploy --prod --skip-domain --env PH_VERCEL_DEMO=1`. Check the staged build before promoting it. It uses the same temporary sample data as the preview.

## Connect Clerk

Create a Clerk application and enable verified email addresses. Use one application origin for the UI and API. Copy the publishable and secret keys from that Clerk instance into an ignored `.env.clerk` file.

```dotenv
PH_AUTH_MODE=clerk
PH_ORIGIN=http://127.0.0.1:4175
PORT=4175
PH_DB_PATH=.data/marketplace-clerk.sqlite
CLERK_PUBLISHABLE_KEY=pk_test_replace_me
CLERK_SECRET_KEY=sk_test_replace_me
```

```sh
node --env-file=.env.clerk server/index.js
```

Open the exact URL in `PH_ORIGIN`. Port `4175` and the separate database let the Clerk instance run alongside the demo.

With [Clerk test mode](https://clerk.com/docs/guides/development/testing/test-emails-and-phones) enabled, sign up with a test address such as `garden+clerk_test@example.com`. Verify it with code `424242`. Open the private garden, sign out, and confirm that the garden asks you to sign in again. Then sign back in and confirm that the garden opens.

To grant review access, have the account sign in once. Then use the Clerk user ID shown in the dashboard.

```sh
node --env-file=.env.clerk server/reviewer.js --clerk user_ID_FROM_DASHBOARD
```

Clerk manages sign-in and account recovery. Public Horses keeps projects, garden records, and reviewer permissions under its own member IDs. Each Clerk member maps to the instance issuer and user ID. An email match leaves the existing account and its data in place. Resolve account migrations separately.

For hosting, set the exact HTTPS origin. Rehearse with development keys and use matching live keys for a public launch. Keep the secret on the server. Serve the built app behind an HTTPS proxy that preserves the host. See [Clerk’s React setup](https://clerk.com/docs/react/getting-started/quickstart) and [Express session setup](https://clerk.com/docs/reference/express/clerk-middleware). The demo uses separate local accounts.

## Get started

Use **Get started** to find ways to help or set up as an organizer. You can browse and respond to organizers as a guest.

Volunteers can save private preferences for how and where to help. **My profile** shows those preferences and opens the board with them applied. **Matches** also lets volunteers set a time limit and see offers they sent. Record completed service from the listing to earn a seed for **My garden**.

Use **Organizer setup** in **My projects** to choose an existing profile or create one. The guide opens the draft form with that profile selected. Approval makes the reviewed listing and profile public.

## How the marketplace works

1. **Post.** Create an individual or organization profile in the workspace. State the task, where and when to help, and what counts as complete. Use **Who might enjoy this?** to describe what helps and whether beginners are welcome. Provide an end date, official support links, and a private source for review.
2. **Publish.** A separate reviewer checks standard listings. Approval makes that version public. An organizer can publish a quick shift from a saved venue after checking its preview. Both paths save the profile used at publication. Expired and closed listings leave the directory.
3. **Serve.** Browse by list, swipe, or map. Swipe left to pass or right to save, or use the **Pass** and **Save** buttons. Each choice brings up the next match. Passed opportunities move to the bottom of List, where you can undo the pass. Saved opportunities stay in a shortlist in your browser. Follow the organizer’s response link or send an offer if the organizer accepts them on Public Horses. The organizer can review offers in **My projects** and mark the opportunity fulfilled once the help meets the need.
4. **Record.** Sign in to record service you already gave and choose an intention. Use the direct link to record past service after the opportunity closes. Choose **Ask organizer to confirm** to share a separate note with the listing owner. The organizer can confirm your work from **Service confirmations** in their workspace.
5. **Reflect.** Each recorded act gives you a private seed. Return to your intention and practice gratitude before watering it. You can water it once a day and harvest after three waterings. Add a private photo from the act of service. An organizer can share a photo on that seed after confirming your service. Use the journal to record what you notice later.
6. **Share feedback.** Use **Feedback and concerns** on an opportunity after helping or agreeing to help. You and the organizer can each send one private note. Organizers can also send a note to a volunteer who requested confirmation. The **Private feedback** section in **My projects** shows these exchanges.
7. **Grow the organization’s garden.** Open **Garden plots** on a published or closed organization listing. Record a completed event, its outcome, and how many distinct volunteers took part. The public profile shows the plot and an optional link to the next opportunity.

[Kiva’s discovery and support flow](https://www.kiva.org/about/how) and [partner review](https://www.kiva.org/about/due-diligence/lending-partners) informed this structure. Public Horses records self-reported support and sends givers to the organizer.

For a recurring listing, record one plot per completed session. Include its start time if you held multiple sessions on the same date. Use **Edit plot** to correct a result or hide a plot. Volunteer counts come from the organizer’s event report. Personal gardens and feedback are private.

To accept donations, select **Funding** on the listing and provide the organization’s donation page link. After publication, visitors can use **Donate** to find that listing and give directly to the organizer.

### Scheduled shifts

Open **Quick shift** to post from a saved venue. The venue supplies the arrival pin, entrance photo, and clothing. Speak or type a shift and check the filled card. Reuse the saved greeting or record a new one. The quick composer publishes from its preview. The standard editor sends drafts for review. [Quick shift composer](docs/plans/quick-shift-composer-v1.1.md)

Select **Schedule a volunteer shift** when you post. Set the hours and capacity. Add the meeting point, clothing, experience, social setting, and greeter photo. Give related shifts the same crew name to link to the next one.

Volunteers can browse without an account. **I’ll help** opens a form for a name and phone number. The volunteer returns to **My shifts** to see confirmation, invite a buddy, and check in. In **My projects**, open **Shift roster and impact** to confirm places, see arrivals, and confirm service.

After the shift, record the group’s outcome and download the impact report. Volunteers can download their hours receipt and tend their seed from **My shifts**. An organization can share the group outcome and totals in its public garden. [First-time volunteer flow](docs/plans/first-time-volunteer-flow-v1.1.md)

### Practice around service

**Serve** holds the board and active shift. The volunteer can play a short arrival breath just before a confirmed shift and a release after checkout. **Garden** holds the quality they choose to cultivate and a short reflection while watering. **Community** links to public organization gardens and local practice groups. Organizers can publish an invitation from their workspace. [Practice around service](docs/plans/service-practice-bookends-v1.1.md)

### Private concern reports

Either participant can report a concern from the opportunity page. Reports can describe work that fell through. They go to an independent Public Horses steward. The person who reports it can read the steward’s reply on that page.

For a rehearsal, create a separate steward account and run the command below. Omit `--demo` for a regular local store. For Clerk, pass `--clerk` and the steward’s Clerk user ID. Add `--revoke` to remove steward access.

```sh
npm run reviewer -- --demo --steward steward@example.org
```

The steward opens **Service concerns** from **My projects**. Assign a steward and agree who checks the queue before using this flow in a live pilot.

## Project map

Switch the project directory to **Map** to browse by city. Search and filters work in both views. Select a pin to see the listings in that city. Online listings and listings without a city appear below the map.

Organizers can add or remove a city in the listing editor. The map shows the city center. Use the public location field and organizer links for venue details. A reviewer sees the selected city before publishing the listing.

The app serves the map files from `public/maps/`. Refresh them with `node scripts/refresh-map-data.mjs`. The files use [Natural Earth 5.1.2](https://github.com/nvkelso/natural-earth-vector/releases/tag/v5.1.2) country, US state, and populated place data. Keep the source place IDs stable so existing listings retain their pins.

## Data and operation

The React site and Express API run on one origin. SQLite stores accounts, sessions, projects, listing images, review decisions, and garden records. The demo and regular app use separate files in `.data/`. Launch a built copy with `npm run build` and `npm start`.

Each listing can have one image. The editor accepts JPEG, PNG, or WebP files up to 2 MB and asks for a short image description. The server resizes the image and removes file metadata.

A hosted copy needs a persistent volume for `PH_DB_PATH` and an HTTPS `PH_ORIGIN` behind a TLS proxy that preserves the request host. Set `HOST` and `PORT` for that host. Use Clerk for hosted identity and maintain backups and reviewer access.

Fast for Hunger is the proposed first pilot partner. It can link to Nourishment projects after the meditation. Its registration, reports, and globe stay in its own system. Check after two cycles whether partners refresh their requests and supporters return between meditations.

## Artwork

- [Flower Garden and Bungalow, Bermuda](https://www.metmuseum.org/art/collection/search/11121), Winslow Homer, 1899. The Metropolitan Museum of Art.
- [Swamp Azalea](https://americanart.si.edu/artwork/swamp-azalea-azalea-viscosa-26378), Mary Vaux Walcott, 1918. Smithsonian American Art Museum.
- [City and Sunset](https://www.metmuseum.org/art/collection/search/10872), Henry Farrer. The Metropolitan Museum of Art. Sample listing illustration.
- The About page uses three generated watercolor scenes and cut-paper plants. Scroll from the flower path past the lily pond to the horse meadow. The text fades in place between scenes. The page uses still illustrations when you enable reduced motion.

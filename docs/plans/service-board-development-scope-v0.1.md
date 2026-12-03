# Public Horses persona review and development scope

**Version** 0.1 · **Status** Proposed for rehearsal · **App baseline** `107c6e9` · **Problem map** `3f7cce9`

Three agent groups represented the eight fictional personas and discussed their tradeoffs. The delegated CEO ranked the priorities. The COO defined the handoffs, and the CTO defined the technical checks. This record contains planning recommendations based on role-play and code inspection. The rehearsal will produce a separate test record. [Problem map](service-board-problem-map-v0.1.md) · [Team roles](../agent-team.md)

## CEO priorities

1. **Test a single request from posting through service.** Start with a yoga or meditation group that already runs community service projects. For the private rehearsal, use a fictional Yogi Corps-style request to help set up a free yoga class. Use one organization profile, one Time request, and one reviewed response page that the organizer controls.
2. **Test whether people come back.** After service, let the organizer record the result and offer My Garden to the helper. When the same group has a second suitable task, check whether it chooses to post again. Check whether helpers who agree to a second invitation serve again.
3. **Fix the problem that blocks the journey.** Reuse the current workspace, review, board, and garden. Give Engineering the first observed failure, the expected behavior, and a test that checks the fix.

The reason to choose Public Horses is still a hypothesis. A group can share a specific need and give members a private way to make that service part of their practice. Ask what led the group and its members to use it again. [CEO brief](../ceo-persona.md) · [Mission](../mission.md)

## What the personas decided together

| Personas | Tradeoff and decision |
| --- | --- |
| Nia, Devon, and Tess | Nia needs a clear next step when a shift fills. Devon wants one place to manage replies. Tess wants a link she can share with confidence. Devon keeps availability on the organizer’s page, and Tess checks it before sharing. Test a full message and a usable way back to the board. |
| Val and Robin | Val needs a clear remote assignment. Robin needs separate ways to offer supplies or give money. Rehearse Skills, Supplies, and Funding with controlled pages. The first live request tests Time. |
| Ari | The garden belongs in the first experience after real service. Offer it as a choice through the fulfilled listing. The garden helps a volunteer recall their intention and give thanks for the specific act. |
| Jamie and Casey | Jamie can organize under a personal profile. Casey needs a private source and the exact revision to review. Keep personal posting, specific corrections, and withdrawal in the rehearsal cases. |

The full page must name the shift, say when it is full, and decline another offer. Prefer a board link on that page. The app opens the organizer’s page in a new tab. If the organizer cannot add a link, include the board link with the referral. On a phone, test switching back or closing the organizer tab and reaching the board from the original listing. Hold the referral if both routes fail to give visitors a usable next step. [Public listing behavior](../../src/catalog.jsx) · [Avatar cases](../testing/synthetic-user-cases-v1.0.json)

## COO work and acceptance checks

| Order | Owner | Work and pass condition |
| --- | --- | --- |
| 1. Prepare the request | Partnerships and Organizer Success | Complete one private request card. Record who owns it, the task, date, time zone, duration, place, completion criterion, private source, and controlled HTTPS response link. The response page accepts one test offer with a receipt and declines another when full. |
| 2. Review and publish | Separate app reviewer and Engineering | Return one correction and approve the revised request and profile. Check that the app rejects an older approval and self-review. Read back the public listing and check that it keeps the review source private. |
| 3. Find and respond | Engineering and Community Outreach | A signed-out guest finds the task on a phone and uses keyboard controls. They can reach an open response page and recover when it is full. Rehearse one referral with a request link and a checked board link. Check closed and expired links. |
| 4. Confirm and reflect | Organizer Success, Engineering, and Impact and Learning | Only the owner marks the request fulfilled after the work meets the need. Fulfillment removes the request from discovery and hides its response link. Ordinary closure and expiry leave fulfillment empty. A helper can use **Record past service** from the direct link. A retry of the same save leaves one seed. The helper can water it after returning to their intention and practicing gratitude. They can return to edit an optional observation. Another account cannot read or edit it. |
| 5. Verify access and recovery | CTO and Engineering | Name the approved HTTPS origin, the sign-in setup, and the persistent database. Verify external sign-in and account recovery. On that host, check that a restart and a restore into a separate database preserve the published request, fulfillment, and private notes. Check records from the prior app version. |

The COO gets independent Readiness and Evidence decisions on the exact plan and the separate test record. The Creative Director reviews the referral copy. Record the build, environment, normal and exception results, and any hold. Each hold has a reason, next owner, and next check. [Team review and handoffs](../agent-team.md#review-process) · [Acceptance gates](../pilot-acceptance.md#gates) · [Private request card](../operations/pilot-request-card-v1.0.md)

Use a non-demo listing with fictional details for the handoff test. It needs a controlled HTTPS page that supports open and full states. Profile, review, privacy, and local restore checks can proceed while Partnerships resolves a real participant and channel. The protected Vercel preview uses in-memory SQLite. Use the approved persistent host for acceptance of sign-in and recovery. Use the Public Horses Clerk instance and its test keys if the pilot uses the prepared Clerk flow. [Pilot hosting](../pilot-hosting.md) · [Preview entry point](../../api/preview.js)

## What would trigger a product change

| Observed problem | Smallest change to try |
| --- | --- |
| A guest reaches a fitting shift and misses the next step. | Improve the response wording or the visible route back to the board. Retest the same phone and keyboard case. |
| The organizer repeatedly cannot keep a response page current across real requests. | First check who owns the page and how they update it. Consider a visible availability flag only when someone can keep it current. Use the evidence to decide whether scheduling needs its own work. |
| A material detail changes after approval. | Pause sharing. Use the existing close and replace workflow and review the replacement. If this repeatedly prevents a coordinator from posting again, scope a revision flow through review. |
| A helper wants to reflect and cannot find or use the garden after service. | Improve the handoff from the fulfilled listing or fix the observed garden step. Verify that the helper can return to their own record. |
| A retry saves two seeds. | Check that the client keeps the same request ID on retry. Retest the same save and verify it leaves one seed. |
| A record disappears after restart or restore. | Reproduce the failure on the recovery setup. Bring a storage or permission change to the CTO and an independent technical reviewer. |

## What to learn from the first live cycle

- Record the organizer’s dated account of what the work accomplished in the private request card. The app’s fulfillment timestamp applies to the whole request.
- Confirm each counted act separately with the organizer. Invite people to a second eligible task only after they agree to hear from the organizer.
- Record how many eligible helpers received the second offer and how many served again with organizer confirmation. Mark missing outcomes as unknown.
- Ask the organizer which route they chose for the next request and why. Ask helpers whether the garden affected their choice. Keep journal contents private.

The live gate needs Bob’s approval of the organizer, current task, referral channel, and host. The Yogi Corps examples guide the rehearsal. The earlier Nourishment and Fast for Hunger proposals stay in the pilot record. [Pilot plan and repeat checks](service-board-learning-v1.1.md) · [Pilot acceptance](../pilot-acceptance.md#gates)

## Revision record

- **0.1** Recorded the eight personas’ discussion, the delegated CEO’s priorities, and the COO and CTO checks.

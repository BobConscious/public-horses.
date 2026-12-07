import { invitationKinds } from '../shared/practice.js';
import { venueDate } from '../shared/quick-shift.js';
import { httpsUrl, requireThat, text } from './validation.js';

const publicRevision = `SELECT MAX(l.profile_version)
  FROM project_profiles l JOIN projects j ON j.id = l.project_id
  WHERE l.profile_id = p.id AND j.status IN ('published', 'closed') AND j.demo = p.demo`;

function invitationInput(input, stamp) {
  requireThat(typeof input.kind === 'string' && Object.hasOwn(invitationKinds, input.kind), 400, 'Choose a kind of invitation.');
  const timeZone = text(input.timeZone, 'time zone', 80);
  let dateAtVenue;
  try {
    if (/^[a-z]/iu.test(timeZone)) dateAtVenue = venueDate(new Date(stamp), timeZone);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  requireThat(dateAtVenue, 400, 'Choose a named time zone.');
  const date = text(input.date, 'event date', 10);
  const midnight = new Date(date + 'T00:00:00Z');
  requireThat(/^\d{4}-\d{2}-\d{2}$/u.test(date) && Number.isFinite(+midnight) && midnight.toISOString().slice(0, 10) === date
    && date >= dateAtVenue, 400, 'Choose today or a future date in the event time zone.');
  return {
    kind: input.kind, title: text(input.title, 'invitation title', 96),
    location: text(input.location, 'in-person location', 120), date, timeZone,
    note: text(input.note, 'invitation details', 240, { optional: true }),
    url: httpsUrl(input.url, 'the organizer’s event page'),
  };
}

function invitationView(row) {
  return row ? { ...JSON.parse(row.details), visible: Boolean(row.visible), version: row.version } : null;
}

export function createPracticeCommunity({ get, all, run, now, transaction, ownedProfile, organizationGarden, shifts }) {
  function publicOrganization(id) {
    return Boolean(get(`SELECT 1 FROM profiles p WHERE p.id = ? AND p.kind = 'organization'
      AND p.demo = 0 AND (${publicRevision}) IS NOT NULL`, id));
  }

  function requireOrganization(owner, id) {
    const profile = ownedProfile(id, owner);
    requireThat(profile.kind === 'organization', 404, 'Organization profile not found.');
  }

  const byProfile = (id) => get('SELECT * FROM practice_invitations WHERE profile_id = ?', id);

  return {
    list(includeDemo) {
      const stamp = now();
      const profiles = all(`SELECT p.id, p.slug, p.demo, v.name, v.location FROM profiles p
        JOIN profile_revisions v ON v.profile_id = p.id AND v.version = (${publicRevision})
        WHERE p.kind = 'organization' AND (p.demo = 0 OR ? = 1) ORDER BY v.name COLLATE NOCASE, p.id`, Number(includeDemo));
      const gardens = [];
      const invitations = [];
      for (const profile of profiles) {
        const { id, slug, name, location } = profile;
        const plotCount = organizationGarden.forOrganization(id, []).length + shifts.forOrganization(id, stamp).length;
        if (plotCount) gardens.push({ slug, name, location, plotCount });
        const invitation = !profile.demo && invitationView(byProfile(id));
        if (invitation?.visible && invitation.date >= venueDate(new Date(stamp), invitation.timeZone)) {
          const { kind, title, date, location: place, note, url } = invitation;
          invitations.push({ kind, title, date, location: place, note, url, organization: { slug, name } });
        }
      }
      invitations.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
      return { gardens, invitations };
    },
    eligible(member) {
      const shiftsServed = get(`SELECT COUNT(DISTINCT o.project_id) AS count FROM volunteer_offers o
        JOIN project_shifts s ON s.project_id = o.project_id JOIN projects p ON p.id = o.project_id
        WHERE o.member_id = ? AND o.confirmed_at IS NOT NULL AND o.served_minutes > 0 AND p.demo = 0`, member).count;
      if (shiftsServed < 3) return false;
      const waters = get(`SELECT COALESCE(SUM(s.waters), 0) AS count FROM seeds s JOIN projects p ON p.id = s.project_id
        WHERE s.member_id = ? AND p.demo = 0`, member).count;
      return waters >= 4;
    },
    ownedInvitation(owner, id) {
      requireOrganization(owner, id);
      return { invitation: invitationView(byProfile(id)), canPublish: publicOrganization(id) };
    },
    publish(owner, id, input) {
      return transaction(() => {
        requireOrganization(owner, id);
        requireThat(publicOrganization(id), 409, 'Publish a service opportunity for this organization first.');
        const details = JSON.stringify(invitationInput(input, now()));
        const current = byProfile(id);
        if (current?.visible && current.details === details) return invitationView(current);
        requireThat(input.version === (current?.version ?? 0), 409, 'The invitation changed. Reload its latest version.');
        run(`INSERT INTO practice_invitations(profile_id, details, visible, version) VALUES (?, ?, 1, 1)
          ON CONFLICT(profile_id) DO UPDATE SET details = excluded.details, visible = 1,
          version = practice_invitations.version + 1`, id, details);
        return invitationView(byProfile(id));
      });
    },
    withdraw(owner, id, version) {
      return transaction(() => {
        requireOrganization(owner, id);
        const current = byProfile(id);
        if (!current?.visible) return invitationView(current);
        requireThat(version === current.version, 409, 'The invitation changed. Reload its latest version.');
        run('UPDATE practice_invitations SET visible = 0, version = version + 1 WHERE profile_id = ?', id);
        return invitationView(byProfile(id));
      });
    },
  };
}

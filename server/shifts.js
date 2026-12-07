import { requireThat, text } from './validation.js';
import { createShiftPasses } from './shift-pass.js';

const completedReports = `SELECT p.id, p.title, p.field, l.profile_id, s.start_local,
  r.outcome, r.visible, r.version, r.recorded_at,
  COUNT(CASE WHEN o.served_minutes > 0 THEN 1 END) AS volunteer_count,
  COALESCE(SUM(o.served_minutes), 0) AS verified_minutes
  FROM shift_reports r
  JOIN project_shifts s ON s.project_id = r.project_id
  JOIN projects p ON p.id = r.project_id
  JOIN project_profiles l ON l.project_id = p.id
  LEFT JOIN volunteer_offers o ON o.project_id = p.id`;

function reportView(row) {
  return row ? {
    outcome: row.outcome, visible: Boolean(row.visible), version: row.version, recordedAt: row.recorded_at,
    volunteerCount: row.volunteer_count, verifiedMinutes: row.verified_minutes,
  } : null;
}

export function createShifts({ get, all, run, now, transaction, ownedProject, publicProject, venueFor }) {
  const reportFor = (project) => reportView(get(`${completedReports} WHERE p.id = ? GROUP BY p.id`, project));
  const forProject = (project) => {
    const row = get(`SELECT s.*, w.details FROM project_shifts s
      LEFT JOIN shift_welcomes w ON w.project_id = s.project_id WHERE s.project_id = ?`, project);
    return row ? {
      startLocal: row.start_local, endLocal: row.end_local, startsAt: row.starts_at, endsAt: row.ends_at,
      timeZone: row.time_zone, bring: row.bring, crew: row.crew,
      ...(row.details && { welcome: JSON.parse(row.details) }),
    } : null;
  };

  function nextCrewShift(project, stamp) {
    return get(`SELECT candidate.slug, candidate.title FROM project_shifts current
      JOIN project_profiles source ON source.project_id = current.project_id
      JOIN project_profiles target ON target.profile_id = source.profile_id
      JOIN projects candidate ON candidate.id = target.project_id
      JOIN project_shifts upcoming ON upcoming.project_id = candidate.id
      WHERE current.project_id = ? AND current.ends_at <= ? AND current.crew <> ''
      AND upcoming.crew = current.crew COLLATE NOCASE AND upcoming.starts_at > ?
      AND candidate.status = 'published' AND candidate.demo = 0
      ORDER BY upcoming.starts_at, candidate.id LIMIT 1`, project, stamp, stamp) ?? null;
  }

  function ownerContext(owner, id) {
    const project = ownedProject(id, owner);
    const shift = forProject(id);
    requireThat(shift && !project.demo && ['published', 'closed'].includes(project.status),
      404, 'Published shift not found.');
    const profile = get(`SELECT p.kind FROM project_profiles l
      JOIN profiles p ON p.id = l.profile_id WHERE l.project_id = ?`, id);
    return { shift, organization: profile.kind === 'organization' };
  }

  const passes = createShiftPasses({ get, all, run, now, transaction, forProject, ownerContext, publicProject, venueFor });

  return {
    passes,
    forProject,
    nextCrewShift,
    setSchedule(project, shift) {
      if (!shift) {
        run('DELETE FROM project_shifts WHERE project_id = ?', project);
        return;
      }
      requireThat(shift.startsAt > now(), 400, 'Choose a shift that starts in the future.');
      run(`INSERT INTO project_shifts(project_id, start_local, end_local, starts_at, ends_at, time_zone, bring, crew)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET
        start_local = excluded.start_local, end_local = excluded.end_local, starts_at = excluded.starts_at,
        ends_at = excluded.ends_at, time_zone = excluded.time_zone, bring = excluded.bring, crew = excluded.crew`,
      project, shift.startLocal, shift.endLocal, shift.startsAt, shift.endsAt, shift.timeZone, shift.bring, shift.crew);
      if (shift.welcome) {
        run(`INSERT INTO shift_welcomes(project_id, details) VALUES (?, ?)
          ON CONFLICT(project_id) DO UPDATE SET details = excluded.details`, project, JSON.stringify(shift.welcome));
      } else run('DELETE FROM shift_welcomes WHERE project_id = ?', project);
    },
    forListing(owner, project) {
      const { shift } = ownerContext(owner, project);
      const stamp = now();
      const ended = shift.endsAt <= stamp;
      const report = reportFor(project);
      return {
        ended, report,
        canCheckout: Boolean(shift.welcome && !report && Date.parse(stamp) >= Date.parse(shift.startsAt) + 60000),
        roster: passes.roster(project),
        nextCrewShift: ended ? nextCrewShift(project, now()) : null,
      };
    },
    confirmPlace(owner, project, offerId) {
      return transaction(() => {
        const { shift } = ownerContext(owner, project);
        const offer = get('SELECT confirmed_at FROM volunteer_offers WHERE id = ? AND project_id = ?', offerId, project);
        requireThat(offer, 404, 'Shift request not found.');
        if (offer.confirmed_at) return;
        const stamp = now();
        requireThat(stamp < shift.endsAt, 409, 'The shift has ended.');
        run('UPDATE volunteer_offers SET confirmed_at = ? WHERE id = ?', stamp, offerId);
        passes.matchBuddies(project);
      });
    },
    saveReport(owner, project, input) {
      const outcome = text(input.outcome, 'what the group accomplished', 360);
      const { version, visible, attendance } = input;
      requireThat(typeof visible === 'boolean', 400, 'Choose whether to share the report in the public garden.');
      requireThat(Array.isArray(attendance), 400, 'Include the confirmed roster.');
      const minutes = new Map();
      const previous = new Map();
      for (const entry of attendance) {
        requireThat(typeof entry?.id === 'string' && !minutes.has(entry.id) && Number.isInteger(entry.minutes)
          && entry.minutes >= 0 && entry.minutes <= 1440, 400, 'Enter whole minutes from 0 to 1440 for each volunteer.');
        minutes.set(entry.id, entry.minutes);
        if (entry.previousMinutes !== undefined) previous.set(entry.id, entry.previousMinutes);
      }
      return transaction(() => {
        const { shift, organization } = ownerContext(owner, project);
        const stamp = now();
        requireThat(shift.endsAt <= stamp, 409, 'Save the attendance after the shift ends.');
        requireThat(!visible || organization, 400, 'Only an organization can share a garden update.');
        const roster = all(`SELECT id, served_minutes FROM volunteer_offers
          WHERE project_id = ? AND confirmed_at IS NOT NULL`, project);
        requireThat(minutes.size === roster.length && roster.every(({ id }) => minutes.has(id)),
          409, 'The confirmed roster changed. Reload it and check the attendance.');
        const current = reportFor(project);
        const unchanged = roster.every((row) => row.served_minutes === minutes.get(row.id));
        if (current && current.outcome === outcome && current.visible === visible && unchanged) return current;
        requireThat(Number.isSafeInteger(version) && version >= 0, 400, 'Refresh to get the current report version.');
        requireThat(version === (current?.version ?? 0), 409, 'The report changed. Reload it and check the attendance.');
        requireThat(roster.every(({ id, served_minutes: served }) => !previous.has(id) || previous.get(id) === served),
          409, 'Attendance changed during checkout. Reload the roster before saving.');
        passes.reportAttendance(project, minutes, stamp);
        run(`INSERT INTO shift_reports(project_id, outcome, visible, version, recorded_at) VALUES (?, ?, ?, 1, ?)
          ON CONFLICT(project_id) DO UPDATE SET outcome = excluded.outcome, visible = excluded.visible,
          version = shift_reports.version + 1, recorded_at = excluded.recorded_at`,
        project, outcome, Number(visible), stamp);
        return reportFor(project);
      });
    },
    forOrganization(profile, stamp) {
      return all(`${completedReports} WHERE l.profile_id = ? AND r.visible = 1 AND p.demo = 0
        AND p.status IN ('published', 'closed') GROUP BY p.id`, profile).map((row) => ({
        id: row.id, title: row.title, field: row.field,
        eventDate: row.start_local.slice(0, 10), startTime: row.start_local.slice(11),
        outcome: row.outcome, volunteerCount: row.volunteer_count, verifiedMinutes: row.verified_minutes,
        nextProjectSlug: nextCrewShift(row.id, stamp)?.slug ?? null,
      }));
    },
  };
}

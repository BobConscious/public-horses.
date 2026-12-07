import { randomUUID } from 'node:crypto';
import { expectVersion, requireThat, text } from './validation.js';

const organizationListings = `FROM projects p JOIN project_profiles l ON l.project_id = p.id
  JOIN profiles org ON org.id = l.profile_id`;
const publicGardenListing = `p.status IN ('published', 'closed')
  AND org.kind = 'organization' AND org.demo = p.demo`;
const gardenListing = `${publicGardenListing} AND p.demo = 0`;
const plotDetails = `SELECT g.*, p.title, p.field ${organizationListings}
  JOIN organization_garden_plots g ON g.project_id = p.id WHERE ${publicGardenListing}`;
const plotOrder = 'ORDER BY g.event_date DESC, g.start_time DESC, g.id';

function eventInput(input, today) {
  const eventDate = text(input.eventDate, 'an event date', 10);
  requireThat(/^\d{4}-\d{2}-\d{2}$/u.test(eventDate), 400, 'Choose a valid event date.');
  const date = new Date(eventDate + 'T00:00:00.000Z');
  requireThat(Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === eventDate,
    400, 'Choose a valid event date.');
  requireThat(eventDate <= today, 400, 'Choose today or an earlier date for a completed event.');
  const startTime = text(input.startTime, 'the start time', 5, { optional: true });
  requireThat(startTime === '' || /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(startTime),
    400, 'Choose a valid start time.');
  const { volunteerCount } = input;
  requireThat(Number.isSafeInteger(volunteerCount) && volunteerCount >= 0,
    400, 'Enter the number of volunteers who took part.');
  return {
    eventDate, startTime, volunteerCount,
    outcome: text(input.outcome, 'what the group accomplished', 360),
    nextProjectId: text(input.nextProjectId, 'a follow-up listing', 128, { optional: true }) || null,
  };
}

function publicPlot(row, nextProjectSlug) {
  return {
    id: row.id, title: row.title, field: row.field,
    eventDate: row.event_date, startTime: row.start_time, outcome: row.outcome,
    volunteerCount: row.volunteer_count, nextProjectSlug: nextProjectSlug ?? null,
  };
}

function ownedPlot(row) {
  return {
    id: row.id, eventDate: row.event_date, startTime: row.start_time, outcome: row.outcome,
    volunteerCount: row.volunteer_count, nextProjectId: row.next_project_id,
    visible: Boolean(row.visible), version: row.version,
  };
}

function matchesReport(row, data) {
  return row.event_date === data.eventDate && row.start_time === data.startTime
    && row.outcome === data.outcome && row.volunteer_count === data.volunteerCount
    && row.next_project_id === data.nextProjectId;
}

export function createOrganizationGarden({ get, all, run, transaction, today }) {
  const byId = (id) => get('SELECT * FROM organization_garden_plots WHERE id = ?', id);
  const atTime = (project, data) => get(`SELECT * FROM organization_garden_plots
    WHERE project_id = ? AND event_date = ? AND start_time = ?`, project, data.eventDate, data.startTime);

  function ownerListing(owner, id) {
    const row = get(`SELECT p.id, l.profile_id ${organizationListings}
      WHERE p.id = ? AND p.owner_id = ? AND ${gardenListing}
      AND NOT EXISTS (SELECT 1 FROM project_shifts s WHERE s.project_id = p.id)`, id, owner);
    requireThat(row, 404, 'Published listing for a manual garden plot not found.');
    return row;
  }

  function checkFollowUp(profile, id) {
    if (!id) return;
    const current = get(`SELECT 1 ${organizationListings} WHERE p.id = ? AND l.profile_id = ?
      AND ${gardenListing} AND p.status = 'published' AND p.ends_at >= ?`, id, profile, today());
    requireThat(current, 400, 'Choose an open listing from this organization.');
  }

  return {
    seedDemoPlots(id, examples) {
      for (const example of examples) {
        const { eventDate, startTime, outcome, volunteerCount } = eventInput(example, today());
        run(`INSERT INTO organization_garden_plots(id, project_id, event_date, start_time, outcome, volunteer_count, next_project_id)
          SELECT ?, p.id, ?, ?, ?, ?, p.id ${organizationListings}
          WHERE p.id = ? AND ${publicGardenListing} AND p.demo = 1
          ON CONFLICT(project_id, event_date, start_time) DO NOTHING`,
        `${id}:${eventDate}:${startTime}`, eventDate, startTime, outcome, volunteerCount, id);
      }
    },
    forOrganization(profileId, openProjects) {
      const slugs = new Map(openProjects.map(({ id, slug }) => [id, slug]));
      return all(`${plotDetails} AND l.profile_id = ? AND g.visible = 1 ${plotOrder}`, profileId)
        .map((row) => publicPlot(row, slugs.get(row.next_project_id)));
    },
    forListing(owner, project) {
      ownerListing(owner, project);
      return all(`SELECT g.* FROM organization_garden_plots g WHERE g.project_id = ? ${plotOrder}`,
        project).map(ownedPlot);
    },
    publish(owner, id, input) {
      requireThat(input.metGoal === true, 400, 'Confirm that the event met its goal.');
      const data = eventInput(input, today());
      return transaction(() => {
        const project = ownerListing(owner, id);
        const prior = atTime(id, data);
        if (prior) {
          requireThat(matchesReport(prior, data), 409, 'A plot already uses this event date and start time. Edit that plot.');
          return ownedPlot(prior);
        }
        checkFollowUp(project.profile_id, data.nextProjectId);
        const plot = randomUUID();
        run(`INSERT INTO organization_garden_plots(id, project_id, event_date, start_time, outcome, volunteer_count, next_project_id)
          VALUES(?, ?, ?, ?, ?, ?, ?)`, plot, id, data.eventDate, data.startTime, data.outcome, data.volunteerCount, data.nextProjectId);
        return ownedPlot(byId(plot));
      });
    },
    update(owner, id, plot, input) {
      const data = eventInput(input, today());
      requireThat(typeof input.visible === 'boolean', 400, 'Choose whether to show the plot in the public garden.');
      return transaction(() => {
        const project = ownerListing(owner, id);
        const current = byId(plot);
        requireThat(current?.project_id === id, 404, 'Garden plot not found.');
        if (matchesReport(current, data) && Boolean(current.visible) === input.visible) return ownedPlot(current);
        expectVersion(input.version, current, 'garden plot');
        const duplicate = atTime(id, data);
        requireThat(!duplicate || duplicate.id === plot, 409, 'A plot already uses this event date and start time.');
        if (data.nextProjectId !== current.next_project_id) checkFollowUp(project.profile_id, data.nextProjectId);
        run(`UPDATE organization_garden_plots SET event_date = ?, start_time = ?, outcome = ?,
          volunteer_count = ?, next_project_id = ?, visible = ?, version = version + 1 WHERE id = ?`,
        data.eventDate, data.startTime, data.outcome, data.volunteerCount, data.nextProjectId, Number(input.visible), plot);
        return ownedPlot(byId(plot));
      });
    },
  };
}

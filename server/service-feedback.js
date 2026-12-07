import { randomUUID } from 'node:crypto';
import { requireThat, text } from './validation.js';

const feedbackDetails = `SELECT f.*, p.title AS project_title, p.slug AS project_slug, m.name AS volunteer_name
  FROM service_feedback f JOIN projects p ON p.id = f.project_id JOIN members m ON m.id = f.volunteer_id`;
const concernDetails = `SELECT c.*, p.title AS project_title, m.name AS reporter_name
  FROM service_concerns c JOIN projects p ON p.id = c.project_id JOIN members m ON m.id = c.reporter_id`;
const independentConcern = `EXISTS (
  SELECT 1 FROM members steward WHERE steward.id = ? AND steward.concern_steward = 1
  AND steward.id NOT IN (c.reporter_id, p.owner_id)
  AND NOT EXISTS (SELECT 1 FROM service_feedback f WHERE f.project_id = p.id AND f.volunteer_id = steward.id)
  AND NOT EXISTS (SELECT 1 FROM seeds s WHERE s.project_id = p.id AND s.member_id = steward.id)
  AND NOT EXISTS (SELECT 1 FROM volunteer_offers o
    WHERE o.project_id = p.id AND o.member_id = steward.id AND o.confirmed_at IS NOT NULL)
)`;

function feedbackView(row) {
  return row ? {
    volunteer: row.volunteer_sent_at
      ? { experience: row.experience, note: row.volunteer_note, sentAt: row.volunteer_sent_at } : null,
    organizer: row.organizer_sent_at ? { note: row.organizer_note, sentAt: row.organizer_sent_at } : null,
  } : null;
}

function organizerView(row) {
  return {
    id: row.id, projectTitle: row.project_title, projectSlug: row.project_slug, volunteerName: row.volunteer_name,
    ...feedbackView(row),
  };
}

function concernView(row) {
  return { id: row.id, note: row.note, sentAt: row.sent_at, reviewedAt: row.reviewed_at, reply: row.reply };
}

function stewardView(row) {
  return { ...concernView(row), projectTitle: row.project_title, reporterName: row.reporter_name };
}

export function createServiceFeedback({ get, all, run, now, transaction, publicProject }) {
  const memberFeedback = (project, member) =>
    get('SELECT * FROM service_feedback WHERE project_id = ? AND volunteer_id = ?', project, member);

  function recordParticipant(project, member) {
    run(`INSERT INTO service_feedback(id, project_id, volunteer_id) VALUES(?, ?, ?)
      ON CONFLICT(project_id, volunteer_id) DO NOTHING`, randomUUID(), project, member);
  }

  function requireSteward(member) {
    requireThat(get('SELECT 1 FROM members WHERE id = ? AND concern_steward = 1', member),
      403, 'Concern review access is required.');
  }

  return {
    recordParticipant,
    importConfirmationParticipants() {
      run(`INSERT INTO service_feedback(id, project_id, volunteer_id)
        SELECT lower(hex(randomblob(16))), s.project_id, s.member_id
        FROM seeds s JOIN service_confirmations c ON c.seed_id = s.id
        JOIN projects p ON p.id = s.project_id
        WHERE p.demo = 0 AND p.owner_id <> s.member_id
        GROUP BY s.project_id, s.member_id ON CONFLICT(project_id, volunteer_id) DO NOTHING`);
    },
    forOpportunity(member, slug) {
      const project = publicProject(slug);
      const canLeaveFeedback = project.owner_id !== member;
      return {
        canLeaveFeedback,
        feedback: canLeaveFeedback ? feedbackView(memberFeedback(project.id, member)) : null,
        concerns: all(`SELECT * FROM service_concerns WHERE project_id = ? AND reporter_id = ?
          ORDER BY sent_at DESC, id`, project.id, member).map(concernView),
      };
    },
    shareExperience(member, slug, input) {
      const note = text(input.note, 'feedback for the organizer', 600);
      const { experience } = input;
      requireThat(experience === 'helped' || experience === 'planned', 400, 'Choose how you took part.');
      return transaction(() => {
        const project = publicProject(slug);
        requireThat(project.owner_id !== member, 403, 'Use My projects to send feedback to a volunteer.');
        const prior = memberFeedback(project.id, member);
        if (prior?.volunteer_sent_at) {
          requireThat(prior.experience === experience && prior.volunteer_note === note, 409,
            'You already shared feedback for this opportunity.');
          return feedbackView(prior);
        }
        recordParticipant(project.id, member);
        run(`UPDATE service_feedback SET experience = ?, volunteer_note = ?, volunteer_sent_at = ?
          WHERE project_id = ? AND volunteer_id = ?`, experience, note, now(), project.id, member);
        return feedbackView(memberFeedback(project.id, member));
      });
    },
    forOrganizer(owner) {
      return all(`${feedbackDetails} WHERE p.owner_id = ? AND p.demo = 0
        ORDER BY f.organizer_sent_at IS NOT NULL, f.volunteer_sent_at DESC, p.title, m.name, f.id`,
      owner).map(organizerView);
    },
    shareOrganizerFeedback(owner, id, value) {
      const note = text(value, 'feedback for the volunteer', 600);
      const owned = () => get(`${feedbackDetails} WHERE f.id = ? AND p.owner_id = ? AND p.demo = 0`, id, owner);
      return transaction(() => {
        const prior = owned();
        requireThat(prior, 404, 'Feedback exchange not found.');
        if (!prior.organizer_sent_at) {
          run('UPDATE service_feedback SET organizer_note = ?, organizer_sent_at = ? WHERE id = ?', note, now(), id);
        } else {
          requireThat(prior.organizer_note === note, 409, 'You already sent feedback to this volunteer.');
        }
        return organizerView(owned());
      });
    },
    reportConcern(member, slug, input) {
      const note = text(input.note, 'a description of the concern', 1200);
      const requestId = text(input.requestId, 'a request ID', 128);
      return transaction(() => {
        const project = publicProject(slug);
        const prior = get('SELECT * FROM service_concerns WHERE reporter_id = ? AND request_id = ?', member, requestId);
        if (prior) {
          requireThat(prior.project_id === project.id && prior.note === note, 409, 'Report details changed. Start a new report.');
          return concernView(prior);
        }
        const id = randomUUID();
        run(`INSERT INTO service_concerns(id, project_id, reporter_id, request_id, note, sent_at)
          VALUES(?, ?, ?, ?, ?, ?)`, id, project.id, member, requestId, note, now());
        return concernView(get('SELECT * FROM service_concerns WHERE id = ?', id));
      });
    },
    forSteward(member) {
      requireSteward(member);
      return all(`${concernDetails} WHERE ${independentConcern}
        ORDER BY c.reviewed_at IS NOT NULL, c.sent_at, c.id`, member).map(stewardView);
    },
    reviewConcern(member, id, value) {
      const reply = text(value, 'a reply to the reporter', 600, { optional: true });
      const accessible = () => get(`${concernDetails} WHERE c.id = ? AND ${independentConcern}`, id, member);
      return transaction(() => {
        requireSteward(member);
        const prior = accessible();
        requireThat(prior, 404, 'Concern not found.');
        if (!prior.reviewed_at) {
          run(`UPDATE service_concerns SET reviewed_by = ?, reviewed_at = ?, reply = ? WHERE id = ?`,
            member, now(), reply, id);
        } else {
          requireThat(prior.reply === reply, 409, 'This concern already has a response.');
        }
        return stewardView(accessible());
      });
    },
  };
}

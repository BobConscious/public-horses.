import { randomBytes, randomUUID } from 'node:crypto';
import { phoneTapWindowMs, seedReminder } from '../shared/shifts.js';
import { arrivalWindowMs, releaseWindowMs } from '../shared/practice.js';
import { requireThat, text } from './validation.js';

const checkoutDuration = 2 * 60 * 1000;
const arrivalLead = 2 * 60 * 60 * 1000;
const unclaimedLifetime = 60 * 60 * 1000;
export const guestPassLifetime = 365 * 24 * 60 * 60 * 1000;

const offerDetails = `SELECT o.*, p.title, p.slug, p.organization, p.location,
  s.starts_at, s.ends_at, c.arrived_at, c.buddy_preference, c.verified_at, c.seed_id, image.alt AS photo_alt,
  c.checkout_id, c.checkout_until, c.host_tap, c.volunteer_tap, seed.waters,
  w.project_id IS NOT NULL AS has_welcome, r.recorded_at, dismissal.dismissed_at AS release_dismissed_at
  FROM volunteer_offers o JOIN projects p ON p.id = o.project_id
  JOIN project_shifts s ON s.project_id = p.id
  LEFT JOIN shift_welcomes w ON w.project_id = p.id
  LEFT JOIN shift_checkins c ON c.offer_id = o.id
  LEFT JOIN shift_reports r ON r.project_id = p.id
  LEFT JOIN project_images image ON image.project_id = p.id
  LEFT JOIN seeds seed ON seed.id = c.seed_id
  LEFT JOIN shift_release_dismissals dismissal ON dismissal.offer_id = o.id`;

function bookends(offer, stamp) {
  const current = Date.parse(stamp);
  const untilStart = Date.parse(offer.starts_at) - current;
  const sinceVerification = current - Date.parse(offer.verified_at ?? offer.recorded_at);
  return {
    arrival: Boolean(offer.confirmed_at && offer.served_minutes === null && untilStart > 0 && untilStart <= arrivalWindowMs),
    release: Boolean(offer.served_minutes > 0 && !offer.release_dismissed_at
      && sinceVerification >= 0 && sinceVerification < releaseWindowMs),
  };
}

export function createShiftPasses({ get, all, run, now, transaction, forProject, ownerContext, publicProject, venueFor }) {
  function activePass(hash) {
    return hash ? get('SELECT member_id AS id FROM shift_guests WHERE token_hash = ? AND valid_until > ?',
      hash, Date.parse(now())) : null;
  }

  function offerFor(id, member) {
    const offer = get(`${offerDetails} WHERE o.id = ? AND o.member_id = ?`, id, member);
    requireThat(offer, 404, 'Shift pass not found.');
    return offer;
  }

  function hostedOffer(owner, project, id) {
    ownerContext(owner, project);
    const offer = get(`${offerDetails} WHERE o.id = ? AND o.project_id = ?`, id, project);
    requireThat(offer?.has_welcome && offer.confirmed_at, 404, 'Confirmed shift place not found.');
    return offer;
  }

  function seatsUsed(project) {
    const { seats } = get(`SELECT (SELECT COUNT(*) FROM volunteer_offers WHERE project_id = ?) +
      (SELECT COUNT(*) FROM shift_buddy_links b JOIN volunteer_offers o ON o.id = b.owner_offer
        WHERE o.project_id = ? AND b.claimed_offer IS NULL) AS seats`, project, project);
    return seats;
  }

  function canWelcome(offer) {
    return Boolean(get(`SELECT 1 FROM volunteer_offers prior
      JOIN project_profiles earlier ON earlier.project_id = prior.project_id
      JOIN project_profiles current ON current.profile_id = earlier.profile_id
      WHERE current.project_id = ? AND prior.member_id = ? AND prior.served_minutes > 0
      AND prior.project_id <> current.project_id LIMIT 1`, offer.project_id, offer.member_id));
  }

  function matchBuddies(project) {
    const available = all(`SELECT o.id, o.member_id, o.project_id, c.buddy_preference FROM volunteer_offers o
      JOIN shift_checkins c ON c.offer_id = o.id
      WHERE o.project_id = ? AND o.confirmed_at IS NOT NULL AND c.buddy_preference <> ''
      AND NOT EXISTS (SELECT 1 FROM shift_pairs p WHERE p.newcomer = o.id OR p.buddy = o.id)
      ORDER BY o.created_at, o.id`, project);
    const newcomers = available.filter((row) => row.buddy_preference === 'pair');
    const regulars = available.filter((row) => row.buddy_preference === 'welcome' && canWelcome(row));
    for (let index = 0; index < Math.min(newcomers.length, regulars.length); index += 1) {
      run('INSERT INTO shift_pairs(newcomer, buddy) VALUES (?, ?)', newcomers[index].id, regulars[index].id);
    }
  }

  function pairFor(id) {
    return get(`SELECT o.name FROM shift_pairs p JOIN volunteer_offers o
      ON o.id = CASE WHEN p.newcomer = ? THEN p.buddy ELSE p.newcomer END
      WHERE p.newcomer = ? OR p.buddy = ?`, id, id, id)?.name ?? null;
  }

  function checkoutState(offer, side, stamp) {
    if (offer.served_minutes > 0) return { verified: true };
    if (!offer.checkout_id || offer.checkout_until <= stamp) return null;
    const signal = side === 'host' ? offer.host_tap : offer.volunteer_tap;
    const peer = side === 'host' ? offer.volunteer_tap : offer.host_tap;
    return {
      id: offer.checkout_id, expiresAt: offer.checkout_until,
      sent: signal !== null, peerReady: peer !== null && stamp - peer <= phoneTapWindowMs,
      needsRestart: [signal, peer].some((time) => time !== null && stamp - time > phoneTapWindowMs),
    };
  }

  function passView(offer, stamp) {
    const shift = forProject(offer.project_id);
    const before = stamp < offer.starts_at;
    const arrived = Boolean(offer.arrived_at);
    const status = offer.served_minutes > 0 ? 'attended' : offer.served_minutes === 0 ? 'absent'
      : offer.confirmed_at ? (stamp >= offer.ends_at ? 'awaiting' : 'confirmed')
        : stamp >= offer.ends_at ? 'unconfirmed' : 'pending';
    const link = before ? get('SELECT token, claimed_offer FROM shift_buddy_links WHERE owner_offer = ?', offer.id) : null;
    return {
      id: offer.id, projectSlug: offer.slug, projectTitle: offer.title, name: offer.name, status, shift,
      venue: venueFor(offer.project_id, offer.slug),
      organizer: offer.organization, location: offer.location, arrived, canWithdraw: before,
      greeterPhoto: offer.photo_alt && shift.welcome
        ? { url: `/api/projects/${encodeURIComponent(offer.slug)}/image`, alt: offer.photo_alt } : null,
      canArrive: Boolean(offer.has_welcome && offer.confirmed_at && !arrived && status === 'confirmed'
        && Date.parse(stamp) >= Date.parse(offer.starts_at) - arrivalLead),
      preference: offer.buddy_preference ?? '', buddyName: pairFor(offer.id),
      canWelcome: before && canWelcome(offer), buddy: link ? { token: link.token, claimed: Boolean(link.claimed_offer) } : null,
      checkout: checkoutState(offer, 'volunteer', Date.parse(stamp)),
      bookends: bookends(offer, stamp),
      minutes: offer.served_minutes, recordedAt: offer.recorded_at ?? offer.verified_at,
      seedId: offer.seed_id,
      waterReminder: status === 'attended' && seedReminder(offer.verified_at, offer.waters, stamp),
    };
  }

  function recordAttendance(offer, minutes, stamp) {
    run('UPDATE volunteer_offers SET served_minutes = ? WHERE id = ?', minutes, offer.id);
    if (!minutes) return;
    const verifiedAt = offer.verified_at ?? (offer.served_minutes > 0 ? offer.recorded_at : null) ?? stamp;
    run(`INSERT INTO shift_checkins(offer_id, verified_at) VALUES (?, ?)
      ON CONFLICT(offer_id) DO UPDATE SET verified_at = COALESCE(shift_checkins.verified_at, excluded.verified_at),
      checkout_id = NULL, checkout_until = NULL, host_tap = NULL, volunteer_tap = NULL`, offer.id, verifiedAt);
    if (!offer.has_welcome || offer.seed_id) return;
    const seed = randomUUID();
    run(`INSERT INTO seeds(id, member_id, request_id, project_id, project_title, type, intention, note, created_at)
      SELECT ?, ?, ?, id, title, ?, field, '', ? FROM projects WHERE id = ?`,
    seed, offer.member_id, randomUUID(), offer.type, stamp, offer.project_id);
    run('UPDATE shift_checkins SET seed_id = ? WHERE offer_id = ?', seed, offer.id);
  }

  function verify(offer, stamp) {
    if (offer.served_minutes > 0) return;
    requireThat(!offer.recorded_at, 409, 'Update attendance in the saved impact report.');
    const start = Math.max(Date.parse(offer.starts_at), offer.arrived_at ? Date.parse(offer.arrived_at) : 0);
    const end = Math.min(Date.parse(stamp), Date.parse(offer.ends_at));
    const minutes = Math.floor((end - start) / 60000);
    requireThat(minutes >= 1, 409, 'Confirm service after at least one minute has passed.');
    recordAttendance(offer, minutes, stamp);
  }

  return {
    activePass,
    issue(hash) {
      return transaction(() => {
        const stamp = Date.parse(now());
        run('DELETE FROM shift_guests WHERE member_id IS NULL AND valid_until <= ?', stamp);
        run('INSERT INTO shift_guests(token_hash, valid_until) VALUES (?, ?)', hash, stamp + unclaimedLifetime);
      });
    },
    join(member, guestHash, slug, input) {
      const name = text(input.name, 'your name', 80);
      const phone = text(input.phone, 'your phone number', 32);
      const digits = phone.replace(/\D/gu, '');
      requireThat(/^\+?[\d ().-]+$/u.test(phone) && digits.length >= 7 && digits.length <= 15,
        400, 'Enter a phone number with 7 to 15 digits.');
      requireThat(input.buddy === undefined || (typeof input.buddy === 'string' && /^[a-f\d]{48}$/u.test(input.buddy)),
        400, 'This buddy link is invalid.');
      return transaction(() => {
        const project = publicProject(slug, false);
        const shift = forProject(project.id);
        requireThat(shift?.welcome, 404, 'This shift has no guest signup.');
        const privatePass = member ? null : activePass(guestHash);
        requireThat(member || privatePass, 401, 'Open a private shift pass to join.');
        member ??= privatePass.id;
        requireThat(project.owner_id !== member, 409, 'Use your organizer workspace to manage this shift.');
        const stamp = now();
        const existing = member ? get(`${offerDetails} WHERE o.member_id = ? AND o.project_id = ?`, member, project.id) : null;
        const link = input.buddy ? get(`SELECT b.* FROM shift_buddy_links b JOIN volunteer_offers o
          ON o.id = b.owner_offer WHERE b.token = ? AND o.project_id = ?`, input.buddy, project.id) : null;
        if (input.buddy) requireThat(link && (link.claimed_offer === null || link.claimed_offer === existing?.id)
          && link.owner_offer !== existing?.id, 409, 'This buddy link no longer holds a place.');
        if (existing) {
          requireThat(!link || link.claimed_offer === existing.id, 409, 'You already have your own place for this shift.');
          return passView(existing, stamp);
        }
        requireThat(project.status === 'published' && stamp < shift.startsAt, 409, 'Signups for this shift are closed.');
        requireThat(link || seatsUsed(project.id) < shift.welcome.capacity, 409, 'This shift is full.');
        if (!member) {
          member = randomUUID();
          run('INSERT INTO members(id, name, email, password_hash) VALUES (?, ?, ?, ?)',
            member, name, `${member}@shift-pass.invalid`, 'disabled');
          run('UPDATE shift_guests SET member_id = ?, valid_until = ? WHERE token_hash = ?',
            member, Date.parse(stamp) + guestPassLifetime, guestHash);
        }
        const { type } = get(`SELECT type FROM needs WHERE project_id = ? AND type IN ('time', 'skills')
          ORDER BY CASE WHEN type = 'time' THEN 0 ELSE 1 END LIMIT 1`, project.id);
        const id = randomUUID();
        run(`INSERT INTO volunteer_offers(id, member_id, project_id, type, name, email, availability, note, created_at)
          VALUES (?, ?, ?, ?, ?, '', '', '', ?)`, id, member, project.id, type, name, stamp);
        run('INSERT INTO shift_checkins(offer_id, phone) VALUES (?, ?)', id, phone);
        if (link) run('UPDATE shift_buddy_links SET claimed_offer = ? WHERE token = ?', id, input.buddy);
        return passView(offerFor(id, member), stamp);
      });
    },
    list(member, slug) {
      if (!member) return [];
      return all(`${offerDetails} WHERE o.member_id = ? AND (? IS NULL OR p.slug = ?)
        ORDER BY s.starts_at DESC, o.id`, member, slug, slug).map((row) => passView(row, now()));
    },
    active(member) {
      if (!member) return null;
      const stamp = now();
      const since = new Date(Date.parse(stamp) - releaseWindowMs).toISOString();
      const offers = all(`${offerDetails} WHERE o.member_id = ? AND (
        (o.served_minutes IS NULL AND s.ends_at > ?) OR
        (o.served_minutes > 0 AND dismissal.dismissed_at IS NULL AND COALESCE(c.verified_at, r.recorded_at) > ?)
      ) ORDER BY s.starts_at, o.id`, member, stamp, since);
      const offer = offers.find((row) => bookends(row, stamp).arrival)
        ?? offers.find((row) => row.confirmed_at && row.served_minutes === null && row.starts_at <= stamp)
        ?? offers.findLast((row) => bookends(row, stamp).release)
        ?? offers.find((row) => row.confirmed_at && row.served_minutes === null)
        ?? offers.find((row) => row.served_minutes === null && stamp < row.starts_at);
      return offer ? passView(offer, stamp) : null;
    },
    dismissRelease(member, id) {
      return transaction(() => {
        const offer = offerFor(id, member);
        const stamp = now();
        if (offer.release_dismissed_at) return passView(offer, stamp);
        requireThat(bookends(offer, stamp).release, 409, 'This shift reflection has ended.');
        run('INSERT INTO shift_release_dismissals(offer_id, dismissed_at) VALUES (?, ?)', id, stamp);
        return passView(offerFor(id, member), stamp);
      });
    },
    arrive(member, id) {
      return transaction(() => {
        const offer = offerFor(id, member);
        const stamp = now();
        const pass = passView(offer, stamp);
        if (pass.arrived) return pass;
        requireThat(pass.canArrive, 409, 'Check-in opens two hours before the shift for confirmed volunteers.');
        run(`INSERT INTO shift_checkins(offer_id, arrived_at) VALUES (?, ?)
          ON CONFLICT(offer_id) DO UPDATE SET arrived_at = excluded.arrived_at`, id, stamp);
        return passView(offerFor(id, member), stamp);
      });
    },
    invite(member, id, reserve) {
      requireThat(typeof reserve === 'boolean', 400, 'Choose whether to hold a buddy place.');
      return transaction(() => {
        const offer = offerFor(id, member);
        const stamp = now();
        const shift = forProject(offer.project_id);
        const project = get('SELECT status FROM projects WHERE id = ?', offer.project_id);
        requireThat(shift.welcome && stamp < offer.starts_at && project.status === 'published',
          409, 'Buddy invitations are available before the shift starts.');
        const prior = get('SELECT claimed_offer FROM shift_buddy_links WHERE owner_offer = ?', id);
        if (reserve && !prior) {
          requireThat(seatsUsed(offer.project_id) < shift.welcome.capacity, 409, 'There is no extra place for a buddy.');
          run('INSERT INTO shift_buddy_links(owner_offer, token) VALUES (?, ?)', id, randomBytes(24).toString('hex'));
        }
        if (!reserve) run('DELETE FROM shift_buddy_links WHERE owner_offer = ? AND claimed_offer IS NULL', id);
        return passView(offer, stamp);
      });
    },
    preference(member, id, preference) {
      requireThat(['', 'pair', 'welcome'].includes(preference), 400, 'Choose a buddy preference.');
      return transaction(() => {
        const offer = offerFor(id, member);
        const stamp = now();
        requireThat(offer.has_welcome && stamp < offer.starts_at, 409, 'Choose a buddy before the shift starts.');
        requireThat(preference !== 'welcome' || canWelcome(offer), 409, 'Returning volunteers can offer to welcome someone.');
        if ((offer.buddy_preference ?? '') !== preference) {
          run(`INSERT INTO shift_checkins(offer_id, buddy_preference) VALUES (?, ?)
            ON CONFLICT(offer_id) DO UPDATE SET buddy_preference = excluded.buddy_preference`, id, preference);
          run('DELETE FROM shift_pairs WHERE newcomer = ? OR buddy = ?', id, id);
          matchBuddies(offer.project_id);
        }
        return passView(offerFor(id, member), stamp);
      });
    },
    prepareCheckout(owner, project, id) {
      return transaction(() => {
        const offer = hostedOffer(owner, project, id);
        const stamp = now();
        if (offer.served_minutes > 0) return { verified: true };
        requireThat(offer.arrived_at && stamp >= offer.starts_at && !offer.recorded_at,
          409, 'Ask the volunteer to check in first, or confirm their service in the roster.');
        const current = checkoutState(offer, 'host', Date.parse(stamp));
        if (current && !current.needsRestart) return current;
        run(`UPDATE shift_checkins SET checkout_id = ?, checkout_until = ?, host_tap = NULL, volunteer_tap = NULL
          WHERE offer_id = ?`, randomUUID(), Date.parse(stamp) + checkoutDuration, id);
        return checkoutState(hostedOffer(owner, project, id), 'host', Date.parse(stamp));
      });
    },
    tap(member, id, checkoutId, project = null) {
      return transaction(() => {
        const side = project ? 'host' : 'volunteer';
        const offer = project ? hostedOffer(member, project, id) : offerFor(id, member);
        const stamp = now();
        const time = Date.parse(stamp);
        const state = checkoutState(offer, side, time);
        if (state?.verified) return state;
        requireThat(offer.arrived_at && offer.confirmed_at && state && state.id === checkoutId && !state.needsRestart,
          409, 'This checkout expired. Ask the organizer to reopen Tap phones.');
        if (state.sent) return state;
        if (state.peerReady) verify(offer, stamp);
        else if (project) run('UPDATE shift_checkins SET host_tap = ? WHERE offer_id = ?', time, id);
        else run('UPDATE shift_checkins SET volunteer_tap = ? WHERE offer_id = ?', time, id);
        const next = project ? hostedOffer(member, project, id) : offerFor(id, member);
        return checkoutState(next, side, time);
      });
    },
    confirm(owner, project, id) {
      return transaction(() => {
        verify(hostedOffer(owner, project, id), now());
      });
    },
    roster(project) {
      return all(`SELECT o.id, o.name, o.email, o.note, o.confirmed_at, o.served_minutes, c.*
        FROM volunteer_offers o LEFT JOIN shift_checkins c ON c.offer_id = o.id
        WHERE o.project_id = ? ORDER BY o.created_at, o.id`, project).map((row) => ({
        id: row.id, name: row.name, email: row.email, note: row.note, confirmed: Boolean(row.confirmed_at),
        minutes: row.served_minutes, phone: row.phone, arrivedAt: row.arrived_at,
        pairRequested: row.buddy_preference === 'pair', buddyName: pairFor(row.id),
        checkout: checkoutState(row, 'host', Date.parse(now())),
      }));
    },
    matchBuddies,
    reportAttendance(project, minutes, stamp) {
      for (const offer of all(`${offerDetails} WHERE o.project_id = ? AND o.confirmed_at IS NOT NULL`, project)) {
        recordAttendance(offer, minutes.get(offer.id), stamp);
      }
    },
    withdraw(member, id) {
      return transaction(() => {
        const offer = offerFor(id, member);
        requireThat(now() < offer.starts_at, 409, 'The shift has already started.');
        run('DELETE FROM volunteer_offers WHERE id = ?', id);
        matchBuddies(offer.project_id);
      });
    },
  };
}

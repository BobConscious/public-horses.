import { randomUUID } from 'node:crypto';
import { photosPerContributor } from '../shared/garden-photos.js';
import { requireThat } from './validation.js';

export function createGardenPhotos({ get, all, run, now, transaction }) {
  function requireAccess(member, seed, source) {
    const row = source === 'volunteer'
      ? get('SELECT 1 FROM seeds WHERE id = ? AND member_id = ?', seed, member)
      : get(`SELECT 1 FROM service_confirmations c
          JOIN seeds s ON s.id = c.seed_id JOIN projects p ON p.id = s.project_id
          WHERE s.id = ? AND p.owner_id = ? AND p.demo = 0 AND s.member_id <> p.owner_id
            AND c.status = 'confirmed' AND c.decided_by = p.owner_id`, seed, member);
    requireThat(row, 404, 'Seed not found.');
  }

  function list(seed, source) {
    return all(`SELECT id, alt, source FROM seed_photos WHERE seed_id = ?
      AND (? = 'volunteer' OR source = 'organizer') ORDER BY created_at DESC, id`, seed, source);
  }

  function photo(seed, source, id) {
    const row = get(`SELECT id, bytes FROM seed_photos WHERE seed_id = ? AND id = ?
      AND (? = 'volunteer' OR source = 'organizer')`, seed, id, source);
    requireThat(row, 404, 'Photo not found.');
    return row;
  }

  return {
    requireAccess,
    list(member, seed, source) {
      requireAccess(member, seed, source);
      return list(seed, source);
    },
    read(member, seed, source, id) {
      requireAccess(member, seed, source);
      return Buffer.from(photo(seed, source, id).bytes);
    },
    add(member, seed, source, image) {
      return transaction(() => {
        requireAccess(member, seed, source);
        const prior = get(`SELECT 1 FROM seed_photos WHERE seed_id = ? AND source = ?
          AND alt = ? AND bytes = ?`, seed, source, image.alt, image.bytes);
        if (!prior) {
          const { count } = get('SELECT COUNT(*) AS count FROM seed_photos WHERE seed_id = ? AND source = ?', seed, source);
          requireThat(count < photosPerContributor, 409, `You can add up to ${photosPerContributor} photos to this seed.`);
          run(`INSERT INTO seed_photos(id, seed_id, source, alt, bytes, created_at) VALUES(?, ?, ?, ?, ?, ?)`,
            randomUUID(), seed, source, image.alt, image.bytes, now());
        }
        return list(seed, source);
      });
    },
    remove(member, seed, source, id) {
      return transaction(() => {
        requireAccess(member, seed, source);
        run(`DELETE FROM seed_photos WHERE seed_id = ? AND id = ?
          AND (? = 'volunteer' OR source = 'organizer')`, seed, id, source);
        return list(seed, source);
      });
    },
  };
}

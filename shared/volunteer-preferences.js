import { opportunityMode } from './volunteering.js';
export { serviceModes } from './volunteering.js';

export function applyVolunteerPreferences(projects, profile) {
  if (!profile) return projects;
  const { types, fields, mode, place } = profile;
  const interests = new Set(fields);
  return projects.filter((project) => {
    if (types.length && !project.needs.some(({ type }) => types.includes(type))) return false;
    if (mode === 'online') return opportunityMode(project) === 'online';
    if (mode === 'local') return Boolean(place && opportunityMode(project) === 'local' && project.mapLocation?.id === place.id);
    return true;
  }).sort((a, b) => Number(interests.has(b.field)) - Number(interests.has(a.field)));
}

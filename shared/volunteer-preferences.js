export const serviceModes = [
  { id: 'local', label: 'In person' },
  { id: 'online', label: 'Online' },
];

export function applyVolunteerPreferences(projects, profile) {
  if (!profile) return projects;
  const { types, fields, mode, place } = profile;
  const interests = new Set(fields);
  return projects.filter((project) => {
    if (types.length && !project.needs.some(({ type }) => types.includes(type))) return false;
    if (mode === 'online') return /^(?:online|remote)(?:$|[ (,·:/-])/iu.test(project.location.trim());
    if (mode === 'local') return Boolean(place && project.mapLocation?.id === place.id);
    return true;
  }).sort((a, b) => Number(interests.has(b.field)) - Number(interests.has(a.field)));
}

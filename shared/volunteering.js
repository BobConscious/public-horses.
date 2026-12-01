import { fields, supportKinds } from './catalog.js';

export const volunteerKinds = supportKinds.filter(({ id }) => id === 'time' || id === 'skills');
export const serviceModes = [
  { id: 'local', label: 'In person' },
  { id: 'online', label: 'Online' },
];

export function opportunityMode(project) {
  if (project.serviceMode) return project.serviceMode;
  if (/^(?:online|remote)(?:$|[ (,·:/-])/iu.test(project.location?.trim() ?? '')) return 'online';
  return project.mapLocation ? 'local' : '';
}

export function matchOpportunities(projects, preferences) {
  return projects.flatMap((project) => {
    if (!project.open) return [];
    const types = volunteerKinds.filter(({ id }) => (!preferences.types.length || preferences.types.includes(id))
      && project.needs.some((need) => need.type === id));
    if (!types.length) return [];
    const mode = opportunityMode(project);
    if (preferences.mode && preferences.mode !== mode) return [];
    if (preferences.mode === 'local' && (!preferences.place || project.mapLocation?.id !== preferences.place.id)) return [];
    if (preferences.maxMinutes && (!project.effortMinutes || project.effortMinutes > preferences.maxMinutes)) return [];

    const interest = preferences.fields.includes(project.field) ? fields.find(({ id }) => id === project.field)?.label : null;
    const reasons = [types.map(({ label }) => label).join(' and ')];
    if (mode === 'online') reasons.push('Online');
    else if (preferences.mode === 'local') reasons.push(project.mapLocation.label);
    if (project.effortMinutes) reasons.push(`About ${project.effortMinutes} min`);
    if (interest) reasons.push(interest);
    return [{ project, reasons, interest: Boolean(interest) }];
  }).sort((a, b) => Number(b.interest) - Number(a.interest));
}

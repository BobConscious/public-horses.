import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { Button } from './components/controls.jsx';
import { ProjectCards } from './components/listings.jsx';
import { OrganizationGarden } from './organization-garden.jsx';
import { LoadState, officialUrl, profileKindName, useLoad } from './ui.jsx';

export function ProfilePage({ slug }) {
  const { t } = useTranslation();
  const load = useLoad(`/profiles/${encodeURIComponent(slug)}`);
  const { profile, projects = [], garden = [] } = load.data ?? {};
  const website = officialUrl(profile?.websiteUrl);
  const organization = profile?.kind === 'organization';

  return (
    <div className="profile-page container">
      <a className="back-link" href="/#projects"><ArrowLeft size={17} aria-hidden="true" /> {t('profile.allProjects')}</a>
      {!profile ? <LoadState state={load} /> : (
        <>
          <header className="profile-header">
            <p className="profile-kind">{profileKindName(profile.kind)}</p>
            <h1>{profile.name}</h1>
            {profile.demo && <p className="project-example">{t('profile.preview')}</p>}
            {profile.location && <p>{organization && <><strong>{t('profile.area')}</strong> · </>}{profile.location}</p>}
            {profile.bio && <p className="profile-bio">{profile.bio}</p>}
            <div className="form-actions">
              {organization && <Button href="#organization-garden">{t('profile.viewGarden')}</Button>}
              {website && <Button variant="outline" href={website} target="_blank" rel="noopener noreferrer">
                {organization ? t('profile.official') : t('profile.website')}
              </Button>}
            </div>
          </header>
          <section className="profile-projects" id="profile-projects" aria-labelledby="profile-projects-title">
            <h2 id="profile-projects-title">{t('profile.open')}</h2>
            {projects.length ? <ProjectCards projects={projects} heading="h3" /> : <div className="form-actions">
              <p>{t('profile.noOpen')}</p>
              <Button href="/#projects" variant="outline">{t('board.browse')}</Button>
            </div>}
          </section>
          {organization && <OrganizationGarden plots={garden} hasOpenListings={projects.length > 0} demo={profile.demo} />}
        </>
      )}
    </div>
  );
}

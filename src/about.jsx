import { useTranslation } from 'react-i18next';
import { Button } from './components/controls.jsx';
import { CutScene } from './components/cut-paper.jsx';
import './about.css';

const scenes = [
  { id: 'about-heading', art: 'path' },
  { id: 'about-give', art: 'give' },
  { id: 'about-garden', art: 'tend' },
];

function GardenScene({ scene: { id, art }, reverse = false, children }) {
  return (
    <section className={'about-scene' + (reverse ? ' about-scene--reverse' : '')} aria-labelledby={id}>
      <div className="about-scene__layout container">
        <div className="about-scene__copy">{children}</div>
        <CutScene name={art} className="about-scene__art" />
      </div>
    </section>
  );
}

export function AboutPage() {
  const { t } = useTranslation();
  return (
    <div className="about-page">
      <div className="about-chapters">
        <GardenScene scene={scenes[0]}>
          <h1 id="about-heading">{t('nav.about')} <span>Public Horses</span></h1>
          <p className="about-scene__lead">{t('about.mission')}</p>
          <p>{t('about.lead')}</p>
          <p>{t('about.definition')} {t('about.story')}</p>
          <Button href="/#projects">{t('home.find')}</Button>
        </GardenScene>
        <GardenScene scene={scenes[1]} reverse>
          <h2 id="about-give">{t('about.help')}</h2>
          <p>{t('about.browse')}</p>
          <p>{t('about.post')}</p>
          <Button variant="outline" href="/workspace">{t('home.post')}</Button>
        </GardenScene>
        <GardenScene scene={scenes[2]}>
          <h2 id="about-garden">{t('about.tend')}</h2>
          <p>{t('about.karma')}</p>
          <p>{t('about.gratitude')}</p>
          <p>{t('about.notice')}</p>
          <Button variant="outline" href="/garden">{t('nav.garden')}</Button>
        </GardenScene>
      </div>
    </div>
  );
}

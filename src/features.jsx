import { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './components/controls.jsx';
import './features.css';

const copy = import.meta.glob('./feature-copy/*.json', { eager: true, import: 'default' });

const groups = [
  { id: 'find', href: '/#projects' },
  { id: 'take-part', href: '/onboarding?path=help' },
  { id: 'organize', href: '/workspace' },
  { id: 'results' },
  { id: 'garden', href: '/garden' },
  { id: 'access' },
  { id: 'volunteer-pilot' },
];

export default function FeaturesPage({ language, pilot = false }) {
  const text = copy[`./feature-copy/${language}.json`] ?? copy['./feature-copy/en.json'];

  useEffect(() => {
    if (!language) document.title = `${text.title} | Public Horses`;
  }, [language, text.title]);

  useEffect(() => {
    const group = groups.find(({ id }) => window.location.hash === '#' + id);
    if (group) document.getElementById(group.id)?.scrollIntoView();
  }, []);

  return (
    <div className="features-page">
      <header className="features-intro">
        <div className="container">
          <h1>{text.title}</h1>
          <p>{text.intro}</p>
          <div className="features-actions">
            <Button href="/#projects">{text.browse} <ArrowRight size={17} aria-hidden="true" /></Button>
            <Button href="/experience" variant="outline">{text.demo}</Button>
          </div>
        </div>
      </header>
      <div className="container features-layout">
        <nav className="features-index" aria-label={text.jump}>
          <p>{text.jump}</p>
          <ul>
            {groups.map(({ id }) => <li key={id}><a href={`#${id}`}>{text.sections[id].title}</a></li>)}
          </ul>
        </nav>
        <div className="features-sections">
          {groups.map(({ id, href }) => {
            const section = text.sections[id];
            const pilotSection = id === 'volunteer-pilot';
            const link = pilotSection && pilot ? '/shifts' : href;
            const features = Object.entries(section.features).filter(([key]) => key !== 'languages' || language);
            return <section key={id} id={id} className="features-section" aria-labelledby={`${id}-title`} tabIndex={-1}>
              <div className="features-section-heading">
                <h2 id={`${id}-title`}>{section.title}</h2>
                {link && <a href={link}>{section.action} <ArrowRight size={15} aria-hidden="true" /></a>}
              </div>
              {pilotSection && !pilot && <p className="features-note">{text.pilotNote}</p>}
              <dl className="features-list">
                {features.map(([key, [name, benefit]]) => <div key={key}>
                  <dt>{name}</dt>
                  <dd>{benefit}</dd>
                </div>)}
              </dl>
            </section>;
          })}
        </div>
      </div>
    </div>
  );
}

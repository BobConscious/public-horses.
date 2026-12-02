import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from './components/controls.jsx';
import './about.css';

const scenes = [
  { id: 'about-heading', landscape: 'flower-path', plant: 'cosmos', edge: 'meadow',
    alt: 'A gravel path curves between banks of late-summer flowers.' },
  { id: 'about-give', landscape: 'garden-pond', plant: 'iris', edge: 'cosmos',
    alt: 'Irises and daylilies edge a garden pond beside the path.' },
  { id: 'about-garden', landscape: 'horse-meadow', plant: 'meadow', edge: 'cosmos',
    alt: 'A bay horse and a gray horse graze beyond a garden fence.' },
];
const cutoutWidths = { cosmos: 496, iris: 512, meadow: 528 };

const clamp = (value) => Math.min(1, Math.max(0, value));

function fade(value) {
  const progress = clamp(value);
  return progress * progress * (3 - 2 * progress);
}

function useGardenTravel(journey) {
  useLayoutEffect(() => {
    if (!CSS.supports('height', '100svh')) return;
    const page = journey.current;
    const stage = page.querySelector('.about-travel');
    const copy = page.querySelector('.about-chapters');
    const worlds = Array.from(stage.querySelectorAll('.about-travel__world'));
    const chapters = Array.from(copy.children);
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 620px)');
    let frame = 0;

    function draw() {
      frame = 0;
      const windowBox = stage.getBoundingClientRect();
      const pageBox = page.getBoundingClientRect();
      const sceneSpan = pageBox.height / chapters.length;
      const travel = (windowBox.top + windowBox.height / 2 - pageBox.top) / sceneSpan;
      const exit = fade((pageBox.bottom - windowBox.bottom) / (windowBox.height * .14));
      for (const [index, world] of worlds.entries()) {
        const progress = travel - index;
        const depth = clamp(progress);
        const turn = index % 2 === 0 ? -1 : 1;
        const opacity = index === 0 ? 1 : fade((progress + .14) / .28);
        world.style.setProperty('--travel', (turn * (depth - .36)).toFixed(4));
        world.style.setProperty('--depth', depth.toFixed(4));
        world.style.opacity = world.firstElementChild.naturalWidth ? opacity : 0;

        const enter = index === 0 ? 1 : fade(progress / .12);
        const leave = index === chapters.length - 1 ? exit : fade((1 - progress) / .12);
        const chapter = chapters[index];
        const copyOpacity = enter * leave;
        chapter.style.setProperty('--copy-opacity', copyOpacity.toFixed(4));
        chapter.toggleAttribute('data-current', copyOpacity >= .6);
      }
    }

    function queue() {
      if (page.hasAttribute('data-travel') && !frame) frame = requestAnimationFrame(draw);
    }

    function reveal(chapter) {
      if (!page.hasAttribute('data-travel')) return;
      const index = chapters.indexOf(chapter);
      if (index === -1) return;
      const { height, top } = page.getBoundingClientRect();
      const target = window.scrollY + top + height * (index + .43) / chapters.length - stage.clientHeight / 2;
      window.scrollTo(0, target);
      cancelAnimationFrame(frame);
      draw();
    }

    function revealFocus(event) {
      const chapter = event.target.closest('.about-scene');
      if (chapter && !chapter.hasAttribute('data-current')) reveal(chapter);
    }

    function revealHash() {
      const chapter = chapters.find((scene) => '#' + scene.getAttribute('aria-labelledby') === window.location.hash);
      if (chapter) reveal(chapter);
    }

    function applyPreference() {
      cancelAnimationFrame(frame);
      frame = 0;
      page.toggleAttribute('data-travel', motion.matches);
      if (motion.matches && copy.offsetHeight > stage.offsetHeight + 1) page.removeAttribute('data-travel');
      if (page.hasAttribute('data-travel')) draw();
    }

    applyPreference();
    revealHash();
    motion.addEventListener('change', applyPreference);
    stage.addEventListener('load', queue, true);
    copy.addEventListener('focusin', revealFocus);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', applyPreference);
    window.addEventListener('hashchange', revealHash);
    window.addEventListener('pageshow', queue);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', applyPreference);
      stage.removeEventListener('load', queue, true);
      copy.removeEventListener('focusin', revealFocus);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', applyPreference);
      window.removeEventListener('hashchange', revealHash);
      window.removeEventListener('pageshow', queue);
      page.removeAttribute('data-travel');
    };
  }, [journey]);
}

function Landscape({ image, alt, first = false, stage = false }) {
  const asset = '/art/about-' + image;
  return (
    <img className={stage ? 'about-travel__landscape' : undefined} src={asset + '.webp'}
      srcSet={`${asset}-840.webp 840w, ${asset}.webp 1536w`} sizes="100vw"
      alt={alt} loading={first || stage ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : stage ? 'low' : undefined} decoding={stage ? 'sync' : 'async'} />
  );
}

function GardenTravel() {
  return (
    <div className="about-travel" aria-hidden="true">
      {scenes.map(({ id, landscape, edge, plant }, index) => (
        <div className="about-travel__world" key={id}>
          <Landscape image={landscape} alt="" first={index === 0} stage />
          <img className="about-travel__cutout about-travel__cutout--middle" src={`/art/about-cutout-${edge}.webp`}
            width={cutoutWidths[edge]} height={1024} alt="" loading="lazy" decoding="async" />
          <img className="about-travel__cutout about-travel__cutout--near" src={`/art/about-cutout-${plant}.webp`}
            width={cutoutWidths[plant]} height={1024} alt="" loading={index === 0 ? 'eager' : 'lazy'} decoding="async" />
        </div>
      ))}
    </div>
  );
}

function GardenScene({ scene: { id, landscape, alt }, first = false, children }) {
  return (
    <section className="about-scene" aria-labelledby={id}>
      <div className="about-scene__art">
        <Landscape image={landscape} alt={alt} first={first} />
      </div>
      <div className="about-scene__layout container">
        <div className="about-scene__copy">{children}</div>
      </div>
    </section>
  );
}

export function AboutPage() {
  const journey = useRef(null);
  useGardenTravel(journey);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'About | Public Horses';
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <div className="about-page" ref={journey} style={{ '--about-scene-count': scenes.length }}>
      <GardenTravel />
      <div className="about-chapters">
        <GardenScene scene={scenes[0]} first>
          <h1 id="about-heading">About <span>Public Horses</span></h1>
          <p className="about-scene__lead">Public Horses is the Buddhist volunteer platform. Where service is a practice.</p>
          <p>In the Public Horse story, neighbors in an Asian village pooled their money to buy a horse. Anyone in the village could use it when they needed help.</p>
          <p>Geshe Michael Roach uses that story to teach a way of life. For yogis, becoming a public horse means spending our lives serving others.</p>
          <Button href="/#projects">Find a way to serve</Button>
          <p className="about-scroll-hint"><ChevronDown size={17} aria-hidden="true" /> Scroll to walk through the garden</p>
        </GardenScene>
        <GardenScene scene={scenes[1]}>
          <h2 id="about-give">Find a way to help</h2>
          <p>Browse the list, swipe through cards, or look on the map. Use your volunteer profile to find matches. Save opportunities to your shortlist and respond when you’re ready.</p>
          <p>A person or organization can post a request for time, skills, supplies, or money. You can post opportunities and serve with the same account.</p>
          <Button variant="outline" href="/workspace">Post a service opportunity</Button>
        </GardenScene>
        <GardenScene scene={scenes[2]}>
          <h2 id="about-garden">Tend what you plant</h2>
          <p>We become gardeners of our own minds. Record an act of service to plant a karmic seed in your private garden.</p>
          <p>Choose what you want to cultivate. Before watering, remember emptiness. Recall the causes and conditions that made the act possible. Then rejoice in the good you and others did.</p>
          <p>Notice how the help you give relates to what you experience over time. Use what you learn to help create the world you want to live in.</p>
          <Button variant="outline" href="/garden">My garden</Button>
        </GardenScene>
      </div>
    </div>
  );
}

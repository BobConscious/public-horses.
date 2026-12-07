import { lazy, StrictMode, Suspense, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HandHeart, Menu, Sprout, UsersRound, X } from 'lucide-react';
import { api } from './http.js';
import { AboutPage } from './about.jsx';
import { AccountPage } from './auth.jsx';
import { HomePage, ProjectPage, clearSupportAttempts } from './catalog.jsx';
import { Button } from './components/controls.jsx';
import { ProfilePage } from './profiles.jsx';
import { ConcernDesk } from './service-feedback.jsx';
import { Onboarding } from './onboarding.jsx';
import { Review, Workspace } from './workspace.jsx';
import { VolunteerPage } from './volunteering.jsx';
import { ShiftPassPage } from './shift-welcome.jsx';
import { CommunityPage } from './practice-community.jsx';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './tokens.css';
import './styles.css';
import Garden from './garden.jsx';

function Wordmark() {
  return (
    <a href="/" className="wordmark">
      <img className="wordmark-mark" src="/horse-mark.svg" width="34" height="34" alt="" />
      Public Horses
    </a>
  );
}

function PrimaryNavigation({ path, bottom = false }) {
  const links = [
    { label: 'Serve', href: '/#projects', icon: HandHeart, active: path === '/' || /^\/(?:shifts|volunteer|projects\/)/u.test(path) },
    { label: 'Garden', href: '/garden', icon: Sprout, active: path === '/garden' },
    { label: 'Community', href: '/community', icon: UsersRound, active: path === '/community' || path.startsWith('/profiles/') },
  ];
  return <nav className={bottom ? 'primary-nav primary-nav-bottom' : 'primary-nav primary-nav-header'}
    aria-label={bottom ? 'Bottom navigation' : 'Main navigation'}>
    {links.map(({ label, href, icon: Icon, active }) => <a key={href} href={href} aria-current={active ? 'page' : undefined}>
      {bottom && <Icon size={20} strokeWidth={1.7} aria-hidden="true" />} {label}
    </a>)}
  </nav>;
}

async function signOutLocal(user) {
  await api('/session', { method: 'DELETE' });
  clearSupportAttempts(user.id);
  window.location.assign('/');
}

function Header({ path, user, guest, signedIn = Boolean(user), onSignOut = signOutLocal }) {
  const [expanded, setExpanded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(null);
  const menuButton = useRef(null);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      await onSignOut(user);
    } catch (failure) {
      setError(failure);
      setSigningOut(false);
    }
  }

  function current(route) {
    return path === route ? 'page' : undefined;
  }

  return (
    <header className="site-header" onKeyDown={(event) => {
      if (event.key === 'Escape' && expanded) {
        setExpanded(false);
        menuButton.current?.focus();
      }
    }}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="header-inner container">
        <Wordmark />
        <PrimaryNavigation path={path} />
        <div className="header-account">
          <button ref={menuButton} type="button" className="mobile-menu" aria-controls="site-navigation" aria-expanded={expanded}
            aria-label={expanded ? 'Close menu' : 'Open menu'} onClick={() => setExpanded(!expanded)}>
            {expanded ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
          {signedIn ? <Button variant="outline" disabled={signingOut} onClick={signOut}>Sign out</Button>
            : <Button href="/sign-in" variant="outline" aria-current={current('/sign-in')}>Sign in</Button>}
        </div>
        <nav className="site-navigation" id="site-navigation" data-expanded={expanded} aria-label="Account and site tools">
          <div className="nav-pages">
            {user && <a href="/volunteer" aria-current={current('/volunteer')}>Matches</a>}
            <a href="/about" aria-current={current('/about')}>About</a>
            {(user || guest) && <a href="/shifts" aria-current={current('/shifts')}>My shifts</a>}
            {user && <a href="/onboarding?path=help" aria-current={path === '/onboarding' && new URLSearchParams(window.location.search).get('path') === 'help' ? 'page' : undefined}>
              My profile
            </a>}
            {user && <a href="/workspace" aria-current={current('/workspace')}>My projects</a>}
            {user?.reviewer && <a href="/review" aria-current={current('/review')}>Review</a>}
          </div>
          <div className="nav-actions">
            <Button href="/?give=1#projects" variant="outline">Donate</Button>
            {!user && <Button href="/onboarding">Get started</Button>}
          </div>
        </nav>
      </div>
      {error && <div className="container"><ErrorNotice error={error} /></div>}
    </header>
  );
}

function Footer({ path }) {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <Wordmark />
        <nav aria-label="Footer navigation">
          <a href="/#projects">Explore projects</a>
          <a href="/about" aria-current={path === '/about' ? 'page' : undefined}>About</a>
          <a href="/garden">My garden</a>
          <a href="/workspace">Post an opportunity</a>
        </nav>
      </div>
    </footer>
  );
}

function NotFound() {
  return <section className="page-panel container"><h1>Page not found</h1><p>Try the project directory.</p><a href="/#projects" className="button button-primary">Explore projects</a></section>;
}

function App({ AuthPage = AccountPage, onSignOut, clerkSessionId }) {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const projectPath = /^\/projects\/([a-z0-9-]+)$/.exec(path);
  const profilePath = /^\/profiles\/([a-z0-9-]+)$/.exec(path);
  const isAuthPage = path === '/sign-in' || path === '/sign-up';
  const clerkSignedIn = typeof clerkSessionId === 'string';
  const session = useLoad('/session');
  const sessionMatches = !clerkSignedIn || session.data?.clerkSessionId === clerkSessionId;
  const user = sessionMatches ? session.data?.user ?? null : null;
  const shiftGuest = sessionMatches && session.data?.shiftGuest;
  const sessionReady = Boolean(session.data);
  const memberUnavailable = clerkSignedIn && sessionReady && !user;
  const loadingMember = !sessionReady && (path === '/garden' || isAuthPage && clerkSignedIn);
  let page;
  if (path === '/') page = <HomePage user={user} shiftGuest={shiftGuest} sessionReady={sessionReady} />;
  else if (path === '/about') page = <AboutPage />;
  else if (path === '/design-system') page = (
    <Suspense fallback={<p className="loading container" role="status">Loading the UI library…</p>}>
      <DesignSystem />
    </Suspense>
  );
  else if (projectPath) page = <ProjectPage slug={projectPath[1]} user={user} sessionReady={sessionReady} />;
  else if (profilePath) page = <ProfilePage slug={profilePath[1]} />;
  else if (path === '/garden') page = <Garden user={user || shiftGuest} />;
  else if (path === '/community') page = <CommunityPage attendee={user || shiftGuest} />;
  else if (path === '/shifts') page = <ShiftPassPage guest={shiftGuest} />;
  else if (path === '/workspace') page = <Workspace user={user} sessionReady={sessionReady} />;
  else if (path === '/onboarding') page = <Onboarding user={user} sessionReady={sessionReady} />;
  else if (path === '/volunteer') page = <VolunteerPage user={user} sessionReady={sessionReady} />;
  else if (path === '/review') page = <Review user={user} sessionReady={sessionReady} />;
  else if (path === '/concerns') page = <ConcernDesk user={user} sessionReady={sessionReady} />;
  else if (isAuthPage) page = <AuthPage user={user} register={path === '/sign-up'} />;
  else page = <NotFound />;

  return (
    <>
      <Header path={path} user={user} guest={shiftGuest} signedIn={clerkSignedIn || Boolean(user)} onSignOut={onSignOut} />
      {session.data?.demo && <p className="demo-notice"><span className="container">Demo preview. Listings and profiles are examples. <a href="/experience">Try the interactive demo</a></span></p>}
      {path === '/garden' && sessionReady && !memberUnavailable ? page : (
        <main id="main" className="site-main">
          {session.error ? <div className="container page-panel"><LoadState state={session} /></div>
             : memberUnavailable ? <div className="container page-panel"><LoadState state={{ ...session, error: 'Your account could not load. Sign out and back in if this continues.' }} /></div>
             : loadingMember ? <p className="loading container" role="status">Checking your session…</p> : page}
        </main>
      )}
      <Footer path={path} />
      <PrimaryNavigation path={path} bottom />
    </>
  );
}

const ClerkApp = lazy(() => import('./clerk.jsx'));
const DesignSystem = lazy(() => import('./design-system.jsx'));
const DemoExperience = lazy(() => import('./demo/DemoExperience.jsx'));

function LiveRoot() {
  const config = useLoad('/auth-config');
  if (config.data?.mode === 'local') return <App />;
  if (config.data?.mode === 'clerk' && typeof config.data.publishableKey === 'string' && config.data.publishableKey) {
    return (
      <Suspense fallback={<p className="loading container" role="status">Loading sign-in…</p>}>
        <ClerkApp App={App} publishableKey={config.data.publishableKey} />
      </Suspense>
    );
  }
  const state = config.data ? { ...config, error: 'Authentication is unavailable.' } : config;
  return <main className="container page-panel"><LoadState state={state} /></main>;
}

function Root() {
  if (window.location.pathname.replace(/\/$/, '') === '/experience') {
    return <Suspense fallback={<p className="loading container" role="status">Opening the demo…</p>}><DemoExperience /></Suspense>;
  }
  return <LiveRoot />;
}

createRoot(document.getElementById('root')).render(<StrictMode><Root /></StrictMode>);

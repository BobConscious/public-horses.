import { useTranslation } from 'react-i18next';
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LogIn, LogOut, Menu, X } from 'lucide-react';
import { api } from './http.js';
import { AboutPage } from './about.jsx';
import { AccountPage } from './auth.jsx';
import { HomePage, ProjectPage, clearSupportAttempts } from './catalog.jsx';
import { Button } from './components/controls.jsx';
import { LanguageSwitcher } from './components/language-switcher.jsx';
import { ProfilePage } from './profiles.jsx';
import { SavedButton } from './shortlist.jsx';
import { ConcernDesk } from './service-feedback.jsx';
import { Onboarding } from './onboarding.jsx';
import { Review, Workspace } from './workspace.jsx';
import { VolunteerPage } from './volunteering.jsx';
import { ErrorNotice, LoadState, useLoad } from './ui.jsx';
import './fonts.css';
import './tokens.css';
import './styles.css';
import Garden from './garden.jsx';

function Wordmark() {
  return (
    <a href="/" className="wordmark">
      <img className="wordmark-lockup" src="/brand/lockup-ink.svg" height="32" alt="Public Horses" />
      <img className="wordmark-horse" src="/brand/horse-ink.svg" height="28" alt="Public Horses" />
    </a>
  );
}

// True once the page has scrolled past `offset`. Phones use it to shrink the sticky header.
function useScrolledPast(offset) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    let frame = 0;
    function check() {
      frame = 0;
      setPast(window.scrollY > offset);
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(check); }
    check();
    window.addEventListener('scroll', schedule, { passive: true });
    return () => { window.removeEventListener('scroll', schedule); cancelAnimationFrame(frame); };
  }, [offset]);
  return past;
}

async function signOutLocal(user) {
  await api('/session', { method: 'DELETE' });
  clearSupportAttempts(user.id);
  window.location.assign('/');
}

function Header({ path, user, signedIn = Boolean(user), onSignOut = signOutLocal }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState(null);
  const compact = useScrolledPast(24);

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
    return path === route || route === '/' && /^\/(projects|profiles)\//.test(path) ? 'page' : undefined;
  }

  return (
    <header className="site-header" data-compact={compact || undefined}>
      <a href="#main" className="skip-link">{t('nav.skip')}</a>
      <div className="header-inner container">
        <Wordmark />
        <nav className="site-navigation" id="site-navigation" data-expanded={expanded} aria-label={t('nav.main')}>
          <div className="nav-pages">
            <a href="/#projects" aria-current={current('/')}>{t('nav.projects')}</a>
            {user && <a href="/volunteer" aria-current={current('/volunteer')}>{t('nav.matches')}</a>}
            <a href="/about" aria-current={current('/about')}>{t('nav.about')}</a>
            <a href="/features" aria-current={current('/features')}>{t('nav.features')}</a>
            <a href="/garden" aria-current={current('/garden')}>{t('nav.garden')}</a>
            {user && <a href="/onboarding?path=help" aria-current={path === '/onboarding' && new URLSearchParams(window.location.search).get('path') === 'help' ? 'page' : undefined}>
              {t('nav.profile')}
            </a>}
            {user && <a href="/workspace" aria-current={current('/workspace')}>{t('nav.workspace')}</a>}
            {user?.reviewer && <a href="/review" aria-current={current('/review')}>{t('nav.review')}</a>}
          </div>
          <div className="nav-actions">
            <Button href="/?give=1#projects" variant="outline">{t('nav.donate')}</Button>
            {!user && <Button href="/onboarding">{t('nav.start')}</Button>}
          </div>
          <LanguageSwitcher className="site-language--menu" />
        </nav>
        <div className="header-account">
          <button type="button" className="mobile-menu" aria-controls="site-navigation" aria-expanded={expanded}
            aria-label={t(expanded ? 'nav.menuClose' : 'nav.menuOpen')} onClick={() => setExpanded(!expanded)}>
            {expanded ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
          {signedIn ? <Button variant="outline" disabled={signingOut} onClick={signOut} title={t('auth.signOut')}>
            <LogOut className="account-icon" size={19} aria-hidden="true" /><span className="account-label">{t('auth.signOut')}</span>
          </Button> : <Button href="/sign-in" variant="outline" aria-current={current('/sign-in')} title={t('auth.signIn')}>
            <LogIn className="account-icon" size={19} aria-hidden="true" /><span className="account-label">{t('auth.signIn')}</span>
          </Button>}
          <SavedButton />
        </div>
      </div>
      {error && <div className="container"><ErrorNotice error={error} /></div>}
    </header>
  );
}

function Footer({ path }) {
  const { t } = useTranslation();
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <Wordmark />
        <nav aria-label={t('nav.footer')}>
          <a href="/#projects">{t('nav.explore')}</a>
          <a href="/about" aria-current={path === '/about' ? 'page' : undefined}>{t('nav.about')}</a>
          <a href="/features" aria-current={path === '/features' ? 'page' : undefined}>{t('nav.features')}</a>
          <a href="/garden">{t('nav.garden')}</a>
          <a href="/workspace">{t('nav.post')}</a>
        </nav>
        <LanguageSwitcher />
      </div>
    </footer>
  );
}

function NotFound() {
  const { t } = useTranslation();
  return <section className="page-panel container"><h1>{t('site.missing')}</h1><p>{t('site.tryDirectory')}</p><a href="/#projects" className="button button-primary">{t('nav.explore')}</a></section>;
}

function App({ AuthPage = AccountPage, onSignOut, clerkSessionId }) {
  const { t, i18n } = useTranslation();
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const projectPath = /^\/projects\/([a-z0-9-]+)$/.exec(path);
  const profilePath = /^\/profiles\/([a-z0-9-]+)$/.exec(path);
  const isAuthPage = path === '/sign-in' || path === '/sign-up';
  const guestClerkSession = clerkSessionId === null;
  const clerkSignedIn = typeof clerkSessionId === 'string';
  const session = useLoad(guestClerkSession ? null : '/session');
  const sessionMatches = !clerkSignedIn || session.data?.clerkSessionId === clerkSessionId;
  const user = sessionMatches ? session.data?.user ?? null : null;
  const sessionReady = guestClerkSession || Boolean(session.data);
  const memberUnavailable = clerkSignedIn && sessionReady && !user;
  const loadingMember = !sessionReady && (path === '/garden' || isAuthPage && clerkSignedIn);
  let page;
  if (path === '/') page = <HomePage user={user} sessionReady={sessionReady} />;
  else if (path === '/about') page = <AboutPage />;
  else if (path === '/features') page = (
    <Suspense fallback={<p className="loading container" role="status">{t('site.loading')}</p>}>
      <FeaturesPage language={i18n.resolvedLanguage} />
    </Suspense>
  );
  else if (path === '/design-system') page = (
    <Suspense fallback={<p className="loading container" role="status">{t('site.loadingLibrary')}</p>}>
      <DesignSystem />
    </Suspense>
  );
  else if (projectPath) page = <ProjectPage slug={projectPath[1]} user={user} sessionReady={sessionReady} />;
  else if (profilePath) page = <ProfilePage slug={profilePath[1]} />;
  else if (path === '/garden') page = <Garden user={user} />;
  else if (path === '/workspace') page = <Workspace user={user} sessionReady={sessionReady} />;
  else if (path === '/onboarding') page = <Onboarding user={user} sessionReady={sessionReady} />;
  else if (path === '/volunteer') page = <VolunteerPage user={user} sessionReady={sessionReady} />;
  else if (path === '/review') page = <Review user={user} sessionReady={sessionReady} />;
  else if (path === '/concerns') page = <ConcernDesk user={user} sessionReady={sessionReady} />;
  else if (isAuthPage) page = <AuthPage user={user} register={path === '/sign-up'} />;
  else page = <NotFound />;

  return (
    <>
      <Header path={path} user={user} signedIn={clerkSignedIn || Boolean(user)} onSignOut={onSignOut} />
      {session.data?.demo && <p className="demo-notice"><span className="container">{t('site.demoNotice')} <a href="/experience">{t('site.tryDemo')}</a></span></p>}
      {path === '/garden' && sessionReady && !memberUnavailable ? page : (
        <main id="main" className="site-main">
          {session.error ? <div className="container page-panel"><LoadState state={session} /></div>
             : memberUnavailable ? <div className="container page-panel"><LoadState state={{ ...session, error: 'Your account could not load. Sign out and back in if this continues.' }} /></div>
             : loadingMember ? <p className="loading container" role="status">{t('site.checkSession')}</p> : page}
        </main>
      )}
      <Footer path={path} />
    </>
  );
}

const ClerkApp = lazy(() => import('./clerk.jsx'));
const DesignSystem = lazy(() => import('./design-system.jsx'));
const DemoExperience = lazy(() => import('./demo/DemoExperience.jsx'));
const FeaturesPage = lazy(() => import('./features.jsx'));

function LiveRoot() {
  const { t } = useTranslation();
  const config = useLoad('/auth-config');
  if (config.data?.mode === 'local') return <App />;
  if (config.data?.mode === 'clerk' && typeof config.data.publishableKey === 'string' && config.data.publishableKey) {
    return (
      <Suspense fallback={<p className="loading container" role="status">{t('site.loadingSignIn')}</p>}>
        <ClerkApp App={App} publishableKey={config.data.publishableKey} />
      </Suspense>
    );
  }
  const state = config.data ? { ...config, error: 'Authentication is unavailable.' } : config;
  return <main className="container page-panel"><LoadState state={state} /></main>;
}

function Root() {
  const { t } = useTranslation();
  if (window.location.pathname.replace(/\/$/, '') === '/experience') {
    return <Suspense fallback={<p className="loading container" role="status">{t('site.openingDemo')}</p>}><DemoExperience /></Suspense>;
  }
  return <LiveRoot />;
}

createRoot(document.getElementById('root')).render(<StrictMode><Root /></StrictMode>);

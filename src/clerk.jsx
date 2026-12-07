import { useTranslation } from 'react-i18next';
import { ClerkFailed, ClerkLoaded, ClerkLoading, ClerkProvider, SignIn, SignUp, useAuth } from '@clerk/react';
import { useEffect, useMemo, useState } from 'react';
import { authDestinations } from './auth-paths.js';
import { clearSupportAttempts } from './catalog.jsx';
import { ApiContext, api } from './http.js';

const appearance = { variables: { colorPrimary: '#234533' } };
const loadLocalization = {
  en: () => import('@clerk/localizations/en-US').then(({ enUS }) => enUS),
  es: () => import('@clerk/localizations/es-ES').then(({ esES }) => esES),
  ru: () => import('@clerk/localizations/ru-RU').then(({ ruRU }) => ruRU),
  uk: () => import('@clerk/localizations/uk-UA').then(({ ukUA }) => ukUA),
  vi: () => import('@clerk/localizations/vi-VN').then(({ viVN }) => viVN),
};

function ClerkAccountPage({ register, user }) {
  const { t } = useTranslation();
  const destinations = authDestinations(window.location.search);
  const next = register ? destinations.signUp : destinations.signIn;
  if (user) {
    return (
      <div className="auth-layout container">
        <section className="auth-panel">
          <h1>{t('auth.signedIn')}</h1>
          <a className="button button-primary" href={next}>{t('auth.continue')}</a>
        </section>
      </div>
    );
  }
  return (
    <div className="auth-layout clerk-auth container">
      {register
        ? <SignUp routing="hash" forceRedirectUrl={next} signInUrl={destinations.signInUrl} signInForceRedirectUrl={destinations.signIn} />
        : <SignIn routing="hash" forceRedirectUrl={next} signUpUrl={destinations.signUpUrl} signUpForceRedirectUrl={destinations.signUp} />}
    </div>
  );
}

function ClerkSession({ App }) {
  const { t } = useTranslation();
  const { isLoaded, isSignedIn, sessionId, userId, signOut } = useAuth();
  const client = useMemo(() => (path, options) => api(path, { ...options, clerkSessionId: sessionId }), [sessionId]);
  if (!isLoaded || isSignedIn && !sessionId) return <p className="loading container" role="status">{t('site.checkSession')}</p>;

  async function signOutClerk(user) {
    await signOut(() => {
      if (user) clearSupportAttempts(user.id);
    }, { redirectUrl: '/' });
  }

  return (
    <ApiContext.Provider value={client}>
      <App key={`${sessionId ?? ''}/${userId ?? ''}`} AuthPage={ClerkAccountPage}
        clerkSessionId={isSignedIn ? sessionId : null} onSignOut={signOutClerk} />
    </ApiContext.Provider>
  );
}

export default function ClerkApp({ App, publishableKey }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [localization, setLocalization] = useState(null);

  useEffect(() => {
    let current = true;
    loadLocalization[language]().then(
      (messages) => { if (current) setLocalization(messages); },
      () => { if (current) setLocalization(undefined); },
    );
    return () => { current = false; };
  }, [language]);

  if (localization === null) return <p className="loading container" role="status">{t('site.loadingSignIn')}</p>;
  return (
    <ClerkProvider publishableKey={publishableKey} signInUrl="/sign-in" signUpUrl="/sign-up"
      allowedRedirectOrigins={[window.location.origin]} appearance={appearance}
      localization={localization} telemetry={{ disabled: true }}>
      <ClerkLoading><p className="loading container" role="status">{t('site.loadingSignIn')}</p></ClerkLoading>
      <ClerkLoaded><ClerkSession App={App} /></ClerkLoaded>
      <ClerkFailed>
        <main className="container page-panel">
          <p className="notice notice-error" role="alert">{t('auth.couldNotLoad')}</p>
          <button type="button" className="button button-outline" onClick={() => window.location.reload()}>{t('action.tryAgain')}</button>
        </main>
      </ClerkFailed>
    </ClerkProvider>
  );
}

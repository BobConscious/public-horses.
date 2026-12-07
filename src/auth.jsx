import { useTranslation } from 'react-i18next';
import { useRef, useState } from 'react';
import { api } from './http.js';
import { ErrorNotice } from './ui.jsx';
import { authDestinations } from './auth-paths.js';
import { formError } from './i18n.js';

export { signInLink } from './auth-paths.js';

export function AccountPage({ register, user }) {
  const { t } = useTranslation();
  const destinations = authDestinations(window.location.search);
  const next = register ? destinations.signUp : destinations.signIn;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);
  const formAction = t(register ? 'auth.create' : 'auth.signIn');
  const pendingAction = t(register ? 'auth.creating' : 'auth.signingIn');

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const problem = formError(event.currentTarget);
    if (problem) {
      setError(problem);
      return;
    }
    const form = new FormData(event.currentTarget);
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await api(register ? '/accounts' : '/session', {
        method: 'POST',
        body: Object.fromEntries(form),
      });
      window.location.assign(next);
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="auth-layout container">
      <section className="auth-panel">
        <h1>{user ? t('auth.signedIn') : formAction}</h1>
        {user ? (
          <a className="button button-primary" href={next}>{t('auth.continue')}</a>
        ) : (
          <>
            <form onSubmit={submit} className="stack-form" noValidate>
              {register && <label>{t('auth.name')}<input name="name" autoComplete="name" maxLength={80} required /></label>}
              <label>{t('auth.email')}<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
              <label>{t('auth.password')}<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : undefined} maxLength={128} required /></label>
              {register && <span className="field-hint">{t('auth.passwordHint')}</span>}
              <ErrorNotice error={error} />
              <button className="button button-primary" disabled={pending}>{pending ? pendingAction : formAction}</button>
            </form>
            <p className="auth-switch">
              {register && t('auth.existing') + " "}
              <a href={register ? destinations.signInUrl : destinations.signUpUrl}>{register ? t('auth.signIn') : t('auth.createLink')}</a>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

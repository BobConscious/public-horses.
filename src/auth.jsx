import { useRef, useState } from 'react';
import { api } from './http.js';
import { ErrorNotice } from './ui.jsx';
import { authDestinations } from './auth-paths.js';

export { signInLink } from './auth-paths.js';

export function AccountPage({ register, user }) {
  const destinations = authDestinations(window.location.search);
  const next = register ? destinations.signUp : destinations.signIn;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);
  const formAction = register ? 'Create account' : 'Sign in';
  const pendingAction = register ? 'Creating account…' : 'Signing in…';

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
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
        <h1>{user ? 'You’re signed in' : formAction}</h1>
        {user ? (
          <a className="button button-primary" href={next}>Continue</a>
        ) : (
          <>
            <form onSubmit={submit} className="stack-form">
              {register && <label>Display name<input name="name" autoComplete="name" maxLength={80} required /></label>}
              <label>Email<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
              <label>Password<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : undefined} maxLength={128} required /></label>
              {register && <span className="field-hint">Use at least 10 characters.</span>}
              <ErrorNotice error={error} />
              <button className="button button-primary" disabled={pending}>{pending ? pendingAction : formAction}</button>
            </form>
            <p className="auth-switch">
              {register && 'Already have an account? '}
              <a href={register ? destinations.signInUrl : destinations.signUpUrl}>{register ? 'Sign in' : 'Create an account'}</a>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

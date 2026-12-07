const resumePath = /^\/(?:onboarding|garden|workspace|review|concerns|volunteer|projects\/[a-z0-9-]+(?:#(?:(?:time|skills)-offer|shift-request))?)?$/u;
const setupPath = /^\/onboarding\?path=(?:help|organize)$/u;

function accountLink(page, next) {
  return next ? page + '?next=' + encodeURIComponent(next) : page;
}

export const signInLink = (next) => accountLink('/sign-in', next);
export const signUpLink = (next) => accountLink('/sign-up', next);

export function authDestinations(search) {
  const requested = new URLSearchParams(search).get('next');
  const next = requested && (resumePath.test(requested) || setupPath.test(requested)) ? requested : null;
  return {
    signIn: next ?? '/',
    signUp: next ?? '/onboarding',
    signInUrl: signInLink(next),
    signUpUrl: signUpLink(next),
  };
}

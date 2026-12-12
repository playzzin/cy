import { resolveFirebaseAuthDomain } from './firebaseAuthDomain';

it('uses the same origin for Google sign-in on the production ERP domain', () => {
  expect(resolveFirebaseAuthDomain('cyee-9c1e4', 'cyee-9c1e4.firebaseapp.com', 'cyerp.co.kr')).toBe('cyerp.co.kr');
});

it.each([
  ['cy-erp-staging-9c1e4', 'cyerp.co.kr'],
  ['cyee-9c1e4', 'cyerp.co.kr.example.com'],
  ['cyee-9c1e4', 'www.cyerp.co.kr'],
  ['cyee-9c1e4', 'localhost'],
])('keeps the configured auth domain for %s on %s', (projectId, hostname) => {
  const configured = `${projectId}.firebaseapp.com`;
  expect(resolveFirebaseAuthDomain(projectId, configured, hostname)).toBe(configured);
});

it.each(['example.web.app', 'example.firebaseapp.com'])('keeps Firebase Hosting auth on the same origin: %s', host => {
  expect(resolveFirebaseAuthDomain('example', 'example.firebaseapp.com', host)).toBe(host);
});
it.each(['localhost', 'other.web.app', 'example.web.app.attacker.test', 'custom.example.test'])('preserves the configured auth domain for %s', host => {
  expect(resolveFirebaseAuthDomain('example', 'example.firebaseapp.com', host)).toBe('example.firebaseapp.com');
});

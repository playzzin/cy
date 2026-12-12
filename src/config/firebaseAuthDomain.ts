// Keep the redirect helper on the app origin when it serves /__/auth/*.
export function resolveFirebaseAuthDomain(projectId: string, configured: string, hostname: string): string {
  if (projectId === 'cyee-9c1e4' && hostname === 'cyerp.co.kr') return hostname;
  if (hostname === `${projectId}.web.app` || hostname === `${projectId}.firebaseapp.com`) return hostname;
  return configured;
}

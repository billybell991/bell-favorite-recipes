/** The only things reachable without a session: the sign-in page, the sign-in API and the health check. */
export const isPublicPath = (pathname) =>
  pathname === '/login' ||
  pathname === '/login/' ||
  pathname === '/login.html' ||
  pathname === '/api/health' ||
  pathname.startsWith('/api/auth/');

/** True for a browser opening a page (as opposed to a script or image request). */
export const wantsPage = (request) =>
  (request.method === 'GET' || request.method === 'HEAD') && (request.headers.get('Accept') ?? '').includes('text/html');

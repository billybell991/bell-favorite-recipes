import { handleAuth } from '../../_lib/authRoutes.js';

// /api/auth/config, /api/auth/google, /api/auth/logout (public: see _lib/gate.js)
export const onRequest = ({ request, env }) => handleAuth(request, env, new URL(request.url).pathname);

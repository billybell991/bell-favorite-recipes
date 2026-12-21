import { geminiProxy } from '../_lib/gemini.js';

export const onRequest = ({ request, env }) => geminiProxy(request, env);

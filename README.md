# Bell Favorite Recipes

Recipes from friends, family and around the web. A [Hugo](https://gohugo.io) site on Cloudflare Pages, behind Google sign-in (any Google account, same as Billy's Book Library).

**Live site:** https://bell-favorite-recipes.pages.dev

## How it works

```
content/           the recipes (Markdown)
layouts/, static/  the Hugo theme, CSS, JS and recipe images
functions/         Cloudflare Pages Functions: _middleware.js (sign-in gate), api/ (Gemini proxy, sign-in)
static/login.html  the sign-in page (the only public page)
tests/             unit tests for the gate
```

- Every request, pages and images included, goes through `functions/_middleware.js`. Without a Google session you are sent to `/login` and returned to the page you were opening afterwards (so shared recipe links work).
- `/api/gemini` is the Chef Bella / What's In My Fridge proxy. It adds the Gemini key on the server, so the key never reaches the browser.
- Favourites, My Recipe Book and grocery lists are stored in each person's browser. People who used the old Railway address can bring theirs over with **My Recipe Book → Bring my saved recipes**.
- The in-browser admin page (add/edit recipe, update image) commits to this repo through the GitHub API; the commit triggers a deploy.

## Develop

```bash
npm install
npm test                    # unit tests for the gate
echo DEV_USER_EMAIL=you@example.com > .dev.vars   # signs you in on localhost only
npm run dev                 # builds the site, serves it on http://localhost:8788
```

## Deploy

Every push to `main` builds the site (Hugo 0.157 extended) and deploys through GitHub Actions (`.github/workflows/deploy.yml`). It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (the "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. To deploy by hand: `npm run deploy`.

Pages secrets (`npx wrangler pages secret put <NAME> --project-name bell-favorite-recipes`, they survive deploys): `SESSION_SECRET` (32+ random characters), `GEMINI_API_KEY`, and optionally `ALLOWED_EMAILS` (comma-separated) to restrict who can sign in.

Google sign-in uses the OAuth client shared with the other projects. Its **Authorized JavaScript origins** and **Authorized redirect URIs** in Google Cloud Console must include `https://bell-favorite-recipes.pages.dev` and `https://bell-favorite-recipes.pages.dev/api/auth/google`.

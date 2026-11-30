# Lunch Bites

[Lunch Money](https://lunchmoney.app/) is a personal finance and budgeting website which organizes expenses into hierarchical [categories](https://lunchmoney.app/features/categories-tags) and associates [budgets](https://lunchmoney.app/features/budgeting/) with them. These are experimental utilities using the [Lunch Money API](https://lunchmoney.dev/v2/docs). 

## Tree map of expenses

![expenses treemap example](./docs/expenses_treemap.png)

A [Tree map](https://en.wikipedia.org/wiki/Treemapping) helps to visualize the amount spent in each category as rectangles whose areas are in proportion to the total. It has the following features:

- color of a rectangle is based on the portion of the budget spent in that category,
- drill down and roll up the category hierarchy,
- show the transactions that went into each category or its sub-categories

This can be viewed for the current and last month.

## Cash flow in cash accounts

![cash flow example](./docs/cash_flow.png)

This utility looks at recurring income and expenses in cash accounts for the next 30 days to predict the expected balance in each cash account and whether the account needs replenishing in order to avoid overdraft.

## Getting started

[Install Node.js](https://nodejs.org/en/download) and clone this repo. Copy `.env.example` to `.env`, add the public OAuth client ID and registered redirect URI, then run locally using `npm run dev`.

Register the app as a **Native or public client** in the [Lunch Money Alpha Developer Portal](https://alpha.lunchmoney.app/developers). This setup targets the Alpha OAuth and API environment. Browser-based apps use OAuth authorization code flow with PKCE and must not use a client secret. Configure the registered redirect URI to match `OAUTH_REDIRECT_URI` exactly; the client must include the `me:read` scope and the read scopes required by the enabled capabilities.

The redirect URI must have no query or fragment. For local development, use a loopback URL such as `http://localhost:5173/`; for GitHub Pages, include the project path (for this repository, `/lunch-bites/`) on the deployed HTTPS origin. The app checks the callback's origin and exact path against the configured URI.

For the same-tab OAuth redirect, the short-lived state, PKCE verifier, and return path are held in `sessionStorage` for up to five minutes and consumed before the authorization code is exchanged. The access token and its expiry are also held in `sessionStorage` until the token expires or the tab closes; reconnect after that. No refresh token or client secret is used. See [SECURITY.md](./SECURITY.md) for the browser-specific storage policy.

That's it for now! Stay tuned for other utilities.

## For developers: how to add a new capability

All pages provide only a minimal HTML document with an `#application-root`. The shared layout in `src/app-shell.html` supplies the navigation, OAuth connection dialog, and content area, so the sidebar is maintained in one place. The links and home-page cards are both generated from `src/capability-catalog.ts`.

A capability page provides a `Capability` from `src/capability.ts`, supplying its markup and initializer. The application injects that markup into the shared content area and invokes the initializer with the authenticated API context.

For example, a capability module can import its HTML fragment with Vite's `?raw` suffix and provide both pieces:

```ts
import { startApplication } from './main';
import type { CapabilityContext } from './capability';
import pageHtml from './pages/example.html?raw';

function initialize(context: CapabilityContext) {
  // Set up the capability using the shared authenticated API context.
}

startApplication(pageHtml, initialize);
```

Use a page-specific module as the page's script entry. Add a link and description to `src/capability-catalog.ts`; that single entry updates both the sidebar and home-page cards. Each top-level HTML page is included in the production build automatically. Pages without a capability can start the shared shell through `/src/app.ts` or provide page-specific HTML through `startApplication(pageHtml)`.

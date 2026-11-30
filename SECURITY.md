# Security model

The browser holds the credential. There is no client secret and no trusted backend.
Lunch Money and the configured public HTTPS API are trusted protocol peers; callback
links and all returned data are untrusted until validated.

This is a static Vite browser app with a public OAuth client, no client secret, and
no backend. Its same-tab authorization redirect reloads the page, so the browser-only
policy permits `sessionStorage` for the pending OAuth state, PKCE verifier, and
same-site return path for at most five minutes; the attempt is consumed before
callback validation or code exchange. The access token and its absolute `expires_at`
(calculated from OAuth `expires_in`) are stored only in the same tab's
`sessionStorage`, until expiry or tab close. No refresh token is requested, stored,
or used. This is a narrow exception for this browser app, not secure storage and
not equivalent to native OS secure storage: same-origin JavaScript can read these
values, so this design does not protect them from XSS. OAuth credentials are not
stored in `localStorage`.

- State binds the callback to the saved, short-lived authorization attempt.
- S256 PKCE binds the code to its verifier; the verifier is removed before exchange.
- The exact redirect scheme, authority, and path must match.
- The callback issuer must match the configured Lunch Money issuer, and OAuth
  callback parameters are removed from the URL before further processing.
- The pending attempt is deleted before callback validation or exchange and expires
  after five minutes.
- The `expires_at` value is validated on page load; expired token and expiry entries
  are removed. Closing the tab clears the browser session.
- Authorization is not complete after token exchange. The SDK calls `/v2/me`,
  and the app checks the user and account identifiers it needs before initializing
  a capability. This app does not maintain a multi-identity credential store; it is
  single-user-per-tab software, not a multi-user security boundary.
- Tokens, codes, verifiers, callback URLs, raw responses, and exception text are
  not logged. OAuth failures are shown using display-safe messages.

The browser storage exception above does not apply to a product with application
user accounts; that architecture needs its own secure credential storage and
account-isolation design.

No security-reporting contact is asserted until the repository owner confirms it.

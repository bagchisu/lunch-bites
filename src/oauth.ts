const OAUTH_ISSUER = 'https://api-alpha.lunchmoney.dev';
const AUTHORIZATION_ENDPOINT = `${OAUTH_ISSUER}/oauth/authorize`;
const TOKEN_ENDPOINT = `${OAUTH_ISSUER}/oauth/token`;
const OAUTH_STATE_KEY = 'lunch-bites.oauth-state';
const CODE_VERIFIER_KEY = 'lunch-bites.oauth-code-verifier';
const RETURN_URL_KEY = 'lunch-bites.oauth-return-url';

export const OAUTH_ACCESS_TOKEN_KEY = 'lunch-bites.oauth-access-token';

export interface OAuthCallback {
  accessToken: string;
  returnUrl: string;
}

export function getOAuthConfigurationError(): string | undefined {
  const missingValues = [
    !__OAUTH_CLIENT_ID__ && 'OAUTH_CLIENT_ID',
    !__OAUTH_REDIRECT_URI__ && 'OAUTH_REDIRECT_URI',
  ].filter(Boolean);
  if (missingValues.length > 0) {
    return `Set ${missingValues.join(' and ')} in .env before connecting.`;
  }

  try {
    const redirectUrl = new URL(__OAUTH_REDIRECT_URI__);
    if (redirectUrl.origin !== window.location.origin || redirectUrl.hash) {
      return 'OAUTH_REDIRECT_URI must be a URL on this site without a fragment.';
    }
  } catch {
    return 'OAUTH_REDIRECT_URI must be an absolute URL.';
  }

  return undefined;
}

function randomBase64Url(byteLength: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function createCodeChallenge(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function startOAuthAuthorization(): Promise<void> {
  const configurationError = getOAuthConfigurationError();
  if (configurationError) {
    throw new Error(configurationError);
  }

  const state = randomBase64Url(32);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await createCodeChallenge(codeVerifier);
  const returnUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  sessionStorage.setItem(OAUTH_STATE_KEY, state);
  sessionStorage.setItem(CODE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(RETURN_URL_KEY, returnUrl);

  const authorizationUrl = new URL(AUTHORIZATION_ENDPOINT);
  authorizationUrl.searchParams.set('response_type', 'code');
  authorizationUrl.searchParams.set('client_id', __OAUTH_CLIENT_ID__);
  authorizationUrl.searchParams.set('redirect_uri', __OAUTH_REDIRECT_URI__);
  authorizationUrl.searchParams.set('state', state);
  authorizationUrl.searchParams.set('code_challenge', codeChallenge);
  authorizationUrl.searchParams.set('code_challenge_method', 'S256');

  window.location.assign(authorizationUrl);
}

function removeOAuthParameters(url: URL): void {
  for (const parameter of ['code', 'state', 'iss', 'error', 'error_description']) {
    url.searchParams.delete(parameter);
  }
  window.history.replaceState(
    window.history.state,
    document.title,
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function validateReturnUrl(returnUrl: string | null): string {
  if (!returnUrl) {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }
  const destination = new URL(returnUrl, window.location.origin);
  if (destination.origin !== window.location.origin) {
    throw new Error('The saved OAuth return location is invalid.');
  }
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

export async function completeOAuthCallback(): Promise<OAuthCallback | undefined> {
  const callbackUrl = new URL(window.location.href);
  const parameters = new URLSearchParams(callbackUrl.searchParams);
  if (!['code', 'state', 'iss', 'error'].some((parameter) => parameters.has(parameter))) {
    return undefined;
  }

  removeOAuthParameters(callbackUrl);
  const state = parameters.get('state');
  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(CODE_VERIFIER_KEY);
  const savedReturnUrl = sessionStorage.getItem(RETURN_URL_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);
  sessionStorage.removeItem(RETURN_URL_KEY);

  const returnUrl = validateReturnUrl(savedReturnUrl);
  if (!state || !expectedState || state !== expectedState || !codeVerifier) {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  if (parameters.get('iss') !== OAUTH_ISSUER) {
    throw new Error('The OAuth response came from an unexpected issuer.');
  }

  const oauthError = parameters.get('error');
  if (oauthError) {
    throw new Error(oauthError === 'access_denied'
      ? 'Lunch Money authorization was canceled.'
      : `Lunch Money authorization failed (${oauthError}).`);
  }

  const code = parameters.get('code');
  if (!code) {
    throw new Error('The OAuth response did not include an authorization code.');
  }

  const tokenRequest = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: __OAUTH_CLIENT_ID__,
    code,
    redirect_uri: __OAUTH_REDIRECT_URI__,
    code_verifier: codeVerifier,
  });
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenRequest,
  });
  if (!response.ok) {
    throw new Error(`Lunch Money token exchange failed (${response.status} ${response.statusText}).`);
  }

  const tokenResponse: unknown = await response.json();
  if (
    typeof tokenResponse !== 'object' ||
    tokenResponse === null ||
    !('access_token' in tokenResponse) ||
    typeof tokenResponse.access_token !== 'string' ||
    tokenResponse.access_token.length === 0
  ) {
    throw new Error('Lunch Money returned an invalid token response.');
  }

  return { accessToken: tokenResponse.access_token, returnUrl };
}

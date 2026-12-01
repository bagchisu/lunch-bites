const OAUTH_ISSUER = 'https://api-alpha.lunchmoney.dev';
const AUTHORIZATION_ENDPOINT = `${OAUTH_ISSUER}/oauth/authorize`;
const TOKEN_ENDPOINT = `${OAUTH_ISSUER}/oauth/token`;
const OAUTH_ATTEMPT_KEY = 'lunch-bites.oauth-attempt';
const OAUTH_ATTEMPT_TTL_MS = 5 * 60 * 1000;

export const OAUTH_ACCESS_TOKEN_KEY = 'lunch-bites.oauth-access-token';
const OAUTH_ACCESS_TOKEN_EXPIRY_KEY = 'lunch-bites.oauth-access-token-expires_at';

interface OAuthAttempt {
  state: string;
  codeVerifier: string;
  expiresAt: number;
  returnUrl: string;
}

export interface OAuthCallback {
  accessToken: string;
  expiresAt: number;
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
    const isLocalHttpRedirect = redirectUrl.protocol === 'http:'
      && ['localhost', '127.0.0.1', '[::1]'].includes(redirectUrl.hostname);
    if (
      (redirectUrl.protocol !== 'https:' && !isLocalHttpRedirect) ||
      redirectUrl.origin !== window.location.origin ||
      redirectUrl.pathname !== import.meta.env.BASE_URL ||
      redirectUrl.username ||
      redirectUrl.password ||
      redirectUrl.search ||
      redirectUrl.hash
    ) {
      return `OAUTH_REDIRECT_URI must use this site’s HTTPS URL, or a loopback HTTP URL for local development, and the app path ${import.meta.env.BASE_URL} without credentials, query, or fragment.`;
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

function removeOAuthParameters(url: URL): void {
  for (const parameter of ['code', 'state', 'iss', 'error', 'error_description', 'error_uri']) {
    url.searchParams.delete(parameter);
  }
  window.history.replaceState(
    window.history.state,
    document.title,
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function clearOAuthAttempt(): void {
  sessionStorage.removeItem(OAUTH_ATTEMPT_KEY);
}

function clearExpiredOAuthAttempt(): void {
  try {
    const savedAttempt = sessionStorage.getItem(OAUTH_ATTEMPT_KEY);
    if (!savedAttempt) {
      return;
    }
    const attempt: unknown = JSON.parse(savedAttempt);
    if (
      typeof attempt !== 'object' ||
      attempt === null ||
      !('expiresAt' in attempt) ||
      typeof attempt.expiresAt !== 'number' ||
      !Number.isFinite(attempt.expiresAt) ||
      attempt.expiresAt <= Date.now()
    ) {
      clearOAuthAttempt();
    }
  } catch {
    try {
      clearOAuthAttempt();
    } catch {
      // Storage may be unavailable; do not expose storage exceptions.
    }
  }
}

function takeOAuthAttempt(): string | null {
  try {
    const savedAttempt = sessionStorage.getItem(OAUTH_ATTEMPT_KEY);
    clearOAuthAttempt();
    return savedAttempt;
  } catch {
    throw new Error('Unable to read the temporary OAuth attempt. Please try connecting again.');
  }
}

function validateReturnUrl(returnUrl: string): string {
  if (!returnUrl.startsWith('/') || returnUrl.startsWith('//')) {
    throw new Error('The saved OAuth return location is invalid.');
  }
  const destination = new URL(returnUrl, window.location.origin);
  if (destination.origin !== window.location.origin) {
    throw new Error('The saved OAuth return location is invalid.');
  }
  return `${destination.pathname}${destination.search}${destination.hash}`;
}

function getSingleParameter(parameters: URLSearchParams, name: string): string | null {
  const values = parameters.getAll(name);
  return values.length === 1 ? values[0] : null;
}

function readAttempt(savedAttempt: string | null): OAuthAttempt {
  if (!savedAttempt) {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  let attempt: unknown;
  try {
    attempt = JSON.parse(savedAttempt);
  } catch {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  if (
    typeof attempt !== 'object' ||
    attempt === null ||
    !('state' in attempt) ||
    typeof attempt.state !== 'string' ||
    !('codeVerifier' in attempt) ||
    typeof attempt.codeVerifier !== 'string' ||
    !('expiresAt' in attempt) ||
    typeof attempt.expiresAt !== 'number' ||
    !Number.isFinite(attempt.expiresAt) ||
    !('returnUrl' in attempt) ||
    typeof attempt.returnUrl !== 'string'
  ) {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  return attempt as OAuthAttempt;
}

async function exchangeAuthorizationCode(code: string, codeVerifier: string): Promise<OAuthCallback> {
  const tokenRequest = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: __OAUTH_CLIENT_ID__,
    code,
    redirect_uri: __OAUTH_REDIRECT_URI__,
    code_verifier: codeVerifier,
  });

  let response: Response;
  try {
    response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenRequest,
    });
  } catch {
    throw new Error('Unable to complete Lunch Money authorization. Check your connection and try again.');
  }
  if (!response.ok) {
    throw new Error('Lunch Money token exchange failed. Please try connecting again.');
  }

  let tokenResponse: unknown;
  try {
    tokenResponse = await response.json();
  } catch {
    throw new Error('Lunch Money returned an invalid token response.');
  }
  if (
    typeof tokenResponse !== 'object' ||
    tokenResponse === null ||
    !('access_token' in tokenResponse) ||
    typeof tokenResponse.access_token !== 'string' ||
    tokenResponse.access_token.length === 0 ||
    !('expires_in' in tokenResponse)
  ) {
    throw new Error('Lunch Money returned an invalid token response.');
  }

  const expiresIn = typeof tokenResponse.expires_in === 'number'
    ? tokenResponse.expires_in
    : typeof tokenResponse.expires_in === 'string'
      ? Number(tokenResponse.expires_in)
      : Number.NaN;
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('Lunch Money returned an invalid token expiry.');
  }
  const expiresAt = Date.now() + expiresIn * 1000;
  if (!Number.isFinite(expiresAt)) {
    throw new Error('Lunch Money returned an invalid token expiry.');
  }

  return {
    accessToken: tokenResponse.access_token,
    expiresAt,
    returnUrl: '',
  };
}

export async function startOAuthAuthorization(): Promise<void> {
  const configurationError = getOAuthConfigurationError();
  if (configurationError) {
    throw new Error(configurationError);
  }

  let state: string;
  let codeVerifier: string;
  let codeChallenge: string;
  try {
    state = randomBase64Url(32);
    codeVerifier = randomBase64Url(32);
    codeChallenge = await createCodeChallenge(codeVerifier);
  } catch {
    throw new Error('Unable to prepare Lunch Money authorization. Please try again.');
  }
  const attempt: OAuthAttempt = {
    state,
    codeVerifier,
    expiresAt: Date.now() + OAUTH_ATTEMPT_TTL_MS,
    returnUrl: `${window.location.pathname}${window.location.search}${window.location.hash}`,
  };
  try {
    sessionStorage.setItem(OAUTH_ATTEMPT_KEY, JSON.stringify(attempt));
  } catch {
    throw new Error('Unable to save the temporary OAuth attempt. Please enable session storage and try again.');
  }

  const authorizationUrl = new URL(AUTHORIZATION_ENDPOINT);
  authorizationUrl.searchParams.set('response_type', 'code');
  authorizationUrl.searchParams.set('client_id', __OAUTH_CLIENT_ID__);
  authorizationUrl.searchParams.set('redirect_uri', __OAUTH_REDIRECT_URI__);
  authorizationUrl.searchParams.set('state', state);
  authorizationUrl.searchParams.set('code_challenge', codeChallenge);
  authorizationUrl.searchParams.set('code_challenge_method', 'S256');

  window.location.assign(authorizationUrl);
}

export async function completeOAuthCallback(): Promise<OAuthCallback | undefined> {
  const callbackUrl = new URL(window.location.href);
  const parameters = new URLSearchParams(callbackUrl.searchParams);
  if (!['code', 'state', 'iss', 'error', 'error_description', 'error_uri']
    .some((parameter) => parameters.has(parameter))) {
    clearExpiredOAuthAttempt();
    return undefined;
  }

  removeOAuthParameters(callbackUrl);
  const savedAttempt = takeOAuthAttempt();

  const configurationError = getOAuthConfigurationError();
  if (configurationError) {
    throw new Error(configurationError);
  }
  const expectedRedirectUrl = new URL(__OAUTH_REDIRECT_URI__);
  if (
    callbackUrl.origin !== expectedRedirectUrl.origin ||
    callbackUrl.pathname !== expectedRedirectUrl.pathname ||
    callbackUrl.username ||
    callbackUrl.password ||
    callbackUrl.hash
  ) {
    throw new Error('The OAuth response arrived at an unexpected redirect URL. Please try connecting again.');
  }

  const attempt = readAttempt(savedAttempt);
  if (attempt.expiresAt <= Date.now() || attempt.expiresAt > Date.now() + OAUTH_ATTEMPT_TTL_MS) {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  const state = getSingleParameter(parameters, 'state');
  if (!state || state !== attempt.state || parameters.getAll('state').length !== 1) {
    throw new Error('OAuth state validation failed. Please try connecting again.');
  }
  if (getSingleParameter(parameters, 'iss') !== OAUTH_ISSUER || parameters.getAll('iss').length !== 1) {
    throw new Error('The OAuth response came from an unexpected issuer.');
  }

  const errors = parameters.getAll('error');
  if (errors.length > 1) {
    throw new Error('Lunch Money authorization failed. Please try connecting again.');
  }
  if (errors.length === 1) {
    throw new Error(errors[0] === 'access_denied'
      ? 'Lunch Money authorization was canceled.'
      : 'Lunch Money authorization failed. Please try connecting again.');
  }

  const code = getSingleParameter(parameters, 'code');
  if (!code || parameters.getAll('code').length !== 1) {
    throw new Error('The OAuth response did not include a valid authorization code.');
  }

  const returnUrl = validateReturnUrl(attempt.returnUrl);
  const callback = await exchangeAuthorizationCode(code, attempt.codeVerifier);
  return { ...callback, returnUrl };
}

export function storeAccessToken(accessToken: string, expiresAt: number): void {
  try {
    sessionStorage.setItem(OAUTH_ACCESS_TOKEN_KEY, accessToken);
    sessionStorage.setItem(OAUTH_ACCESS_TOKEN_EXPIRY_KEY, String(expiresAt));
  } catch {
    removeStoredAccessToken();
    throw new Error('Unable to save the Lunch Money session. Please try connecting again.');
  }
}

export function getStoredAccessToken(): { accessToken: string; expiresAt: number } | undefined {
  try {
    const accessToken = sessionStorage.getItem(OAUTH_ACCESS_TOKEN_KEY);
    const savedExpiry = sessionStorage.getItem(OAUTH_ACCESS_TOKEN_EXPIRY_KEY);
    const expiresAt = savedExpiry ? Number(savedExpiry) : Number.NaN;
    if (
      !accessToken ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now()
    ) {
      removeStoredAccessToken();
      return undefined;
    }
    return { accessToken, expiresAt };
  } catch {
    return undefined;
  }
}

export function removeStoredAccessToken(): void {
  try {
    sessionStorage.removeItem(OAUTH_ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(OAUTH_ACCESS_TOKEN_EXPIRY_KEY);
  } catch {
    // Storage may be unavailable; do not expose storage exceptions.
  }
}

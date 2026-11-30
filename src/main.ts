import './style.css'
import appShell from './app-shell.html?raw';
import { capabilityCatalog } from './capability-catalog';
import type { CapabilityContext, UserInfo } from './capability';
import {
  completeOAuthCallback,
  getStoredAccessToken,
  getOAuthConfigurationError,
  removeStoredAccessToken,
  startOAuthAuthorization,
  storeAccessToken,
} from './oauth';

const API_URL = 'https://api-alpha.lunchmoney.dev/v2';
const ME_ENDPOINT = '/me';

export async function getInfo(accessToken: string, endpoint: string): Promise<any> {
  const requestUrl = `${API_URL}${endpoint}`;
  const response = await fetch(requestUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Error accessing ${requestUrl}: ${response.status} - ${response.statusText}`);
  }
  return response.json();
}

export function startApplication(
  pageHtml?: string,
  initializeCapability?: (context: CapabilityContext) => Promise<void> | void,
): void {
  const applicationRoot = document.getElementById('application-root');
  if (!applicationRoot) {
    throw new Error('Application page must include an element with id "application-root".');
  }
  applicationRoot.innerHTML = appShell;

  const capabilityRoot = document.getElementById('capability-root');
  if (!capabilityRoot) {
    throw new Error('The shared application shell must include an element with id "capability-root".');
  }
  const modal = document.getElementById('oauthModal') as HTMLDialogElement | null;
  const oauthError = document.getElementById('oauthError');
  const connectBtn = document.getElementById('connectBtn') as HTMLButtonElement | null;
  const updateBtn = document.getElementById('updateBtn');
  const budgetName = document.getElementById('budget-name');

  const storedSession = getStoredAccessToken();
  let accessToken = storedSession?.accessToken || '';
  let isAuthenticated = false;
  let tokenExpiryTimer: number | undefined;
  const configurationError = getOAuthConfigurationError();

  function clearTokenExpiryTimer(): void {
    if (tokenExpiryTimer !== undefined) {
      window.clearTimeout(tokenExpiryTimer);
      tokenExpiryTimer = undefined;
    }
  }

  function scheduleTokenExpiry(expiresAt: number): void {
    clearTokenExpiryTimer();
    const expireSession = (): void => {
      const remaining = expiresAt - Date.now();
      if (remaining > 0) {
        tokenExpiryTimer = window.setTimeout(expireSession, Math.min(remaining, 2_147_483_647));
        return;
      }
      removeStoredAccessToken();
      accessToken = '';
      isAuthenticated = false;
      if (oauthError) {
        oauthError.textContent = 'Your Lunch Money session expired. Please connect again.';
      }
      if (!modal?.open) {
        modal?.showModal();
      }
    };
    expireSession();
  }

  if (storedSession) {
    scheduleTokenExpiry(storedSession.expiresAt);
  }

  if (connectBtn) {
    connectBtn.disabled = Boolean(configurationError);
  }
  if (configurationError && oauthError) {
    oauthError.textContent = configurationError;
  }

  const capabilityNav = document.getElementById('capability-nav');
  const currentPath = window.location.pathname;
  for (const item of capabilityCatalog) {
    const link = document.createElement('a');
    link.className = 'capability-nav__item';
    link.href = item.href;

    if (item.href === currentPath) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }

    const marker = document.createElement('span');
    marker.className = 'capability-nav__marker';
    marker.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = item.title;
    link.append(marker, label);
    capabilityNav?.appendChild(link);
  }

  if (pageHtml) {
    capabilityRoot.innerHTML = pageHtml;
  } else {
    const header = document.createElement('header');
    header.className = 'app-toolbar';
    const heading = document.createElement('div');
    heading.className = 'app-heading';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'app-heading__eyebrow';
    eyebrow.textContent = 'Lunch Bites';
    const title = document.createElement('h2');
    title.textContent = 'Choose a capability';
    heading.append(eyebrow, title);
    header.appendChild(heading);

    const home = document.createElement('section');
    home.className = 'capability-home';
    home.setAttribute('aria-label', 'Available capability');
    for (const item of capabilityCatalog) {
      const link = document.createElement('a');
      link.className = 'capability-launch';
      link.href = item.href;
      const marker = document.createElement('span');
      marker.className = 'capability-launch__marker';
      marker.setAttribute('aria-hidden', 'true');

      const copy = document.createElement('span');
      copy.className = 'capability-launch__copy';
      const cardTitle = document.createElement('span');
      cardTitle.className = 'capability-launch__title';
      cardTitle.textContent = item.title;
      const description = document.createElement('span');
      description.className = 'capability-launch__description';
      description.textContent = item.description;
      copy.append(cardTitle, description);

      const arrow = document.createElement('span');
      arrow.className = 'capability-launch__arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';
      link.append(marker, copy, arrow);
      home.appendChild(link);
    }
    capabilityRoot.append(header, home);
  }

  async function loadAllData(
    token: string,
    callbackReturnUrl?: string,
    expiresAt?: number,
  ): Promise<void> {
    if (!token) {
      modal?.showModal();
      return;
    }

    if (expiresAt !== undefined) {
      if (expiresAt <= Date.now()) {
        removeStoredAccessToken();
        modal?.showModal();
        return;
      }
      storeAccessToken(token, expiresAt);
      scheduleTokenExpiry(expiresAt);
    }

    if (connectBtn) {
      connectBtn.disabled = true;
    }
    if (oauthError) {
      oauthError.textContent = '';
    }

    let userInfo: UserInfo;
    try {
      userInfo = await getInfo(token, ME_ENDPOINT);
      if (userInfo.id === undefined || userInfo.account_id === undefined) {
        throw new Error('Lunch Money returned incomplete account information.');
      }
    } catch {
      if (oauthError) {
        oauthError.textContent = 'Unable to verify the Lunch Money connection. Please connect again.';
      }
      if (!modal?.open) {
        modal?.showModal();
      }
      if (connectBtn) {
        connectBtn.disabled = Boolean(getOAuthConfigurationError());
      }
      removeStoredAccessToken();
      clearTokenExpiryTimer();
      accessToken = '';
      isAuthenticated = false;
      return;
    }

    if (expiresAt !== undefined && expiresAt <= Date.now()) {
      removeStoredAccessToken();
      clearTokenExpiryTimer();
      accessToken = '';
      if (oauthError) {
        oauthError.textContent = 'Your Lunch Money session expired. Please connect again.';
      }
      if (!modal?.open) {
        modal?.showModal();
      }
      return;
    }

    accessToken = token;
    isAuthenticated = true;
    if (budgetName) {
      budgetName.textContent = userInfo.budget_name || '';
    }
    modal?.close();

    if (callbackReturnUrl) {
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (callbackReturnUrl !== currentUrl) {
        window.location.replace(callbackReturnUrl);
        return;
      }
    }

    const context: CapabilityContext = {
      accessToken,
      userInfo,
      getInfo: (endpoint) => getInfo(accessToken, endpoint),
    };

    if (initializeCapability) {
      try {
        await initializeCapability(context);
      } catch {
        // Capability failures may contain API response details; keep them out of logs.
      }
    }
    if (connectBtn) {
      connectBtn.disabled = Boolean(getOAuthConfigurationError());
    }
  }

  connectBtn?.addEventListener('click', () => {
    if (connectBtn.disabled) {
      return;
    }
    connectBtn.disabled = true;
    if (oauthError) {
      oauthError.textContent = '';
    }
    void startOAuthAuthorization().catch((error: unknown) => {
      if (oauthError) {
        oauthError.textContent = error instanceof Error
          ? error.message
          : 'Unable to start Lunch Money authorization.';
      }
      connectBtn.disabled = Boolean(getOAuthConfigurationError());
    });
  });

  updateBtn?.addEventListener('click', () => {
    if (oauthError) {
      oauthError.textContent = configurationError || '';
    }
    modal?.showModal();
  });

  modal?.addEventListener('cancel', (event) => {
    if (!isAuthenticated) {
      event.preventDefault();
    }
  });

  void (async () => {
    try {
      const callback = await completeOAuthCallback();
      if (callback) {
        await loadAllData(callback.accessToken, callback.returnUrl, callback.expiresAt);
      } else if (storedSession) {
        await loadAllData(storedSession.accessToken, undefined, storedSession.expiresAt);
      } else {
        modal?.showModal();
      }
    } catch (error) {
      if (oauthError) {
        oauthError.textContent = error instanceof Error
          ? error.message
          : 'Unable to complete Lunch Money authorization.';
      }
      modal?.showModal();
    }
  })();
}
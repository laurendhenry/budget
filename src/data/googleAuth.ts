const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TOKEN_KEY = 'budget-tracker-google-token-rw';
const EXPIRY_KEY = 'budget-tracker-google-token-rw-expiry';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export function getGoogleClientId(): string | undefined {
  const id = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  return id?.trim() || undefined;
}

export function getStoredAccessToken(): string | null {
  try {
    const token = window.sessionStorage.getItem(TOKEN_KEY);
    const expiry = Number(window.sessionStorage.getItem(EXPIRY_KEY) ?? '0');
    if (token && expiry > Date.now() + 30_000) {
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

function storeAccessToken(token: string, expiresInSeconds = 3600): void {
  try {
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    window.sessionStorage.setItem(TOKEN_KEY, token);
    window.sessionStorage.setItem(EXPIRY_KEY, String(expiresAt));
  } catch {
    // Ignore sessionStorage failures
  }
}

export function signOutGoogle(): void {
  const token = getStoredAccessToken();
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(EXPIRY_KEY);
  } catch {
    // Ignore
  }
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token);
  }
}

export function requestGoogleAccessToken(
  prompt: '' | 'consent' = '',
): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return Promise.reject(
      new Error(
        'Missing VITE_GOOGLE_CLIENT_ID in .env.local. Add your Google Cloud OAuth Web Client ID and restart npm run dev.',
      ),
    );
  }

  if (!window.google?.accounts?.oauth2) {
    return Promise.reject(
      new Error(
        'Google Identity Services script has not finished loading yet. Wait a second and try again.',
      ),
    );
  }

  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response: TokenResponse) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Google sign-in cancelled.',
            ),
          );
          return;
        }
        storeAccessToken(response.access_token, response.expires_in ?? 3600);
        resolve(response.access_token);
      },
    });

    client.requestAccessToken({ prompt });
  });
}

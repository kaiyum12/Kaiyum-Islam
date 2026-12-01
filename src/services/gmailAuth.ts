import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

export interface GoogleAccountSession {
  email: string;
  displayName?: string;
  photoURL?: string;
  accessToken: string;
  connectedAt: string;
}

let isSigningIn = false;
// In-memory cache only (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
const googleSessionMap = new Map<string, GoogleAccountSession>();

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (onAuthSuccess) {
        onAuthSuccess(user, cachedAccessToken);
      }
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      googleSessionMap.clear();
      if (onAuthFailure) {
        onAuthFailure();
      }
    }
  });
};

export const googleSignIn = async (
  forceSelectAccount = false
): Promise<{ user: User; accessToken: string; idToken: string; email: string } | null> => {
  try {
    isSigningIn = true;
    const authProvider = new GoogleAuthProvider();
    SCOPES.forEach((scope) => authProvider.addScope(scope));
    if (forceSelectAccount) {
      authProvider.setCustomParameters({ prompt: 'select_account' });
    }

    const result = await signInWithPopup(auth, authProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Gmail access token from Google sign-in.');
    }

    const idToken = await result.user.getIdToken();
    cachedAccessToken = credential.accessToken;

    // Confirm actual Gmail address via profile endpoint
    let resolvedEmail = result.user.email || '';
    try {
      const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: `Bearer ${credential.accessToken}` },
      });
      if (profileRes.ok) {
        const profileData = (await profileRes.json()) as { emailAddress?: string };
        if (profileData.emailAddress) {
          resolvedEmail = profileData.emailAddress;
        }
      }
    } catch {
      // Fall back to Firebase user email
    }

    const emailKey = resolvedEmail.toLowerCase();
    if (emailKey) {
      googleSessionMap.set(emailKey, {
        email: emailKey,
        displayName: result.user.displayName || undefined,
        photoURL: result.user.photoURL || undefined,
        accessToken: credential.accessToken,
        connectedAt: new Date().toISOString(),
      });
    }

    return {
      user: result.user,
      accessToken: credential.accessToken,
      idToken,
      email: emailKey,
    };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessTokenForEmail = (email: string): string | null => {
  return googleSessionMap.get(email.toLowerCase())?.accessToken || null;
};

export const getAllGoogleSessions = (): GoogleAccountSession[] => {
  return Array.from(googleSessionMap.values());
};

export const removeGoogleSession = (email: string): void => {
  googleSessionMap.delete(email.toLowerCase());
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  googleSessionMap.clear();
};

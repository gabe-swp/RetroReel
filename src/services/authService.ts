/**
 * Auth Service - JWT-based authentication for GameTok v3
 *
 * Manages user authentication state, tokens, and login/logout flows.
 */

import { createSignal } from 'solid-js';
import { getServerUrl } from './serverConfig';

// ============ Types ============

export interface User {
  id: string;
  username: string;
  email: string;
  isAdmin: boolean;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  username: string;
  email: string;
  password: string;
}

export interface AuthResponse {
  success: boolean;
  user?: User;
  token?: string;
  error?: string;
  code?: string;
}

// ============ Storage Keys ============

const TOKEN_KEY = 'gametok-jwt-token';
const USER_KEY = 'gametok-user';

// ============ Reactive State ============

const [authState, setAuthState] = createSignal<AuthState>({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
});

// ============ Storage Functions ============

function saveAuthToStorage(user: User, token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearAuthFromStorage(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

function loadAuthFromStorage(): { user: User | null; token: string | null } {
  const token = localStorage.getItem(TOKEN_KEY);
  const userJson = localStorage.getItem(USER_KEY);

  if (token && userJson) {
    try {
      const user = JSON.parse(userJson) as User;
      return { user, token };
    } catch {
      clearAuthFromStorage();
    }
  }
  return { user: null, token: null };
}

// ============ Public API ============

/**
 * Get current auth state (reactive)
 */
export function getAuthState(): AuthState {
  return authState();
}

/**
 * Get current user (reactive)
 */
export function getCurrentUser(): User | null {
  return authState().user;
}

/**
 * Get current token (for API requests)
 */
export function getToken(): string | null {
  return authState().token;
}

/**
 * Check if user is authenticated (reactive)
 */
export function isAuthenticated(): boolean {
  return authState().isAuthenticated;
}

/**
 * Check if auth is still loading (initial check)
 */
export function isAuthLoading(): boolean {
  return authState().isLoading;
}

/**
 * Register a new user account
 */
export async function register(credentials: RegisterCredentials): Promise<AuthResponse> {
  try {
    const response = await fetch(`${getServerUrl()}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      const { user, token } = data;
      saveAuthToStorage(user, token);
      setAuthState({
        user,
        token,
        isAuthenticated: true,
        isLoading: false,
      });
      return { success: true, user, token };
    }

    return {
      success: false,
      error: data.error || 'Registration failed',
      code: data.code,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Connection failed',
    };
  }
}

/**
 * Login with email and password
 */
export async function login(credentials: LoginCredentials): Promise<AuthResponse> {
  try {
    const response = await fetch(`${getServerUrl()}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      const { user, token } = data;
      saveAuthToStorage(user, token);
      setAuthState({
        user,
        token,
        isAuthenticated: true,
        isLoading: false,
      });
      return { success: true, user, token };
    }

    return {
      success: false,
      error: data.error || 'Login failed',
      code: data.code,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Connection failed',
    };
  }
}

/**
 * Logout - clear token and user state
 */
export function logout(): void {
  clearAuthFromStorage();
  setAuthState({
    user: null,
    token: null,
    isAuthenticated: false,
    isLoading: false,
  });
}

/**
 * Verify current token with server and refresh user info
 */
export async function verifyToken(): Promise<boolean> {
  const token = getToken();
  if (!token) {
    setAuthState((prev) => ({ ...prev, isLoading: false }));
    return false;
  }

  try {
    const response = await fetch(`${getServerUrl()}/api/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.ok) {
      const data = await response.json();
      if (data.user) {
        saveAuthToStorage(data.user, token);
        setAuthState({
          user: data.user,
          token,
          isAuthenticated: true,
          isLoading: false,
        });
        return true;
      }
    }

    // Token invalid - clear auth
    clearAuthFromStorage();
    setAuthState({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
    });
    return false;
  } catch {
    // Network error - keep existing auth but mark as not loading
    setAuthState((prev) => ({ ...prev, isLoading: false }));
    return authState().isAuthenticated;
  }
}

/**
 * Initialize auth state from storage
 * Call this on app startup
 */
export async function initializeAuth(): Promise<void> {
  const { user, token } = loadAuthFromStorage();

  if (user && token) {
    setAuthState({
      user,
      token,
      isAuthenticated: true,
      isLoading: true, // Still loading until verified
    });

    // Verify token in background
    await verifyToken();
  } else {
    setAuthState({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
    });
  }
}

/**
 * Update user info (after profile changes)
 */
export function updateUser(user: User): void {
  const token = getToken();
  if (token) {
    saveAuthToStorage(user, token);
    setAuthState((prev) => ({
      ...prev,
      user,
    }));
  }
}

// ============ Reactive Exports for SolidJS ============

export { authState };

/**
 * Server Configuration - Shared server URL utilities
 *
 * This module provides centralized server URL management for the application.
 * Both apiClient and authService import from here to avoid duplication.
 */

const SERVER_URL_KEY = 'gametok-server-url';

/**
 * Get the default server URL based on how the app was accessed.
 * If accessed via IP (e.g., 192.168.1.100:3000), use that IP with port 3001.
 * If accessed via localhost, use localhost:3001.
 */
function getDefaultServerUrl(): string {
  if (typeof window === 'undefined') {
    return 'http://localhost:3001';
  }

  // Check if we're running on the Vite dev server (port 3000) or production (port 3001)
  const { hostname, port } = window.location;

  // In dev mode (port 3000): Use empty string for relative URLs
  // The Vite proxy will handle /api and /data requests, routing them to localhost:3001
  // This works for both localhost AND LAN access (192.168.x.x:3000)
  if (port === '3000') {
    return '';
  }

  // In production mode (Express serves everything): Also use relative URLs
  // The Express server serves both frontend and API on the same port
  if (port === '3001' || port === '') {
    return '';
  }

  // Fallback: Direct connection to server (custom port or non-standard setup)
  return `http://${hostname}:3001`;
}

/**
 * Get the current server URL - checks localStorage first, then auto-detects
 */
export function getServerUrl(): string {
  const customUrl = localStorage.getItem(SERVER_URL_KEY);
  if (customUrl) {
    return customUrl;
  }
  return getDefaultServerUrl();
}

/**
 * Set custom server URL
 */
export function setServerUrl(url: string): void {
  if (url) {
    localStorage.setItem(SERVER_URL_KEY, url.replace(/\/$/, ''));
  } else {
    localStorage.removeItem(SERVER_URL_KEY);
  }
  // Reload to apply the new URL throughout the app
  window.location.reload();
}

/**
 * Get current configured server URL (or default)
 * Note: This is an alias for getServerUrl() - kept for semantic clarity in UI code
 */
export const getConfiguredServerUrl = getServerUrl;

/**
 * Get the Socket.io server URL
 * In dev mode, Vite proxies /socket.io to the Express server
 * In production, Socket.io connects to the same origin
 */
export function getSocketUrl(): string {
  // Check for custom URL first
  const customUrl = localStorage.getItem(SERVER_URL_KEY);
  if (customUrl) {
    return customUrl;
  }

  if (typeof window === 'undefined') {
    return 'http://localhost:3001';
  }

  const { hostname, port } = window.location;

  // In dev mode (port 3000): Use current origin, Vite will proxy /socket.io
  if (port === '3000') {
    return `${window.location.protocol}//${hostname}:${port}`;
  }

  // In production (Express serves everything): Connect to same origin
  if (port === '3001' || port === '' || port === '80' || port === '443') {
    return window.location.origin;
  }

  // Fallback: Direct connection to Express server
  return `http://${hostname}:3001`;
}

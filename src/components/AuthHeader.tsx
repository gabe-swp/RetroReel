import { Component, createSignal, Show } from 'solid-js';
import { authState, logout } from '@/services/authService';
import LoginDialog from './LoginDialog';
import RegisterDialog from './RegisterDialog';

interface AuthHeaderProps {
  onAuthChange?: () => void;
  serverConnected: boolean | null;
}

type AuthView = 'login' | 'register';

/**
 * Auth header component - shows login status and provides auth actions
 * Displays in the top-right of the home page
 */
const AuthHeader: Component<AuthHeaderProps> = (props) => {
  const [showAuthDialog, setShowAuthDialog] = createSignal<AuthView | null>(null);
  const [showUserMenu, setShowUserMenu] = createSignal(false);

  const isLoggedIn = () => authState().isAuthenticated;
  const currentUser = () => authState().user;
  const isAdmin = () => authState().user?.isAdmin ?? false;

  function handleAuthSuccess() {
    setShowAuthDialog(null);
    props.onAuthChange?.();
  }

  function handleLogout() {
    logout();
    setShowUserMenu(false);
    props.onAuthChange?.();
  }

  // Close menu when clicking outside
  function handleBackdropClick() {
    setShowUserMenu(false);
  }

  return (
    <>
      {/* Auth Status Bar */}
      <div class="fixed top-0 left-0 right-0 z-40 bg-gradient-to-b from-black/80 to-transparent pointer-events-none">
        <div class="flex items-center justify-between px-4 py-3 pointer-events-auto">
          {/* Left: Logo/Title */}
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-gt-primary flex items-center justify-center">
              <svg class="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                <path d="M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-10 7H8v3H6v-3H3v-2h3V8h2v3h3v2zm4.5 2c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm4-3c-.83 0-1.5-.67-1.5-1.5S18.67 9 19.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
              </svg>
            </div>
            <span class="font-bold text-lg hidden sm:inline">GameTok</span>
          </div>

          {/* Right: Auth Status */}
          <div class="relative">
            <Show
              when={isLoggedIn()}
              fallback={
                <button
                  class="flex items-center gap-2 px-4 py-2 bg-gt-primary rounded-full hover:bg-gt-primary/80 transition-colors text-sm font-medium"
                  onClick={() => setShowAuthDialog('login')}
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                  </svg>
                  Sign In
                </button>
              }
            >
              {/* Logged in - User button */}
              <button
                class="flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-full hover:bg-white/20 transition-colors"
                onClick={() => setShowUserMenu(!showUserMenu())}
              >
                {/* Avatar */}
                <div class={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${
                  isAdmin() ? 'bg-red-500' : 'bg-gt-primary'
                }`}>
                  {currentUser()?.username.charAt(0).toUpperCase()}
                </div>
                <span class="text-sm font-medium hidden sm:inline max-w-[120px] truncate">
                  {currentUser()?.username}
                </span>
                <Show when={isAdmin()}>
                  <span class="hidden sm:inline px-1.5 py-0.5 bg-red-500/20 text-red-400 text-xs rounded">
                    Admin
                  </span>
                </Show>
                <svg class="w-4 h-4 text-white/60" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M7 10l5 5 5-5z" />
                </svg>
              </button>

              {/* User Menu Dropdown */}
              <Show when={showUserMenu()}>
                <div
                  class="fixed inset-0 z-40"
                  onClick={handleBackdropClick}
                />
                <div class="absolute right-0 top-full mt-2 w-56 bg-gt-surface rounded-xl shadow-xl border border-white/10 overflow-hidden z-50">
                  {/* User Info */}
                  <div class="px-4 py-3 border-b border-white/10">
                    <div class="font-medium">{currentUser()?.username}</div>
                    <div class="text-sm text-white/50 truncate">{currentUser()?.email}</div>
                    <Show when={isAdmin()}>
                      <div class="mt-1">
                        <span class="px-2 py-0.5 bg-red-500/20 text-red-400 text-xs rounded-full">
                          Administrator
                        </span>
                      </div>
                    </Show>
                  </div>

                  {/* Menu Items */}
                  <div class="py-1">
                    <Show when={isAdmin()}>
                      <button
                        class="w-full px-4 py-2 text-left text-sm hover:bg-white/5 flex items-center gap-3 text-red-400"
                        onClick={() => {
                          setShowUserMenu(false);
                          // Dispatch custom event to open admin dashboard
                          window.dispatchEvent(new CustomEvent('open-admin-dashboard'));
                        }}
                      >
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z" />
                        </svg>
                        Admin Dashboard
                      </button>
                    </Show>

                    <button
                      class="w-full px-4 py-2 text-left text-sm hover:bg-white/5 flex items-center gap-3"
                      onClick={() => {
                        setShowUserMenu(false);
                        window.dispatchEvent(new CustomEvent('open-sync-manager'));
                      }}
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z" />
                      </svg>
                      Server Sync
                    </button>

                    <div class="border-t border-white/10 my-1" />

                    <button
                      class="w-full px-4 py-2 text-left text-sm hover:bg-white/5 flex items-center gap-3 text-white/60"
                      onClick={handleLogout}
                    >
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z" />
                      </svg>
                      Sign Out
                    </button>
                  </div>

                  {/* Server Status */}
                  <div class="px-4 py-2 border-t border-white/10 bg-white/5">
                    <div class="flex items-center gap-2 text-xs text-white/40">
                      <div class={`w-2 h-2 rounded-full ${
                        props.serverConnected === null
                          ? 'bg-yellow-400 animate-pulse'
                          : props.serverConnected
                          ? 'bg-green-400'
                          : 'bg-red-400'
                      }`} />
                      {props.serverConnected === null
                        ? 'Connecting...'
                        : props.serverConnected
                        ? 'Server connected'
                        : 'Server offline'}
                    </div>
                  </div>
                </div>
              </Show>
            </Show>
          </div>
        </div>
      </div>

      {/* Login Dialog */}
      <Show when={showAuthDialog() === 'login'}>
        <LoginDialog
          onClose={() => setShowAuthDialog(null)}
          onSuccess={handleAuthSuccess}
          onSwitchToRegister={() => setShowAuthDialog('register')}
          serverAvailable={props.serverConnected ?? false}
        />
      </Show>

      {/* Register Dialog */}
      <Show when={showAuthDialog() === 'register'}>
        <RegisterDialog
          onClose={() => setShowAuthDialog(null)}
          onSuccess={handleAuthSuccess}
          onSwitchToLogin={() => setShowAuthDialog('login')}
          serverAvailable={props.serverConnected ?? false}
        />
      </Show>
    </>
  );
};

export default AuthHeader;

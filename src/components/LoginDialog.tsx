import { Component, createSignal, Show } from 'solid-js';
import { login } from '@/services/authService';

interface LoginDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  onSwitchToRegister: () => void;
  serverAvailable: boolean;
}

const LoginDialog: Component<LoginDialogProps> = (props) => {
  const [email, setEmail] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [isLoading, setIsLoading] = createSignal(false);

  async function handleSubmit(e: Event) {
    e.preventDefault();

    if (!email().trim() || !password()) {
      setError('Please enter email and password');
      return;
    }

    setIsLoading(true);
    setError(null);

    const result = await login({
      email: email().trim(),
      password: password(),
    });

    setIsLoading(false);

    if (result.success) {
      props.onSuccess();
    } else {
      setError(result.error || 'Login failed');
    }
  }

  return (
    <div
      class="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
      onClick={props.onClose}
    >
      <div
        class="bg-gt-surface rounded-2xl max-w-md w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="p-4 border-b border-white/10">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-bold">Sign In</h3>
            <button
              class="p-2 rounded-lg hover:bg-white/10 transition-colors"
              onClick={props.onClose}
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>
          <p class="text-sm text-white/60 mt-1">
            Sign in to sync your clips and playlists
          </p>
        </div>

        {/* Content */}
        <form class="p-4 space-y-4" onSubmit={handleSubmit}>
          {/* Server status */}
          <div class="flex items-center gap-3">
            <div
              class={`w-3 h-3 rounded-full ${
                props.serverAvailable ? 'bg-green-400' : 'bg-red-400'
              }`}
            />
            <span class="text-sm text-white/60">
              {props.serverAvailable ? 'Server connected' : 'Server unavailable'}
            </span>
          </div>

          {/* Error message */}
          <Show when={error()}>
            <div class="p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 text-sm">
              {error()}
            </div>
          </Show>

          {/* Email */}
          <div>
            <label class="block text-sm text-white/60 mb-1">Email</label>
            <input
              type="email"
              placeholder="your@email.com"
              class="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
              value={email()}
              onInput={(e) => setEmail(e.currentTarget.value)}
              disabled={isLoading()}
              autofocus
            />
          </div>

          {/* Password */}
          <div>
            <label class="block text-sm text-white/60 mb-1">Password</label>
            <input
              type="password"
              placeholder="Enter your password"
              class="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-lg focus:border-gt-primary focus:outline-none"
              value={password()}
              onInput={(e) => setPassword(e.currentTarget.value)}
              disabled={isLoading()}
            />
          </div>

          {/* Submit button */}
          <button
            type="submit"
            class="w-full px-4 py-3 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium"
            disabled={isLoading() || !props.serverAvailable}
          >
            {isLoading() ? 'Signing in...' : 'Sign In'}
          </button>

          {/* Switch to register */}
          <div class="text-center text-sm">
            <span class="text-white/50">Don't have an account? </span>
            <button
              type="button"
              class="text-gt-primary hover:text-gt-primary/80 transition-colors"
              onClick={props.onSwitchToRegister}
            >
              Create one
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LoginDialog;

import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { resolve } from 'path';
import { networkInterfaces } from 'os';

// Get the local IP address for LAN access
function getLocalIP(): string {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      // Skip internal and non-IPv4 addresses
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

// For WSL2: use localhost for the proxy target since both Vite and Express
// run inside WSL2. The issue with LAN access is Windows firewall/port forwarding.
const BACKEND_TARGET = 'http://127.0.0.1:3001';

export default defineConfig({
  plugins: [
    solid(),
    basicSsl(), // Self-signed HTTPS for local dev
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    https: true, // Enable HTTPS
    host: '0.0.0.0',  // Listen on all interfaces (for LAN access)
    // Required for SharedArrayBuffer (EmulatorJS threading)
    // Using 'credentialless' instead of 'require-corp' to allow CDN resources
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
    // Proxy API requests to the backend server (avoids mixed content issues)
    proxy: {
      '/api': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        secure: false,
      },
      '/data': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        secure: false,
      },
      // Proxy Socket.io for multiplayer rooms (supports WebSocket upgrade)
      '/socket.io': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        secure: false,
        ws: true, // Enable WebSocket proxying
      },
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  build: {
    target: 'esnext',
    // Optimize for WASM
    rollupOptions: {
      output: {
        manualChunks: {
          'solid-vendor': ['solid-js'],
        },
      },
    },
  },
  // Handle WASM files
  assetsInclude: ['**/*.wasm'],
  optimizeDeps: {
    exclude: ['@aspect-build/rules_ts'],
  },
});

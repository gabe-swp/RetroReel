import { EMULATORJS_CDN, SYSTEM_CORES } from '@/utils/constants';
import { getVirtualGamepadLayout } from '@/utils/virtualGamepadLayouts';
import { convertToEJSFormat } from '@/utils/defaultKeyBindings';
import { getSystemBindings } from '@/storage/db';
import type { System, EmulatorConfig, SystemBindings } from '@/types';

/**
 * Extended config that supports multi-file games (like .cue/.bin pairs)
 */
export interface MultiFileConfig extends EmulatorConfig {
  companionFiles?: Array<{
    name: string;
    data: ArrayBuffer;  // Raw file data (not blob URL - those don't work cross-document)
  }>;
  /** For .cue files: the original .cue content to be modified with FS paths */
  cueContent?: string;
  /** Enable mobile touch controls (virtual gamepad) */
  mobileControlsEnabled?: boolean;
  /** Current device orientation for touch control layout */
  mobileOrientation?: 'portrait' | 'landscape';
  /** BIOS file URL (required for PS1/Saturn, optional for others) */
  biosUrl?: string;
}

/**
 * EmulatorJS integration manager using iframes for complete isolation
 * Each game loads in its own iframe to prevent variable redeclaration errors
 * and ensure clean audio/video cleanup between clips
 */

export interface MemoryChangeEvent {
  name: string;
  address: number;
  oldValue: number;
  newValue: number;
}

export interface KeyEventData {
  key: string;
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

export interface EmulatorEvents {
  onReady: () => void;
  onError: (error: Error) => void;
  onStateLoaded: () => void;
  onPause: () => void;
  onResume: () => void;
  onMemoryChanged: (event: MemoryChangeEvent) => void;
  onKeyDown: (event: KeyEventData) => void;
  onKeyUp: (event: KeyEventData) => void;
}

class EmulatorManager {
  private baseContainerId: string = 'game-container';
  private currentIframe: HTMLIFrameElement | null = null;
  private isLoaded: boolean = false;
  private isPlaying: boolean = false;
  private isGameReady: boolean = false;
  private currentSystem: System | null = null;
  private events: Partial<EmulatorEvents> = {};
  private readyPromise: Promise<void> | null = null;
  private readyResolve: (() => void) | null = null;
  private messageHandler: ((event: MessageEvent) => void) | null = null;
  private pendingCompanionFiles: Array<{ name: string; data: ArrayBuffer }> | null = null;
  private pendingMemoryReads: Map<string, (value: number | null) => void> = new Map();
  private memoryRequestId: number = 0;

  /**
   * Check if emulator is ready
   */
  get ready(): boolean {
    return this.isLoaded && this.isGameReady;
  }

  /**
   * Wait for the emulator to be ready
   */
  async waitForReady(timeoutMs: number = 30000): Promise<boolean> {
    if (this.ready) return true;

    if (!this.readyPromise) {
      return false;
    }

    const timeout = new Promise<boolean>((resolve) => {
      setTimeout(() => resolve(false), timeoutMs);
    });

    const ready = this.readyPromise.then(() => true);

    return Promise.race([ready, timeout]);
  }

  /**
   * Check if emulator is currently playing
   */
  get playing(): boolean {
    return this.isPlaying;
  }

  /**
   * Get current system
   */
  get system(): System | null {
    return this.currentSystem;
  }

  /**
   * Set event handlers
   */
  setEvents(events: Partial<EmulatorEvents>): void {
    this.events = { ...this.events, ...events };
  }

  /**
   * Clear all event handlers
   */
  clearEvents(): void {
    this.events = {};
  }

  /**
   * Focus the emulator iframe
   * Call this to ensure gamepad input works (some browsers require iframe focus)
   */
  focusIframe(): void {
    if (this.currentIframe) {
      this.currentIframe.focus();
      this.currentIframe.contentWindow?.focus();
    }
  }

  /**
   * Load a game with optional save state using an iframe for isolation
   */
  async load(config: MultiFileConfig): Promise<void> {
    console.log('EmulatorManager: Loading game...', config.system, config.companionFiles ? `with ${config.companionFiles.length} companion files` : '');

    // Clean up any existing iframe
    await this.cleanup();

    // Store companion files for sending via postMessage when iframe is ready
    this.pendingCompanionFiles = config.companionFiles || null;

    // Fetch key bindings for this system
    const keyBindings = await getSystemBindings(config.system);
    console.log('EmulatorManager: Loaded key bindings for', config.system, keyBindings.isCustom ? '(custom)' : '(default)');

    // Create ready promise for this load
    this.readyPromise = new Promise((resolve) => {
      this.readyResolve = resolve;
    });

    // Get the container
    const container = document.getElementById(this.baseContainerId);
    if (!container) {
      throw new Error('Game container not found');
    }

    // Create iframe
    this.currentIframe = document.createElement('iframe');
    this.currentIframe.id = `emulator-frame-${Date.now()}`;
    // Grant gamepad access to the iframe - required for EmulatorJS controller support
    this.currentIframe.allow = 'gamepad; autoplay; fullscreen';
    this.currentIframe.style.cssText = `
      width: 100%;
      height: 100%;
      border: none;
      position: absolute;
      top: 0;
      left: 0;
      background: #000;
    `;

    // Set up message listener for communication with iframe
    this.setupMessageListener();

    // Build the iframe HTML content with key bindings
    const iframeContent = this.buildIframeContent(config, keyBindings);

    // Add iframe to container
    container.appendChild(this.currentIframe);

    // Write content to iframe
    const iframeDoc = this.currentIframe.contentDocument || this.currentIframe.contentWindow?.document;
    if (!iframeDoc) {
      throw new Error('Could not access iframe document');
    }

    iframeDoc.open();
    iframeDoc.write(iframeContent);
    iframeDoc.close();

    this.currentSystem = config.system;
    this.isLoaded = true;

    // Set up fallback timeout (longer for multi-file games)
    const timeoutMs = this.pendingCompanionFiles && this.pendingCompanionFiles.length > 0 ? 60000 : 15000;
    const loadTimeout = setTimeout(() => {
      if (!this.isGameReady) {
        console.warn('EmulatorManager: Game did not start within timeout');
        this.events.onError?.(new Error('Emulator failed to initialize within timeout'));
      }
    }, timeoutMs);

    // Clear timeout when ready
    const originalOnReady = this.events.onReady;
    this.events.onReady = () => {
      clearTimeout(loadTimeout);
      originalOnReady?.();
    };
  }

  /**
   * Build the HTML content for the emulator iframe
   */
  private buildIframeContent(config: MultiFileConfig & { gameId?: string }, keyBindings: SystemBindings): string {
    const coreName = SYSTEM_CORES[config.system];
    const gameId = config.gameId || `game_${Date.now()}`;
    const hasCompanionFiles = config.companionFiles && config.companionFiles.length > 0;

    // Convert key bindings to EmulatorJS format
    const ejsControls = convertToEJSFormat(keyBindings);
    const ejsControlsJson = JSON.stringify(ejsControls);

    // For multi-file games, we need to fetch companion files and inject them into the FS
    if (hasCompanionFiles) {
      return this.buildMultiFileIframeContent(config, coreName, gameId, ejsControlsJson);
    }

    // Standard single-file game
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      background: #000;
      overflow: hidden;
    }
    #game {
      width: 100%;
      height: 100%;
    }
  </style>
</head>
<body>
  <div id="game"></div>
  <script>
    // EmulatorJS configuration
    EJS_player = '#game';
    EJS_core = '${coreName}';
    EJS_gameUrl = '${config.romUrl}';
    EJS_pathtodata = '${EMULATORJS_CDN}/data/';
    EJS_startOnLoaded = true;
    EJS_color = '#6366f1';
    EJS_backgroundColor = '#0f0f23';
    EJS_gameID = '${gameId}';
    EJS_language = 'en-US';
    ${config.saveStateUrl ? `EJS_loadStateURL = '${config.saveStateUrl}';` : ''}
    ${config.biosUrl ? `EJS_biosUrl = '${config.biosUrl}';` : ''}
    // Threading disabled - iframes don't inherit COOP/COEP headers from parent
    // which breaks SharedArrayBuffer. Audio may have slight latency.
    EJS_threads = false;
    ${config.volume !== undefined ? `EJS_volume = ${config.volume};` : ''}

    // Audio settings
    EJS_audioBufferSize = 2048;

    // Rewind support - enables rewinding gameplay
    EJS_rewindSupport = true;
    EJS_rewindGranularity = 6; // Save state every 6 frames (~10 states/second at 60fps)

    // Speed control ratios
    EJS_fastForwardRatio = 3; // 3x speed when fast-forwarding
    EJS_slowMotionRatio = 3;  // 1/3 speed when in slow-motion

    // Use EmulatorJS default controls (no custom bindings)
    // Setting to false means "use defaults, don't let user customize"
    EJS_defaultOptions = {
      'save-state-slot': 1,
    };

    // Mobile virtual gamepad configuration
    ${config.mobileControlsEnabled ? `
    EJS_VirtualGamepadSettings = ${JSON.stringify(getVirtualGamepadLayout(config.system, config.mobileOrientation || 'landscape'))};
    ` : ''}

    // UI button configuration
    // All buttons enabled to ensure proper EmulatorJS initialization
    EJS_Buttons = {
      playPause: true,
      restart: true,
      mute: true,
      settings: true,
      fullscreen: true,
      saveState: true,
      loadState: true,
      screenRecord: false,
      gamepad: true,
      cheat: false,
      volume: true,
      saveSavFiles: true,   // Enable export save game (.sav)
      loadSavFiles: true,   // Enable import save game (.sav)
      quickSave: true,
      quickLoad: true,
      screenshot: true,
      cacheManager: true,
      fastForward: true,
      rewind: true,
      slowMotion: true,
    };

    // Notify parent when game starts
    EJS_onGameStart = function() {
      console.log('EmulatorJS: Game started');
      window.parent.postMessage({ type: 'EJS_GAME_START' }, '*');

      // === MEMORY DEBUG API ===
      // Expose memory reading functions for testing
      window.memoryDebug = {
        getModule: function() {
          return window.EJS_emulator?.gameManager?.Module || null;
        },

        // Read a single byte at address
        readByte: function(address) {
          var Module = this.getModule();
          if (!Module || !Module.HEAPU8) return null;
          return Module.HEAPU8[address];
        },

        // Read a 16-bit word at address
        readWord: function(address) {
          var Module = this.getModule();
          if (!Module || !Module.HEAPU8) return null;
          return Module.HEAPU8[address] | (Module.HEAPU8[address + 1] << 8);
        },

        // Read a range of bytes
        readRange: function(address, length) {
          var Module = this.getModule();
          if (!Module || !Module.HEAPU8) return null;
          return Array.from(Module.HEAPU8.slice(address, address + length));
        },

        // Get total WASM heap size
        getHeapSize: function() {
          var Module = this.getModule();
          if (!Module || !Module.HEAPU8) return 0;
          return Module.HEAPU8.length;
        },

        // Search for a byte value in memory (returns first N matches)
        searchByte: function(value, maxResults) {
          maxResults = maxResults || 100;
          var Module = this.getModule();
          if (!Module || !Module.HEAPU8) return [];
          var results = [];
          var heap = Module.HEAPU8;
          for (var i = 0; i < heap.length && results.length < maxResults; i++) {
            if (heap[i] === value) results.push(i);
          }
          return results;
        },

        // Watch an address and report changes
        watchAddresses: {},
        lastWatchValues: {},
        watchInterval: null,

        watch: function(name, address, size) {
          size = size || 1;
          this.watchAddresses[name] = { address: address, size: size };
          this.lastWatchValues[name] = this.readByte(address);
          console.log('Watching', name, 'at', '0x' + address.toString(16));

          // Start polling if not already
          if (!this.watchInterval) {
            var self = this;
            this.watchInterval = setInterval(function() {
              for (var name in self.watchAddresses) {
                var w = self.watchAddresses[name];
                var val = w.size === 1 ? self.readByte(w.address) : self.readWord(w.address);
                if (val !== self.lastWatchValues[name]) {
                  console.log('[MEMORY]', name, ':', self.lastWatchValues[name], '->', val, 'at 0x' + w.address.toString(16));
                  window.parent.postMessage({
                    type: 'MEMORY_CHANGED',
                    name: name,
                    address: w.address,
                    oldValue: self.lastWatchValues[name],
                    newValue: val
                  }, '*');
                  self.lastWatchValues[name] = val;
                }
              }
            }, 100); // 10Hz polling
          }
        },

        unwatch: function(name) {
          delete this.watchAddresses[name];
          delete this.lastWatchValues[name];
        },

        stopWatching: function() {
          if (this.watchInterval) {
            clearInterval(this.watchInterval);
            this.watchInterval = null;
          }
          this.watchAddresses = {};
          this.lastWatchValues = {};
        }
      };

      console.log('Memory debug API ready. Access via: frames[0].memoryDebug');
      console.log('Commands: readByte(addr), readWord(addr), readRange(addr, len), searchByte(val), watch(name, addr), getHeapSize()');
    };

    EJS_onLoadState = function() {
      window.parent.postMessage({ type: 'EJS_STATE_LOADED' }, '*');
    };

    // Global error handler for debugging
    window.onerror = function(msg, url, line, col, error) {
      console.error('EmulatorJS Error:', msg, 'at', url, line, col);
      window.parent.postMessage({ type: 'EJS_ERROR', message: msg }, '*');
      return false;
    };

    // Forward ALL keyboard events to parent for speed control hotkeys
    // The iframe captures keyboard focus, so we need to forward keys to the parent
    // The parent will decide which keys it cares about (based on saved bindings)
    window.addEventListener('keydown', function(e) {
      window.parent.postMessage({
        type: 'EJS_KEYDOWN',
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey
      }, '*');
    });
    window.addEventListener('keyup', function(e) {
      window.parent.postMessage({
        type: 'EJS_KEYUP',
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey
      }, '*');
    });

    // Handle messages from parent (memory reads, speed controls, etc.)
    window.addEventListener('message', function(event) {
      if (!event.data || !event.data.type) return;

      // Memory read request
      if (event.data.type === 'MEMORY_READ_REQUEST') {
        var addr = event.data.address;
        var size = event.data.size || 1;
        var val = size === 1 ? window.memoryDebug.readByte(addr) : window.memoryDebug.readWord(addr);
        window.parent.postMessage({
          type: 'MEMORY_READ_RESPONSE',
          address: addr,
          value: val,
          requestId: event.data.requestId
        }, '*');
      }

      // Speed control state tracking
      window.speedControlState = window.speedControlState || {
        fastForward: false,
        slowMotion: false,
        rewind: false
      };

      // Speed control: Fast-forward, Slow-motion, Rewind
      if (event.data.type === 'SPEED_CONTROL') {
        var emulator = window.EJS_emulator;
        if (!emulator) {
          console.warn('No emulator for speed control');
          return;
        }

        var action = event.data.action;
        var enabled = event.data.enabled;
        console.log('SPEED_CONTROL received:', action, enabled);

        // Try direct EmulatorJS internal API first
        // EmulatorJS stores speed state internally
        var success = false;

        if (action === 'fastForward') {
          console.log('FastForward: enabled=' + enabled + ', currentState=' + window.speedControlState.fastForward);
          console.log('FastForward: emulator.FF=' + emulator.FF + ', emulator.fastForward=' + emulator.fastForward);
          if (emulator.gameManager) {
            console.log('FastForward: gameManager.FF=' + emulator.gameManager.FF);
            console.log('FastForward: gameManager.fastForward=' + emulator.gameManager.fastForward);
            console.log('FastForward: gameManager.toggleFastForward=' + typeof emulator.gameManager.toggleFastForward);
          }

          // Skip if already in desired state
          if (enabled === window.speedControlState.fastForward) {
            console.log('FastForward: Already in desired state, skipping');
            return;
          }

          // Try gameManager.toggleFastForward first (this is what EmulatorJS uses internally)
          if (emulator.gameManager && typeof emulator.gameManager.toggleFastForward === 'function') {
            console.log('FastForward: Calling gameManager.toggleFastForward()');
            emulator.gameManager.toggleFastForward();
            window.speedControlState.fastForward = enabled;
            success = true;
          }
          // Try setting properties directly
          else if ('FF' in emulator) {
            emulator.FF = enabled;
            console.log('FastForward: Set emulator.FF =', enabled);
            window.speedControlState.fastForward = enabled;
            success = true;
          } else if (emulator.gameManager && 'FF' in emulator.gameManager) {
            emulator.gameManager.FF = enabled;
            console.log('FastForward: Set gameManager.FF =', enabled);
            window.speedControlState.fastForward = enabled;
            success = true;
          }
          // Try Module-level speed control
          if (!success && emulator.Module) {
            if (typeof emulator.Module._fast_forward === 'function') {
              emulator.Module._fast_forward(enabled ? 1 : 0);
              console.log('Called Module._fast_forward()');
              success = true;
            } else if (typeof emulator.Module.setSpeed === 'function') {
              emulator.Module.setSpeed(enabled ? 3 : 1);
              console.log('Called Module.setSpeed()');
              success = true;
            }
          }
          if (success) {
            window.speedControlState.fastForward = enabled;
            window.parent.postMessage({ type: 'SPEED_CONTROL_RESULT', action: action, enabled: enabled, success: true }, '*');
            return;
          }
        }

        if (action === 'slowMotion') {
          if ('slowMotion' in emulator && typeof emulator.slowMotion !== 'function') {
            emulator.slowMotion = enabled;
            console.log('Set emulator.slowMotion =', enabled);
            success = true;
          } else if (emulator.gameManager && 'slowMotion' in emulator.gameManager) {
            emulator.gameManager.slowMotion = enabled;
            console.log('Set gameManager.slowMotion =', enabled);
            success = true;
          }
          if (success) {
            window.speedControlState.slowMotion = enabled;
            window.parent.postMessage({ type: 'SPEED_CONTROL_RESULT', action: action, enabled: enabled, success: true }, '*');
            return;
          }
        }

        if (action === 'rewind') {
          console.log('Rewind: enabled=' + enabled + ', currentState=' + window.speedControlState.rewind);

          // Skip if already in desired state
          if (enabled === window.speedControlState.rewind) {
            console.log('Rewind: Already in desired state, skipping');
            return;
          }

          // Try gameManager.toggleRewind first (similar to fast-forward pattern)
          if (emulator.gameManager && typeof emulator.gameManager.toggleRewind === 'function') {
            console.log('Rewind: Calling gameManager.toggleRewind()');
            emulator.gameManager.toggleRewind();
            window.speedControlState.rewind = enabled;
            success = true;
          }
          // Try setting rewind property directly
          else if (emulator.gameManager && 'rewind' in emulator.gameManager) {
            emulator.gameManager.rewind = enabled;
            console.log('Rewind: Set gameManager.rewind =', enabled);
            window.speedControlState.rewind = enabled;
            success = true;
          }
          // Try emulator-level rewind property
          else if ('rewind' in emulator) {
            emulator.rewind = enabled;
            console.log('Rewind: Set emulator.rewind =', enabled);
            window.speedControlState.rewind = enabled;
            success = true;
          }
          // Try rewindManager if it exists
          else if (emulator.gameManager && emulator.gameManager.rewindManager) {
            var rm = emulator.gameManager.rewindManager;
            if (typeof rm.setRewind === 'function') {
              rm.setRewind(enabled);
              console.log('Rewind: Called rewindManager.setRewind()');
              success = true;
            } else if (typeof rm.toggle === 'function') {
              rm.toggle();
              console.log('Rewind: Called rewindManager.toggle()');
              success = true;
            } else if ('enabled' in rm) {
              rm.enabled = enabled;
              console.log('Rewind: Set rewindManager.enabled =', enabled);
              success = true;
            }
            if (success) window.speedControlState.rewind = enabled;
          }

          if (success) {
            window.parent.postMessage({ type: 'SPEED_CONTROL_RESULT', action: action, enabled: enabled, success: true }, '*');
            return;
          }

          // Log available rewind-related properties for debugging
          console.log('Rewind: Direct API failed. Checking available properties...');
          if (emulator.gameManager) {
            var gmKeys = Object.keys(emulator.gameManager);
            var rewindKeys = gmKeys.filter(function(k) { return k.toLowerCase().includes('rewind'); });
            console.log('Rewind-related gameManager keys:', rewindKeys);
            if (emulator.gameManager.rewindManager) {
              console.log('rewindManager keys:', Object.keys(emulator.gameManager.rewindManager));
            }
          }
        }

        // If direct API didn't work, dump the emulator structure for debugging
        if (!success) {
          console.log('Direct API failed. Dumping emulator structure:');
          console.log('emulator keys:', Object.keys(emulator));
          console.log('emulator.FF:', emulator.FF);
          console.log('emulator.fastForward:', emulator.fastForward);
          if (emulator.gameManager) {
            console.log('gameManager keys:', Object.keys(emulator.gameManager));
            console.log('gameManager.FF:', emulator.gameManager.FF);
            console.log('gameManager.fastForward:', emulator.gameManager.fastForward);
          }
        }

        // Fall back to DOM-based approach (keep existing code below)

        // Helper: Dispatch proper mouse events to simulate a real click
        function simulateClick(el) {
          console.log('Simulating click on:', el.tagName, el.className, el.textContent.substring(0, 30));

          // Try dispatching full mouse event sequence
          var rect = el.getBoundingClientRect();
          var centerX = rect.left + rect.width / 2;
          var centerY = rect.top + rect.height / 2;

          var mousedownEvent = new MouseEvent('mousedown', {
            bubbles: true, cancelable: true, view: window,
            clientX: centerX, clientY: centerY
          });
          var mouseupEvent = new MouseEvent('mouseup', {
            bubbles: true, cancelable: true, view: window,
            clientX: centerX, clientY: centerY
          });
          var clickEvent = new MouseEvent('click', {
            bubbles: true, cancelable: true, view: window,
            clientX: centerX, clientY: centerY
          });

          el.dispatchEvent(mousedownEvent);
          el.dispatchEvent(mouseupEvent);
          el.dispatchEvent(clickEvent);
        }

        // Helper: Find clickable element within a container
        function findClickableChild(container) {
          // Look for interactive elements
          var interactive = container.querySelector('input, button, [role="button"], [role="checkbox"], [role="switch"]');
          if (interactive) return interactive;

          // Look for elements with click handlers (often have cursor:pointer)
          var clickable = container.querySelector('[onclick], [class*="btn"], [class*="button"], [class*="toggle"], [class*="switch"]');
          if (clickable) return clickable;

          return container;
        }

        // Helper: Find a menu item by searching for text content in the DOM
        function findMenuItemByText(searchTexts, excludeTexts) {
          excludeTexts = excludeTexts || [];

          // Look specifically for EmulatorJS menu structure
          // EmulatorJS uses elements with classes like ejs_menu_button, ejs_checkbox, etc.
          var ejsButtons = document.querySelectorAll('[class*="ejs_menu_button"], [class*="ejs_checkbox"], [class*="ejs_option"], [class*="ejs_toggle"]');
          console.log('Found EJS buttons:', ejsButtons.length);

          for (var i = 0; i < ejsButtons.length; i++) {
            var el = ejsButtons[i];

            // Skip back buttons!
            var className = el.className || '';
            if (className.includes('back') || className.includes('_back')) continue;

            var text = (el.textContent || '').toLowerCase().trim();

            // Check if text matches search and doesn't match exclusions
            var matches = false;
            var excluded = false;

            for (var j = 0; j < searchTexts.length; j++) {
              if (text.includes(searchTexts[j].toLowerCase())) {
                matches = true;
                break;
              }
            }

            for (var k = 0; k < excludeTexts.length; k++) {
              if (text.includes(excludeTexts[k].toLowerCase())) {
                excluded = true;
                break;
              }
            }

            if (matches && !excluded) {
              console.log('Found EJS menu button:', el.tagName, el.className, 'text:', text.substring(0, 40));
              return el;
            }
          }

          // Fallback: search all elements but be more precise
          var candidates = document.querySelectorAll('button, [role="button"], [role="checkbox"], input[type="checkbox"], [class*="toggle"], [class*="switch"]');

          for (var i = 0; i < candidates.length; i++) {
            var el = candidates[i];

            // Skip back buttons!
            var className = el.className || '';
            if (className.includes('back') || className.includes('_back')) continue;

            var text = (el.textContent || '').toLowerCase().trim();

            var matches = false;
            var excluded = false;

            for (var j = 0; j < searchTexts.length; j++) {
              // For exact matching, check if text equals or starts with search term
              var searchText = searchTexts[j].toLowerCase();
              if (text === searchText || text.startsWith(searchText + ' ') || text.startsWith(searchText + ':')) {
                matches = true;
                break;
              }
            }

            for (var k = 0; k < excludeTexts.length; k++) {
              if (text.includes(excludeTexts[k].toLowerCase())) {
                excluded = true;
                break;
              }
            }

            if (matches && !excluded) {
              console.log('Found button:', el.tagName, el.className, 'text:', text.substring(0, 40));
              return el;
            }
          }

          // Last resort: find label and then find the actual control element
          var allElements = document.querySelectorAll('*');
          for (var i = 0; i < allElements.length; i++) {
            var el = allElements[i];
            if (el.children.length > 5) continue; // Skip large containers

            var text = (el.textContent || '').toLowerCase().trim();

            for (var j = 0; j < searchTexts.length; j++) {
              var searchText = searchTexts[j].toLowerCase();
              // Match label patterns like "fast forward:" or "fast forward"
              if (text === searchText || text === searchText + ':' ||
                  (text.startsWith(searchText) && text.length <= searchText.length + 5)) {
                var excluded = false;
                for (var k = 0; k < excludeTexts.length; k++) {
                  if (text.includes(excludeTexts[k].toLowerCase())) {
                    excluded = true;
                    break;
                  }
                }
                if (!excluded) {
                  console.log('Found label element:', el.tagName, el.className, 'text:', text);
                  // Don't use back buttons!
                  var className = el.className || '';
                  if (className.includes('back')) continue;
                  var parent = el.parentElement;
                  if (parent && parent.className && parent.className.includes('back')) continue;

                  // This is likely a label - look for the actual control
                  // First check siblings
                  if (parent) {
                    var siblings = parent.children;
                    for (var s = 0; s < siblings.length; s++) {
                      var sibling = siblings[s];
                      if (sibling === el) continue;
                      var siblingTag = sibling.tagName.toLowerCase();
                      var siblingClass = sibling.className || '';
                      // Look for control elements
                      if (siblingTag === 'input' || siblingTag === 'button' ||
                          siblingClass.includes('toggle') || siblingClass.includes('switch') ||
                          siblingClass.includes('checkbox') || siblingClass.includes('check') ||
                          siblingClass.includes('btn') || siblingClass.includes('control') ||
                          sibling.getAttribute('role') === 'checkbox' ||
                          sibling.getAttribute('role') === 'switch') {
                        console.log('Found sibling control:', sibling.tagName, siblingClass);
                        return sibling;
                      }
                      // Check children of sibling
                      var siblingControl = sibling.querySelector('input, button, [class*="toggle"], [class*="switch"], [class*="check"], [role="checkbox"]');
                      if (siblingControl) {
                        console.log('Found control in sibling:', siblingControl.tagName, siblingControl.className);
                        return siblingControl;
                      }
                    }

                    // Check parent's sibling (control might be adjacent to parent)
                    var grandparent = parent.parentElement;
                    if (grandparent) {
                      var parentSiblings = grandparent.children;
                      for (var ps = 0; ps < parentSiblings.length; ps++) {
                        var psibling = parentSiblings[ps];
                        if (psibling === parent) continue;
                        var psTag = psibling.tagName.toLowerCase();
                        var psClass = psibling.className || '';
                        if (psTag === 'input' || psClass.includes('toggle') || psClass.includes('switch') ||
                            psClass.includes('checkbox') || psClass.includes('check')) {
                          console.log('Found parent sibling control:', psibling.tagName, psClass);
                          return psibling;
                        }
                        // Check children
                        var psControl = psibling.querySelector('input, [class*="toggle"], [class*="switch"], [class*="check"]');
                        if (psControl) {
                          console.log('Found control in parent sibling:', psControl.tagName, psControl.className);
                          return psControl;
                        }
                      }

                      // The parent container itself might be the clickable element
                      if (grandparent.onclick || grandparent.getAttribute('role') === 'button') {
                        console.log('Using grandparent as clickable:', grandparent.tagName, grandparent.className);
                        return grandparent;
                      }
                    }

                    // Parent itself might be clickable
                    if (parent.onclick || parent.getAttribute('role') === 'button' ||
                        (parent.className && (parent.className.includes('item') || parent.className.includes('option')))) {
                      console.log('Using parent as clickable:', parent.tagName, parent.className);
                      return parent;
                    }
                  }

                  // If no control found, return the element itself
                  return el;
                }
              }
            }
          }

          return null;
        }

        // Helper: Toggle a feature by clicking its menu item
        function toggleFeature(featureName, searchTexts, wantEnabled) {
          var currentState = window.speedControlState[featureName];

          // If already in desired state, do nothing
          if (currentState === wantEnabled) {
            console.log(featureName + ' already ' + (wantEnabled ? 'enabled' : 'disabled'));
            return true;
          }

          // First try emulator's built-in functions/properties
          if (featureName === 'fastForward') {
            // Try setting fastForwardSpeed or similar
            if (typeof emulator.setFastForwardRatio === 'function') {
              emulator.setFastForwardRatio(wantEnabled ? 3 : 1);
              window.speedControlState[featureName] = wantEnabled;
              console.log('Used setFastForwardRatio');
              return true;
            }
            if ('fastForwardRatio' in emulator) {
              emulator.fastForwardRatio = wantEnabled ? 3 : 1;
              window.speedControlState[featureName] = wantEnabled;
              console.log('Set fastForwardRatio property');
              return true;
            }
          }

          if (featureName === 'slowMotion') {
            if (typeof emulator.setSlowMotionRatio === 'function') {
              emulator.setSlowMotionRatio(wantEnabled ? 3 : 1);
              window.speedControlState[featureName] = wantEnabled;
              console.log('Used setSlowMotionRatio');
              return true;
            }
            if ('slowMotionRatio' in emulator) {
              emulator.slowMotionRatio = wantEnabled ? 3 : 1;
              window.speedControlState[featureName] = wantEnabled;
              console.log('Set slowMotionRatio property');
              return true;
            }
          }

          // Try finding and clicking the menu item
          // Exclude "ratio" and "setting" to avoid clicking settings instead of toggles
          var excludeTexts = ['ratio', 'setting', 'config', 'option'];
          var menuItem = findMenuItemByText(searchTexts, excludeTexts);
          if (menuItem) {
            simulateClick(menuItem);
            window.speedControlState[featureName] = wantEnabled;
            console.log('Simulated click on ' + featureName + ' menu item');
            return true;
          }

          // Try emulator.elements structure
          if (emulator.elements && emulator.elements.buttons) {
            var btnNames = Object.keys(emulator.elements.buttons);
            console.log('Available buttons:', btnNames);
            for (var i = 0; i < btnNames.length; i++) {
              var name = btnNames[i].toLowerCase();
              for (var j = 0; j < searchTexts.length; j++) {
                if (name.includes(searchTexts[j].toLowerCase().replace(/\\s+/g, ''))) {
                  var btn = emulator.elements.buttons[btnNames[i]];
                  console.log('Found button element:', btnNames[i], btn);
                  simulateClick(btn);
                  window.speedControlState[featureName] = wantEnabled;
                  return true;
                }
              }
            }
          }

          return false;
        }

        var success = false;

        if (action === 'fastForward') {
          // When enabling fast forward, disable slow motion first
          if (enabled && window.speedControlState.slowMotion) {
            toggleFeature('slowMotion', ['slow motion', 'slow-motion', 'slowmotion'], false);
          }
          success = toggleFeature('fastForward', ['fast forward', 'fast-forward', 'fastforward'], enabled);
        } else if (action === 'slowMotion') {
          // When enabling slow motion, disable fast forward first
          if (enabled && window.speedControlState.fastForward) {
            toggleFeature('fastForward', ['fast forward', 'fast-forward', 'fastforward'], false);
          }
          success = toggleFeature('slowMotion', ['slow motion', 'slow-motion', 'slowmotion'], enabled);
        } else if (action === 'rewind') {
          // Rewind: toggle on enable only (it's hold-to-rewind behavior)
          success = toggleFeature('rewind', ['rewind'], enabled);
        }

        if (!success) {
          console.warn(action + ' control not found. Dumping EmulatorJS structure...');

          // Dump all EJS-related elements
          var ejsElements = document.querySelectorAll('[class*="ejs_"]');
          console.log('All EJS elements:', ejsElements.length);
          ejsElements.forEach(function(el, idx) {
            var text = (el.textContent || '').trim();
            if (text.length > 0 && text.length < 50) {
              console.log('  ' + idx + ':', el.tagName, el.className, '-', text);
            }
          });

          // Look for anything with "fast" or "slow" or "rewind" in text
          var speedElements = [];
          document.querySelectorAll('*').forEach(function(el) {
            var text = (el.textContent || '').toLowerCase();
            if ((text.includes('fast') || text.includes('slow') || text.includes('rewind')) &&
                el.children.length < 3 && text.length < 50) {
              speedElements.push({el: el, text: text.trim()});
            }
          });
          console.log('Elements with speed-related text:', speedElements.length);
          speedElements.forEach(function(item, idx) {
            if (idx < 20) console.log('  ' + idx + ':', item.el.tagName, item.el.className, '-', item.text);
          });
        }
      }

      // Debug: Dump emulator API
      if (event.data.type === 'DEBUG_API') {
        var emulator = window.EJS_emulator;
        if (emulator) {
          console.log('=== EJS_emulator full inspection ===');
          console.log('EJS_emulator keys:', Object.keys(emulator));
          console.log('EJS_emulator:', emulator);

          // Check for speed-related properties
          console.log('fastForward prop:', emulator.fastForward);
          console.log('isFastForward prop:', emulator.isFastForward);
          console.log('ff prop:', emulator.ff);
          console.log('speed prop:', emulator.speed);
          console.log('playbackRate prop:', emulator.playbackRate);

          if (emulator.gameManager) {
            console.log('gameManager keys:', Object.keys(emulator.gameManager));
            console.log('gameManager:', emulator.gameManager);
            console.log('gameManager.speed:', emulator.gameManager.speed);
            console.log('gameManager.fastForward:', emulator.gameManager.fastForward);
            if (emulator.gameManager.functions) {
              console.log('gameManager.functions keys:', Object.keys(emulator.gameManager.functions));
            }
          }

          if (emulator.elements) {
            console.log('elements keys:', Object.keys(emulator.elements));
            if (emulator.elements.buttons) {
              console.log('buttons keys:', Object.keys(emulator.elements.buttons));
            }
          }

          // Check Module
          if (emulator.Module) {
            console.log('Module exists, keys:', Object.keys(emulator.Module).slice(0, 30));
          }

          // Check for core/retroarch functions
          if (typeof window.Module !== 'undefined') {
            console.log('window.Module exists');
          }

          // Look for any function containing 'speed' or 'fast'
          var speedMethods = Object.keys(emulator).filter(function(k) {
            return k.toLowerCase().includes('speed') || k.toLowerCase().includes('fast') || k.toLowerCase().includes('slow');
          });
          console.log('Speed-related keys:', speedMethods);
        } else {
          console.log('No EJS_emulator found');
        }
      }
    });
  </script>
  <script src="${EMULATORJS_CDN}/data/loader.js?v=${Date.now()}"></script>
</body>
</html>`;
  }

  /**
   * Build iframe content for multi-file games (like .cue/.bin pairs)
   * Uses postMessage to transfer companion files, then injects them into the Emscripten virtual FS
   */
  private buildMultiFileIframeContent(
    config: MultiFileConfig & { gameId?: string },
    coreName: string,
    gameId: string,
    _ejsControlsJson: string // Kept for API compatibility, using EmulatorJS defaults
  ): string {
    // List of companion file names (data will be sent via postMessage)
    const companionFileNames = (config.companionFiles || []).map(f => f.name);
    const companionFileNamesJson = JSON.stringify(companionFileNames);
    // Escape the cue content for embedding in JS
    const cueContentEscaped = config.cueContent
      ? JSON.stringify(config.cueContent)
      : 'null';

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      background: #000;
      overflow: hidden;
    }
    #game {
      width: 100%;
      height: 100%;
    }
    #loading-status {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      color: #6366f1;
      font-family: system-ui, sans-serif;
      text-align: center;
    }
  </style>
</head>
<body>
  <div id="game"></div>
  <div id="loading-status">Waiting for game files...</div>
  <script>
    // Storage for companion file data (will be received via postMessage)
    window.companionFileData = {};
    window.cueContent = ${cueContentEscaped};
    window.expectedFiles = ${companionFileNamesJson};
    window.receivedFileCount = 0;

    // Listen for companion file data from parent
    window.addEventListener('message', function(event) {
      if (event.data && event.data.type === 'COMPANION_FILE') {
        const { name, data } = event.data;
        console.log('Received companion file via postMessage:', name, data.byteLength, 'bytes');
        window.companionFileData[name] = new Uint8Array(data);
        window.receivedFileCount++;

        document.getElementById('loading-status').textContent =
          'Received ' + window.receivedFileCount + '/' + window.expectedFiles.length + ' files...';

        // Check if all files received
        if (window.receivedFileCount >= window.expectedFiles.length) {
          console.log('All companion files received, starting emulator...');
          initEmulator();
        }
      }
    });

    // Tell parent we're ready to receive files
    window.parent.postMessage({ type: 'IFRAME_READY' }, '*');
    console.log('Iframe ready, waiting for companion files...');

    // Modify .cue content to use absolute FS paths
    function modifyCueForFS(cueContent) {
      if (!cueContent) return null;

      let modified = cueContent;

      // Replace FILE references with absolute paths
      // Match: FILE "filename" TYPE or FILE filename TYPE
      modified = modified.replace(
        /FILE\\s+["']?([^"'\\r\\n]+)["']?\\s+(BINARY|MOTOROLA|AIFF|WAVE|MP3)/gi,
        function(match, filename, type) {
          // Extract just the filename without any path
          const baseName = filename.split(/[\\\\/]/).pop();
          // Use absolute path in /game/ directory
          return 'FILE "/game/' + baseName + '" ' + type;
        }
      );

      console.log('Modified .cue content:', modified);
      return modified;
    }

    // Track if files have been injected to avoid duplicates
    window.filesInjected = false;

    // Function to inject companion files into FS
    function injectFilesIntoFS() {
      // Skip if already injected
      if (window.filesInjected) {
        console.log('Files already injected, skipping...');
        return;
      }
      window.filesInjected = true;

      console.log('Injecting companion files into FS...', Object.keys(window.companionFileData));

      // Create /game/ directory
      try {
        FS.mkdir('/game');
        console.log('Created /game/ directory');
      } catch (err) {
        console.log('/game/ directory may already exist');
      }

      // Write all companion files to /game/ directory
      for (const [name, data] of Object.entries(window.companionFileData)) {
        try {
          FS.writeFile('/game/' + name, data);
          console.log('Wrote to FS: /game/' + name, data.length, 'bytes');
        } catch (err) {
          console.error('Failed to write to FS:', name, err);
        }
      }

      // Clear the data to free memory after injection
      window.companionFileData = {};
      console.log('Cleared companion file data from memory');
    }

    function initEmulator() {
      // Remove loading status
      document.getElementById('loading-status').style.display = 'none';

      // Modify .cue content to use absolute FS paths
      const modifiedCue = modifyCueForFS(window.cueContent);

      // Create blob URL for modified .cue (blob URLs created in same document work fine)
      let gameUrl = '${config.romUrl}';
      if (modifiedCue) {
        const cueBlob = new Blob([modifiedCue], { type: 'application/octet-stream' });
        gameUrl = URL.createObjectURL(cueBlob);
        console.log('Created modified .cue blob URL:', gameUrl);
      }

      // Intercept Module creation to ensure our preRun gets called
      // EmulatorJS overwrites Module, so we need to hook into its creation
      let moduleProxy = null;
      let preRunInjected = false;

      Object.defineProperty(window, 'Module', {
        configurable: true,
        get: function() {
          return moduleProxy;
        },
        set: function(val) {
          moduleProxy = val;

          // Only inject once
          if (preRunInjected) {
            console.log('preRun already injected, skipping...');
            return;
          }
          preRunInjected = true;
          console.log('Module being set by EmulatorJS, injecting preRun...');

          // Ensure preRun array exists and add our function
          if (!moduleProxy.preRun) {
            moduleProxy.preRun = [];
          }
          if (Array.isArray(moduleProxy.preRun)) {
            moduleProxy.preRun.unshift(injectFilesIntoFS);
          } else {
            const existingPreRun = moduleProxy.preRun;
            moduleProxy.preRun = [injectFilesIntoFS, existingPreRun];
          }
          console.log('preRun injected, array length:', moduleProxy.preRun.length);
        }
      });

      // Initialize Module - this will trigger the setter once
      window.Module = { preRun: [] };

      // EmulatorJS configuration
      EJS_player = '#game';
      EJS_core = '${coreName}';
      EJS_gameUrl = gameUrl;
      EJS_pathtodata = '${EMULATORJS_CDN}/data/';
      EJS_startOnLoaded = true;
      EJS_color = '#6366f1';
      EJS_backgroundColor = '#0f0f23';
      EJS_gameID = '${gameId}';
      EJS_language = 'en-US';
      ${config.saveStateUrl ? `EJS_loadStateURL = '${config.saveStateUrl}';` : ''}
      ${config.biosUrl ? `EJS_biosUrl = '${config.biosUrl}';` : ''}
      // Threading disabled - iframes don't inherit COOP/COEP headers
      EJS_threads = false;
      ${config.volume !== undefined ? `EJS_volume = ${config.volume};` : ''}

      // Audio settings
      EJS_audioBufferSize = 2048;

      // Rewind support - enables rewinding gameplay
      EJS_rewindSupport = true;
      EJS_rewindGranularity = 6; // Save state every 6 frames (~10 states/second at 60fps)

      // Speed control ratios
      EJS_fastForwardRatio = 3; // 3x speed when fast-forwarding
      EJS_slowMotionRatio = 3;  // 1/3 speed when in slow-motion

      // Use EmulatorJS default controls
      EJS_defaultOptions = {
        'save-state-slot': 1,
      };

      // Mobile virtual gamepad configuration
      ${config.mobileControlsEnabled ? `
      EJS_VirtualGamepadSettings = ${JSON.stringify(getVirtualGamepadLayout(config.system, config.mobileOrientation || 'landscape'))};
      ` : ''}

      // UI button configuration - all enabled for proper initialization
      EJS_Buttons = {
        playPause: true,
        restart: true,
        mute: true,
        settings: true,
        fullscreen: true,
        saveState: true,
        loadState: true,
        screenRecord: false,
        gamepad: true,
        cheat: false,
        volume: true,
        saveSavFiles: true,   // Enable export save game (.sav)
        loadSavFiles: true,   // Enable import save game (.sav)
        quickSave: true,
        quickLoad: true,
        screenshot: true,
        cacheManager: true,
        fastForward: true,
        rewind: true,
        slowMotion: true,
      };

      // Notify parent when game starts
      EJS_onGameStart = function() {
        console.log('EmulatorJS: Game started');
        window.parent.postMessage({ type: 'EJS_GAME_START' }, '*');

        // === MEMORY DEBUG API ===
        window.memoryDebug = {
          getModule: function() {
            return window.EJS_emulator?.gameManager?.Module || null;
          },
          readByte: function(address) {
            var Module = this.getModule();
            if (!Module || !Module.HEAPU8) return null;
            return Module.HEAPU8[address];
          },
          readWord: function(address) {
            var Module = this.getModule();
            if (!Module || !Module.HEAPU8) return null;
            return Module.HEAPU8[address] | (Module.HEAPU8[address + 1] << 8);
          },
          readRange: function(address, length) {
            var Module = this.getModule();
            if (!Module || !Module.HEAPU8) return null;
            return Array.from(Module.HEAPU8.slice(address, address + length));
          },
          getHeapSize: function() {
            var Module = this.getModule();
            if (!Module || !Module.HEAPU8) return 0;
            return Module.HEAPU8.length;
          },
          searchByte: function(value, maxResults) {
            maxResults = maxResults || 100;
            var Module = this.getModule();
            if (!Module || !Module.HEAPU8) return [];
            var results = [];
            var heap = Module.HEAPU8;
            for (var i = 0; i < heap.length && results.length < maxResults; i++) {
              if (heap[i] === value) results.push(i);
            }
            return results;
          },
          watchAddresses: {},
          lastWatchValues: {},
          watchInterval: null,
          watch: function(name, address, size) {
            size = size || 1;
            this.watchAddresses[name] = { address: address, size: size };
            this.lastWatchValues[name] = this.readByte(address);
            console.log('Watching', name, 'at', '0x' + address.toString(16));
            if (!this.watchInterval) {
              var self = this;
              this.watchInterval = setInterval(function() {
                for (var n in self.watchAddresses) {
                  var w = self.watchAddresses[n];
                  var val = w.size === 1 ? self.readByte(w.address) : self.readWord(w.address);
                  if (val !== self.lastWatchValues[n]) {
                    console.log('[MEMORY]', n, ':', self.lastWatchValues[n], '->', val);
                    window.parent.postMessage({
                      type: 'MEMORY_CHANGED', name: n, address: w.address,
                      oldValue: self.lastWatchValues[n], newValue: val
                    }, '*');
                    self.lastWatchValues[n] = val;
                  }
                }
              }, 100);
            }
          },
          unwatch: function(name) { delete this.watchAddresses[name]; delete this.lastWatchValues[name]; },
          stopWatching: function() {
            if (this.watchInterval) { clearInterval(this.watchInterval); this.watchInterval = null; }
            this.watchAddresses = {}; this.lastWatchValues = {};
          }
        };
        console.log('Memory debug API ready. Access via: frames[0].memoryDebug');
      };

      EJS_onLoadState = function() {
        window.parent.postMessage({ type: 'EJS_STATE_LOADED' }, '*');
      };

      // Global error handler
      window.onerror = function(msg, url, line, col, error) {
        console.error('EmulatorJS Error:', msg, 'at', url, line, col);
        window.parent.postMessage({ type: 'EJS_ERROR', message: msg }, '*');
        return false;
      };

      // Forward ALL keyboard events to parent for speed control hotkeys
      window.addEventListener('keydown', function(e) {
        window.parent.postMessage({
          type: 'EJS_KEYDOWN',
          key: e.key,
          code: e.code,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey
        }, '*');
      });
      window.addEventListener('keyup', function(e) {
        window.parent.postMessage({
          type: 'EJS_KEYUP',
          key: e.key,
          code: e.code,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey
        }, '*');
      });

      // Handle memory read requests from parent
      window.addEventListener('message', function(event) {
        if (event.data && event.data.type === 'MEMORY_READ_REQUEST') {
          var addr = event.data.address;
          var size = event.data.size || 1;
          var val = size === 1 ? window.memoryDebug.readByte(addr) : window.memoryDebug.readWord(addr);
          window.parent.postMessage({
            type: 'MEMORY_READ_RESPONSE', address: addr, value: val, requestId: event.data.requestId
          }, '*');
        }
      });

      // Load EmulatorJS with cache-busting
      const script = document.createElement('script');
      script.src = '${EMULATORJS_CDN}/data/loader.js?v=' + Date.now();
      script.onerror = function() {
        window.parent.postMessage({ type: 'EJS_ERROR', message: 'Failed to load EmulatorJS' }, '*');
      };
      document.body.appendChild(script);
    }

    // If no companion files expected, start immediately
    if (window.expectedFiles.length === 0) {
      initEmulator();
    }
  </script>
</body>
</html>`;
  }

  /**
   * Set up message listener for iframe communication
   */
  private setupMessageListener(): void {
    // Remove old listener if exists
    if (this.messageHandler) {
      window.removeEventListener('message', this.messageHandler);
    }

    this.messageHandler = (event: MessageEvent) => {
      // Only accept messages from our iframe
      if (event.source !== this.currentIframe?.contentWindow) {
        return;
      }

      const { type } = event.data || {};

      switch (type) {
        case 'IFRAME_READY':
          // Iframe is ready to receive companion files
          console.log('EmulatorManager: Iframe ready, sending companion files...');
          this.sendCompanionFilesToIframe();
          break;

        case 'EJS_GAME_START':
          console.log('EmulatorManager: Received EJS_GAME_START from iframe');
          this.isGameReady = true;
          this.isPlaying = true;
          // Focus the iframe to ensure gamepad input works
          if (this.currentIframe) {
            this.currentIframe.focus();
            // Also try to focus the iframe's content window
            this.currentIframe.contentWindow?.focus();
          }
          if (this.readyResolve) {
            this.readyResolve();
            this.readyResolve = null;
          }
          this.events.onReady?.();
          break;

        case 'EJS_STATE_LOADED':
          this.events.onStateLoaded?.();
          break;

        case 'EJS_ERROR':
          this.events.onError?.(new Error(event.data.message || 'Emulator error'));
          break;

        case 'MEMORY_CHANGED':
          // Memory watch triggered - log and emit event
          console.log(
            `[MEMORY] ${event.data.name}: ${event.data.oldValue} -> ${event.data.newValue} at 0x${event.data.address.toString(16)}`
          );
          this.events.onMemoryChanged?.(event.data);
          break;

        case 'MEMORY_READ_RESPONSE':
          // Handle async memory read response
          if (this.pendingMemoryReads && event.data.requestId) {
            const resolver = this.pendingMemoryReads.get(event.data.requestId);
            if (resolver) {
              resolver(event.data.value);
              this.pendingMemoryReads.delete(event.data.requestId);
            }
          }
          break;

        case 'EJS_KEYDOWN':
          // Forward keyboard event from iframe for speed control hotkeys
          console.log('EmulatorManager: Forwarded keydown:', event.data.key);
          this.events.onKeyDown?.({
            key: event.data.key,
            code: event.data.code,
            shiftKey: event.data.shiftKey,
            ctrlKey: event.data.ctrlKey,
            altKey: event.data.altKey,
          });
          break;

        case 'EJS_KEYUP':
          // Forward keyboard event from iframe for speed control hotkeys
          console.log('EmulatorManager: Forwarded keyup:', event.data.key);
          this.events.onKeyUp?.({
            key: event.data.key,
            code: event.data.code,
            shiftKey: event.data.shiftKey,
            ctrlKey: event.data.ctrlKey,
            altKey: event.data.altKey,
          });
          break;
      }
    };

    window.addEventListener('message', this.messageHandler);

    // Expose debug interface on window for console testing
    (window as unknown as { emulatorDebug: unknown }).emulatorDebug = {
      readMemory: (address: number, size = 1) => this.readMemory(address, size),
      watchMemory: (name: string, address: number, size = 1) => this.watchMemory(name, address, size),
      unwatchMemory: (name: string) => this.unwatchMemory(name),
      searchMemory: (value: number, maxResults = 100) => this.searchMemory(value, maxResults),
      getHeapSize: () => this.getHeapSize(),
    };
    console.log('Emulator debug API available at: window.emulatorDebug');
  }

  /**
   * Send companion files to iframe via postMessage
   */
  private sendCompanionFilesToIframe(): void {
    if (!this.pendingCompanionFiles || !this.currentIframe?.contentWindow) {
      console.log('EmulatorManager: No companion files to send');
      return;
    }

    console.log(`EmulatorManager: Sending ${this.pendingCompanionFiles.length} companion files to iframe`);

    for (const file of this.pendingCompanionFiles) {
      console.log(`EmulatorManager: Sending file: ${file.name} (${file.data.byteLength} bytes)`);
      this.currentIframe.contentWindow.postMessage(
        {
          type: 'COMPANION_FILE',
          name: file.name,
          data: file.data,
        },
        '*'
      );
    }

    // Clear pending files after sending
    this.pendingCompanionFiles = null;
  }

  /**
   * Get the emulator instance from the iframe
   */
  private getEmulator(): unknown | null {
    try {
      const win = this.currentIframe?.contentWindow as Window & { EJS_emulator?: unknown; EJS_Emulator?: unknown };
      return win?.EJS_emulator || win?.EJS_Emulator || null;
    } catch {
      return null;
    }
  }

  /**
   * Play/Resume the emulator
   */
  play(): void {
    try {
      const emulator = this.getEmulator() as { play?: () => void } | null;
      if (emulator?.play) {
        emulator.play();
        this.isPlaying = true;
        this.events.onResume?.();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to play', e);
    }
  }

  /**
   * Pause the emulator
   */
  pause(): void {
    try {
      const emulator = this.getEmulator() as { pause?: () => void } | null;
      if (emulator?.pause) {
        emulator.pause();
        this.isPlaying = false;
        this.events.onPause?.();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to pause', e);
    }
  }

  /**
   * Toggle play/pause
   */
  togglePlay(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  /**
   * Restart the current game
   */
  restart(): void {
    try {
      const emulator = this.getEmulator() as { restart?: () => void } | null;
      if (emulator?.restart) {
        emulator.restart();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to restart', e);
    }
  }

  /**
   * Enable/disable fast-forward mode
   * EmulatorJS has multiple possible API paths for this
   */
  setFastForward(enabled: boolean): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        EJS_emulator?: {
          setFastForward?: (enabled: boolean) => void;
          gameManager?: {
            setFastForward?: (enabled: boolean) => void;
            functions?: { setFastForward?: (enabled: boolean) => void };
          };
          elements?: { buttons?: { ff?: HTMLElement } };
        };
      };

      const emulator = win?.EJS_emulator;
      if (!emulator) {
        console.warn('EmulatorManager: No emulator instance for fast-forward');
        return;
      }

      // Try direct method
      if (typeof emulator.setFastForward === 'function') {
        emulator.setFastForward(enabled);
        console.log('EmulatorManager: Fast-forward via setFastForward()', enabled);
        return;
      }

      // Try gameManager.setFastForward
      if (typeof emulator.gameManager?.setFastForward === 'function') {
        emulator.gameManager.setFastForward(enabled);
        console.log('EmulatorManager: Fast-forward via gameManager.setFastForward()', enabled);
        return;
      }

      // Try gameManager.functions.setFastForward
      if (typeof emulator.gameManager?.functions?.setFastForward === 'function') {
        emulator.gameManager.functions.setFastForward(enabled);
        console.log('EmulatorManager: Fast-forward via gameManager.functions.setFastForward()', enabled);
        return;
      }

      // Fallback: Click the FF button in EmulatorJS UI
      const ffButton = emulator.elements?.buttons?.ff;
      if (ffButton && enabled) {
        ffButton.click();
        console.log('EmulatorManager: Fast-forward via button click');
        return;
      }

      // Final fallback: Send message to iframe
      this.sendSpeedControlMessage('fastForward', enabled);
      console.log('EmulatorManager: Fast-forward via postMessage', enabled);
    } catch (e) {
      console.error('EmulatorManager: Failed to set fast-forward', e);
    }
  }

  /**
   * Enable/disable slow-motion mode
   */
  setSlowMotion(enabled: boolean): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        EJS_emulator?: {
          setSlowMotion?: (enabled: boolean) => void;
          gameManager?: {
            setSlowMotion?: (enabled: boolean) => void;
            functions?: { setSlowMotion?: (enabled: boolean) => void };
          };
          elements?: { buttons?: { slowMotion?: HTMLElement } };
        };
      };

      const emulator = win?.EJS_emulator;
      if (!emulator) {
        console.warn('EmulatorManager: No emulator instance for slow-motion');
        return;
      }

      // Try direct method
      if (typeof emulator.setSlowMotion === 'function') {
        emulator.setSlowMotion(enabled);
        console.log('EmulatorManager: Slow-motion via setSlowMotion()', enabled);
        return;
      }

      // Try gameManager.setSlowMotion
      if (typeof emulator.gameManager?.setSlowMotion === 'function') {
        emulator.gameManager.setSlowMotion(enabled);
        console.log('EmulatorManager: Slow-motion via gameManager.setSlowMotion()', enabled);
        return;
      }

      // Try gameManager.functions.setSlowMotion
      if (typeof emulator.gameManager?.functions?.setSlowMotion === 'function') {
        emulator.gameManager.functions.setSlowMotion(enabled);
        console.log('EmulatorManager: Slow-motion via gameManager.functions.setSlowMotion()', enabled);
        return;
      }

      // Fallback: Click the slow-motion button
      const smButton = emulator.elements?.buttons?.slowMotion;
      if (smButton && enabled) {
        smButton.click();
        console.log('EmulatorManager: Slow-motion via button click');
        return;
      }

      // Final fallback: Send message to iframe
      this.sendSpeedControlMessage('slowMotion', enabled);
      console.log('EmulatorManager: Slow-motion via postMessage', enabled);
    } catch (e) {
      console.error('EmulatorManager: Failed to set slow-motion', e);
    }
  }

  /**
   * Trigger rewind (single step back in gameplay)
   * Note: Rewind must be enabled via EJS_rewindSupport = true
   * @deprecated Use setRewind(enabled) for continuous rewind
   */
  rewind(): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        EJS_emulator?: {
          rewind?: () => void;
          gameManager?: {
            rewind?: () => void;
            functions?: { rewind?: () => void };
            rewindManager?: { rewind?: () => void };
          };
          elements?: { buttons?: { rewind?: HTMLElement } };
        };
      };

      const emulator = win?.EJS_emulator;
      if (!emulator) {
        console.warn('EmulatorManager: No emulator instance for rewind');
        return;
      }

      // Try direct method
      if (typeof emulator.rewind === 'function') {
        emulator.rewind();
        console.log('EmulatorManager: Rewind via rewind()');
        return;
      }

      // Try gameManager.rewind
      if (typeof emulator.gameManager?.rewind === 'function') {
        emulator.gameManager.rewind();
        console.log('EmulatorManager: Rewind via gameManager.rewind()');
        return;
      }

      // Try gameManager.functions.rewind
      if (typeof emulator.gameManager?.functions?.rewind === 'function') {
        emulator.gameManager.functions.rewind();
        console.log('EmulatorManager: Rewind via gameManager.functions.rewind()');
        return;
      }

      // Try rewindManager
      if (typeof emulator.gameManager?.rewindManager?.rewind === 'function') {
        emulator.gameManager.rewindManager.rewind();
        console.log('EmulatorManager: Rewind via rewindManager.rewind()');
        return;
      }

      // Fallback: Click the rewind button
      const rewindButton = emulator.elements?.buttons?.rewind;
      if (rewindButton) {
        rewindButton.click();
        console.log('EmulatorManager: Rewind via button click');
        return;
      }

      // Final fallback: Send message to iframe
      this.sendSpeedControlMessage('rewind', true);
      console.log('EmulatorManager: Rewind via postMessage');
    } catch (e) {
      console.error('EmulatorManager: Failed to rewind', e);
    }
  }

  /**
   * Enable/disable continuous rewind mode
   * Hold to rewind continuously, release to stop
   */
  setRewind(enabled: boolean): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        EJS_emulator?: {
          setRewind?: (enabled: boolean) => void;
          gameManager?: {
            setRewind?: (enabled: boolean) => void;
            toggleRewind?: () => void;
            rewindManager?: {
              setRewind?: (enabled: boolean) => void;
              toggle?: () => void;
              enabled?: boolean;
            };
          };
          elements?: { buttons?: { rewind?: HTMLElement } };
        };
      };

      const emulator = win?.EJS_emulator;
      if (!emulator) {
        console.warn('EmulatorManager: No emulator instance for rewind');
        return;
      }

      // Try direct setRewind method
      if (typeof emulator.setRewind === 'function') {
        emulator.setRewind(enabled);
        console.log('EmulatorManager: Rewind via setRewind()', enabled);
        return;
      }

      // Try gameManager.setRewind
      if (typeof emulator.gameManager?.setRewind === 'function') {
        emulator.gameManager.setRewind(enabled);
        console.log('EmulatorManager: Rewind via gameManager.setRewind()', enabled);
        return;
      }

      // Try gameManager.toggleRewind (only toggle if state change needed)
      if (typeof emulator.gameManager?.toggleRewind === 'function') {
        emulator.gameManager.toggleRewind();
        console.log('EmulatorManager: Rewind via gameManager.toggleRewind()');
        return;
      }

      // Try rewindManager
      if (emulator.gameManager?.rewindManager) {
        const rm = emulator.gameManager.rewindManager;
        if (typeof rm.setRewind === 'function') {
          rm.setRewind(enabled);
          console.log('EmulatorManager: Rewind via rewindManager.setRewind()', enabled);
          return;
        }
        if (typeof rm.toggle === 'function') {
          rm.toggle();
          console.log('EmulatorManager: Rewind via rewindManager.toggle()');
          return;
        }
        if ('enabled' in rm) {
          rm.enabled = enabled;
          console.log('EmulatorManager: Rewind via rewindManager.enabled =', enabled);
          return;
        }
      }

      // Final fallback: Send message to iframe
      this.sendSpeedControlMessage('rewind', enabled);
      console.log('EmulatorManager: Rewind via postMessage', enabled);
    } catch (e) {
      console.error('EmulatorManager: Failed to set rewind', e);
    }
  }

  /**
   * Send a speed control message to the iframe
   */
  private sendSpeedControlMessage(action: 'fastForward' | 'slowMotion' | 'rewind', enabled: boolean): void {
    if (!this.currentIframe?.contentWindow) return;
    this.currentIframe.contentWindow.postMessage({
      type: 'SPEED_CONTROL',
      action,
      enabled,
    }, '*');
  }

  /**
   * Debug helper: Log available emulator methods
   */
  debugEmulatorAPI(): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & { EJS_emulator?: unknown };
      const emulator = win?.EJS_emulator as Record<string, unknown> | undefined;

      if (!emulator) {
        console.log('EmulatorManager Debug: No emulator instance');
        return;
      }

      console.log('EmulatorManager Debug: Emulator methods:', Object.keys(emulator));

      const gm = emulator.gameManager as Record<string, unknown> | undefined;
      if (gm) {
        console.log('EmulatorManager Debug: gameManager methods:', Object.keys(gm));
        const funcs = gm.functions as Record<string, unknown> | undefined;
        if (funcs) {
          console.log('EmulatorManager Debug: gameManager.functions:', Object.keys(funcs));
        }
      }

      const elements = emulator.elements as Record<string, unknown> | undefined;
      if (elements?.buttons) {
        console.log('EmulatorManager Debug: UI buttons:', Object.keys(elements.buttons as object));
      }
    } catch (e) {
      console.error('EmulatorManager Debug: Failed to inspect', e);
    }

    // Also send debug message to iframe
    if (this.currentIframe?.contentWindow) {
      this.currentIframe.contentWindow.postMessage({ type: 'DEBUG_API' }, '*');
    }
  }

  /**
   * Set volume (0-1)
   */
  setVolume(volume: number): void {
    try {
      const emulator = this.getEmulator() as { setVolume?: (v: number) => void } | null;
      if (emulator?.setVolume) {
        emulator.setVolume(Math.max(0, Math.min(1, volume)));
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to set volume', e);
    }
  }

  /**
   * Get current volume
   */
  getVolume(): number {
    try {
      const emulator = this.getEmulator() as { getVolume?: () => number } | null;
      return emulator?.getVolume?.() ?? 0.7;
    } catch {
      return 0.7;
    }
  }

  /**
   * Mute audio
   */
  mute(): void {
    try {
      const emulator = this.getEmulator() as { mute?: () => void } | null;
      if (emulator?.mute) {
        emulator.mute();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to mute', e);
    }
  }

  /**
   * Unmute audio
   */
  unmute(): void {
    try {
      const emulator = this.getEmulator() as { unmute?: () => void } | null;
      if (emulator?.unmute) {
        emulator.unmute();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to unmute', e);
    }
  }

  /**
   * Enter fullscreen mode
   */
  enterFullscreen(): void {
    try {
      const emulator = this.getEmulator() as { enterFullScreen?: () => void } | null;
      if (emulator?.enterFullScreen) {
        emulator.enterFullScreen();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to enter fullscreen', e);
    }
  }

  /**
   * Exit fullscreen mode
   */
  exitFullscreen(): void {
    try {
      const emulator = this.getEmulator() as { exitFullScreen?: () => void } | null;
      if (emulator?.exitFullScreen) {
        emulator.exitFullScreen();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to exit fullscreen', e);
    }
  }

  /**
   * Toggle fullscreen mode
   */
  toggleFullscreen(): void {
    try {
      const emulator = this.getEmulator() as { toggleFullScreen?: () => void } | null;
      if (emulator?.toggleFullScreen) {
        emulator.toggleFullScreen();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to toggle fullscreen', e);
    }
  }

  /**
   * Save current state
   */
  async saveStateAsync(): Promise<ArrayBuffer | null> {
    try {
      const emulator = this.getEmulator() as {
        gameManager?: { getState?: () => Uint8Array };
        saveState?: () => ArrayBuffer;
      } | null;

      // Try gameManager.getState() first
      if (emulator?.gameManager?.getState) {
        const state = emulator.gameManager.getState();
        if (state && state.byteLength > 0) {
          return state.buffer as ArrayBuffer;
        }
      }

      // Try emulator.saveState()
      if (emulator?.saveState) {
        const state = emulator.saveState();
        if (state && state.byteLength > 0) {
          return state;
        }
      }

      return null;
    } catch (e) {
      console.error('EmulatorManager: Failed to save state', e);
      return null;
    }
  }

  /**
   * Load a save state
   */
  loadState(state: ArrayBuffer): void {
    try {
      const emulator = this.getEmulator() as {
        gameManager?: { loadState?: (s: Uint8Array) => void };
        loadState?: (s: Uint8Array | ArrayBuffer) => void;
      } | null;

      const stateArray = new Uint8Array(state);

      if (emulator?.gameManager?.loadState) {
        emulator.gameManager.loadState(stateArray);
      } else if (emulator?.loadState) {
        emulator.loadState(stateArray);
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to load state', e);
    }
  }

  /**
   * Clean up the emulator instance completely
   * Destroying the iframe kills all JS execution, audio, and WebGL contexts
   */
  async cleanup(): Promise<void> {
    console.log('EmulatorManager: Cleaning up...');

    // Remove message listener
    if (this.messageHandler) {
      window.removeEventListener('message', this.messageHandler);
      this.messageHandler = null;
    }

    // Destroy iframe - this completely stops all emulator activity
    if (this.currentIframe) {
      // Try to stop emulator gracefully first
      try {
        const emulator = this.getEmulator() as {
          mute?: () => void;
          pause?: () => void;
          Module?: { pauseMainLoop?: () => void };
        } | null;
        if (emulator) {
          emulator.mute?.();
          emulator.pause?.();
          emulator.Module?.pauseMainLoop?.();
        }
      } catch {
        // Ignore errors during cleanup
      }

      // Remove iframe from DOM - this destroys everything inside it
      this.currentIframe.remove();
      this.currentIframe = null;
    }

    // Clear the container
    const container = document.getElementById(this.baseContainerId);
    if (container) {
      container.innerHTML = '';
    }

    // Reset state
    this.isLoaded = false;
    this.isPlaying = false;
    this.isGameReady = false;
    this.currentSystem = null;
    this.readyPromise = null;
    this.readyResolve = null;
    this.pendingCompanionFiles = null;

    // Small delay to ensure browser has cleaned up
    await new Promise(resolve => setTimeout(resolve, 100));

    console.log('EmulatorManager: Cleanup complete');
  }

  /**
   * Destroy the manager
   */
  destroy(): void {
    this.cleanup();
  }

  // ============================================
  // MEMORY DEBUGGING API (for conditional clips)
  // ============================================

  /**
   * Read memory at a specific address
   * Returns a promise that resolves with the value
   */
  async readMemory(address: number, size: number = 1): Promise<number | null> {
    if (!this.currentIframe?.contentWindow) return null;

    const requestId = `mem_${++this.memoryRequestId}`;

    return new Promise((resolve) => {
      // Set timeout to avoid hanging
      const timeout = setTimeout(() => {
        this.pendingMemoryReads.delete(requestId);
        resolve(null);
      }, 1000);

      this.pendingMemoryReads.set(requestId, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });

      this.currentIframe!.contentWindow!.postMessage(
        {
          type: 'MEMORY_READ_REQUEST',
          address,
          size,
          requestId,
        },
        '*'
      );
    });
  }

  /**
   * Start watching a memory address for changes
   * Changes will trigger onMemoryChanged event
   */
  watchMemory(name: string, address: number, size: number = 1): void {
    if (!this.currentIframe?.contentWindow) {
      console.error('EmulatorManager: No iframe to watch memory');
      return;
    }

    // Access the iframe's memoryDebug directly
    try {
      const win = this.currentIframe.contentWindow as Window & {
        memoryDebug?: { watch: (name: string, address: number, size: number) => void };
      };
      if (win.memoryDebug?.watch) {
        win.memoryDebug.watch(name, address, size);
        console.log(`Watching memory: ${name} at 0x${address.toString(16)}`);
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to watch memory', e);
    }
  }

  /**
   * Stop watching a memory address
   */
  unwatchMemory(name: string): void {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        memoryDebug?: { unwatch: (name: string) => void };
      };
      if (win?.memoryDebug?.unwatch) {
        win.memoryDebug.unwatch(name);
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to unwatch memory', e);
    }
  }

  /**
   * Search for a byte value in memory
   * Returns array of addresses where the value was found
   */
  async searchMemory(value: number, maxResults: number = 100): Promise<number[]> {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        memoryDebug?: { searchByte: (value: number, max: number) => number[] };
      };
      if (win?.memoryDebug?.searchByte) {
        return win.memoryDebug.searchByte(value, maxResults);
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to search memory', e);
    }
    return [];
  }

  /**
   * Get the total WASM heap size
   */
  getHeapSize(): number {
    try {
      const win = this.currentIframe?.contentWindow as Window & {
        memoryDebug?: { getHeapSize: () => number };
      };
      if (win?.memoryDebug?.getHeapSize) {
        return win.memoryDebug.getHeapSize();
      }
    } catch (e) {
      console.error('EmulatorManager: Failed to get heap size', e);
    }
    return 0;
  }
}

// Export singleton instance
export const emulatorManager = new EmulatorManager();

// Export class for testing
export { EmulatorManager };

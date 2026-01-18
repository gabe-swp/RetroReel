import { Component, createSignal, Show, For, onMount } from 'solid-js';
import type { GameMemoryProfile } from '@/types';
import { saveMemoryProfile, getMemoryProfile } from '@/storage/db';
import { getToken } from '@/services/authService';

interface MemoryCalibratorProps {
  profile: GameMemoryProfile;
  onCalibrated?: (baseOffset: number, propagatedCount?: number) => void;
  onClose?: () => void;
}

interface CalibrationMatch {
  baseOffset: number;
  value: number;
  confidence: 'high' | 'medium' | 'low';
}

/**
 * MemoryCalibrator - Auto-discovers the base offset for memory profiles
 *
 * Scans the emulator's WASM heap to find where game RAM is located,
 * using a known calibration address and expected value range.
 */
const MemoryCalibrator: Component<MemoryCalibratorProps> = (props) => {
  const [isScanning, setIsScanning] = createSignal(false);
  const [matches, setMatches] = createSignal<CalibrationMatch[]>([]);
  const [selectedMatch, setSelectedMatch] = createSignal<CalibrationMatch | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [scanProgress, setScanProgress] = createSignal(0);
  const [isSaving, setIsSaving] = createSignal(false);
  const [verificationResult, setVerificationResult] = createSignal<string | null>(null);
  const [autoStarted, setAutoStarted] = createSignal(false);
  const [searchFilter, setSearchFilter] = createSignal('');

  // Filter matches by search term (value or hex offset)
  const filteredMatches = () => {
    const filter = searchFilter().trim().toLowerCase();
    if (!filter) return matches();

    return matches().filter(m => {
      const hexOffset = m.baseOffset.toString(16).toLowerCase();
      const decOffset = m.baseOffset.toString();
      const value = m.value.toString();
      return hexOffset.includes(filter) || decOffset.includes(filter) || value.includes(filter);
    });
  };

  // Auto-start scan when component mounts
  onMount(() => {
    if (hasCalibrationData() && !autoStarted()) {
      setAutoStarted(true);
      // Small delay to ensure UI is rendered
      setTimeout(() => handleScan(), 100);
    }
  });

  // Check if profile has calibration data
  const hasCalibrationData = () => {
    return props.profile.calibrationAddress !== undefined &&
           props.profile.calibrationExpectedMin !== undefined &&
           props.profile.calibrationExpectedMax !== undefined;
  };

  // Get emulator memory access
  function getEmulatorMemory(): Uint8Array | null {
    try {
      const iframe = document.querySelector('iframe');
      if (!iframe) return null;

      const win = iframe.contentWindow as Window & {
        Module?: { HEAPU8?: Uint8Array };
      };

      return win?.Module?.HEAPU8 || null;
    } catch {
      return null;
    }
  }

  // Scan memory to find base offset
  async function handleScan() {
    if (!hasCalibrationData()) {
      setError('Profile missing calibration data');
      return;
    }

    const heap = getEmulatorMemory();
    if (!heap) {
      setError('Emulator memory not accessible. Make sure a game is loaded.');
      return;
    }

    setIsScanning(true);
    setError(null);
    setMatches([]);
    setScanProgress(0);

    const calibAddr = props.profile.calibrationAddress!;
    const minVal = props.profile.calibrationExpectedMin!;
    const maxVal = props.profile.calibrationExpectedMax!;

    const foundMatches: CalibrationMatch[] = [];
    const searchRange = Math.min(heap.length, 0x800000); // 8MB max
    const step = 0x1000; // 4KB steps

    // Scan in chunks to allow UI updates
    for (let baseOffset = 0; baseOffset < searchRange; baseOffset += step) {
      const absoluteAddr = baseOffset + calibAddr;

      if (absoluteAddr < heap.length) {
        const value = heap[absoluteAddr];

        if (value >= minVal && value <= maxVal) {
          // Determine confidence based on how specific the range is
          let confidence: 'high' | 'medium' | 'low' = 'low';
          const rangeSize = maxVal - minVal;

          if (rangeSize <= 10) {
            confidence = 'high';
          } else if (rangeSize <= 100) {
            confidence = 'medium';
          }

          foundMatches.push({
            baseOffset,
            value,
            confidence,
          });
        }
      }

      // Update progress every 64KB
      if (baseOffset % 0x10000 === 0) {
        setScanProgress(Math.round((baseOffset / searchRange) * 100));
        await new Promise(resolve => setTimeout(resolve, 0)); // Yield to UI
      }
    }

    setMatches(foundMatches);
    setScanProgress(100);
    setIsScanning(false);

    if (foundMatches.length === 0) {
      setError('No matches found. Try loading a game first and ensuring you\'re in gameplay.');
    } else if (foundMatches.length === 1) {
      // Single match - auto-select and auto-save
      setSelectedMatch(foundMatches[0]);
      await autoSaveMatch(foundMatches[0]);
    } else {
      // Multiple matches - try to find a high-confidence one
      const highConfidence = foundMatches.filter(m => m.confidence === 'high');
      if (highConfidence.length === 1) {
        // Single high-confidence match - auto-select and auto-save
        setSelectedMatch(highConfidence[0]);
        await autoSaveMatch(highConfidence[0]);
      } else {
        // Multiple matches, need user selection - auto-select first high-confidence or first match
        const bestMatch = highConfidence[0] || foundMatches[0];
        setSelectedMatch(bestMatch);
      }
    }
  }

  // Get auth headers for API requests
  function getAuthHeaders(): HeadersInit {
    const token = getToken();
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  }

  // Save calibration to local IndexedDB (for offline support)
  async function saveCalibrationLocally(baseOffset: number) {
    try {
      const localProfile = await getMemoryProfile(props.profile.id);
      if (localProfile) {
        // Update the existing profile with new calibration
        const updatedProfile = {
          ...localProfile,
          profile: {
            ...localProfile.profile,
            baseOffset,
            verified: true,
          },
        };
        await saveMemoryProfile(updatedProfile);
        console.log(`Saved calibration locally for ${props.profile.gameName}`);
      }
    } catch (err) {
      console.warn('Failed to save calibration locally:', err);
      // Don't throw - local save failure shouldn't block the UI
    }
  }

  // Auto-save a match without user interaction
  // Also propagates to all other profiles of the same system (core)
  async function autoSaveMatch(match: CalibrationMatch) {
    setIsSaving(true);
    try {
      const response = await fetch(`/api/memory-profiles/${props.profile.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          baseOffset: match.baseOffset,
          verified: true,
          propagateToSystem: true, // Apply to all profiles of same system/core
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save');
      }

      const data = await response.json();
      if (data.propagatedCount > 0) {
        console.log(`Calibration propagated to ${data.propagatedCount} other ${props.profile.system.toUpperCase()} profiles`);
      }

      // Also save locally for offline support
      await saveCalibrationLocally(match.baseOffset);

      props.onCalibrated?.(match.baseOffset, data.propagatedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to auto-save');
    } finally {
      setIsSaving(false);
    }
  }

  // Verify a match by reading the calibration address
  function verifyMatch(match: CalibrationMatch) {
    const heap = getEmulatorMemory();
    if (!heap) {
      setVerificationResult('Cannot access memory');
      return;
    }

    const calibAddr = props.profile.calibrationAddress!;
    const absoluteAddr = match.baseOffset + calibAddr;
    const currentValue = heap[absoluteAddr];

    setVerificationResult(
      `Address 0x${calibAddr.toString(16).toUpperCase()} = ${currentValue} ` +
      `(${props.profile.calibrationDescription || 'calibration value'})`
    );
    setSelectedMatch(match);
  }

  // Save calibration to database (also propagates to same system/core)
  async function handleSave() {
    const match = selectedMatch();
    if (!match) return;

    setIsSaving(true);
    setError(null);

    try {
      const response = await fetch(`/api/memory-profiles/${props.profile.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          baseOffset: match.baseOffset,
          verified: true,
          propagateToSystem: true, // Apply to all profiles of same system/core
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save calibration');
      }

      const data = await response.json();

      // Also save locally for offline support
      await saveCalibrationLocally(match.baseOffset);

      props.onCalibrated?.(match.baseOffset, data.propagatedCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save calibration');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div class="fixed inset-0 bg-black/80 flex items-center justify-center z-70" onClick={() => props.onClose?.()}>
      <div class="bg-gt-surface rounded-2xl p-6 max-w-lg w-full mx-4 max-h-[80vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-lg font-bold">Memory Calibration</h3>
            <p class="text-sm text-white/50">{props.profile.gameName}</p>
          </div>
          <button class="p-2 hover:bg-white/10 rounded-lg" onClick={() => props.onClose?.()}>
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        {/* Calibration Info */}
        <Show when={hasCalibrationData()}>
          <div class="mb-4 p-3 bg-white/5 rounded-lg text-sm">
            <div class="flex justify-between mb-1">
              <span class="text-white/50">Calibration Address:</span>
              <span class="font-mono">0x{props.profile.calibrationAddress?.toString(16).toUpperCase()}</span>
            </div>
            <div class="flex justify-between mb-1">
              <span class="text-white/50">Expected Range:</span>
              <span>{props.profile.calibrationExpectedMin} - {props.profile.calibrationExpectedMax}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-white/50">Description:</span>
              <span>{props.profile.calibrationDescription || 'N/A'}</span>
            </div>
            <div class="flex justify-between mt-2 pt-2 border-t border-white/10">
              <span class="text-white/50">Current Base Offset:</span>
              <span class={props.profile.verified ? 'text-green-400' : 'text-yellow-400'}>
                {props.profile.baseOffset} {props.profile.verified ? '(verified)' : '(unverified)'}
              </span>
            </div>
          </div>
        </Show>

        <Show when={!hasCalibrationData()}>
          <div class="mb-4 p-3 bg-yellow-500/20 border border-yellow-500/30 rounded-lg text-sm text-yellow-200">
            This profile doesn't have calibration data. Manual calibration is required.
          </div>
        </Show>

        {/* Error */}
        <Show when={error()}>
          <div class="mb-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-sm text-red-400">
            {error()}
          </div>
        </Show>

        {/* Scan Button */}
        <button
          class="w-full px-4 py-3 bg-gt-primary rounded-xl font-medium hover:bg-gt-primary/80 transition-colors disabled:opacity-50 mb-4"
          onClick={handleScan}
          disabled={isScanning() || !hasCalibrationData()}
        >
          <Show when={isScanning()} fallback="Scan Memory">
            Scanning... {scanProgress()}%
          </Show>
        </button>

        {/* Progress Bar */}
        <Show when={isScanning()}>
          <div class="mb-4 h-2 bg-white/10 rounded-full overflow-hidden">
            <div
              class="h-full bg-gt-primary transition-all duration-200"
              style={{ width: `${scanProgress()}%` }}
            />
          </div>
        </Show>

        {/* Results */}
        <Show when={matches().length > 0}>
          <div class="mb-4">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-medium">
                Found {matches().length} potential match{matches().length !== 1 ? 'es' : ''}
                <Show when={searchFilter() && filteredMatches().length !== matches().length}>
                  <span class="text-white/50"> ({filteredMatches().length} shown)</span>
                </Show>
              </h4>
            </div>

            {/* Search filter */}
            <div class="mb-2">
              <input
                type="text"
                placeholder="Search by value or offset (hex/dec)..."
                value={searchFilter()}
                onInput={(e) => setSearchFilter(e.currentTarget.value)}
                class="w-full px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-sm placeholder-white/40 focus:border-gt-primary focus:outline-none"
              />
            </div>

            <div class="space-y-2 max-h-48 overflow-auto">
              <For each={filteredMatches()}>
                {(match) => (
                  <button
                    class={`w-full p-3 rounded-lg text-left transition-colors ${
                      selectedMatch()?.baseOffset === match.baseOffset
                        ? 'bg-gt-primary/30 border border-gt-primary'
                        : 'bg-white/5 hover:bg-white/10 border border-transparent'
                    }`}
                    onClick={() => verifyMatch(match)}
                  >
                    <div class="flex justify-between items-center">
                      <div>
                        <span class="font-mono text-sm">
                          Offset: {match.baseOffset} (0x{match.baseOffset.toString(16).toUpperCase()})
                        </span>
                        <div class="text-xs text-white/50">
                          Value at calibration address: {match.value}
                        </div>
                      </div>
                      <span class={`text-xs px-2 py-0.5 rounded ${
                        match.confidence === 'high' ? 'bg-green-500/30 text-green-400' :
                        match.confidence === 'medium' ? 'bg-yellow-500/30 text-yellow-400' :
                        'bg-white/20 text-white/60'
                      }`}>
                        {match.confidence}
                      </span>
                    </div>
                  </button>
                )}
              </For>
            </div>
          </div>
        </Show>

        {/* Verification Result */}
        <Show when={verificationResult()}>
          <div class="mb-4 p-3 bg-blue-500/20 border border-blue-500/30 rounded-lg text-sm text-blue-200">
            {verificationResult()}
          </div>
        </Show>

        {/* Save Button */}
        <Show when={selectedMatch()}>
          <button
            class="w-full px-4 py-3 bg-green-600 rounded-xl font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
            onClick={handleSave}
            disabled={isSaving()}
          >
            <Show when={isSaving()} fallback={`Save Offset: ${selectedMatch()?.baseOffset}`}>
              Saving...
            </Show>
          </button>
        </Show>

        {/* Instructions */}
        <div class="mt-4 pt-4 border-t border-white/10 text-xs text-white/40">
          <p class="mb-2"><strong>Instructions:</strong></p>
          <ol class="list-decimal list-inside space-y-1">
            <li>Load the game and start playing (get past title screen)</li>
            <li>Click "Scan Memory" to find potential base offsets</li>
            <li>Click a match to verify it shows the correct value</li>
            <li>If multiple matches exist, pick the one with the most sensible value</li>
            <li>Click "Save" to store the calibrated offset</li>
          </ol>
        </div>
      </div>
    </div>
  );
};

export default MemoryCalibrator;

import { Component, createSignal, For, Show } from 'solid-js';
import type { Clip, StoredRom, System } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { getAllRoms, getRomsBySystem } from '@/storage/db';

interface MissingRomsDialogProps {
  clip: Clip;
  romHash?: string;
  romFileName: string;
  onClose: () => void;
  onSelectRom: (rom: StoredRom) => void;
  onImportRom: () => void;
}

/**
 * Dialog shown when a clip's ROM is not found locally
 * Allows user to:
 * 1. Import a new ROM
 * 2. Select an existing ROM (manual override)
 */
const MissingRomsDialog: Component<MissingRomsDialogProps> = (props) => {
  const [showRomPicker, setShowRomPicker] = createSignal(false);
  const [availableRoms, setAvailableRoms] = createSignal<StoredRom[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [filter, setFilter] = createSignal<'all' | 'system'>('system');

  async function loadAvailableRoms() {
    setLoading(true);
    try {
      const roms = filter() === 'system'
        ? await getRomsBySystem(props.clip.system)
        : await getAllRoms();
      setAvailableRoms(roms);
    } catch (error) {
      console.error('Failed to load ROMs:', error);
    }
    setLoading(false);
  }

  function handleShowRomPicker() {
    loadAvailableRoms();
    setShowRomPicker(true);
  }

  function handleSelectRom(rom: StoredRom) {
    props.onSelectRom(rom);
  }

  return (
    <div
      class="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4"
      onClick={props.onClose}
    >
      <div
        class="bg-gt-surface rounded-2xl max-w-md w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div class="p-4 border-b border-white/10">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-yellow-500/20 flex items-center justify-center">
              <svg class="w-5 h-5 text-yellow-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
              </svg>
            </div>
            <div>
              <h3 class="text-lg font-bold">ROM Not Found</h3>
              <p class="text-sm text-white/60">
                {props.clip.gameName}
              </p>
            </div>
          </div>
        </div>

        {/* Content */}
        <Show when={!showRomPicker()} fallback={
          <RomPickerContent
            roms={availableRoms()}
            loading={loading()}
            filter={filter()}
            system={props.clip.system}
            onFilterChange={(f) => { setFilter(f); loadAvailableRoms(); }}
            onSelect={handleSelectRom}
            onBack={() => setShowRomPicker(false)}
          />
        }>
          <div class="p-4 space-y-4">
            {/* Info message */}
            <div class="bg-white/5 rounded-lg p-4 text-sm">
              <p class="text-white/80 mb-2">
                This clip requires a ROM that isn't on this device:
              </p>
              <div class="space-y-1 text-white/60">
                <p><span class="text-white/40">Game:</span> {props.clip.gameName}</p>
                <p><span class="text-white/40">System:</span> {SYSTEM_NAMES[props.clip.system]}</p>
                <p><span class="text-white/40">Expected file:</span> {props.romFileName}</p>
                <Show when={props.romHash}>
                  <p class="font-mono text-xs truncate">
                    <span class="text-white/40">Hash:</span> {props.romHash?.substring(0, 16)}...
                  </p>
                </Show>
              </div>
            </div>

            {/* Options */}
            <div class="space-y-3">
              {/* Import ROM */}
              <button
                class="w-full px-4 py-3 bg-gt-primary rounded-lg hover:bg-gt-primary/80 transition-colors font-medium flex items-center justify-center gap-2"
                onClick={props.onImportRom}
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                </svg>
                Import ROM
              </button>

              {/* Select existing ROM */}
              <button
                class="w-full px-4 py-3 bg-white/10 rounded-lg hover:bg-white/20 transition-colors flex items-center justify-center gap-2"
                onClick={handleShowRomPicker}
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z" />
                </svg>
                Select Existing ROM
              </button>

              {/* Cancel */}
              <button
                class="w-full px-4 py-2 text-white/60 hover:text-white/80 transition-colors text-sm"
                onClick={props.onClose}
              >
                Cancel
              </button>
            </div>
          </div>
        </Show>
      </div>
    </div>
  );
};

// ROM Picker sub-component
interface RomPickerContentProps {
  roms: StoredRom[];
  loading: boolean;
  filter: 'all' | 'system';
  system: System;
  onFilterChange: (filter: 'all' | 'system') => void;
  onSelect: (rom: StoredRom) => void;
  onBack: () => void;
}

const RomPickerContent: Component<RomPickerContentProps> = (props) => {
  const [confirmRom, setConfirmRom] = createSignal<StoredRom | null>(null);

  function handleConfirm() {
    const rom = confirmRom();
    if (rom) {
      props.onSelect(rom);
    }
  }

  return (
    <Show when={!confirmRom()} fallback={
      <WarningConfirmation
        rom={confirmRom()!}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmRom(null)}
      />
    }>
      <div class="p-4 space-y-4">
        {/* Filter tabs */}
        <div class="flex gap-2">
          <button
            class={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
              props.filter === 'system' ? 'bg-gt-primary text-white' : 'bg-white/10 text-white/60'
            }`}
            onClick={() => props.onFilterChange('system')}
          >
            {SYSTEM_NAMES[props.system]} Only
          </button>
          <button
            class={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
              props.filter === 'all' ? 'bg-gt-primary text-white' : 'bg-white/10 text-white/60'
            }`}
            onClick={() => props.onFilterChange('all')}
          >
            All ROMs
          </button>
        </div>

        {/* ROM list */}
        <div class="max-h-64 overflow-y-auto space-y-2">
          <Show when={!props.loading} fallback={
            <div class="text-center py-8 text-white/50">Loading ROMs...</div>
          }>
            <Show when={props.roms.length > 0} fallback={
              <div class="text-center py-8 text-white/50">
                No ROMs found. Import a ROM first.
              </div>
            }>
              <For each={props.roms}>
                {(rom) => (
                  <button
                    class="w-full p-3 bg-white/5 rounded-lg hover:bg-white/10 transition-colors text-left"
                    onClick={() => setConfirmRom(rom)}
                  >
                    <div class="font-medium truncate">{rom.displayName || rom.fileName}</div>
                    <div class="text-xs text-white/50 flex items-center gap-2 mt-1">
                      <span class="px-1.5 py-0.5 bg-white/10 rounded">{rom.system.toUpperCase()}</span>
                      <span>{rom.fileName}</span>
                    </div>
                  </button>
                )}
              </For>
            </Show>
          </Show>
        </div>

        {/* Back button */}
        <button
          class="w-full px-4 py-2 text-white/60 hover:text-white/80 transition-colors text-sm"
          onClick={props.onBack}
        >
          Back
        </button>
      </div>
    </Show>
  );
};

// Warning confirmation sub-component
interface WarningConfirmationProps {
  rom: StoredRom;
  onConfirm: () => void;
  onCancel: () => void;
}

const WarningConfirmation: Component<WarningConfirmationProps> = (props) => {
  return (
    <div class="p-4 space-y-4">
      {/* Warning */}
      <div class="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
        <div class="flex items-start gap-3">
          <svg class="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
          </svg>
          <div>
            <p class="text-sm font-medium text-yellow-400 mb-1">Compatibility Warning</p>
            <p class="text-sm text-white/70">
              Using a different ROM than the one this clip was created with may cause:
            </p>
            <ul class="text-sm text-white/60 mt-2 space-y-1 list-disc list-inside">
              <li>Game crashes or freezes</li>
              <li>Corrupted graphics or audio</li>
              <li>Save state loading failures</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Selected ROM info */}
      <div class="bg-white/5 rounded-lg p-3">
        <p class="text-xs text-white/40 mb-1">Selected ROM:</p>
        <p class="font-medium truncate">{props.rom.displayName || props.rom.fileName}</p>
        <p class="text-xs text-white/50 mt-1">{props.rom.fileName}</p>
      </div>

      {/* Actions */}
      <div class="flex gap-3">
        <button
          class="flex-1 px-4 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
          onClick={props.onCancel}
        >
          Cancel
        </button>
        <button
          class="flex-1 px-4 py-2 bg-yellow-500 text-black rounded-lg hover:bg-yellow-400 transition-colors font-medium"
          onClick={props.onConfirm}
        >
          Use Anyway
        </button>
      </div>
    </div>
  );
};

export default MissingRomsDialog;

import { Component, createSignal, For, Show, createEffect } from 'solid-js';
import type { System } from '@/types';
import { SYSTEM_NAMES } from '@/types';
import { useKeyBindings } from '@/hooks/useKeyBindings';
import {
  BINDABLE_SYSTEMS,
  SPEED_CONTROL_BUTTONS,
  WORKFLOW_CONTROL_BUTTONS,
  EJS_SAVE_SLOT_BUTTONS,
} from '@/utils/defaultKeyBindings';
import KeyBindingRow from './KeyBindingRow';

interface KeyBindingsEditorProps {
  isOpen: boolean;
  onClose: () => void;
  initialSystem?: System;
}

const KeyBindingsEditor: Component<KeyBindingsEditorProps> = (props) => {
  const [selectedSystem, setSelectedSystem] = createSignal<System>(props.initialSystem || 'nes');

  // Reset selected system when modal opens with a specific system
  createEffect(() => {
    if (props.isOpen && props.initialSystem) {
      setSelectedSystem(props.initialSystem);
    }
  });

  const {
    bindings,
    isLoading,
    isDirty,
    error,
    updateBinding,
    resetToDefault,
    save,
    revert,
  } = useKeyBindings(selectedSystem);

  const handleSave = async () => {
    await save();
    props.onClose();
  };

  const handleCancel = () => {
    revert();
    props.onClose();
  };

  const handleReset = async () => {
    if (confirm('Reset all bindings for this system to defaults?')) {
      await resetToDefault();
    }
  };

  // Prevent body scroll when modal is open
  createEffect(() => {
    if (props.isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
  });

  return (
    <Show when={props.isOpen}>
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
        onClick={(e) => e.target === e.currentTarget && handleCancel()}
      >
        <div class="bg-gt-dark border border-white/10 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl">
          {/* Header */}
          <div class="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <h2 class="text-xl font-semibold text-white">Key Bindings</h2>
            <button
              class="text-gray-400 hover:text-white transition-colors"
              onClick={handleCancel}
            >
              <svg class="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>

          {/* System Selector */}
          <div class="px-6 py-3 border-b border-white/10 overflow-x-auto">
            <div class="flex gap-2 min-w-max">
              <For each={BINDABLE_SYSTEMS}>
                {(system) => (
                  <button
                    class={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                      selectedSystem() === system
                        ? 'bg-gt-accent text-black'
                        : 'bg-white/5 text-gray-300 hover:bg-white/10'
                    }`}
                    onClick={() => setSelectedSystem(system)}
                  >
                    {SYSTEM_NAMES[system]}
                  </button>
                )}
              </For>
            </div>
          </div>

          {/* Bindings List */}
          <div class="px-6 py-4 overflow-y-auto max-h-[50vh]">
            <Show when={isLoading()}>
              <div class="flex items-center justify-center py-8">
                <div class="spinner" />
              </div>
            </Show>

            <Show when={error()}>
              <div class="bg-red-500/20 border border-red-500/50 rounded-lg p-4 text-red-400 text-sm">
                {error()}
              </div>
            </Show>

            <Show when={!isLoading() && bindings()}>
              {(() => {
                // Split bindings into categories
                const allBindings = bindings()!.bindings;
                const allControlIndices = [
                  ...SPEED_CONTROL_BUTTONS,
                  ...WORKFLOW_CONTROL_BUTTONS,
                  ...EJS_SAVE_SLOT_BUTTONS,
                ];
                const gameControls = allBindings.filter(b => !allControlIndices.includes(b.index));
                const speedControls = allBindings.filter(b => SPEED_CONTROL_BUTTONS.includes(b.index));
                const workflowControls = allBindings.filter(b => WORKFLOW_CONTROL_BUTTONS.includes(b.index));

                return (
                  <>
                    {/* Game Controls Section */}
                    <div class="mb-6">
                      <h3 class="text-sm font-medium text-gray-400 mb-2 px-3">Game Controls</h3>
                      {/* Column Headers */}
                      <div class="flex items-center gap-4 py-2 px-3 text-xs text-gray-500 uppercase tracking-wider">
                        <div class="w-28">Button</div>
                        <div class="flex-1">Keyboard</div>
                        <div class="flex-1">Gamepad</div>
                      </div>
                      {/* Binding Rows */}
                      <div class="space-y-1">
                        <For each={gameControls}>
                          {(binding) => (
                            <KeyBindingRow
                              binding={binding}
                              onUpdateKeyboard={(key) => updateBinding(binding.index, key, 'keyboard')}
                              onUpdateGamepad={(button) => updateBinding(binding.index, button, 'gamepad')}
                            />
                          )}
                        </For>
                      </div>
                    </div>

                    {/* Speed Controls Section */}
                    <Show when={speedControls.length > 0}>
                      <div class="pt-4 border-t border-white/10 mb-6">
                        <h3 class="text-sm font-medium text-gray-400 mb-2 px-3">Speed Controls</h3>
                        <p class="text-xs text-gray-500 mb-3 px-3">
                          Hold to activate during gameplay
                        </p>
                        {/* Column Headers */}
                        <div class="flex items-center gap-4 py-2 px-3 text-xs text-gray-500 uppercase tracking-wider">
                          <div class="w-28">Function</div>
                          <div class="flex-1">Keyboard</div>
                          <div class="flex-1">Gamepad</div>
                        </div>
                        {/* Binding Rows */}
                        <div class="space-y-1">
                          <For each={speedControls}>
                            {(binding) => (
                              <KeyBindingRow
                                binding={binding}
                                onUpdateKeyboard={(key) => updateBinding(binding.index, key, 'keyboard')}
                                onUpdateGamepad={(button) => updateBinding(binding.index, button, 'gamepad')}
                              />
                            )}
                          </For>
                        </div>
                      </div>
                    </Show>

                    {/* Workflow Controls Section */}
                    <Show when={workflowControls.length > 0}>
                      <div class="pt-4 border-t border-white/10">
                        <h3 class="text-sm font-medium text-gray-400 mb-2 px-3">Clip Editor Controls</h3>
                        <p class="text-xs text-gray-500 mb-3 px-3">
                          Save states and clip creation shortcuts
                        </p>
                        {/* Column Headers */}
                        <div class="flex items-center gap-4 py-2 px-3 text-xs text-gray-500 uppercase tracking-wider">
                          <div class="w-28">Function</div>
                          <div class="flex-1">Keyboard</div>
                          <div class="flex-1">Gamepad</div>
                        </div>
                        {/* Binding Rows */}
                        <div class="space-y-1">
                          <For each={workflowControls}>
                            {(binding) => (
                              <KeyBindingRow
                                binding={binding}
                                onUpdateKeyboard={(key) => updateBinding(binding.index, key, 'keyboard')}
                                onUpdateGamepad={(button) => updateBinding(binding.index, button, 'gamepad')}
                              />
                            )}
                          </For>
                        </div>
                      </div>
                    </Show>
                  </>
                );
              })()}
            </Show>
          </div>

          {/* Footer */}
          <div class="flex items-center justify-between px-6 py-4 border-t border-white/10 bg-white/5">
            <button
              class="px-4 py-2 rounded-lg text-sm font-medium text-red-400 hover:bg-red-400/10 transition-colors"
              onClick={handleReset}
            >
              Reset to Default
            </button>

            <div class="flex items-center gap-3">
              <Show when={isDirty()}>
                <span class="text-xs text-yellow-400">Unsaved changes</span>
              </Show>

              <button
                class="px-4 py-2 rounded-lg text-sm font-medium text-gray-300 hover:bg-white/10 transition-colors"
                onClick={handleCancel}
              >
                Cancel
              </button>

              <button
                class="px-4 py-2 rounded-lg text-sm font-medium bg-gt-accent text-black hover:bg-gt-accent/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleSave}
                disabled={isLoading()}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </Show>
  );
};

export default KeyBindingsEditor;

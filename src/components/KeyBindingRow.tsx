import { Component, createSignal, Show } from 'solid-js';
import type { KeyBinding } from '@/types';
import { formatKeyName, formatGamepadName } from '@/utils/defaultKeyBindings';
import { useKeyCapture, useGamepadCapture } from '@/hooks/useKeyBindings';

interface KeyBindingRowProps {
  binding: KeyBinding;
  onUpdateKeyboard: (key: string) => void;
  onUpdateGamepad: (button: string) => void;
}

const KeyBindingRow: Component<KeyBindingRowProps> = (props) => {
  const [editingKeyboard, setEditingKeyboard] = createSignal(false);
  const [editingGamepad, setEditingGamepad] = createSignal(false);

  const keyCapture = useKeyCapture((key) => {
    props.onUpdateKeyboard(key);
    setEditingKeyboard(false);
  });

  const gamepadCapture = useGamepadCapture((button) => {
    props.onUpdateGamepad(button);
    setEditingGamepad(false);
  });

  const handleKeyboardClick = () => {
    if (editingKeyboard()) {
      keyCapture.stopListening();
      setEditingKeyboard(false);
    } else {
      setEditingKeyboard(true);
      keyCapture.startListening();
    }
  };

  const handleGamepadClick = () => {
    if (editingGamepad()) {
      gamepadCapture.stopListening();
      setEditingGamepad(false);
    } else {
      setEditingGamepad(true);
      gamepadCapture.startListening();
    }
  };

  const handleClearKeyboard = (e: MouseEvent) => {
    e.stopPropagation();
    props.onUpdateKeyboard('');
  };

  const handleClearGamepad = (e: MouseEvent) => {
    e.stopPropagation();
    props.onUpdateGamepad('');
  };

  return (
    <div class="flex items-center gap-4 py-2 px-3 rounded-lg hover:bg-white/5 transition-colors">
      {/* Button Label */}
      <div class="w-28 text-sm text-gray-300 font-medium">
        {props.binding.label}
      </div>

      {/* Keyboard Binding */}
      <button
        class={`flex-1 h-10 px-3 rounded-lg border text-sm font-mono transition-all ${
          editingKeyboard()
            ? 'border-gt-accent bg-gt-accent/20 text-gt-accent animate-pulse'
            : 'border-white/20 bg-white/5 text-white hover:bg-white/10'
        }`}
        onClick={handleKeyboardClick}
      >
        <Show
          when={!editingKeyboard()}
          fallback={<span class="text-gt-accent">Press any key...</span>}
        >
          <div class="flex items-center justify-between">
            <span class={props.binding.keyboard ? '' : 'text-gray-500'}>
              {props.binding.keyboard ? formatKeyName(props.binding.keyboard) : '—'}
            </span>
            <Show when={props.binding.keyboard}>
              <button
                class="ml-2 text-gray-500 hover:text-red-400 transition-colors"
                onClick={handleClearKeyboard}
                title="Clear binding"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                </svg>
              </button>
            </Show>
          </div>
        </Show>
      </button>

      {/* Gamepad Binding */}
      <button
        class={`flex-1 h-10 px-3 rounded-lg border text-sm font-mono transition-all ${
          editingGamepad()
            ? 'border-green-400 bg-green-400/20 text-green-400 animate-pulse'
            : 'border-white/20 bg-white/5 text-white hover:bg-white/10'
        }`}
        onClick={handleGamepadClick}
      >
        <Show
          when={!editingGamepad()}
          fallback={<span class="text-green-400">Press button...</span>}
        >
          <div class="flex items-center justify-between">
            <span class={props.binding.gamepad ? '' : 'text-gray-500'}>
              {formatGamepadName(props.binding.gamepad)}
            </span>
            <Show when={props.binding.gamepad}>
              <button
                class="ml-2 text-gray-500 hover:text-red-400 transition-colors"
                onClick={handleClearGamepad}
                title="Clear binding"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                </svg>
              </button>
            </Show>
          </div>
        </Show>
      </button>
    </div>
  );
};

export default KeyBindingRow;

import { Component, createEffect, onCleanup } from 'solid-js';
import { emulatorManager } from '@/core';

interface GameCanvasProps {
  class?: string;
}

/**
 * Container for the EmulatorJS canvas
 * The actual canvas is created and managed by EmulatorJS
 */
const GameCanvas: Component<GameCanvasProps> = (props) => {
  let containerRef: HTMLDivElement | undefined;

  createEffect(() => {
    // EmulatorJS will create its canvas inside #game-container
    // This component just provides the container
  });

  onCleanup(() => {
    emulatorManager.cleanup();
  });

  return (
    <div
      ref={containerRef}
      id="game-container"
      class={`game-canvas-container ${props.class ?? ''}`}
    >
      {/* EmulatorJS will inject its canvas here */}
    </div>
  );
};

export default GameCanvas;

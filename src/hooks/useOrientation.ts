import { createSignal, createEffect, onCleanup } from 'solid-js';

export interface OrientationState {
  isPortrait: boolean;
  isLandscape: boolean;
  isMobile: boolean;
  isTouchDevice: boolean;
  screenWidth: number;
  screenHeight: number;
}

/**
 * Detect if the device has touch capability
 */
function detectTouchCapability(): boolean {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    // @ts-expect-error - msMaxTouchPoints is IE-specific
    (navigator.msMaxTouchPoints ?? 0) > 0
  );
}

/**
 * Detect if the device is likely a mobile device
 * Combines screen size, touch capability, and user agent detection
 */
function detectMobileDevice(): boolean {
  const hasTouch = detectTouchCapability();
  const isSmallScreen = window.innerWidth <= 1024 || window.innerHeight <= 768;
  const userAgentMobile = /iPhone|iPad|iPod|Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );

  // Consider it mobile if:
  // 1. User agent indicates mobile, OR
  // 2. Has touch AND small screen (tablets in portrait, phones)
  return userAgentMobile || (hasTouch && isSmallScreen);
}

/**
 * Hook for detecting device orientation and mobile status
 * Provides reactive signals that update on orientation change
 */
export function useOrientation() {
  const [isPortrait, setIsPortrait] = createSignal(
    window.matchMedia('(orientation: portrait)').matches
  );
  const [isMobile, setIsMobile] = createSignal(detectMobileDevice());
  const [isTouchDevice] = createSignal(detectTouchCapability());
  const [screenWidth, setScreenWidth] = createSignal(window.innerWidth);
  const [screenHeight, setScreenHeight] = createSignal(window.innerHeight);

  createEffect(() => {
    // Listen for orientation changes via media query
    const portraitQuery = window.matchMedia('(orientation: portrait)');

    const handleOrientationChange = (e: MediaQueryListEvent) => {
      setIsPortrait(e.matches);
      // Re-evaluate mobile status on orientation change
      setIsMobile(detectMobileDevice());
    };

    // Listen for resize events to update screen dimensions
    const handleResize = () => {
      setScreenWidth(window.innerWidth);
      setScreenHeight(window.innerHeight);
      // Also update portrait/mobile status
      setIsPortrait(window.matchMedia('(orientation: portrait)').matches);
      setIsMobile(detectMobileDevice());
    };

    // Modern browsers use addEventListener
    if (portraitQuery.addEventListener) {
      portraitQuery.addEventListener('change', handleOrientationChange);
    } else {
      // Fallback for older browsers (Safari < 14)
      portraitQuery.addListener(handleOrientationChange);
    }

    window.addEventListener('resize', handleResize);

    // Also listen for screen.orientation changes if available
    if (screen.orientation) {
      screen.orientation.addEventListener('change', handleResize);
    }

    onCleanup(() => {
      if (portraitQuery.removeEventListener) {
        portraitQuery.removeEventListener('change', handleOrientationChange);
      } else {
        // Fallback for older browsers
        portraitQuery.removeListener(handleOrientationChange);
      }
      window.removeEventListener('resize', handleResize);
      if (screen.orientation) {
        screen.orientation.removeEventListener('change', handleResize);
      }
    });
  });

  return {
    isPortrait,
    isLandscape: () => !isPortrait(),
    isMobile,
    isTouchDevice,
    screenWidth,
    screenHeight,
    // Computed helpers
    shouldShowMobileControls: () => isMobile() && isTouchDevice(),
    // For portrait mode, we want game on top, controls on bottom
    // For landscape, we want controls overlaid on the game
    controlsPosition: () => (isPortrait() ? 'bottom' : 'overlay') as 'bottom' | 'overlay',
  };
}

/**
 * Hook specifically for determining if mobile gamepad should be enabled
 * This is used when configuring EmulatorJS
 */
export function useMobileGamepadEnabled() {
  const { isMobile, isTouchDevice } = useOrientation();

  return () => isMobile() && isTouchDevice();
}

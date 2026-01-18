"""Base class for system-specific input mapping."""
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional


# Libretro joypad button IDs (from libretro.h)
class RetroButton:
    B = 0
    Y = 1
    SELECT = 2
    START = 3
    UP = 4
    DOWN = 5
    LEFT = 6
    RIGHT = 7
    A = 8
    X = 9
    L = 10
    R = 11
    L2 = 12
    R2 = 13
    L3 = 14
    R3 = 15


@dataclass
class FrameInput:
    """Input state for a single frame."""
    buttons: dict[int, bool]  # RetroButton ID -> pressed state
    reset: bool = False
    power: bool = False

    def get_button_mask(self) -> int:
        """Get button state as a bitmask."""
        mask = 0
        for button_id, pressed in self.buttons.items():
            if pressed:
                mask |= (1 << button_id)
        return mask


class SystemMapper(ABC):
    """Abstract base class for system-specific input mapping."""

    @property
    @abstractmethod
    def system_name(self) -> str:
        """Return the system name (e.g., 'nes', 'snes')."""
        pass

    @property
    @abstractmethod
    def bizhawk_button_order(self) -> list[str]:
        """
        Return the button order as used in BizHawk input logs.
        This maps character positions to button names.
        """
        pass

    @property
    @abstractmethod
    def button_to_retro(self) -> dict[str, int]:
        """
        Map BizHawk button names to libretro button IDs.
        """
        pass

    @property
    def fps(self) -> float:
        """Default FPS for this system (can be overridden in config)."""
        return 60.0

    def parse_input_line(self, line: str) -> Optional[FrameInput]:
        """
        Parse a BizHawk input log line into a FrameInput.

        BizHawk format: |flag|buttons...|
        - flag: 'r' = reset, 'P' = power, '.' = normal
        - buttons: character per button, '.' = not pressed, letter = pressed
        """
        if not line.startswith('|'):
            return None

        # Split by pipe, filter empty strings
        parts = [p for p in line.split('|') if p]
        if len(parts) < 2:
            return None

        # First part is typically flag (reset/power)
        flag = parts[0]
        reset = 'r' in flag.lower()
        power = 'P' in flag

        # Second part is button input
        button_str = parts[1] if len(parts) > 1 else ''

        # Parse buttons
        buttons: dict[int, bool] = {}
        button_order = self.bizhawk_button_order
        button_map = self.button_to_retro

        for i, char in enumerate(button_str):
            if i >= len(button_order):
                break
            button_name = button_order[i]
            if button_name in button_map:
                # Any character except '.' means pressed
                pressed = char != '.'
                buttons[button_map[button_name]] = pressed

        return FrameInput(buttons=buttons, reset=reset, power=power)

    def timestamp_to_frame(self, timestamp: str, fps: Optional[float] = None) -> int:
        """
        Convert a timestamp string to frame number.

        Formats:
        - "MM:SS" -> minutes:seconds
        - "HH:MM:SS" -> hours:minutes:seconds
        - "SS" -> just seconds
        """
        actual_fps = fps or self.fps
        parts = timestamp.split(':')

        if len(parts) == 1:
            total_seconds = float(parts[0])
        elif len(parts) == 2:
            minutes, seconds = float(parts[0]), float(parts[1])
            total_seconds = minutes * 60 + seconds
        elif len(parts) == 3:
            hours, minutes, seconds = float(parts[0]), float(parts[1]), float(parts[2])
            total_seconds = hours * 3600 + minutes * 60 + seconds
        else:
            raise ValueError(f"Invalid timestamp format: {timestamp}")

        return int(total_seconds * actual_fps)

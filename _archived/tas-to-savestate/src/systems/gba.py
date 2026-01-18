"""Game Boy Advance input mapping for BizHawk -> libretro."""
from .base import SystemMapper, RetroButton


class GBAMapper(SystemMapper):
    """
    Game Boy Advance input mapper.

    BizHawk GBA format: |flag|UDLRsSBAlr|
    - U = Up, D = Down, L = Left, R = Right
    - s = Select, S = Start
    - B, A = face buttons
    - l = L shoulder, r = R shoulder
    """

    @property
    def system_name(self) -> str:
        return 'gba'

    @property
    def bizhawk_button_order(self) -> list[str]:
        # BizHawk GBA: UDLRsSBAlr (or similar)
        return [
            'Up', 'Down', 'Left', 'Right',
            'Select', 'Start',
            'B', 'A',
            'L', 'R'
        ]

    @property
    def button_to_retro(self) -> dict[str, int]:
        return {
            'Up': RetroButton.UP,
            'Down': RetroButton.DOWN,
            'Left': RetroButton.LEFT,
            'Right': RetroButton.RIGHT,
            'Select': RetroButton.SELECT,
            'Start': RetroButton.START,
            'B': RetroButton.B,
            'A': RetroButton.A,
            'L': RetroButton.L,
            'R': RetroButton.R,
        }

    @property
    def fps(self) -> float:
        # GBA runs at ~59.727 FPS
        return 59.7275

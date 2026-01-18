"""SNES input mapping for BizHawk -> libretro."""
from .base import SystemMapper, RetroButton


class SNESMapper(SystemMapper):
    """
    SNES input mapper.

    BizHawk SNES format: |flag|UDLRsSBAXYlr|
    - U = Up, D = Down, L = Left, R = Right
    - s = Select, S = Start
    - B, A, X, Y = face buttons
    - l = L shoulder, r = R shoulder
    """

    @property
    def system_name(self) -> str:
        return 'snes'

    @property
    def bizhawk_button_order(self) -> list[str]:
        # BizHawk SNES: UDLRsSBAXYlr
        return [
            'Up', 'Down', 'Left', 'Right',
            'Select', 'Start',
            'B', 'A', 'X', 'Y',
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
            'X': RetroButton.X,
            'Y': RetroButton.Y,
            'L': RetroButton.L,
            'R': RetroButton.R,
        }

    @property
    def fps(self) -> float:
        # NTSC SNES runs at ~60.0988 FPS
        return 60.0988

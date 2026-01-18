"""NES input mapping for BizHawk -> libretro."""
from .base import SystemMapper, RetroButton


class NESMapper(SystemMapper):
    """
    NES input mapper.

    BizHawk NES format: |flag|UDLRsSBA|
    - U = Up, D = Down, L = Left, R = Right
    - s = Select, S = Start
    - B = B button, A = A button
    """

    @property
    def system_name(self) -> str:
        return 'nes'

    @property
    def bizhawk_button_order(self) -> list[str]:
        # BizHawk NES: UDLRsSBA
        return ['Up', 'Down', 'Left', 'Right', 'Select', 'Start', 'B', 'A']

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
        }

    @property
    def fps(self) -> float:
        # NTSC NES runs at ~60.0988 FPS
        return 60.0988

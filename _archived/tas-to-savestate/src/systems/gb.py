"""Game Boy / Game Boy Color input mapping for BizHawk -> libretro."""
from .base import SystemMapper, RetroButton


class GBMapper(SystemMapper):
    """
    Game Boy / Game Boy Color input mapper.

    BizHawk GB format: |flag|UDLRsSBA|
    Same as NES - 8 buttons total.
    """

    @property
    def system_name(self) -> str:
        return 'gb'

    @property
    def bizhawk_button_order(self) -> list[str]:
        # BizHawk GB: UDLRsSBA (same as NES)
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
        # Game Boy runs at ~59.727 FPS
        return 59.7275

"""Genesis/Mega Drive input mapping for BizHawk -> libretro."""
from .base import SystemMapper, RetroButton


class GenesisMapper(SystemMapper):
    """
    Sega Genesis / Mega Drive input mapper.

    BizHawk Genesis format: |flags|UDLRABCSxyz|
    - U = Up, D = Down, L = Left, R = Right
    - A, B, C = main buttons (3-button controller)
    - S = Start
    - x, y, z = extra buttons (6-button controller)
    - Mode button may also be present

    Note: BizHawk uses a Log Key header that defines exact order.
    This is a common format but may vary per movie.
    """

    @property
    def system_name(self) -> str:
        return 'genesis'

    @property
    def bizhawk_button_order(self) -> list[str]:
        # Common BizHawk Genesis format: UDLRABCSxyzM
        # Some movies may differ - the Log Key in BK2 is authoritative
        return [
            'Up', 'Down', 'Left', 'Right',
            'A', 'B', 'C',
            'Start',
            'X', 'Y', 'Z',
            'Mode'
        ]

    @property
    def button_to_retro(self) -> dict[str, int]:
        # Genesis button mapping to libretro
        # Note: Genesis A/B/C map differently than Nintendo A/B
        # libretro genesis_plus_gx uses:
        # Y=A, B=B, A=C, L=X, X=Y, R=Z
        return {
            'Up': RetroButton.UP,
            'Down': RetroButton.DOWN,
            'Left': RetroButton.LEFT,
            'Right': RetroButton.RIGHT,
            'A': RetroButton.Y,      # Genesis A -> libretro Y
            'B': RetroButton.B,      # Genesis B -> libretro B
            'C': RetroButton.A,      # Genesis C -> libretro A
            'Start': RetroButton.START,
            'X': RetroButton.L,      # Genesis X -> libretro L
            'Y': RetroButton.X,      # Genesis Y -> libretro X
            'Z': RetroButton.R,      # Genesis Z -> libretro R
            'Mode': RetroButton.SELECT,
        }

    @property
    def fps(self) -> float:
        # NTSC Genesis runs at ~59.922 FPS
        return 59.922743

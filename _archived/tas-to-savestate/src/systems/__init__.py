# System-specific input mappings
from .base import SystemMapper
from .nes import NESMapper
from .snes import SNESMapper
from .genesis import GenesisMapper
from .gba import GBAMapper
from .gb import GBMapper

SYSTEM_MAPPERS: dict[str, type[SystemMapper]] = {
    'nes': NESMapper,
    'snes': SNESMapper,
    'genesis': GenesisMapper,
    'megadrive': GenesisMapper,
    'gba': GBAMapper,
    'gb': GBMapper,
    'gbc': GBMapper,
}

def get_mapper(system: str) -> SystemMapper:
    """Get the input mapper for a system."""
    system_lower = system.lower()
    if system_lower not in SYSTEM_MAPPERS:
        raise ValueError(f"Unsupported system: {system}. Supported: {list(SYSTEM_MAPPERS.keys())}")
    return SYSTEM_MAPPERS[system_lower]()

__all__ = ['SystemMapper', 'get_mapper', 'SYSTEM_MAPPERS']

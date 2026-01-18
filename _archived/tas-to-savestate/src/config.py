"""
Configuration handling for TAS-to-SaveState tool.
"""
import yaml
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional


@dataclass
class TargetFrame:
    """A target frame/timestamp where we want to capture a save state."""
    name: str
    frame: Optional[int] = None
    timestamp: Optional[str] = None
    description: str = ""

    def get_frame(self, fps: float) -> int:
        """Get the frame number, converting timestamp if needed."""
        if self.frame is not None:
            return self.frame

        if self.timestamp is None:
            raise ValueError(f"Target '{self.name}' has neither frame nor timestamp")

        # Parse timestamp
        parts = self.timestamp.split(':')
        if len(parts) == 1:
            total_seconds = float(parts[0])
        elif len(parts) == 2:
            minutes, seconds = float(parts[0]), float(parts[1])
            total_seconds = minutes * 60 + seconds
        elif len(parts) == 3:
            hours, minutes, seconds = float(parts[0]), float(parts[1]), float(parts[2])
            total_seconds = hours * 3600 + minutes * 60 + seconds
        else:
            raise ValueError(f"Invalid timestamp format: {self.timestamp}")

        return int(total_seconds * fps)


@dataclass
class GameConfig:
    """Configuration for a game's TAS extraction."""
    name: str
    system: str
    rom: str
    tas: str
    fps: Optional[float] = None
    core: Optional[str] = None

    def get_fps(self) -> float:
        """Get FPS, using system default if not specified."""
        if self.fps is not None:
            return self.fps

        # System default FPS values
        defaults = {
            'nes': 60.0988,
            'snes': 60.0988,
            'genesis': 59.922743,
            'megadrive': 59.922743,
            'gba': 59.7275,
            'gb': 59.7275,
            'gbc': 59.7275,
            'n64': 60.0,
            'psx': 59.94,
        }
        return defaults.get(self.system.lower(), 60.0)


@dataclass
class ExtractionConfig:
    """Full configuration for a TAS extraction job."""
    game: GameConfig
    targets: list[TargetFrame] = field(default_factory=list)
    output_dir: str = "output"

    @classmethod
    def from_yaml(cls, yaml_path: str | Path) -> 'ExtractionConfig':
        """Load configuration from a YAML file."""
        path = Path(yaml_path)
        if not path.exists():
            raise FileNotFoundError(f"Config file not found: {path}")

        with open(path, 'r') as f:
            data = yaml.safe_load(f)

        # Parse game config
        game_data = data.get('game', {})
        game = GameConfig(
            name=game_data.get('name', 'Unknown'),
            system=game_data.get('system', 'nes'),
            rom=game_data.get('rom', ''),
            tas=game_data.get('tas', ''),
            fps=game_data.get('fps'),
            core=game_data.get('core'),
        )

        # Parse targets
        targets = []
        for target_data in data.get('targets', []):
            target = TargetFrame(
                name=target_data.get('name', 'unnamed'),
                frame=target_data.get('frame'),
                timestamp=target_data.get('timestamp'),
                description=target_data.get('description', ''),
            )
            targets.append(target)

        return cls(
            game=game,
            targets=targets,
            output_dir=data.get('output_dir', 'output'),
        )

    def get_sorted_targets(self) -> list[tuple[int, TargetFrame]]:
        """Get targets sorted by frame number."""
        fps = self.game.get_fps()
        targets_with_frames = [(t.get_frame(fps), t) for t in self.targets]
        return sorted(targets_with_frames, key=lambda x: x[0])


# Default core filenames for each system
SYSTEM_CORES = {
    'nes': 'fceumm_libretro',
    'snes': 'snes9x_libretro',
    'genesis': 'genesis_plus_gx_libretro',
    'megadrive': 'genesis_plus_gx_libretro',
    'gba': 'mgba_libretro',
    'gb': 'gambatte_libretro',
    'gbc': 'gambatte_libretro',
    'n64': 'mupen64plus_next_libretro',
    'psx': 'pcsx_rearmed_libretro',
}


def get_core_path(system: str, cores_dir: Path, core_override: Optional[str] = None) -> Path:
    """
    Get the path to the libretro core for a system.

    Args:
        system: System name (e.g., 'nes', 'snes')
        cores_dir: Directory containing cores
        core_override: Optional specific core name to use

    Returns:
        Path to the core file
    """
    import platform

    # Determine file extension based on platform
    ext = {
        'Windows': '.dll',
        'Linux': '.so',
        'Darwin': '.dylib',
    }.get(platform.system(), '.so')

    # Get core name
    if core_override:
        core_name = core_override
    else:
        core_name = SYSTEM_CORES.get(system.lower())
        if not core_name:
            raise ValueError(f"No default core for system: {system}")

    # Try with and without _libretro suffix
    candidates = [
        cores_dir / f"{core_name}{ext}",
        cores_dir / f"{core_name}_libretro{ext}",
        cores_dir / core_name / f"{core_name}{ext}",
    ]

    for candidate in candidates:
        if candidate.exists():
            return candidate

    raise FileNotFoundError(
        f"Core not found for {system}. Tried: {[str(c) for c in candidates]}\n"
        f"Download the core from RetroArch and place in {cores_dir}"
    )

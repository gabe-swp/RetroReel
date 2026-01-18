"""
BK2 Parser - Extract inputs from BizHawk TAS files.

BK2 format is a ZIP archive containing:
- Header (metadata)
- Input Log.txt (frame-by-frame inputs)
- SyncSettings.json (emulator settings)
- Comments (optional)
- Subtitles (optional)
- CoreState (optional savestate for anchored movies)
"""
import json
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterator, Optional

from .systems import get_mapper
from .systems.base import FrameInput, SystemMapper


@dataclass
class BK2Header:
    """Parsed BK2 header metadata."""
    movie_version: str = ""
    author: str = ""
    emulation_version: str = ""
    platform: str = ""
    game_name: str = ""
    sha1: str = ""
    core: str = ""
    rerecord_count: int = 0
    extra: dict = field(default_factory=dict)

    @classmethod
    def from_text(cls, text: str) -> 'BK2Header':
        """Parse header from Header file content."""
        header = cls()
        for line in text.strip().split('\n'):
            if ' ' not in line:
                continue
            key, value = line.split(' ', 1)
            key_lower = key.lower()

            if key_lower == 'movieversion':
                header.movie_version = value
            elif key_lower == 'author':
                header.author = value
            elif key_lower == 'emulationversion':
                header.emulation_version = value
            elif key_lower == 'platform':
                header.platform = value
            elif key_lower == 'gamename':
                header.game_name = value
            elif key_lower == 'sha1':
                header.sha1 = value
            elif key_lower == 'core':
                header.core = value
            elif key_lower == 'rerecordcount':
                header.rerecord_count = int(value) if value.isdigit() else 0
            else:
                header.extra[key] = value

        return header


@dataclass
class BK2SyncSettings:
    """Parsed sync settings (core configuration)."""
    settings: dict = field(default_factory=dict)

    @classmethod
    def from_json(cls, text: str) -> 'BK2SyncSettings':
        """Parse from JSON content."""
        try:
            data = json.loads(text)
            return cls(settings=data)
        except json.JSONDecodeError:
            return cls()


@dataclass
class BK2Movie:
    """Represents a parsed BK2 TAS file."""
    path: Path
    header: BK2Header
    sync_settings: BK2SyncSettings
    log_key: str
    input_lines: list[str]
    has_core_state: bool = False

    @property
    def frame_count(self) -> int:
        """Total number of input frames."""
        return len(self.input_lines)

    @property
    def system(self) -> str:
        """Get system from platform header."""
        # BizHawk platform names -> our system names
        platform_map = {
            'nes': 'nes',
            'snes': 'snes',
            'gen': 'genesis',
            'genesis': 'genesis',
            'sms': 'sms',
            'gg': 'gg',
            'gb': 'gb',
            'gbc': 'gbc',
            'gba': 'gba',
            'n64': 'n64',
            'psx': 'psx',
            'pce': 'pce',
            'a26': 'atari2600',
        }
        platform_lower = self.header.platform.lower()
        return platform_map.get(platform_lower, platform_lower)


class BK2Parser:
    """Parser for BizHawk BK2 TAS files."""

    def __init__(self, bk2_path: str | Path):
        self.path = Path(bk2_path)
        if not self.path.exists():
            raise FileNotFoundError(f"BK2 file not found: {self.path}")
        if not self.path.suffix.lower() == '.bk2':
            raise ValueError(f"Expected .bk2 file, got: {self.path.suffix}")

    def parse(self) -> BK2Movie:
        """Parse the BK2 file and return a BK2Movie object."""
        with zipfile.ZipFile(self.path, 'r') as zf:
            # List contents
            names = zf.namelist()

            # Parse Header
            header = BK2Header()
            if 'Header' in names:
                header_text = zf.read('Header').decode('utf-8')
                header = BK2Header.from_text(header_text)

            # Parse SyncSettings
            sync_settings = BK2SyncSettings()
            if 'SyncSettings.json' in names:
                sync_text = zf.read('SyncSettings.json').decode('utf-8')
                sync_settings = BK2SyncSettings.from_json(sync_text)

            # Parse Input Log
            log_key = ""
            input_lines = []
            if 'Input Log.txt' in names:
                input_text = zf.read('Input Log.txt').decode('utf-8')
                lines = input_text.strip().split('\n')

                for line in lines:
                    line = line.strip()
                    if line.startswith('LogKey:'):
                        log_key = line[7:]  # Remove 'LogKey:' prefix
                    elif line.startswith('['):
                        # Skip section headers like [Input]
                        continue
                    elif line.startswith('|'):
                        input_lines.append(line)

            # Check for CoreState (savestate anchor)
            has_core_state = 'CoreState' in names

            return BK2Movie(
                path=self.path,
                header=header,
                sync_settings=sync_settings,
                log_key=log_key,
                input_lines=input_lines,
                has_core_state=has_core_state,
            )

    def get_inputs(
        self,
        movie: BK2Movie,
        mapper: Optional[SystemMapper] = None
    ) -> Iterator[FrameInput]:
        """
        Yield FrameInput objects for each frame in the movie.

        Args:
            movie: Parsed BK2Movie
            mapper: Optional system mapper. If None, auto-detect from movie.
        """
        if mapper is None:
            mapper = get_mapper(movie.system)

        for line in movie.input_lines:
            frame_input = mapper.parse_input_line(line)
            if frame_input is not None:
                yield frame_input

    def get_input_at_frame(
        self,
        movie: BK2Movie,
        frame: int,
        mapper: Optional[SystemMapper] = None
    ) -> Optional[FrameInput]:
        """Get input for a specific frame."""
        if frame < 0 or frame >= len(movie.input_lines):
            return None

        if mapper is None:
            mapper = get_mapper(movie.system)

        return mapper.parse_input_line(movie.input_lines[frame])


def parse_bk2(bk2_path: str | Path) -> BK2Movie:
    """Convenience function to parse a BK2 file."""
    parser = BK2Parser(bk2_path)
    return parser.parse()

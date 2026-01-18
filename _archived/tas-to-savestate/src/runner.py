"""
Libretro Core Runner - Execute cores and capture save states.

This module handles:
1. Loading libretro cores
2. Running frames with injected inputs
3. Capturing save states at target frames

Note: This uses the libretro-py library for core interaction.
If libretro-py is not available, a fallback ctypes implementation is used.
"""
import ctypes
from ctypes import CFUNCTYPE, POINTER, c_bool, c_char_p, c_double, c_int16, c_int32, c_size_t, c_uint, c_uint32, c_void_p
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional
import struct

from .bk2_parser import BK2Movie, BK2Parser
from .config import ExtractionConfig, get_core_path
from .systems import get_mapper
from .systems.base import FrameInput


# Libretro constants
RETRO_DEVICE_JOYPAD = 1
RETRO_DEVICE_ID_JOYPAD_MASK = 256

# Libretro environment commands
RETRO_ENVIRONMENT_SET_PIXEL_FORMAT = 10
RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY = 9
RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY = 31
RETRO_ENVIRONMENT_GET_LOG_INTERFACE = 27
RETRO_ENVIRONMENT_GET_CORE_OPTIONS_VERSION = 52
RETRO_ENVIRONMENT_SET_VARIABLES = 16
RETRO_ENVIRONMENT_GET_VARIABLE = 15


@dataclass
class ExtractedState:
    """A captured save state."""
    name: str
    frame: int
    data: bytes
    description: str = ""


class MinimalLibretroRunner:
    """
    Minimal libretro frontend for running cores headlessly.

    This doesn't render video or play audio - it just runs the core
    and captures save states.
    """

    def __init__(self, core_path: Path, rom_path: Path):
        self.core_path = core_path
        self.rom_path = rom_path
        self._core = None
        self._rom_data: Optional[bytes] = None
        self._current_input: dict[int, bool] = {}
        self._frame_count = 0

        # Callback storage (prevent garbage collection)
        self._callbacks = {}

    def _setup_callbacks(self):
        """Set up libretro callback functions."""
        # Environment callback
        ENVIRONMENT_CB = CFUNCTYPE(c_bool, c_uint, c_void_p)

        def environment_cb(cmd: int, data) -> bool:
            if cmd == RETRO_ENVIRONMENT_SET_PIXEL_FORMAT:
                return True
            elif cmd == RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
                if data:
                    path = str(self.core_path.parent).encode('utf-8')
                    ctypes.memmove(data, ctypes.addressof(ctypes.create_string_buffer(path)), len(path) + 1)
                return True
            elif cmd == RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
                if data:
                    path = str(self.core_path.parent).encode('utf-8')
                    ctypes.memmove(data, ctypes.addressof(ctypes.create_string_buffer(path)), len(path) + 1)
                return True
            elif cmd == RETRO_ENVIRONMENT_GET_LOG_INTERFACE:
                return False  # We don't need logging
            elif cmd == RETRO_ENVIRONMENT_GET_CORE_OPTIONS_VERSION:
                if data:
                    ctypes.cast(data, POINTER(c_uint))[0] = 0
                return True
            return False

        self._callbacks['environment'] = ENVIRONMENT_CB(environment_cb)

        # Video refresh callback (we don't render, just count frames)
        VIDEO_REFRESH_CB = CFUNCTYPE(None, c_void_p, c_uint, c_uint, c_size_t)

        def video_refresh_cb(data, width, height, pitch):
            pass  # Ignore video output

        self._callbacks['video_refresh'] = VIDEO_REFRESH_CB(video_refresh_cb)

        # Audio callbacks (ignore audio)
        AUDIO_SAMPLE_CB = CFUNCTYPE(None, c_int16, c_int16)
        AUDIO_SAMPLE_BATCH_CB = CFUNCTYPE(c_size_t, POINTER(c_int16), c_size_t)

        def audio_sample_cb(left, right):
            pass

        def audio_sample_batch_cb(data, frames):
            return frames

        self._callbacks['audio_sample'] = AUDIO_SAMPLE_CB(audio_sample_cb)
        self._callbacks['audio_sample_batch'] = AUDIO_SAMPLE_BATCH_CB(audio_sample_batch_cb)

        # Input callbacks
        INPUT_POLL_CB = CFUNCTYPE(None)
        INPUT_STATE_CB = CFUNCTYPE(c_int16, c_uint, c_uint, c_uint, c_uint)

        def input_poll_cb():
            pass  # Input is set externally

        def input_state_cb(port, device, index, id):
            if port != 0 or device != RETRO_DEVICE_JOYPAD:
                return 0
            return 1 if self._current_input.get(id, False) else 0

        self._callbacks['input_poll'] = INPUT_POLL_CB(input_poll_cb)
        self._callbacks['input_state'] = INPUT_STATE_CB(input_state_cb)

    def load(self) -> bool:
        """Load the core and ROM."""
        # Load the shared library
        try:
            self._core = ctypes.CDLL(str(self.core_path))
        except OSError as e:
            raise RuntimeError(f"Failed to load core: {e}")

        # Set up callbacks
        self._setup_callbacks()

        # Set callbacks on the core
        self._core.retro_set_environment(self._callbacks['environment'])
        self._core.retro_set_video_refresh(self._callbacks['video_refresh'])
        self._core.retro_set_audio_sample(self._callbacks['audio_sample'])
        self._core.retro_set_audio_sample_batch(self._callbacks['audio_sample_batch'])
        self._core.retro_set_input_poll(self._callbacks['input_poll'])
        self._core.retro_set_input_state(self._callbacks['input_state'])

        # Initialize the core
        self._core.retro_init()

        # Load ROM
        with open(self.rom_path, 'rb') as f:
            self._rom_data = f.read()

        # Create game info structure
        class RetroGameInfo(ctypes.Structure):
            _fields_ = [
                ('path', c_char_p),
                ('data', c_void_p),
                ('size', c_size_t),
                ('meta', c_char_p),
            ]

        game_info = RetroGameInfo()
        game_info.path = str(self.rom_path).encode('utf-8')
        game_info.data = ctypes.cast(self._rom_data, c_void_p)
        game_info.size = len(self._rom_data)
        game_info.meta = None

        # Load the game
        self._core.retro_load_game.argtypes = [POINTER(RetroGameInfo)]
        self._core.retro_load_game.restype = c_bool

        if not self._core.retro_load_game(ctypes.byref(game_info)):
            raise RuntimeError("Failed to load ROM")

        return True

    def set_input(self, frame_input: FrameInput):
        """Set the current input state."""
        self._current_input = frame_input.buttons.copy()

    def run_frame(self):
        """Run a single frame."""
        self._core.retro_run()
        self._frame_count += 1

    def serialize_size(self) -> int:
        """Get the size needed for serialization."""
        self._core.retro_serialize_size.restype = c_size_t
        return self._core.retro_serialize_size()

    def serialize(self) -> Optional[bytes]:
        """Serialize the current state."""
        size = self.serialize_size()
        if size == 0:
            return None

        buffer = ctypes.create_string_buffer(size)

        self._core.retro_serialize.argtypes = [c_void_p, c_size_t]
        self._core.retro_serialize.restype = c_bool

        if self._core.retro_serialize(buffer, size):
            return bytes(buffer)
        return None

    def unload(self):
        """Unload the core and clean up."""
        if self._core:
            self._core.retro_unload_game()
            self._core.retro_deinit()
            self._core = None
        self._rom_data = None

    @property
    def frame_count(self) -> int:
        return self._frame_count


class TASExtractor:
    """
    Main class for extracting save states from TAS files.
    """

    def __init__(
        self,
        config: ExtractionConfig,
        cores_dir: Path,
        roms_dir: Path,
        tas_dir: Path,
        output_dir: Path,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ):
        self.config = config
        self.cores_dir = cores_dir
        self.roms_dir = roms_dir
        self.tas_dir = tas_dir
        self.output_dir = output_dir
        self.progress_callback = progress_callback

    def _report_progress(self, current: int, total: int, message: str):
        """Report progress if callback is set."""
        if self.progress_callback:
            self.progress_callback(current, total, message)
        else:
            pct = (current / total * 100) if total > 0 else 0
            print(f"[{pct:5.1f}%] {message}")

    def extract(self) -> list[ExtractedState]:
        """
        Run the extraction process.

        Returns:
            List of extracted save states
        """
        game = self.config.game

        # Resolve paths
        core_path = get_core_path(game.system, self.cores_dir, game.core)
        rom_path = self.roms_dir / game.rom
        tas_path = self.tas_dir / game.tas

        if not rom_path.exists():
            raise FileNotFoundError(f"ROM not found: {rom_path}")
        if not tas_path.exists():
            raise FileNotFoundError(f"TAS file not found: {tas_path}")

        # Parse TAS file
        self._report_progress(0, 100, f"Parsing TAS file: {game.tas}")
        parser = BK2Parser(tas_path)
        movie = parser.parse()

        # Get sorted targets
        targets = self.config.get_sorted_targets()
        if not targets:
            raise ValueError("No extraction targets defined in config")

        max_frame = max(frame for frame, _ in targets)
        if max_frame >= movie.frame_count:
            raise ValueError(
                f"Target frame {max_frame} exceeds movie length ({movie.frame_count} frames)"
            )

        # Get input mapper
        mapper = get_mapper(movie.system)

        # Create output directory
        game_output_dir = self.output_dir / game.name.replace(' ', '_').lower()
        game_output_dir.mkdir(parents=True, exist_ok=True)

        # Initialize runner
        self._report_progress(5, 100, f"Loading core: {core_path.name}")
        runner = MinimalLibretroRunner(core_path, rom_path)
        runner.load()

        extracted_states: list[ExtractedState] = []
        target_index = 0

        try:
            # Run through the movie
            total_frames = max_frame + 1
            for frame_num in range(total_frames):
                # Get input for this frame
                frame_input = parser.get_input_at_frame(movie, frame_num, mapper)
                if frame_input:
                    runner.set_input(frame_input)

                # Run the frame
                runner.run_frame()

                # Check if we hit a target
                while target_index < len(targets):
                    target_frame, target = targets[target_index]
                    if frame_num == target_frame:
                        # Capture state
                        state_data = runner.serialize()
                        if state_data:
                            extracted = ExtractedState(
                                name=target.name,
                                frame=frame_num,
                                data=state_data,
                                description=target.description,
                            )
                            extracted_states.append(extracted)

                            # Save to file
                            state_path = game_output_dir / f"{target.name}.state"
                            with open(state_path, 'wb') as f:
                                f.write(state_data)

                            self._report_progress(
                                5 + int(90 * frame_num / total_frames),
                                100,
                                f"Captured: {target.name} at frame {frame_num}"
                            )

                        target_index += 1
                    else:
                        break

                # Progress update every 1000 frames
                if frame_num % 1000 == 0:
                    self._report_progress(
                        5 + int(90 * frame_num / total_frames),
                        100,
                        f"Processing frame {frame_num}/{total_frames}"
                    )

        finally:
            runner.unload()

        self._report_progress(100, 100, f"Extraction complete. {len(extracted_states)} states saved.")
        return extracted_states


def extract_states(
    config_path: Path,
    cores_dir: Path,
    roms_dir: Path,
    tas_dir: Path,
    output_dir: Path,
    progress_callback: Optional[Callable[[int, int, str], None]] = None,
) -> list[ExtractedState]:
    """
    Convenience function to extract states from a config file.
    """
    config = ExtractionConfig.from_yaml(config_path)
    extractor = TASExtractor(
        config=config,
        cores_dir=cores_dir,
        roms_dir=roms_dir,
        tas_dir=tas_dir,
        output_dir=output_dir,
        progress_callback=progress_callback,
    )
    return extractor.extract()

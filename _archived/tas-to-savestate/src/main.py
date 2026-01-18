"""
TAS-to-SaveState CLI Tool

Usage:
    python -m src.main extract --config configs/game.yaml
    python -m src.main info --tas path/to/movie.bk2
    python -m src.main list-systems
"""
import sys
from pathlib import Path

try:
    import click
    HAS_CLICK = True
except ImportError:
    HAS_CLICK = False

from .bk2_parser import parse_bk2, BK2Parser
from .config import ExtractionConfig, SYSTEM_CORES
from .runner import extract_states, TASExtractor
from .systems import SYSTEM_MAPPERS


# Determine base directory (where this tool is installed)
BASE_DIR = Path(__file__).parent.parent
CORES_DIR = BASE_DIR / 'cores'
ROMS_DIR = BASE_DIR / 'roms'
TAS_DIR = BASE_DIR / 'tas'
OUTPUT_DIR = BASE_DIR / 'output'


def print_progress(current: int, total: int, message: str):
    """Simple progress printer."""
    bar_width = 40
    filled = int(bar_width * current / total) if total > 0 else 0
    bar = '=' * filled + '-' * (bar_width - filled)
    print(f"\r[{bar}] {current:3d}% | {message}", end='', flush=True)
    if current >= total:
        print()  # Newline at end


if HAS_CLICK:
    @click.group()
    def cli():
        """TAS-to-SaveState: Extract EmulatorJS save states from TAS files."""
        pass

    @cli.command()
    @click.option('--config', '-c', required=True, type=click.Path(exists=True),
                  help='Path to YAML config file')
    @click.option('--cores-dir', type=click.Path(), default=str(CORES_DIR),
                  help='Directory containing libretro cores')
    @click.option('--roms-dir', type=click.Path(), default=str(ROMS_DIR),
                  help='Directory containing ROM files')
    @click.option('--tas-dir', type=click.Path(), default=str(TAS_DIR),
                  help='Directory containing TAS (.bk2) files')
    @click.option('--output-dir', '-o', type=click.Path(), default=str(OUTPUT_DIR),
                  help='Output directory for save states')
    @click.option('--quiet', '-q', is_flag=True, help='Suppress progress output')
    def extract(config, cores_dir, roms_dir, tas_dir, output_dir, quiet):
        """Extract save states from a TAS file based on config."""
        try:
            progress_cb = None if quiet else print_progress
            states = extract_states(
                config_path=Path(config),
                cores_dir=Path(cores_dir),
                roms_dir=Path(roms_dir),
                tas_dir=Path(tas_dir),
                output_dir=Path(output_dir),
                progress_callback=progress_cb,
            )
            click.echo(f"\nExtracted {len(states)} save states:")
            for state in states:
                click.echo(f"  - {state.name} (frame {state.frame}, {len(state.data)} bytes)")

        except FileNotFoundError as e:
            click.echo(f"Error: {e}", err=True)
            sys.exit(1)
        except Exception as e:
            click.echo(f"Error: {e}", err=True)
            sys.exit(1)

    @cli.command()
    @click.argument('tas_path', type=click.Path(exists=True))
    def info(tas_path):
        """Show information about a TAS (.bk2) file."""
        try:
            movie = parse_bk2(tas_path)

            click.echo(f"TAS File: {movie.path.name}")
            click.echo(f"  Platform: {movie.header.platform}")
            click.echo(f"  Game: {movie.header.game_name}")
            click.echo(f"  Author: {movie.header.author}")
            click.echo(f"  Core: {movie.header.core}")
            click.echo(f"  Frames: {movie.frame_count}")
            click.echo(f"  Rerecords: {movie.header.rerecord_count}")
            click.echo(f"  Has CoreState: {movie.has_core_state}")

            if movie.log_key:
                click.echo(f"  Log Key: {movie.log_key[:80]}...")

            # Estimate duration
            fps_map = {
                'nes': 60.0988, 'snes': 60.0988, 'gb': 59.7275,
                'gbc': 59.7275, 'gba': 59.7275, 'gen': 59.922,
                'genesis': 59.922, 'n64': 60.0, 'psx': 59.94,
            }
            fps = fps_map.get(movie.system, 60.0)
            duration_sec = movie.frame_count / fps
            minutes = int(duration_sec // 60)
            seconds = duration_sec % 60
            click.echo(f"  Duration: ~{minutes}:{seconds:05.2f} ({fps:.2f} fps)")

        except Exception as e:
            click.echo(f"Error: {e}", err=True)
            sys.exit(1)

    @cli.command('list-systems')
    def list_systems():
        """List supported systems and their default cores."""
        click.echo("Supported Systems:\n")
        click.echo(f"{'System':<12} {'Core':<30} {'Mapper'}")
        click.echo("-" * 60)
        for system, core in SYSTEM_CORES.items():
            has_mapper = 'Yes' if system in SYSTEM_MAPPERS else 'No'
            click.echo(f"{system:<12} {core:<30} {has_mapper}")

    @cli.command('create-config')
    @click.argument('output_path', type=click.Path())
    @click.option('--game', '-g', default='My Game', help='Game name')
    @click.option('--system', '-s', default='nes', help='System (nes, snes, genesis, etc.)')
    @click.option('--rom', '-r', default='game.rom', help='ROM filename')
    @click.option('--tas', '-t', default='game.bk2', help='TAS filename')
    def create_config(output_path, game, system, rom, tas):
        """Create a template config file."""
        template = f"""# TAS-to-SaveState Configuration
# Generated template - edit as needed

game:
  name: "{game}"
  system: {system}
  rom: "{rom}"
  tas: "{tas}"
  # fps: 60.0988  # Uncomment to override default FPS
  # core: fceumm_libretro  # Uncomment to specify core

# Target frames/timestamps to capture
# Use either 'frame' (exact frame number) or 'timestamp' (MM:SS format)
targets:
  - name: "level_1_start"
    timestamp: "0:30"
    description: "Beginning of first level"

  - name: "first_boss"
    timestamp: "5:00"
    description: "First boss encounter"

  - name: "secret_area"
    frame: 18000
    description: "Hidden secret area"

# Output directory (relative to tool directory)
output_dir: "output"
"""
        with open(output_path, 'w') as f:
            f.write(template)
        click.echo(f"Created config template: {output_path}")

    def main():
        cli()

else:
    # Fallback without click
    def main():
        import argparse

        parser = argparse.ArgumentParser(description='TAS-to-SaveState Tool')
        subparsers = parser.add_subparsers(dest='command', help='Commands')

        # Extract command
        extract_parser = subparsers.add_parser('extract', help='Extract save states')
        extract_parser.add_argument('--config', '-c', required=True, help='Config file path')
        extract_parser.add_argument('--cores-dir', default=str(CORES_DIR))
        extract_parser.add_argument('--roms-dir', default=str(ROMS_DIR))
        extract_parser.add_argument('--tas-dir', default=str(TAS_DIR))
        extract_parser.add_argument('--output-dir', '-o', default=str(OUTPUT_DIR))

        # Info command
        info_parser = subparsers.add_parser('info', help='Show TAS file info')
        info_parser.add_argument('tas_path', help='Path to .bk2 file')

        # List systems command
        subparsers.add_parser('list-systems', help='List supported systems')

        args = parser.parse_args()

        if args.command == 'extract':
            try:
                states = extract_states(
                    config_path=Path(args.config),
                    cores_dir=Path(args.cores_dir),
                    roms_dir=Path(args.roms_dir),
                    tas_dir=Path(args.tas_dir),
                    output_dir=Path(args.output_dir),
                    progress_callback=print_progress,
                )
                print(f"\nExtracted {len(states)} save states")
            except Exception as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(1)

        elif args.command == 'info':
            try:
                movie = parse_bk2(args.tas_path)
                print(f"TAS File: {movie.path.name}")
                print(f"  Platform: {movie.header.platform}")
                print(f"  Game: {movie.header.game_name}")
                print(f"  Frames: {movie.frame_count}")
            except Exception as e:
                print(f"Error: {e}", file=sys.stderr)
                sys.exit(1)

        elif args.command == 'list-systems':
            print("Supported Systems:")
            for system, core in SYSTEM_CORES.items():
                print(f"  {system}: {core}")

        else:
            parser.print_help()


if __name__ == '__main__':
    main()

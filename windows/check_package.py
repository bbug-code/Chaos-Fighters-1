"""Exercise the shipped installer without changing the test computer's apps."""
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from build import DIST, INSTALLER, PACKAGE


# Dot-source only after the package check. Simulate shortcut creation so tests
# never write to the Desktop or Start menu on a developer's PC.
CHECK = r"""
$ErrorActionPreference = 'Stop'
. $env:ARENA_TEST_INSTALLER -VerifyOnly
$root = $env:ARENA_TEST_ROOT
$zip = Join-Path $root 'Renamed Windows package.zip'
$extracted = Join-Path $root 'Expanded game'
$stage = Join-Path $root 'Staging'
$arm = Join-Path $root 'Stage arm'
$live = Join-Path $root 'Game'

Read-ArenaPackage -Source $zip -Destination $stage -Arch x64
Read-ArenaPackage -Source $extracted -Destination $arm -Arch arm64
if (!(Test-ArenaCurrent $stage x64) -or !(Test-ArenaCurrent $arm arm64)) { throw 'Wrong staged contents' }
if (Test-ArenaCurrent $stage arm64) { throw 'Wrong architecture accepted' }
if (Test-Path -LiteralPath (Join-Path $stage 'runtime/arm64')) { throw 'Unused runtime included' }

function New-ArenaShortcuts { param($Root,$Browser) }
[IO.File]::WriteAllText((Join-Path $stage '.gladiator-arena'), 'Gladiator Arena')
Publish-Arena $root $stage 'fixture' x64
if (!(Test-ArenaCurrent $live x64)) { throw 'First install failed' }
Publish-Arena $root $arm 'fixture' x64
if ([IO.Directory]::GetDirectories($root,'Previous-*').Length) { throw 'Reinstall kept duplicate backup' }

function New-ArenaShortcuts { throw 'test shortcut error' }
try {
    Publish-Arena $root $arm 'fixture' arm64
    throw 'Shortcut failure was ignored'
} catch {
    if ($_.Exception.Message -ne 'test shortcut error') { throw }
}
if (!(Test-ArenaCurrent $live x64)) { throw 'Rollback failed' }
function New-ArenaShortcuts { param($Root,$Browser) }
[IO.File]::WriteAllText((Join-Path $arm '.gladiator-arena'), 'Gladiator Arena')
Publish-Arena $root $arm 'fixture' arm64
if (!(Test-ArenaCurrent $live arm64)) { throw 'Update failed' }
if ([IO.Directory]::GetDirectories($root,'Previous-*').Length -ne 1) { throw 'Missing prior install' }

function Find-ArenaBrowser { return $null }
$Offline = $true
try {
    Resolve-ArenaBrowser
    throw 'Missing browser was ignored'
} catch {
    if ($_.Exception.Message -notmatch 'offline mode') { throw }
}
Write-Host 'Staging, architecture, reinstall, upgrade, rollback and offline browser checks passed.'
"""


def run():
    shell = shutil.which('pwsh') or shutil.which('powershell.exe')
    if not shell:
        raise RuntimeError('PowerShell required for installer checks')
    ps = [shell, '-NoProfile', '-NonInteractive']
    installer = DIST / INSTALLER
    with TemporaryDirectory(prefix='Arena test ') as directory:
        root = Path(directory)
        extracted = root / 'Expanded game'
        renamed = root / 'Renamed Windows package.zip'
        shutil.copyfile(DIST / PACKAGE, renamed)
        with ZipFile(renamed) as package:
            if [name for name in package.namelist() if name.endswith('.ps1')] != [INSTALLER]:
                raise RuntimeError('Expected exactly one installer')
            if package.read(INSTALLER) != installer.read_bytes():
                raise RuntimeError('Standalone script differs from packaged installer')
            package.extractall(extracted)
        subprocess.run(ps + ['-File', str(extracted / INSTALLER), '-VerifyOnly'], check=True)
        subprocess.run(ps + ['-File', str(installer), '-VerifyOnly', '-PackagePath', str(renamed)], check=True)
        env = dict(os.environ, ARENA_TEST_INSTALLER=str(installer), ARENA_TEST_ROOT=str(root))
        subprocess.run(ps + ['-Command', CHECK], check=True, env=env)
        app = root / 'Game'
        # Run the actual game from staged files, without node_modules or the source tree.
        subprocess.run(['node', 'server/arena.cjs', '--check'], cwd=app, check=True)
        subprocess.run(['node', '--test', *map(str, (app / 'test').glob('*.test.cjs'))],
                       cwd=app, check=True)
        broken = extracted / 'app/controller/pad.js'
        data = broken.read_bytes()
        broken.write_bytes(bytes([data[0] ^ 1]) + data[1:])
        result = subprocess.run(ps + ['-File', str(extracted / INSTALLER), '-VerifyOnly'],
                                text=True, capture_output=True)
        if not result.returncode or 'Checksum mismatch' not in result.stderr:
            raise RuntimeError('Modified file was not rejected as expected: ' + result.stderr[:500])
        print('Modified package rejected. All package checks passed.')


if __name__ == '__main__':
    run()

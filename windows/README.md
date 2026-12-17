# Windows release

From the Gladiator Arena directory, run the following with Python 3.9 or later.

```sh
python3 windows/build.py
python3 -B windows/check_package.py
```

Distribute **dist/Gladiator-Arena-Windows.zip**. It contains the installer, setup guide, game, controller, libraries, licenses and Windows runtimes. The same installer is also available as **dist/Install-GladiatorArena.ps1** for installing from a ZIP without extracting it first. Use the script and ZIP from the same build. Publish **dist/Gladiator-Arena-Windows.zip.sha256** separately if recipients want a file integrity check. The release is unsigned.

The build uses no npm registry or third-party Python packages. To update Node.js, set `NODE` in `build.py` and refresh both archive and executable hashes from that release's [official checksums](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt). The builder caches verified archives in `dist/cache`. Use `--offline` for subsequent builds. For changes to the game dependencies, refresh the existing vendor directory first as described in the main README.

The builder fills the embedded file list in `Install-GladiatorArena.ps1.in` with the sizes and SHA-256 digests of the approved payload. The installer reads those paths only. It stages one runtime and the game together under the current user's local Programs folder. It checks the server on loopback before replacing an existing installation. A repeat installation of an unchanged copy refreshes shortcuts without keeping a duplicate backup.

## Testing

The package test uses PowerShell and the host's Node.js 22 or newer. It requires permission to bind local test ports. It checks the ZIP and expanded files, stages each architecture, exercises upgrades and rollback with simulated shortcuts, runs the full game test suite, and rejects a damaged controller script. It does not install a browser or modify a Windows profile.

For a native release check on a Windows PC with an existing browser, use a test account with the matching standalone script and ZIP in the current folder.

```powershell
.\Install-GladiatorArena.ps1 -VerifyOnly
.\Install-GladiatorArena.ps1 -Offline -NoLaunch
$game = Join-Path $env:LOCALAPPDATA 'Programs\Gladiator Arena\Game'
& "$game\runtime\node.exe" "$game\server\arena.cjs" --check
```

Open the Start menu shortcut. Verify that the browser displays the mode selector and that a phone can join over a trusted private network. Stop the server with Ctrl+C before testing the Desktop shortcut or rerunning installation. Test the WinGet fallback separately on a connected test PC without a supported browser.

#Requires -Version 5.1
<#
.SYNOPSIS
Installs Gladiator Arena for the current Windows user.
.DESCRIPTION
Run from an extracted package, or place this file beside Gladiator-Arena-Windows.zip.
The package contains the game, its libraries and native Node.js for x64 and ARM64.
.PARAMETER PackagePath
Path to the matching Windows ZIP or its extracted directory.
.PARAMETER Offline
Never request an installation from WinGet if a browser is missing.
.PARAMETER VerifyOnly
Check all packaged files, including both runtimes, without installing or launching.
.PARAMETER NoLaunch
Install and create shortcuts without starting a match.
#>
[CmdletBinding()]
param(
    [string]$PackagePath,
    [switch]$Offline,
    [switch]$VerifyOnly,
    [switch]$NoLaunch
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$nodeVersion = '@NODE@'
# Generated from the exact release files. Never extract an archive-supplied path.
$catalog = ConvertFrom-Json -InputObject @'
@FILES@
'@

function Get-ArenaArchitecture {
    if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
        throw 'Installation requires Windows. Use -VerifyOnly to check a package on another OS.'
    }
    $build = Get-ItemPropertyValue -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name CurrentBuildNumber
    if ([int]$build -lt 10240) { throw 'Gladiator Arena requires Windows 10 or 11.' }
    # The native architecture can differ from that of a 32-bit PowerShell window.
    $native = Get-ItemPropertyValue -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment' -Name PROCESSOR_ARCHITECTURE -ErrorAction SilentlyContinue
    if (!$native) { $native = $env:PROCESSOR_ARCHITEW6432 }
    if (!$native) { $native = $env:PROCESSOR_ARCHITECTURE }
    switch ($native) {
        'AMD64' { return 'x64' }
        'ARM64' { return 'arm64' }
        default { throw "Unsupported Windows processor ($native). Use a 64-bit x64 or ARM64 PC." }
    }
}

function Find-ArenaBrowser {
    $programs = [Environment]::GetFolderPath('LocalApplicationData')
    $roots = @($env:ProgramW6432, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $programs, "$programs\Programs")
    foreach ($relative in @('Microsoft\Edge\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe', 'Mozilla Firefox\firefox.exe')) {
        $name = [IO.Path]::GetFileName($relative)
        $paths = foreach ($base in $roots) {
            if ($base) { Join-Path $base $relative }
        }
        foreach ($hive in @('HKCU:', 'HKLM:')) {
            $key = "$hive\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$name"
            if (Test-Path -LiteralPath $key) {
                $registered = (Get-Item -LiteralPath $key).GetValue('')
                if ($registered) { $paths += $registered.Trim('"') }
            }
        }
        foreach ($exe in $paths) {
            if ([IO.File]::Exists($exe) -and [IO.Path]::GetFileName($exe) -eq $name) {
                $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
                if ($info.FileMajorPart -ge 115) { return $exe }
            }
        }
    }
}

function Resolve-ArenaBrowser {
    $browser = Find-ArenaBrowser
    if ($browser) { return $browser }
    $hint = 'Install a current Edge, Chrome or Firefox with graphics acceleration, then run setup again.'
    if ($Offline) { throw "No compatible browser detected in offline mode. $hint" }
    $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$winget) { throw "No compatible browser or WinGet detected. $hint" }
    Write-Host 'No compatible browser found. Requesting Firefox for this user through WinGet.'
    & $winget.Source install --id Mozilla.Firefox --exact --source winget --scope user | Out-Host
    $code = $LASTEXITCODE
    $browser = Find-ArenaBrowser
    if (!$browser) { throw "WinGet did not install a usable browser (code $code). $hint" }
    return $browser
}

function Read-ArenaPackage {
    param([string]$Source, [string]$Destination, [string]$Arch)
    $sourceItem = Get-Item -LiteralPath $Source
    $zip = $null
    if (!$sourceItem.PSIsContainer) {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($sourceItem.FullName)
    }
    try {
        foreach ($file in $catalog) {
            $name = $file.path
            $relative = $name.Substring(4)
            if ($name.StartsWith('runtime/')) {
                if ($Arch -and $name -ne "runtime/$Arch/node.exe") { continue }
                $relative = 'runtime/node.exe'
            }
            if ($zip) {
                $item = $zip.GetEntry($name)
                if (!$item) { throw "Windows package missing $name. Check that the ZIP and installer match." }
                $stream = $item.Open()
            } else {
                $path = [IO.Path]::Combine($sourceItem.FullName, $name)
                if (![IO.File]::Exists($path)) { throw "Missing $name. Extract the entire Windows package first." }
                $item = Get-Item -LiteralPath $path
                $stream = [IO.File]::OpenRead($path)
            }
            try {
                if ($item.Length -ne $file.size) { throw "Wrong file size for $name. Obtain a fresh package." }
                if ($Destination) {
                    $target = [IO.Path]::Combine($Destination, $relative)
                    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
                    $out = [IO.File]::Open($target, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
                    try { $stream.CopyTo($out) } finally { $out.Dispose() }
                    $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
                } else {
                    $hash = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash
                }
                if ($hash -ne $file.sha256) { throw "Checksum mismatch for $name. Obtain a fresh matching Windows package." }
            } finally { $stream.Dispose() }
        }
    } finally { if ($zip) { $zip.Dispose() } }
}

function Test-ArenaRuntime {
    param([string]$Folder, [string]$Arch)
    $node = Join-Path $Folder 'runtime/node.exe'
    $entry = Join-Path $Folder 'server/arena.cjs'
    $identity = & $node -p "process.version+' '+process.arch"
    if ($LASTEXITCODE -ne 0 -or $identity -ne "$nodeVersion $Arch") {
        throw "The packaged Node.js $nodeVersion for $Arch could not run. Check the Windows version and application permissions."
    }
    & $node $entry --check | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'The game failed its local startup check. Check loopback access and rerun setup.' }
}

function New-ArenaShortcuts {
    param([string]$Root, [string]$Browser)
    $game = Join-Path $Root 'Game'
    $shell = New-Object -ComObject WScript.Shell
    $locations = @($Root, [Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('DesktopDirectory'))
    foreach ($folder in $locations) {
        if (!$folder) { continue }
        try {
            $path = Join-Path $folder 'Gladiator Arena.lnk'
            $link = $shell.CreateShortcut($path)
            $link.TargetPath = Join-Path $game 'runtime\node.exe'
            $link.Arguments = '"' + (Join-Path $game 'server\arena.cjs') + '" --open --browser "' + $Browser + '"'
            $link.WorkingDirectory = $game
            $link.Description = 'Start Gladiator Arena and the local phone controllers'
            $link.Save()
        } catch {
            if ($folder -eq $Root) { throw }
            Write-Warning "Could not create a shortcut in $folder. Use the shortcut in $Root instead."
        }
    }
}

function Test-ArenaCurrent {
    param([string]$Game, [string]$Arch)
    foreach ($file in $catalog) {
        $name = $file.path
        $relative = $name.Substring(4)
        if ($name.StartsWith('runtime/')) {
            if ($name -ne "runtime/$Arch/node.exe") { continue }
            $relative = 'runtime/node.exe'
        }
        $path = [IO.Path]::Combine($Game, $relative)
        if (![IO.File]::Exists($path)) { return $false }
        if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $file.sha256) { return $false }
    }
    return $true
}

function Publish-Arena {
    param([string]$Root, [string]$Staging, [string]$Browser, [string]$Arch)
    $game = Join-Path $Root 'Game'
    $backup = Join-Path $Root ('Previous-' + [guid]::NewGuid().ToString('N'))
    $moved = $false
    $published = $false
    try {
        if ([IO.Directory]::Exists($game)) {
            $marker = Join-Path $game '.gladiator-arena'
            if (![IO.File]::Exists($marker) -or [IO.File]::ReadAllText($marker) -ne 'Gladiator Arena') {
                throw "An unrelated directory already exists at $game. Setup left it alone."
            }
            if (Test-ArenaCurrent -Game $game -Arch $Arch) {
                Write-Host 'The installed game is current. Refreshing shortcuts.'
                New-ArenaShortcuts -Root $Root -Browser $Browser
                return
            }
            # Never overwrite the running server or remove the previous install.
            [IO.Directory]::Move($game, $backup)
            $moved = $true
        }
        [IO.Directory]::Move($Staging, $game)
        $published = $true
        New-ArenaShortcuts -Root $Root -Browser $Browser
    } catch {
        if ($published) { [IO.Directory]::Move($game, $Staging) }
        if ($moved) { [IO.Directory]::Move($backup, $game) }
        throw
    }
    if ($moved) { Write-Host "Prior installation retained in $backup" }
}

function Install-Arena {
    param([string]$Source)
    $arch = Get-ArenaArchitecture
    $base = [Environment]::GetFolderPath('LocalApplicationData')
    if (!$base) { throw 'Windows could not find a local application folder for this account.' }
    $root = Join-Path $base 'Programs\Gladiator Arena'
    $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($root))
    if ($drive.AvailableFreeSpace -lt 180MB) { throw 'Free at least 180 MB on the installation drive and try again.' }
    $game = Join-Path $root 'Game'
    $current = Join-Path $game 'runtime\node.exe'
    if ([IO.File]::Exists($current)) {
        foreach ($process in (Get-Process -Name node -ErrorAction SilentlyContinue)) {
            if ($process.Path -eq $current) { throw 'Stop the running Gladiator Arena server with Ctrl+C before updating.' }
        }
    }
    $staging = Join-Path $root ('Staging-' + [guid]::NewGuid().ToString('N'))
    Write-Host "Installing Gladiator Arena for Windows $arch"
    [void][IO.Directory]::CreateDirectory($staging)
    try {
        Write-Host 'Checking the game files, controller libraries and private Node.js runtime...'
        Read-ArenaPackage -Source $Source -Destination $staging -Arch $arch
        Test-ArenaRuntime -Folder $staging -Arch $arch
        $browser = Resolve-ArenaBrowser
        Write-Host "Browser selected: $browser"
        [IO.File]::WriteAllText((Join-Path $staging '.gladiator-arena'), 'Gladiator Arena')
        Publish-Arena -Root $root -Staging $staging -Browser $browser -Arch $arch
    } finally {
        # Only clean up this invocation's private, unfinished staging directory.
        if ([IO.Directory]::Exists($staging)) { [IO.Directory]::Delete($staging, $true) }
    }
    Write-Host "Installed in $game"
    Write-Host 'Launch Gladiator Arena from Start or the Desktop. Keep the game console open during play.'
    Write-Host 'For phone controllers use a trusted private network. Press Ctrl+C in the game console to stop.'
    if (!$NoLaunch) { Start-Process -FilePath (Join-Path $root 'Gladiator Arena.lnk') }
}

if (!$PackagePath) {
    $PackagePath = Join-Path $PSScriptRoot 'Gladiator-Arena-Windows.zip'
    if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'app/gladiator-arena.html') -PathType Leaf) {
        $PackagePath = $PSScriptRoot
    }
}
if (!(Test-Path -LiteralPath $PackagePath)) {
    throw "Cannot find $PackagePath. Extract the whole Windows ZIP or use -PackagePath with its full path."
}
if ($VerifyOnly) {
    Read-ArenaPackage -Source $PackagePath
    Write-Host "Verified $($catalog.Count) files, including both Windows runtimes."
} else {
    Install-Arena -Source $PackagePath
}

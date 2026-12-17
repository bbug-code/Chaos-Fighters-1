"""Build the self-contained Windows release on any machine with Python 3."""
import argparse
import hashlib
import json
from pathlib import Path
import urllib.request
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
NODE = 'v26.15.1'
CACHE = DIST / 'cache' / ('node-' + NODE)
# Published at https://nodejs.org/dist/v26.15.1/SHASUMS256.txt
HASHES = {
    'x64': ('d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e',
            'b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e'),
    'arm64': ('41319cc1ed09ff2ec785fcc23343867d03e9479c5ebed3546a7fa50fb220729a',
              '149eaec8839d431e279706dd85edb1d3405571a1f70b40cea217ee6500929ba4'),
}
INSTALLER = 'Install-GladiatorArena.ps1'
PACKAGE = 'Gladiator-Arena-Windows.zip'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def runtime(arch, offline):
    archive_hash, exe_hash = HASHES[arch]
    archive = CACHE / f'node-{NODE}-win-{arch}.zip'
    if not archive.exists():
        if offline:
            raise FileNotFoundError(archive)
        url = f'https://nodejs.org/dist/{NODE}/{archive.name}'
        print(f'Downloading {url}')
        with urllib.request.urlopen(url, timeout=90) as response:
            data = response.read()
        if digest(data) != archive_hash:
            raise ValueError(f'Invalid download for {arch}')
        archive.write_bytes(data)
    if digest(archive.read_bytes()) != archive_hash:
        raise ValueError(f'Checksum mismatch for {archive}')
    with ZipFile(archive) as source:
        exe = source.read(archive.stem + '/node.exe')
        if digest(exe) != exe_hash:
            raise ValueError(f'Invalid node.exe for {arch}')
        return exe, source.read(archive.stem + '/LICENSE')


def game_files():
    # Keep the release independent of the enclosing workspace, npm and old builds.
    yield from ('gladiator-arena.html', 'README.md', 'package.json', 'package-lock.json',
                'renders/cinder-brine.gif', 'server/arena.cjs', 'server/bundle.cjs',
                'controller/index.html', 'controller/host.css', 'controller/host.js',
                'controller/pad.css', 'controller/pad.js', 'vendor/qrcode.js',
                'vendor/qrcode-LICENSE', 'vendor/ws/index.js', 'vendor/ws/LICENSE')
    for pattern in ('vendor/ws/lib/*.js', 'test/*.test.cjs'):
        for file in sorted(ROOT.glob(pattern)):
            yield file.relative_to(ROOT).as_posix()


def build(offline):
    CACHE.mkdir(exist_ok=True, parents=True)
    catalog = []
    release = DIST / PACKAGE
    temp = release.with_suffix('.next.zip')
    with ZipFile(temp, 'w') as out:
        def put(name, data, payload=True):
            # Fixed metadata makes repeated releases byte-identical.
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.create_system = 0
            entry.external_attr = 0x20
            out.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=6)
            if payload:
                catalog.append(dict(path=name, size=len(data), sha256=digest(data)))

        for name in game_files():
            file = ROOT / name
            if not file.resolve().is_relative_to(ROOT) or file.is_symlink():
                raise ValueError(f'Unexpected source file {file}')
            put('app/' + name, file.read_bytes())
        license_text = None
        for arch in HASHES:
            exe, notice = runtime(arch, offline)
            if license_text is not None and notice != license_text:
                raise ValueError('Node licenses differ across platforms')
            license_text = notice
            put('runtime/' + arch + '/node.exe', exe)
        put('app/runtime/LICENSE', license_text)
        # Embed only known paths and trusted hashes in the single installer.
        template = (ROOT / 'windows' / (INSTALLER + '.in')).read_text('ascii')
        script = template.replace('@FILES@', json.dumps(catalog, indent=2)).replace('@NODE@', NODE)
        script = script.replace('\n', '\r\n').encode('ascii')
        put(INSTALLER, script, False)
        guide = (ROOT / 'windows' / 'START-HERE.txt').read_text('ascii')
        put('START-HERE.txt', guide.replace('\n', '\r\n').encode('ascii'), False)
    with ZipFile(temp) as check:
        if check.testzip() or check.read(INSTALLER) != script:
            raise ValueError('Invalid Windows package')
        for entry in catalog:
            if digest(check.read(entry['path'])) != entry['sha256']:
                raise ValueError(entry['path'])
    temp.replace(release)
    (DIST / INSTALLER).write_bytes(script)
    sums = ''.join(f'{digest(file.read_bytes())}  {file.name}\n'
                   for file in (release, DIST / INSTALLER))
    (DIST / (PACKAGE + '.sha256')).write_text(sums, encoding='ascii')
    print(release, release.stat().st_size, 'bytes')
    print(sums, end='')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='Require cached release archives')
    build(parser.parse_args().offline)

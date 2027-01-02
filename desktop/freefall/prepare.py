"""Prepare local-only, pinned dependencies without touching global site-packages."""
import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

PIN = 'fa158a33c32015ba89e0bc81e23e38678ca09824'
URL = 'https://github.com/walidboulanouar/freefall.git'
REQUIRED = {'anyio','certifi','h11','httpcore','httpx','idna','msgpack','pillow',
            'python-socks','typing-extensions','websockets'}
BASE = Path(__file__).resolve().parents[2]/'.firebase'
SRC, WHEELS, LIB = [BASE/key for key in ('freefall-src','ff-wheels','ff-lib')]

def prepare():
    BASE.mkdir(exist_ok=True)
    offline='--offline' in sys.argv
    if not SRC.exists() and not offline:
        subprocess.run(['git','clone','--depth','1','--branch','v0.6.0',URL,str(SRC)],check=True)
    def git(*options):
        return subprocess.check_output(['git','-C',str(SRC),*options],text=True).strip()
    if git('rev-parse','HEAD')!=PIN or git('status','--porcelain','--','scripts','src'):
        raise SystemExit('Expected a clean Freefall v0.6.0 checkout')
    constraints = (SRC/'scripts/brain-lock-windows.txt').read_text(encoding='utf-8')
    parts = [s for s in re.split(r'(?m)(?=^[a-zA-Z0-9_.-]+==)',constraints)
             if s.partition('==')[0] in REQUIRED]
    if len(parts)!=len(REQUIRED):
        raise SystemExit('Incomplete upstream lock')
    path=BASE/'ff-wheels.txt'
    if not offline:
        path.write_text('\n'.join(parts),encoding='utf-8')
        subprocess.run([sys.executable,'-I','-m','pip','download','--no-deps',
                        '--only-binary=:all:','--require-hashes','--disable-pip-version-check',
                        '-d',str(WHEELS),'-r',str(path)],check=True)
    wheels=list(WHEELS.glob('*.whl'))
    expected={re.sub(r'[-.]+','_',item.partition('==')[0]):set(
        re.findall(r'sha256:([0-9a-f]{64})',item)) for item in parts}
    for wheel in wheels:
        name=wheel.name.partition('-')[0].lower()
        allowed=expected.pop(name,set())
        if hashlib.sha256(wheel.read_bytes()).hexdigest() not in allowed:
            raise SystemExit('Unrecognized wheel '+wheel.name)
    if expected:
        raise SystemExit('Missing wheels '+str(list(expected)))
    if not offline:
        LIB.mkdir(exist_ok=True)
    for wheel in wheels:
        with zipfile.ZipFile(wheel) as archive:
            for file in archive.namelist():
                out=(LIB/file).resolve()
                if not out.is_relative_to(LIB.resolve()):
                    raise SystemExit('Invalid distribution path')
                if offline:
                    if not file.endswith('/') and out.read_bytes()!=archive.read(file):
                        raise SystemExit('Mismatched dependency '+file)
                else:
                    archive.extract(file,LIB)
    print('Freefall v0.6.0 and',len(wheels),'locked wheels verified')

if __name__=='__main__':
    prepare()

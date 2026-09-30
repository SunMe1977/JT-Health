#!/usr/bin/env python3
"""Authenticate encrypted backup bytes in addition to the public SHA256 checksum."""
import argparse, hashlib, hmac, os
from pathlib import Path

def signature(path, password):
    key = hashlib.pbkdf2_hmac('sha256', password.encode(), b'JTHealth backup authentication v1', 310000)
    mac = hmac.new(key, digestmod=hashlib.sha256)
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''): mac.update(block)
    return mac.hexdigest()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['sign', 'verify'])
    parser.add_argument('file', type=Path)
    args = parser.parse_args()
    password = os.environ.get('BACKUP_ENCRYPTION_PASSWORD', '')
    if not password: raise SystemExit('Backup passphrase missing')
    sidecar = Path(str(args.file) + '.hmac')
    expected = signature(args.file, password)
    if args.action == 'sign':
        sidecar.write_text(expected + '\n')
        os.chmod(sidecar, 0o600)
    elif not sidecar.is_file() or not hmac.compare_digest(expected, sidecar.read_text().strip()):
        raise SystemExit('Backup authentication failed; restore refused')

if __name__ == '__main__': main()

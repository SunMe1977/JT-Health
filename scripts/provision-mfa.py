#!/usr/bin/env python3
"""Operator-only provisioning; never prints secrets or sends them to a QR service."""
import argparse, base64, json, os, secrets
from pathlib import Path
from urllib.parse import quote


def provision(path, username, output):
    if not username or len(username) > 100: raise ValueError("Invalid username")
    mapping = json.loads(path.read_text()) if path.exists() else {}
    if username in mapping: raise ValueError("Already provisioned: use the documented rotation procedure")
    if output.exists(): raise ValueError("Provisioning output already exists")
    secret = base64.b32encode(secrets.token_bytes(20)).decode()
    mapping[username] = secret
    # 0640 and group 10001 permit the non-root backend container to read it.
    with output.open('x', encoding='utf-8') as handle:
        os.chmod(output, 0o600)
        handle.write('otpauth://totp/' + quote('JT Health:' + username, safe='') + '?secret=' + secret + '&issuer=JT%20Health&algorithm=SHA1&digits=6&period=30\n')
    temp = path.with_suffix('.pending')
    with temp.open('x', encoding='utf-8') as handle:
        os.chmod(temp, 0o640)
        handle.write(json.dumps(mapping))
    os.replace(temp, path)
    print('Provisioning files written. Transfer enrollment URI privately to the verified account owner.')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--file', type=Path, required=True)
    parser.add_argument('--user', required=True)
    parser.add_argument('--enrollment', type=Path, required=True)
    args = parser.parse_args()
    provision(args.file, args.user, args.enrollment)

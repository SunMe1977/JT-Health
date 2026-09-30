#!/usr/bin/env python3
"""Read-only pilot configuration checks. Outputs field names/results, never secret values."""
import argparse
import importlib.util
import json
import os
import re
import stat
from pathlib import Path
from urllib.parse import urlsplit

spec = importlib.util.spec_from_file_location('pilot_release', Path(__file__).with_name('pilot-release.py'))
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def https_origin(value):
    try:
        url = urlsplit(value)
        return bool(url.scheme == 'https' and url.hostname and not url.username and not url.password
                    and not url.query and not url.fragment and url.path in ('', '/')
                    and url.hostname not in ('localhost', '127.0.0.1', '::1'))
    except ValueError:
        return False


def inspect(env, directory):
    checks = []
    def check(name, good): checks.append({'check': name, 'ok': bool(good)})
    secrets = ['DB_PASSWORD', 'JWT_SECRET', 'PSEUDONYM_SECRET', 'BACKUP_ENCRYPTION_PASSWORD']
    for key in secrets:
        value = env.get(key, '')
        check(key + ': configured, long and not a placeholder', len(value) >= 32 and not re.search('demo|example|changeme|replace', value, re.I))
    check('Independent secrets', len({env.get(key) for key in secrets}) == len(secrets))
    check('Bootstrap account', bool(env.get('BOOTSTRAP_ADMIN_USERNAME')) and len(env.get('BOOTSTRAP_ADMIN_PASSWORD','')) >= 16)
    check('Public HTTPS origin', https_origin(env.get('PUBLIC_BASE_URL', '')))
    check('CORS matches pilot origin', env.get('CORS_ALLOWED_ORIGINS','').rstrip('/') == env.get('PUBLIC_BASE_URL','').rstrip('/') and https_origin(env.get('CORS_ALLOWED_ORIGINS','')))
    provider = env.get('AI_PROVIDER','')
    check('Explicit supported real provider', provider in ('kilo','deepseek'))
    check('Provider key and fixed model', bool(env.get(provider.upper()+'_API_KEY')) and bool(env.get(provider.upper()+'_MODEL')))
    check('Pseudonymization enabled', env.get('AI_PSEUDONYMIZATION_MODE') == 'ANONYMIZE')
    check('Remote backup destination', re.fullmatch(r'[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+:/[a-zA-Z0-9/_.-]+',env.get('BACKUP_OFFSITE_DEST','')) is not None)
    try:
        alarm = urlsplit(env.get('ALERT_WEBHOOK_URL',''))
        check('HTTPS alarm destination', alarm.scheme == 'https' and bool(alarm.hostname) and not alarm.username)
    except ValueError:
        check('HTTPS alarm destination', False)
    try:
        path = Path(env.get('PILOT_MFA_FILE',''))
        if not path.is_absolute(): path = directory / path
        data = json.loads(path.read_text(encoding='utf-8'))
        check('Individual MFA keys and provisioned bootstrap administrator',
              isinstance(data,dict) and env.get('BOOTSTRAP_ADMIN_USERNAME') in data
              and all(isinstance(value,str) and re.fullmatch('[A-Z2-7]{32}',value) for value in data.values())
              and len(set(data.values())) == len(data)
              and 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' not in data.values())
        check('MFA file permissions', os.name == 'nt' or stat.S_IMODE(path.stat().st_mode) & 0o027 == 0)
    except (OSError, ValueError, TypeError):
        check('Readable valid MFA provisioning file', False)
    return checks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', type=Path, required=True)
    args = parser.parse_args()
    try:
        checks = inspect(release.read_env(args.env_file), args.env_file.resolve().parent)
        checks.append({'check':'Linux/Unix deployment host (Windows ACLs are not validated)', 'ok':os.name=='posix'})
        checks.append({'check':'Private environment file permissions', 'ok':os.name == 'nt' or stat.S_IMODE(args.env_file.stat().st_mode) & 0o077 == 0})
    except (OSError, ValueError):
        checks = [{'check':'Readable valid environment file','ok':False}]
    print(json.dumps({'checks':checks, 'external_acceptance':'PENDING'}, indent=2))
    return 0 if all(check['ok'] for check in checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())

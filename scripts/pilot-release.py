#!/usr/bin/env python3
"""Build immutable images from a clean commit; operate only the isolated pilot project."""
import argparse, json, os, re, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT = 'jt-health-pilot'

def run(args, **kw): return subprocess.run(args, cwd=ROOT, check=True, **kw)
def output(args): return subprocess.check_output(args, cwd=ROOT, text=True).strip()
def revision():
    if output(['git', 'status', '--porcelain']): raise ValueError('Commit changes before building a pilot release')
    return output(['git', 'rev-parse', 'HEAD'])

def read_env(path):
    result = {}
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        line = line.strip()
        if not line or line.startswith('#'): continue
        key, sep, value = line.partition('=')
        if not sep or not re.fullmatch(r'[A-Z][A-Z0-9_]*', key): raise ValueError('Invalid env file')
        if key in result: raise ValueError('Duplicate env field: ' + key)
        value = value.strip()
        if value.startswith(('"', "'")):
            if len(value) < 2 or value[-1] != value[0]: raise ValueError('Unclosed quoted env field: ' + key)
            value = value[1:-1]
        result[key] = value
    return result

def build():
    sha = revision()
    for workflow in ['ci.yml', 'security.yml']:
        checks = json.loads(output(['gh','run','list','--commit',sha,'--workflow',workflow,'--limit','1','--json','status,conclusion']))
        if not checks or checks[0] != {'status':'completed','conclusion':'success'}:
            raise ValueError('Successful CI and security runs for this exact commit are required before release build')
    images = {}
    for service, directory in [('backend','backend'), ('frontend','frontend'), ('whisper','whisper')]:
        tag = f'jt-health-pilot-{service}:{sha}'
        args = ['docker', 'build', '--label', 'org.opencontainers.image.revision=' + sha, '-t', tag]
        if service == 'frontend': args += ['--build-arg', 'VITE_PILOT=true']
        run(args + [directory])
        images[service] = output(['docker','image','inspect','--format','{{.Id}}', tag])
    run(['docker','pull','postgres:17-alpine'])
    images['db'] = output(['docker','image','inspect','--format','{{.Id}}','postgres:17-alpine'])
    target = ROOT / '.pilot' / 'releases' / sha
    target.mkdir(parents=True, exist_ok=True)
    manifest = target / 'release.json'
    data = {'commit':sha, 'images':images}
    if manifest.exists() and json.loads(manifest.read_text()) != data:
        raise ValueError('Existing release is immutable; create a new commit to rebuild')
    manifest.write_text(json.dumps(data, indent=2) + '\n')
    print('Release manifest:', manifest)

def context(manifest, envfile):
    release = json.loads(manifest.read_text())
    sha = release['commit']
    if not re.fullmatch(r'[0-9a-f]{40}', sha): raise ValueError('Invalid revision')
    if revision() != sha: raise ValueError('Checkout must match the release commit exactly')
    env = {**os.environ, **read_env(envfile)}
    for service in ['backend','frontend','whisper','db']:
        image = release['images'][service]
        if not re.fullmatch(r'sha256:[0-9a-f]{64}', image): raise ValueError('Immutable image ID required')
        if service != 'db':
            actual = output(['docker','image','inspect','--format','{{index .Config.Labels "org.opencontainers.image.revision"}}',image])
            if actual != sha: raise ValueError('Image revision mismatch')
        env['PILOT_' + service.upper() + '_IMAGE'] = image
    env.pop('COMPOSE_PROFILES',None)
    env.update(PILOT_ENV_FILE=str(envfile.resolve()), COMPOSE_PROJECT_NAME=PROJECT,
               COMPOSE_FILE=str(ROOT/'compose.pilot.yaml'), PILOT_BACKUP_STRICT='true')
    return env

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['build','deploy','status','backup','restore-check'])
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--env-file', type=Path)
    parser.add_argument('--dump', type=Path)
    args = parser.parse_args()
    if args.action == 'build': return build()
    if not args.manifest or not args.env_file: parser.error('--manifest and --env-file required')
    env = context(args.manifest, args.env_file)
    compose = ['docker','compose','--env-file', str(args.env_file.resolve()),'-p',PROJECT,'-f',str(ROOT/'compose.pilot.yaml')]
    run(compose + ['config','--quiet'],env=env)
    if args.action == 'status': run(compose + ['ps'],env=env)
    elif args.action == 'backup': run(['bash','scripts/backup.sh',str(ROOT/'.pilot/backups')],env=env)
    elif args.action == 'restore-check':
        started = time.monotonic()
        dump = args.dump or max((ROOT/'.pilot/backups').glob('jthealth-*.dump.enc'), key=lambda p:p.stat().st_mtime, default=None)
        if dump is None: raise ValueError('No encrypted backup available')
        run(['bash','scripts/restore.sh',str(dump.resolve())],env=env)
        (ROOT/'.pilot/last-restore-check').touch()
        (ROOT/'.pilot/last-restore-report.json').write_text(json.dumps({'completed_at':time.time(), 'duration_seconds':round(time.monotonic()-started,2), 'scope':'scratch database restore; full replacement-server rehearsal still required'})+'\n')
    elif args.action == 'deploy':
        run([sys.executable,'scripts/pilot-preflight.py','--env-file',str(args.env_file.resolve())])
        if not env.get('PUBLIC_BASE_URL','').startswith('https://'): raise ValueError('HTTPS pilot address required')
        # Preserve evidence before changing running containers. Never roll back a migrated DB implicitly.
        # Fixed docker/compose executable and subcommand, absolute path in a separate argv; no shell evaluation.
        # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-tainted-env-args.dangerous-subprocess-use-tainted-env-args
        previous = subprocess.check_output(compose + ['ps','-q','db'],env=env,cwd=ROOT,text=True,shell=False).strip()
        if previous: run(['bash','scripts/backup.sh',str(ROOT/'.pilot/backups')],env=env)
        state = ROOT/'.pilot'
        state.mkdir(exist_ok=True)
        active = state/'active-release.json'
        if active.exists(): (state/'previous-release.json').write_bytes(active.read_bytes())
        run(compose + ['up','-d','--no-build','--wait','--wait-timeout','360'],env=env)
        active.write_bytes(args.manifest.read_bytes())
        print('Pilot containers healthy. Verify public HTTPS, MFA and workflows before acceptance.')

if __name__ == '__main__':
    try: main()
    except (ValueError, subprocess.CalledProcessError) as error:
        print('Pilot operation failed:', str(error), file=sys.stderr)
        sys.exit(1)

#!/usr/bin/env python3
"""Prepare synthetic, isolated pilot verification. Never use these files for a real pilot."""
import json, os, secrets
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def main():
    target=ROOT/'.pilot';target.mkdir(exist_ok=True)
    if (target/'verify.env').exists(): raise SystemExit('Verification env already exists; refuse to replace credentials')
    (target/'verify-mfa.json').write_text(json.dumps({'pilot-admin':'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'}))
    values={'DB_PASSWORD':secrets.token_hex(20),'JWT_SECRET':secrets.token_hex(40),'PSEUDONYM_SECRET':secrets.token_hex(40),
      'REFERENCE_PROVIDER_KEY':secrets.token_hex(40),'DOCUMENT_WORKER_KEY':secrets.token_hex(40),
      'AI_PROVIDER':'kilo','KILO_API_KEY':'synthetic-offline-verification','KILO_BASE_URL':'http://127.0.0.1:9',
      'KILO_MODEL':'openrouter/free','KILO_MODELS':'openrouter/free','CORS_ALLOWED_ORIGINS':'https://pilot.jt-health.test:15443',
      'BOOTSTRAP_ADMIN_USERNAME':'pilot-admin','BOOTSTRAP_ADMIN_PASSWORD':secrets.token_hex(18),
      'BOOTSTRAP_ORG_NAME':'Synthetic Pilot Verification','PUBLIC_BASE_URL':'https://pilot.jt-health.test:15443',
      'PILOT_MFA_FILE':(target/'verify-mfa.json').as_posix(),'PILOT_ENV_FILE':(target/'verify.env').as_posix(),
      'PILOT_FRONTEND_PORT':'15174','PILOT_BACKEND_PORT':'18096','PILOT_BACKEND_IMAGE':'jt-health-pilot-candidate-backend',
      'PILOT_FRONTEND_IMAGE':'jt-health-pilot-candidate-frontend','PILOT_WHISPER_IMAGE':'jt-health-pilot-candidate-whisper',
      'PILOT_DB_IMAGE':'postgres:17-alpine','PILOT_CADDYFILE':(target/'Caddyfile').as_posix()}
    (target/'verify.env').write_text(''.join(k+'='+v+'\n' for k,v in values.items()))
    os.chmod(target/'verify.env',0o600)
    os.chmod(target/'verify-mfa.json',0o644) # Public RFC test key, readable by non-root test container.
    (target/'Caddyfile').write_text('https://pilot.jt-health.test {\n tls internal\n reverse_proxy frontend:80\n}\n')
    (target/'verify-proxy.yaml').write_text("services:\n  proxy:\n    image: caddy:2-alpine\n    ports: ['127.0.0.1:15443:443']\n    volumes: ['${PILOT_CADDYFILE}:/etc/caddy/Caddyfile:ro']\n    depends_on: [frontend]\n")
    print('Synthetic verification files prepared. No external AI endpoint enabled.')
if __name__=='__main__': main()

#!/usr/bin/env python3
"""Run every minute from an independent host. Alerts only on outage/recovery transitions."""
import argparse, json, os, time, urllib.request
from pathlib import Path

def probe(base):
    if not base.startswith('https://'): raise ValueError('Monitor requires HTTPS')
    for path, field, expected in [('/healthz','status','UP'),('/version.json','version',None)]:
        req = urllib.request.Request(base.rstrip('/')+path, headers={'User-Agent':'JT-Health-Pilot-Monitor/1.0'})
        with urllib.request.urlopen(req, timeout=10) as response:
            if response.status != 200: raise ValueError('HTTP check failed')
            value = json.load(response).get(field)
            if (expected and value != expected) or (not expected and not isinstance(value,str)):
                raise ValueError('Unexpected health/version response')

def transition(previous, healthy):
    failures = 0 if healthy else previous.get('failures',0)+1
    alert = previous.get('alert',False)
    event = 'recovered' if healthy and alert else 'unavailable' if failures >= 3 and not alert else None
    return {'failures':failures, 'alert':alert}, event

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',required=True)
    parser.add_argument('--state',type=Path,required=True)
    parser.add_argument('--backup-dir',type=Path,help='Optional on-host backup freshness check; use a separate external monitor too')
    args=parser.parse_args()
    if not os.environ.get('ALERT_WEBHOOK_URL','').startswith('https://'): raise SystemExit('HTTPS alarm destination required')
    healthy=True
    try:
        probe(args.url)
        if args.backup_dir:
            stamp=args.backup_dir/'last-offsite-success'
            if not stamp.exists() or time.time()-stamp.stat().st_mtime > 26*3600: raise ValueError('Backup overdue')
    except Exception: healthy=False
    previous=json.loads(args.state.read_text()) if args.state.exists() else {}
    state,event=transition(previous,healthy)
    if event:
        payload=json.dumps({'service':'JT Health Pilot','event':event,'url':args.url,'time':int(time.time())}).encode()
        request=urllib.request.Request(os.environ['ALERT_WEBHOOK_URL'],data=payload,headers={'Content-Type':'application/json'},method='POST')
        # If delivery fails, keep the previous alert state and retry next run.
        try:
            with urllib.request.urlopen(request,timeout=10) as response:
                if not 200 <= response.status < 300: raise ValueError('Alarm delivery failed')
            state['alert']=not healthy
        except Exception:
            args.state.parent.mkdir(parents=True,exist_ok=True)
            args.state.write_text(json.dumps(state))
            raise SystemExit('Alarm delivery failed; retry pending')
    args.state.parent.mkdir(parents=True,exist_ok=True)
    args.state.write_text(json.dumps(state))
    print('healthy' if healthy else 'check failed')
    if not healthy: raise SystemExit(1)

if __name__=='__main__': main()

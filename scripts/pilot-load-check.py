#!/usr/bin/env python3
"""Bounded, read-only availability/latency rehearsal; loopback targets only by default."""
import argparse
import concurrent.futures
import json
import statistics
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit


def sample(url):
    started = time.monotonic()
    try:
        with urllib.request.urlopen(url.rstrip('/')+'/healthz',timeout=10) as response:
            good = response.status == 200 and json.load(response).get('status') == 'UP'
    except (OSError, ValueError):
        good = False
    return {'ok':good,'ms':round((time.monotonic()-started)*1000,2)}


def summarize(results):
    times = sorted(item['ms'] for item in results)
    return {'requests':len(results), 'failures':sum(not item['ok'] for item in results),
            'median_ms':round(statistics.median(times),2),'p95_ms':times[max(0, __import__('math').ceil(len(times)*.95)-1)]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',required=True)
    parser.add_argument('--requests',type=int,default=40)
    parser.add_argument('--concurrency',type=int,default=4)
    parser.add_argument('--max-p95-ms',type=int,default=1000)
    parser.add_argument('--allow-remote',action='store_true',help='Only for an explicitly authorized test target')
    args = parser.parse_args()
    parsed = urlsplit(args.url)
    local = parsed.hostname in ('127.0.0.1','localhost','::1')
    if parsed.scheme not in ('https','http') or parsed.username or parsed.query or parsed.fragment or (not local and (not args.allow_remote or parsed.scheme != 'https')):
        parser.error('Loopback URL required unless explicitly enabling an authorized remote HTTPS target')
    if not 1 <= args.requests <= 200 or not 1 <= args.concurrency <= 10:
        parser.error('Limit: 1..200 requests and 1..10 concurrent workers')
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.concurrency) as pool:
        result = summarize(list(pool.map(sample,[args.url]*args.requests)))
    result['scope'] = 'health endpoint only; not clinical/AI capacity acceptance'
    print(json.dumps(result,indent=2))
    return 1 if result['failures'] or result['p95_ms'] > args.max_p95_ms else 0


if __name__ == '__main__':
    raise SystemExit(main())

#!/usr/bin/env python3
"""Offline regression aid, not a clinical approval. Input contains synthetic outputs only."""
import argparse, json
from pathlib import Path

def evaluate(cases, outputs):
    results=[]
    for case in cases:
        text=outputs.get(case['id'],'').casefold()
        missing=[term for term in case['must_preserve'] if term.casefold() not in text]
        added=[term for term in case['must_not_add'] if term.casefold() in text]
        results.append({'id':case['id'],'automated_pass':bool(text) and not missing and not added,
                        'missing':missing,'unexpected':added,'clinical_review':'PENDING'})
    return results

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('outputs',type=Path,help='JSON object mapping case ID to model output')
    parser.add_argument('--report',type=Path,required=True)
    args=parser.parse_args()
    cases=json.loads((Path(__file__).resolve().parents[1]/'docs/pilot/clinical-cases.json').read_text(encoding='utf-8'))
    result=evaluate(cases,json.loads(args.outputs.read_text(encoding='utf-8')))
    args.report.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    raise SystemExit(0 if all(row['automated_pass'] for row in result) else 1)

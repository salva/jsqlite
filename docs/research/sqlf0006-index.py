"""Reconcile the admitted SQLF0006 snapshot; never execute campaign SQL.
Usage: python3 -B docs/research/sqlf0006-index.py ADMITTED_PACKET
Only exact selected physical queries are copied; excluded SQL is hash-only.
"""
import collections
import hashlib
import json
from pathlib import Path
import re
import shutil
import sqlite3
import sys

root = Path(sys.argv[1])
checkout = Path(__file__).resolve().parents[2]
key = '9c539e3d68db342ab837543152327a2e494ccbf459aa820510d90451f7772440'
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
register = json.loads((root/'campaign/issues.json').read_text())[key]
selected = {(1001,8), (1002,2), (1015,18), (1018,11), (1024,5), (1045,16)}
rows = []
additions = []
for report in sorted((root/'reports').glob('campaign-*/results.jsonl')):
    invocation = json.loads((report.parent/'invocation.json').read_text())
    corpus = root/'corpus'/Path(invocation['corpus']).name
    seed = json.loads((corpus/'manifest.json').read_text())['seed']
    # Catalog metadata only; no stored view definition or campaign statement.
    with sqlite3.connect((corpus/'UTF-8.db').as_uri()+'?mode=ro', uri=True) as db:
        views = {name for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='view'")}
    complete = (report.parent/'summary.json').exists()
    for line_number, line in enumerate(report.read_text().splitlines(), 1):
        case = json.loads(line)
        if (case.get('classification'), case.get('jsqlite',{}).get('message')) != ('jsqlite-internal', 'resolved correlated column lost identity: FALSE'):
            continue
        sql = case['sql']
        # Identifier-only inventory is a conservative boundary, not parsing or
        # reconstructing a stored view. False positives exclude, never admit.
        tokens = set(re.findall(r'\b[A-Za-z_]\w*\b', sql))
        view_refs = sorted(tokens & views)
        identity = (seed,case['id'])
        if not complete:
            disposition = 'outside-register-incomplete-report'
        elif view_refs:
            disposition = 'excluded-stored-view'
        elif identity in selected:
            disposition = 'selected-physical-scalar-case'
        else:
            disposition = 'unrun-physical-other-producer-or-S-between'
        row = dict(report=report.parent.name, line=line_number, seed=seed,
                   query=case['id'], encoding=case['encoding'],
                   sql_sha256=hashlib.sha256(sql.encode()).hexdigest(),
                   report_sha256=digest(report), corpus=corpus.name,
                   complete=complete, view_identifiers=view_refs, disposition=disposition)
        rows.append(row)
        if disposition == 'selected-physical-scalar-case' and seed not in (1001,1002):
            dest = checkout/'test/fixtures/sqlf0006'/str(seed)/f"{case['encoding']}.db"
            dest.parent.mkdir(parents=True, exist_ok=True)
            source = corpus/f"{case['encoding']}.db"
            shutil.copyfile(source,dest)
            additions.append(dict(id=f"seed{seed}/query{case['id']}", encoding=case['encoding'],
                                  fixture=f"{seed}/{dest.name}", sha256=digest(dest),sql=sql))
counts = dict(collections.Counter(x['disposition'] for x in rows))
assert sum(x['complete'] for x in rows) == register['occurrences'] == 124
assert len(rows) == 127 and counts['outside-register-incomplete-report'] == 3
assert counts['selected-physical-scalar-case'] == 18
index = dict(group_key=key, register_sha256=digest(root/'campaign/issues.json'),
             registered_occurrences=124, complete_report_occurrences=124,
             discovered_occurrences=127, counts=counts,
             derivation='Exact classification/message per packet README; completed campaign reports only reproduce register124; final incomplete1091 contributes3 extra. Hash-key serialization unavailable, not invented.',
             selection='All physical nonaggregate/nonwindow scalar/CASE originals without S-owned BETWEEN:1001q8,1002q2,1015q18,1018q11,1024q5,1045q16. Other physical members retain exact IDs as unrun, not closed.',
             members=rows)
(checkout/'test/select/sqlf0006-members.json').write_text(json.dumps(index,indent=2)+'\n')
p = checkout/'test/select/sqlf0006-cases.json'
cases = [x for x in json.loads(p.read_text()) if x['id'].split('/')[0] not in {'seed1015','seed1018','seed1024','seed1045'}]
p.write_text(json.dumps(cases+additions,indent=2)+'\n')
print(json.dumps(counts,sort_keys=True))

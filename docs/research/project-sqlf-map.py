#!/usr/bin/env python3
"""Project-owned intake projection, not a reducer or semantic classifier.
Usage: python3 project-sqlf-map.py /absolute/frozen/packet > sqlf-dispositions.tsv
No engine, oracle, network, campaign or repository mutation is performed.
"""
import hashlib
import json
from pathlib import Path
import re
import sys

packet = Path(sys.argv[1])
issues = json.loads((packet / 'campaign/issues.json').read_text())
markdown = (packet / 'ISSUES.md').read_text()
ids = re.findall(r'^### (SQLF-\d{4}) —', markdown, re.M)
assert len(ids) == 358 and len(set(ids)) == 358
assert set(ids) == {v['id'] for v in issues.values()}
explicit = {
 'SQLF-0001': 'HEX', 'SQLF-0002': 'VECTOR', 'SQLF-0003': 'SCHEMA',
 'SQLF-0006': 'IDENTITY', 'SQLF-0007': 'IDENTITY', 'SQLF-0016': 'IDENTITY',
 'SQLF-0010': 'SCHEMA', 'SQLF-0011': 'AGG', 'SQLF-0019': 'VIEW',
 'SQLF-0029': 'VIEW', 'SQLF-0048': 'AGG', 'SQLF-0053': 'COMPOUND',
 'SQLF-0135': 'IDENTITY', 'SQLF-0141': 'VIEW', 'SQLF-0156': 'PROFILE',
 'SQLF-0238': 'COMPOUND', 'SQLF-0286': 'WINDOW', 'SQLF-0341': 'AGG',
}
print('id\tintake_route\tdisposition\tsymptom\tregister_key\tevidence\twitness_sha256')
for key, v in sorted(issues.items(), key=lambda kv: kv[1]['id']):
    r = v['representative']
    # Read the entire corresponding Markdown section, not an excerpt. Cross-check
    # identity and SQL; full rows remain in raw JSONL, not its five-row preview.
    section = markdown.split('### ' + v['id'] + ' —', 1)[1].split('\n### ', 1)[0]
    sql = json.loads(re.search(r'```json\n(".*?")\n```', section, re.S).group(1))
    assert sql == r['sql']
    route = explicit.get(v['id'])
    if route is None:
        if v['classification'] == 'jsqlite-process-error':
            route = 'PROCESS'
        elif ' OVER ' in sql.upper():
            route = 'WINDOW'
        else:
            route = 'ROWS'
    report = 'reports/' + Path(r['report']).name + '/results.jsonl'
    assert (packet / report).is_file()
    assert (packet / 'corpus' / Path(r['corpus']).name / (r['encoding'] + '.db')).is_file()
    digest = hashlib.sha256(sql.encode()).hexdigest()
    disposition = 'OPEN-current-adjudication'
    evidence = report + '#query=' + str(r['id']) + ';encoding=' + r['encoding']
    # Bounded independent dispositions, not automatic root-cause classification.
    if v['id'] == 'SQLF-0001':
        disposition = 'INDEPENDENT-ACCEPTED-T57-exact-three-occurrences'
    elif v['id'] == 'SQLF-0004':
        disposition = 'INDEPENDENT-ACCEPTED-T62-G68-already-fixed-exact-three-occurrences'
        evidence += ';docs/research/sqlf0004-all.md;record:///review.md?card=card-t&v=62'
    elif v['id'] == 'SQLF-0005':
        disposition = 'INDEPENDENT-ACCEPTED-O21-c58-G69-already-fixed-exact-three-occurrences'
        evidence += ';docs/research/sqlf0005-window-vector.md;record:///status.md?card=card-o-b-c&v=58;record:///status.md?card=card-o&v=21'
    elif v['id'] == 'SQLF-0003':
        disposition = 'OPEN-partial-window-distinct-O18-independent'
        evidence += ';docs/research/sqlf0003-window-distinct.md;remaining-group-not-closed-157-unrun'
    print('\t'.join([v['id'], route, disposition, v['classification'], key, evidence, digest]))
print('INITIAL-001\tSCHEMA\tINDEPENDENT-ACCEPTED-E34-bounded-see-index-null-repair.md\tmanual-all-encoding\t-\treports/minimal-index-null/results.json\t-')
print('MANUAL-HEX\tHEX\tINDEPENDENT-ACCEPTED-T55-F9-bounded\tmanual-witness\tSQLF-0001\tHANDOFF.md#first-priorities;docs/research/signed-hex.md\t-')
print('MANUAL-VECTOR\tVECTOR\tINDEPENDENT-ACCEPTED-root-review20-G35-bounded\tmanual-witness\tSQLF-0002\tHANDOFF.md#first-priorities;docs/research/row-between-repair.md#bounded-root-disposition-g35\t-')

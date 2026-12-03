import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect,programOpcodeNames} from '../../src/internal/vdbe.ts';
import {assertRowidTableFill} from './rowid-table-fill-control.mjs';

const here=path.dirname(new URL(import.meta.url).pathname);
const current=JSON.parse(fs.readFileSync(path.join(here,'../fixtures/CURRENT.json'),'utf8'));
const generated=path.join(here,'../fixtures/generations',current.generationId,'generated');

test('ordinary CTE hints select the production coroutine/materialization routes',()=>{
  const storage=ImmutableStorage.open(fs.readFileSync(path.join(generated,'subquery-utf8.db')));
  const owner={[storageOwner]:storage};
  const compile=sql=>{
    const parsed=parseSql(sql);assert.equal(parsed.statement?.kind,'select');
    const lowered=lowerOrdinaryCtes(parsed.statement);assert.ok(lowered);
    return compileTableSelect(lowered,loadSchemaGraph(owner),btreeFromStorage(storage),100);
  };
  const opcodes=sql=>programOpcodeNames(compile(sql));
  try{
    const unhinted=opcodes('WITH q(x) AS (VALUES(8)) SELECT x FROM q');
    assert.ok(unhinted.includes('InitCoroutine'),'eligible one-use unhinted CTE takes tag-select-0482');
    assert.ok(!unhinted.includes('OpenEphemeral'),'eligible one-use unhinted CTE is not materialized');

    const repeatedUnhinted=opcodes('WITH q(x) AS (VALUES(8)) SELECT a.x FROM q AS a JOIN q AS b ON a.x=b.x');
    assert.equal(repeatedUnhinted.filter(op=>op==='OpenEphemeral').length,1,'repeated unhinted CTE is filled once');
    assert.equal(repeatedUnhinted.filter(op=>op==='OpenDup').length,1,'repeated unhinted CTE reuses its fill through OpenDup');
    assert.ok(!repeatedUnhinted.includes('InitCoroutine'),'repeated unhinted use disables the coroutine route');

    const eligible=opcodes('WITH q(x) AS NOT MATERIALIZED (VALUES(8)) SELECT x FROM q');
    assert.ok(eligible.includes('InitCoroutine'),'NOT MATERIALIZED permits tag-select-0482');
    assert.ok(!eligible.includes('OpenEphemeral'),'eligible coroutine is not materialized');

    const {ops:forced}=compile('WITH q(x) AS MATERIALIZED (VALUES(8)) SELECT x FROM q');
    assert.ok(!forced.some(op=>op.code==='InitCoroutine'),'M10d_Yes prevents tag-select-0482');
    const open=forced.findIndex(op=>op.code==='OpenEphemeral');
    assert.ok(open>0,'MATERIALIZED uses statement-private storage');
    const guard=forced[open-1];
    assert.equal(guard.code,'Once');
    const ret=forced[guard.p2];
    assert.equal(ret.code,'Return');
    assert.equal(assertRowidTableFill(forced,open,guard.p2,1).length,1);
    const call=forced.findIndex(op=>op.code==='Gosub'&&op.p2===open-1&&op.p1===ret.p1);
    assert.ok(call>guard.p2);
    assert.ok(forced.slice(call+1).some(op=>op.code==='Rewind'&&op.p1===forced[open].p1));

    const repeatedHint=opcodes('WITH q(x) AS NOT MATERIALIZED (VALUES(8)) SELECT x FROM q UNION ALL SELECT x FROM q');
    assert.equal(repeatedHint.filter(op=>op==='InitCoroutine').length,2,'M10d_No permits each repeated arm to remain a coroutine');
    assert.ok(!repeatedHint.includes('OpenEphemeral'),'M10d_No overrides the repeated-use materialization heuristic when no other coroutine condition prevents it');
    assert.ok(!repeatedHint.includes('OpenDup'),'non-materialized repeated uses have independent coroutine state');
  }finally{storage.close();}
});

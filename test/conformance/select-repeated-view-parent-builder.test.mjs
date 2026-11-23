import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

// select.c tag-select-0486/0488 emits into one Vdbe, then opens duplicate
// independent cursor readers. Pinned/public pair: select-repeated-view-parent-*.
test('repeated immutable view fill uses enclosing builder destination',()=>{
 const source=readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=source.indexOf('function compileRepeatedImmutableView('),end=source.indexOf('function compileCteDerivedSources(',start);
 assert.ok(start>=0&&end>start);
 const route=source.slice(start,end);
 assert.match(route,/new SelectProgramBuilder<Op>\(/);
 assert.match(route,/compileInnerTableSelect\(/);
 const reserve=route.indexOf('builder.reserveCursorsThrough(Math.max(...resolved.sources.map(source=>source.cursorId)))');
 assert.ok(reserve>=0&&reserve<route.indexOf('const owner=builder.cursor()'),'resolved inputs reserved before materialized owner/dup allocation');
 assert.match(route,/destination:\{kind:'ephemeral',cursor:owner\}/);
 assert.doesNotMatch(route,/for\(const original of inner\.ops\)|producerBase/);
});

// The legacy duplicate-reader route does not prove the consumer's ORDER BY.
// Check admission, not the inherited rows/errors from either route. Native
// returns NULL first for the signed LIMIT witness; public parity is separate.
for(const encoding of ['utf8','utf16le','utf16be'])test(`repeated view ORDER admission ${encoding}`,()=>{
 const root=new URL('../fixtures/',import.meta.url);
 const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',root),'utf8'));
 const storage=ImmutableStorage.open(readFileSync(new URL(`generations/${generationId}/generated/subquery-${encoding}.db`,root)));
 try{
  const schema=loadSchemaGraph({[storageOwner]:storage});
  for(const [key,legacy] of [['1',true],['1 COLLATE BINARY',true],['1 COLLATE NOCASE',true],['(+1)',false],['(1 NOT IN ())',false]]){
   const sql=`SELECT x.c FROM v_collate x JOIN v_collate y ON x.b=y.b ORDER BY ${key} LIMIT 1`;
   const {statement}=parseSql(sql);
   assert.equal(statement?.kind,'select');
   const codes=compileTableSelect(statement,schema,btreeFromStorage(storage),100).ops.map(op=>op.code);
   assert.equal(codes.includes('OpenDup'),legacy,sql);
   if(!legacy){
    const drain=codes.indexOf('SorterData');
    assert.ok(codes.indexOf('SorterSort')>=0&&codes.indexOf('SorterSort')<drain,sql);
    assert.ok(codes.lastIndexOf('DecrJumpZero')>drain,sql);
   }
  }
 }finally{storage.close()}
});

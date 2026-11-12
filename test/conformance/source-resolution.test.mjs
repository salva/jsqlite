import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';
const root=path.resolve(new URL('../fixtures',import.meta.url).pathname);
test('public single-source prepare consumes SourceList/name resolution for alias star and metadata',async()=>{
 const bridge=await startFixtureServer(root);let db,s;
 try{db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/compound-metadata`));s=db.prepare('SELECT l.* FROM left_meta AS l').statement;
 assert.equal(s.columnCount,1);assert.deepEqual(s.columnMetadata(0),{name:'a',declaredType:'INTEGER',database:'main',table:'left_meta',origin:'a'});
 const rows=[];while(await s.step()==='row')rows.push(s.column(0));assert.deepEqual(rows,[7n]);s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT a FROM left_meta INDEXED BY missing_index'),e=>e.kind==='sqlite'&&e.message==='no such index: missing_index');
 s=db.prepare('SELECT a FROM left_meta NOT INDEXED').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();s=null;
 s=db.prepare('SELECT main.left_meta.rowid FROM main.left_meta').statement;assert.deepEqual(s.columnMetadata(0),{name:'rowid',declaredType:'INTEGER',database:'main',table:'left_meta',origin:'rowid'});assert.equal(await s.step(),'row');assert.equal(s.column(0),1n);s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT main.left_meta.a FROM main.left_meta AS l'),e=>e.kind==='sqlite'&&e.message==='no such column: main.left_meta.a');
 s=db.prepare('SELECT main.left_meta.a FROM main.left_meta').statement;assert.deepEqual(s.columnMetadata(0),{name:'a',declaredType:'INTEGER',database:'main',table:'left_meta',origin:'a'});assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT a FROM temp.left_meta'),e=>e.kind==='sqlite'&&e.message==='no such table: temp.left_meta');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta AS l'),e=>e.kind==='sqlite'&&e.message==='no such column: left_meta.a');
 s=db.prepare('SELECT left_meta.a AS z,left_meta.a+1 AS z FROM left_meta JOIN right_meta WHERE z>0').statement;assert.equal(await s.step(),'row');assert.deepEqual([s.column(0),s.column(1)],[7n,8n]);assert.equal(await s.step(),'done');s.finalize();s=null;
 s=db.prepare('SELECT left_meta.a AS b FROM left_meta JOIN right_meta WHERE b>0').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 s=db.prepare('SELECT left_meta.a AS chosen FROM left_meta JOIN right_meta WHERE chosen>0').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT a FROM left_meta GROUP BY 0'),e=>e.kind==='sqlite'&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.throws(()=>db.prepare('SELECT a,a+1 FROM left_meta GROUP BY +3'),e=>e.kind==='sqlite'&&e.message==='1st GROUP BY term out of range - should be between 1 and 2');
 s=db.prepare('SELECT a FROM left_meta GROUP BY 1').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 // resolve.c only treats signed 32-bit integer literals as result-column
 // ordinals. SQLite therefore groups this larger literal as an ordinary
 // constant expression rather than reporting an ordinal-range error.
 s=db.prepare('SELECT a FROM left_meta GROUP BY 2147483648').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON on_bad=1 WHERE where_bad=1 GROUP BY group_bad HAVING having_bad'),e=>e.kind==='sqlite'&&e.message==='no such column: having_bad');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON on_bad=1 WHERE where_bad=1 GROUP BY group_bad'),e=>e.kind==='sqlite'&&e.message==='no such column: where_bad');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON on_bad=1 GROUP BY group_bad'),e=>e.kind==='sqlite'&&e.message==='no such column: on_bad');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON 1 GROUP BY group_bad'),e=>e.kind==='sqlite'&&e.message==='no such column: group_bad');
 assert.throws(()=>db.prepare('SELECT output_missing FROM left_meta JOIN right_meta ON on_missing=1 WHERE where_missing=1'),e=>e.kind==='sqlite'&&e.message==='no such column: output_missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON on_missing=1 WHERE where_missing=1'),e=>e.kind==='sqlite'&&e.message==='no such column: where_missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta WHERE missing+1'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta WHERE rowid>0'),e=>e.kind==='sqlite'&&e.message==='ambiguous column name: rowid');
 assert.throws(()=>db.prepare('SELECT missing+1 FROM left_meta JOIN right_meta'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a+rowid FROM left_meta JOIN right_meta'),e=>e.kind==='sqlite'&&e.message==='ambiguous column name: rowid');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON left_meta.a COLLATE missing=right_meta.b'),e=>e.kind==='sqlite'&&e.message==='no such collation sequence: missing');
 s=db.prepare('SELECT left_meta.a AS z,left_meta.a+1 AS z FROM left_meta JOIN right_meta ON z=right_meta.b').statement;assert.equal(await s.step(),'done');s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT missing FROM left_meta JOIN right_meta'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 assert.throws(()=>db.prepare('SELECT rowid FROM left_meta JOIN right_meta'),e=>e.kind==='sqlite'&&e.message==='ambiguous column name: rowid');
 s=db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT missing COLLATE absent FROM left_meta'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta WHERE missing COLLATE absent'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 assert.throws(()=>db.prepare('SELECT left_meta.a FROM left_meta JOIN right_meta ON missing COLLATE absent=right_meta.b'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 // Annotation alone does not acquire a comparator; retain public rows and
 // metadata coverage here, with actual ORDER/join negatives above and below.
 s=db.prepare('SELECT a COLLATE missing FROM left_meta').statement;
 assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);
 assert.equal(await s.step(),'done');await s.reset();assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();s=null;
 // select.c:columnTypeImpl switches on the result Expr, not the COLLATE child.
 s=db.prepare('SELECT (a COLLATE nocase) AS collated FROM left_meta').statement;assert.deepEqual(s.columnMetadata(0),{name:'collated',declaredType:null,database:null,table:null,origin:null});assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();s=null;
 s=db.prepare('SELECT (a) AS renamed FROM left_meta').statement;assert.deepEqual(s.columnMetadata(0),{name:'renamed',declaredType:'INTEGER',database:'main',table:'left_meta',origin:'a'});assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();s=null;
 s=db.prepare('SELECT a AS z,a+1 AS z FROM left_meta WHERE z=7').statement;assert.equal(await s.step(),'row');assert.deepEqual([s.column(0),s.column(1)],[7n,8n]);assert.equal(await s.step(),'done');s.finalize();s=null;
 s=db.prepare('SELECT a AS x FROM left_meta WHERE x=7').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);assert.equal(await s.step(),'done');s.finalize();s=null;
 s=db.prepare('SELECT a+1 AS a FROM left_meta WHERE a=7').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),8n);s.finalize();s=null;
 assert.throws(()=>db.prepare('SELECT a AS x FROM left_meta WHERE missing=7'),e=>e.kind==='sqlite'&&e.message==='no such column: missing');
 s=db.prepare('SELECT rowid, _rowid_, oid FROM left_meta').statement;assert.equal(await s.step(),'row');assert.deepEqual([s.column(0),s.column(1),s.column(2)],[1n,1n,1n]);assert.deepEqual(s.columnMetadata(0),{name:'rowid',declaredType:'INTEGER',database:'main',table:'left_meta',origin:'rowid'});s.finalize();s=null;
 }finally{try{s?.finalize()}catch{}try{db?.closeDeferred()}catch{}await new Promise((r,j)=>bridge.server.close(e=>e?j(e):r()))}
});

test('public resolver metadata and typed values remain exact across database encodings',async()=>{
 const bridge=await startFixtureServer(root);
 try{
  for(const fixture of ['encoding-utf8','encoding-utf16le','encoding-utf16be']){
   const db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/${fixture}`));let s;
   try{
    s=db.prepare("SELECT NULL AS duplicate,NULL AS duplicate,'',9223372036854775807,1.5").statement;
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i).name),['duplicate','duplicate',"''",'9223372036854775807','1.5'],fixture);
    assert.deepEqual(s.columnMetadata(0),{name:'duplicate',declaredType:null,database:null,table:null,origin:null},fixture);
    assert.equal(await s.step(),'row',fixture);
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnType(i)),['null','null','text','integer','real'],fixture);
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.column(i)),[null,null,'',9223372036854775807n,1.5],fixture);
    assert.equal(await s.step(),'done',fixture);s.finalize();s=null;
   }finally{try{s?.finalize()}catch{}try{db.closeDeferred()}catch{}}
  }
 }finally{await new Promise((r,j)=>bridge.server.close(e=>e?j(e):r()))}
});

test('public INNER join preserves computed projection through ORDER BY alias and LIMIT',async()=>{
 const bridge=await startFixtureServer(root);let db,s;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/compound-metadata`));
  s=db.prepare('SELECT left_meta.a+1 AS x,length(right_meta.b) AS n FROM left_meta JOIN right_meta ON left_meta.a=7 ORDER BY x LIMIT 1').statement;
  assert.equal(s.columnCount,2);
  assert.deepEqual(s.columnMetadata(0),{name:'x',declaredType:null,database:null,table:null,origin:null});
  assert.deepEqual(s.columnMetadata(1),{name:'n',declaredType:null,database:null,table:null,origin:null});
  assert.equal(await s.step(),'row');
  assert.deepEqual([s.columnType(0),s.columnType(1)],['integer','integer']);
  assert.deepEqual([s.column(0),s.column(1)],[8n,1n]);
  assert.equal(await s.step(),'done');
 }finally{try{s?.finalize()}catch{}try{db?.closeDeferred()}catch{}await new Promise((r,j)=>bridge.server.close(e=>e?j(e):r()))}
});

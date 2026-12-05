import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../../src/index.ts';
import {PrivateKeyVmCursor} from '../../../src/internal/private-key-vm.ts';
import {SorterCursor} from '../../../src/internal/private-state.ts';
import {decodeRecord} from '../../../src/internal/record.ts';

const ordered='(VALUES(3),(1) UNION ALL SELECT 2 ORDER BY 1 LIMIT 1 OFFSET 1)';
const unique="(VALUES(1),(1.0) UNION SELECT '1')";
const inOrder=(rhs=ordered)=>`SELECT 2 IN (SELECT column1 FROM ${rhs}) AS result`;
const inUnion=(rhs=unique,bound=' LIMIT 1 OFFSET 1')=>`SELECT 'text' IN (SELECT typeof(column1) FROM ${rhs}${bound}) AS result`;

const bytesFor=enc=>readFileSync(new URL(`../../fixtures/row-vector/pairs-${enc}.db`,import.meta.url));
const openPairs=(enc,options)=>open(`data:application/octet-stream;base64,${bytesFor(enc).toString('base64')}`,options);

test('finite retained VALUES compound: child merge/identity feeds the positioned Output and actual Set',async()=>{
 for(const enc of ['utf8','utf16le','utf16be']){
  const db=await openPairs(enc);
  const run=async(sql,expected,slots=[null,null])=>{
   const st=db.prepare(sql).statement;
   try{
    const m=st.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['result',null,null,null,null],sql);
    assert.equal(st.parameterCount,slots[0]===null?0:1,sql);
    if(st.parameterCount)assert.equal(st.parameterName(1),'?1');
    for(let i=0;i<2;i++){
     if(slots[i]!==null)st.bind(1,slots[i]);
     assert.equal(await st.step(),'row',sql);
     assert.equal(st.columnType(0),typeof expected[i]==='bigint'?'integer':'text',sql);
     assert.equal(st.column(0),expected[i],sql);
     assert.equal(await st.step(),'done',sql);st.reset();
    }
   }finally{st.finalize();}
  };
  try{
   const {insert,seek}=PrivateKeyVmCursor.prototype;
   const {insertBounded,close}=SorterCursor.prototype;
   const events=[];
   PrivateKeyVmCursor.prototype.insert=async function(packed,...args){
    const field=decodeRecord(packed,this.info.encoding).values[0];
    events.push(['insert',this,field.storageClass==='text'?new TextDecoder(field.encoding).decode(field.bytes):field.value]);
    return insert.call(this,packed,...args);
   };
   PrivateKeyVmCursor.prototype.seek=async function(key,...args){
    const value=key.values[0], hit=await seek.call(this,key,...args);
    events.push(['seek',this,value.initialStorageClass==='integer'?value.integerValue():value.textValue(),hit]);
    return hit;
   };
   SorterCursor.prototype.insertBounded=async function(key,payload,cap,...args){events.push(['bounded',cap,payload[0].integerValue()]);return insertBounded.call(this,key,payload,cap,...args);};
   SorterCursor.prototype.close=function(){events.push(['close',this]);return close.call(this);};
   try{
    for(const [sql,value,bounded] of [[inOrder(),2n,true],[inUnion(),'text',false]]){
     events.length=0;await run(sql,[1n,1n]);
     assert.deepEqual(events.filter(e=>e[0]==='bounded'),bounded?Array.from({length:2},()=>[['bounded',2n,3n],['bounded',2n,1n]]).flat():[]);
     const set=events.filter(e=>e[0]==='insert'||e[0]==='seek');
     assert.equal(set.length,4,sql);
     for(const i of [0,2]){
      assert.deepEqual([set[i][0],set[i][2]],['insert',value]);
      assert.deepEqual(set[i+1],['seek',set[i][1],value,true]);
      assert.ok(events.slice(events.indexOf(set[i]),events.indexOf(set[i+1])).some(e=>e[0]==='close'),'producer sorter closed before live probe');
     }
    }
   }finally{Object.assign(PrivateKeyVmCursor.prototype,{insert,seek});Object.assign(SorterCursor.prototype,{insertBounded,close});}
   for(const [sql,value] of [
    [inOrder(ordered.replace(' ORDER BY 1','')),0n],
    [inOrder(ordered.replace(' OFFSET 1','')),0n],
    [inUnion(unique.replace(' UNION ',' UNION ALL ')),0n],
    [inUnion(unique,' LIMIT 1'),0n],
    [`SELECT column1 AS result FROM ${ordered}`,2n],
    [`SELECT typeof(column1) AS result FROM ${unique} LIMIT 1 OFFSET 1`,'text'],
   ])await run(sql,[value,value]);
   await run(inOrder('(VALUES(3),(1) UNION ALL SELECT 2 ORDER BY 1 LIMIT 1 OFFSET ?1)'),[0n,1n],[0n,1n]);
   const laterKey='VALUES(1,2),(1,3) UNION SELECT 1,4 ORDER BY 1,2 DESC LIMIT 1';
   const mergeFence={kind:'unsupported',code:null,unsupportedClassification:'temporary',
    message:'multi-column compound ORDER BY merge is not implemented'};
   // The same child SQL is supported only through the positioned FROM source.
   for(const sql of [laterKey,laterKey.replace('1,2 DESC','2 DESC'),
    'VALUES(1),(2) UNION SELECT 3 ORDER BY 1,1 DESC LIMIT 1',
    `SELECT (1,4) IN (${laterKey}) AS result`,
   ])assert.throws(()=>db.prepare(sql).statement.finalize(),mergeFence,sql);
   const retained=db.prepare(`SELECT column1,column2 FROM (${laterKey})`).statement;
   try{
    assert.equal(retained.columnCount,2);
    assert.equal(retained.parameterCount,0);
    assert.deepEqual([0,1].map(i=>{
     const m=retained.columnMetadata(i);return [m.name,m.declaredType];
    }),[['column1',null],['column2',null]]);
    for(let i=0;i<2;i++){
     assert.equal(await retained.step(),'row');
     assert.deepEqual([0,1].map(i=>[retained.columnType(i),retained.column(i)]),[['integer',1n],['integer',4n]]);
     assert.equal(await retained.step(),'done');retained.reset();
    }
   }finally{retained.finalize();}
   await run(`SELECT 4 IN (SELECT column2 FROM (${laterKey})) AS result`,[1n,1n]);
   await run(inOrder('(VALUES(3,1),(1,3) UNION SELECT 2,2 ORDER BY 2 LIMIT 1 OFFSET 1)'),[1n,1n]);
   await run(inOrder('(VALUES(3,1),(1,3) UNION SELECT 2,2 ORDER BY column2 DESC LIMIT 1 OFFSET 1)'),[1n,1n]);
   await run(inOrder('(VALUES(abs(-9223372036854775808)),(1) UNION ALL SELECT 2 ORDER BY 1 LIMIT 0)'),[0n,0n]);
   await run("SELECT 'A' IN (SELECT column1 FROM (VALUES('a'),('A') UNION SELECT 'z' ORDER BY 1 COLLATE NOCASE LIMIT 1)) AS result",[1n,1n]);
   await run('SELECT 1 IN (SELECT column1 FROM (VALUES(1),(1) UNION SELECT 2 UNION ALL SELECT abs(-9223372036854775808) LIMIT 1)) AS result',[1n,1n]);
   for(const [child,message] of [
    ['VALUES(1),(missing) UNION ALL SELECT 2 ORDER BY 1 LIMIT 0','no such column: missing'],
    ['VALUES(1),(missing) UNION SELECT 2,3 ORDER BY 99','no such column: missing'],
    ['VALUES(1),(missing) UNION SELECT 2,3 LIMIT badlimit','no such column: badlimit'],
    ['VALUES(1),(2) UNION SELECT 2,3 ORDER BY 99','SELECTs to the left and right of UNION do not have the same number of result columns'],
   ])assert.throws(()=>db.prepare(`SELECT 1 IN (SELECT column1 FROM (${child}) WHERE 0)`),{kind:'sqlite',code:1,message});
   assert.throws(()=>db.prepare(inOrder('(VALUES(3),(1) INTERSECT SELECT 2)')),{kind:'unsupported'});
   const overflow=db.prepare('SELECT 1 IN (SELECT column1 FROM (VALUES(abs(-9223372036854775808)),(1) UNION ALL SELECT 2 ORDER BY 1 LIMIT 1) WHERE ?1)').statement;
   try{
    const error={kind:'sqlite',code:1,message:'integer overflow'};
    for(const bind of [0n,1n,0n]){
     overflow.bind(1,bind);
     if(bind){await assert.rejects(overflow.step(),error);assert.throws(()=>overflow.reset(),error);}
     else {assert.equal(await overflow.step(),'row');assert.equal(overflow.column(0),0n);assert.equal(await overflow.step(),'done');overflow.reset();}
    }
   }finally{overflow.finalize();}
  }finally{db.close();}
 }
});

test('retained VALUES links validate child bounds, ELists, widths and ORDER before parent resolution',async()=>{
 const cases=[
  ['VALUES(leftmissing),(middlemissing) UNION SELECT rightmissing ORDER BY 1 LIMIT 0','rightmissing'],
  ['VALUES(leftmissing),(middlemissing) UNION ALL SELECT rightmissing ORDER BY 1 LIMIT 0','rightmissing'],
  ['VALUES(leftmissing),(middlemissing) UNION SELECT 3 LIMIT 0','middlemissing'],
  ['SELECT leftmissing UNION ALL VALUES(middlemissing),(rightmissing)','rightmissing'],
  ['VALUES(leftmissing),(middlemissing) UNION SELECT rightmissing LIMIT badlimit','badlimit'],
  ['VALUES(1),(missing) UNION SELECT 2,3 ORDER BY 99','missing'],
  ['VALUES(1),(2,3) UNION SELECT rightmissing',null,'all VALUES must have the same number of terms'],
  ['VALUES(leftmissing),(2,3) UNION SELECT 3',null,'SELECTs to the left and right of UNION do not have the same number of result columns'],
  ['VALUES(1),(2) UNION ALL SELECT 2,3 ORDER BY 99',null,'SELECTs to the left and right of UNION ALL do not have the same number of result columns'],
  ['VALUES(1),(2) UNION SELECT 3 ORDER BY 99',null,'1st ORDER BY term out of range - should be between 1 and 1','parentmissing'],
  ['VALUES(1),(2) UNION SELECT 3 ORDER BY missing, 99',null,'2nd ORDER BY term out of range - should be between 1 and 1'],
  ['VALUES(1),(2) UNION SELECT 3 ORDER BY missing',null,'1st ORDER BY term does not match any column in the result set','parentmissing'],
 ];
 for(const enc of ['utf8','utf16le','utf16be']){
  const db=await openPairs(enc);
  try{
   for(const [child,name,message,projection='column1'] of cases){
    const from=`FROM (${child}) WHERE 0`;
    for(const sql of [`SELECT 1 IN (SELECT ${projection} ${from}) AS result`,`SELECT ${projection} AS result ${from}`])
     assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,message:message??`no such column: ${name}`},sql);
   }
   for(const order of ['v','4-1']){
    const from=`FROM (VALUES(3),(2) UNION SELECT 4-1 AS v ORDER BY ${order} LIMIT 1)`;
    for(const [sql,value] of [[`SELECT column1 AS result ${from}`,2n],[`SELECT 2 IN (SELECT column1 ${from}) AS result`,1n]]){
     const st=db.prepare(sql).statement;
     try{
      const metadata=st.columnMetadata(0);
      assert.deepEqual([metadata.name,metadata.declaredType,st.parameterCount],['result',null,0]);
      for(let cycle=0;cycle<2;cycle++){
       assert.equal(await st.step(),'row');assert.equal(st.column(0),value);
       assert.equal(await st.step(),'done');st.reset();
      }
     }finally{st.finalize();}
    }
   }
  }finally{db.close();}
 }
});

test('retained compound sorter limits, suspension and cleanup preserve the first error',async()=>{
 const limited=await openPairs('utf8',{limits:{maxPrivateEntries:1}});
 try{
  const st=limited.prepare(inOrder()).statement;
  let first;
  await assert.rejects(st.step(),e=>(first=e,e.kind==='limit'));
  await assert.rejects(st.step(),e=>e===first);
  assert.throws(()=>st.reset(),e=>e===first);
  st.finalize();
  const next=limited.prepare('SELECT 1').statement;
  assert.equal(await next.step(),'row');next.finalize();
 }finally{limited.close();}

 const db=await openPairs('utf8');
 const {sort,close}=SorterCursor.prototype,now=Date.now;
 let enter,release,mode='cancel',clock=0;
 const entered=new Promise(resolve=>{enter=resolve;});
 const suspended=new Promise(resolve=>{release=resolve;});
 const closes=[];
 SorterCursor.prototype.close=function(){closes.push(this);return close.call(this);};
 SorterCursor.prototype.sort=async function(control){
  if(mode==='cancel'){enter(this);await suspended;await control.checkpoint(1);}
  if(mode==='timeout'){clock=100;await control.checkpoint(1);}
  return sort.call(this,control);
 };
 try{
  const st=db.prepare(inOrder()).statement;
  const controller=new AbortController(),pending=st.step({signal:controller.signal});
  try{
   const cursor=await Promise.race([entered,pending.then(()=>assert.fail('expected a suspended sorter'))]);
   assert.throws(()=>db.prepare('SELECT 1'),{kind:'misuse'});
   await assert.rejects(st.step(),{kind:'misuse'});
   controller.abort('retained child sort');release();
   let first;
   await assert.rejects(pending,e=>(first=e,e.kind==='cancelled'&&e.cause==='retained child sort'));
   assert.deepEqual(closes,[cursor]);
   assert.throws(()=>st.reset(),e=>e===first);
   mode='timeout';Date.now=()=>clock;
   await assert.rejects(st.step({timeoutMs:2}),e=>(first=e,e.kind==='timeout'));
   Date.now=now;
   assert.equal(closes.length,2);assert.notEqual(closes[1],cursor);
   assert.throws(()=>st.reset(),e=>e===first);
   mode='normal';
   assert.equal(await st.step(),'row');assert.equal(st.column(0),1n);
   assert.equal(closes.length,3,'bounded child is closed before the public row suspends');
   assert.equal(await st.step(),'done');
   assert.equal(new Set(closes).size,3);
  }finally{release();await pending.catch(()=>{});st.finalize();}
 }finally{Object.assign(SorterCursor.prototype,{sort,close});Date.now=now;db.close();}
});

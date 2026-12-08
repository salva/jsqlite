import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

// SQLite 3.53.4: sqlite3ProcessJoin creates ordinary TK_COLUMN operands.
// A missing trailing field in the older record has the schema default.
for(const [i,encoding] of ['UTF-8','UTF-16le','UTF-16be'].entries())test(`mixed USING reads the schema default (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`./cases/mixed-using-default/${encoding}.db`,import.meta.url));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/mixed-default.db');
 try{
  const s=db.prepare('SELECT p.n,j.key,j.value FROM p LEFT JOIN json_each(?1) j USING(key) ORDER BY p.n').statement;
  try{
   assert.deepEqual(Array.from({length:3},(_,i)=>s.columnMetadata(i)),[
    {name:'n',declaredType:'INTEGER',database:'main',table:'p',origin:'n'},
    {name:'key',declaredType:null,database:'main',table:'json_each',origin:'key'},
    {name:'value',declaredType:null,database:'main',table:'json_each',origin:'value'},
   ]);
   for(const [input,expected] of [['[11,22]',[[1n,1n,22n],[2n,0n,11n],[3n,null,null]]],['[33]',[[1n,null,null],[2n,0n,33n],[3n,null,null]]]]){
    s.bind(1,input);const rows=[];let phase;
    while((phase=await s.step())==='row')rows.push(Array.from({length:3},(_,i)=>[s.columnType(i),s.column(i)]));
    assert.equal(phase,'done');assert.deepEqual(rows,expected.map(row=>row.map(v=>[v===null?'null':'integer',v])));
    assert.equal(privateAccounting(s).openCursors,0);s.reset();
   }
  }finally{s.finalize()}
  const star=db.prepare("SELECT * FROM p LEFT JOIN json_each('[11,22]') j USING(key) WHERE p.n=1").statement;
  try{
   assert.equal(await star.step(),'row');
   assert.equal(star.columnMetadata(1).name,'key');
   assert.equal(star.columnType(1),'integer');assert.equal(star.column(1),1n);
   assert.equal(await star.step(),'done');
  }finally{star.finalize()}
 }finally{db.close()}
});

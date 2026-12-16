import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Typed expectations from pinned SQLite 3.53.4 on these same images.
// The two window cases distinguish identical empty bytes with and without
// aggregate context. In the FILTER case the second row inverts the first.
const cases = [
 ['stepped finals', `SELECT subtype(jsonb_group_array(a)),subtype(jsonb_group_object('k',a)) FROM t NOT INDEXED`, [[0n,74n]]],
 ['no steps and scalar consumer', `SELECT subtype(jsonb_group_array(a)),subtype(jsonb_group_object('k',a)),subtype(json_group_array(a)),subtype(json_group_object('k',a)),jsonb_group_array(a),jsonb_group_object('k',a),json_array(jsonb_group_array(a),jsonb_group_object('k',a),json_group_array(a),'[]') FROM t WHERE 0`, [[74n,74n,74n,74n,Uint8Array.of(11),Uint8Array.of(12),'[[],{},[],"[]"]']]],
 ['grouped NULL value and label', `SELECT a,subtype(jsonb_group_array(NULL)),subtype(jsonb_group_object(NULL,a)),hex(jsonb_group_array(NULL)),hex(jsonb_group_object(NULL,a)),json_object('b',jsonb_group_object('k',a),'t',json_group_array(a),'s',a) FROM t GROUP BY a ORDER BY a`, [1,2].map(n=>[`[${n}]`,0n,74n,'1B00','0C',`{"b":{"k":"[${n}]"},"t":["[${n}]"],"s":"[${n}]"}`])],
 ['filtered finals', `SELECT subtype(jsonb_group_array(a) FILTER (WHERE 0)),subtype(jsonb_group_object(NULL,a)),hex(jsonb_group_object(NULL,a)) FROM t`, [[74n,74n,'0C']]],
 ['window retained context', `SELECT a,subtype(jsonb_group_array(a) FILTER (WHERE a='[1]') OVER w),subtype(jsonb_group_object(NULL,a) OVER w),hex(jsonb_group_array(a) FILTER (WHERE a='[1]') OVER w),hex(jsonb_group_object(NULL,a) OVER w) FROM t WINDOW w AS (ORDER BY a ROWS BETWEEN CURRENT ROW AND CURRENT ROW) ORDER BY a`, [['[1]',0n,74n,'4B375B315D','0C'],['[2]',0n,74n,'0B','0C']]],
 ['window absent context', `SELECT a,subtype(jsonb_group_array(a) OVER w),subtype(jsonb_group_object('k',a) OVER w),hex(jsonb_group_array(a) OVER w),hex(jsonb_group_object('k',a) OVER w) FROM t WINDOW w AS (ORDER BY a ROWS BETWEEN 1 PRECEDING AND 1 PRECEDING) ORDER BY a`, [['[1]',74n,74n,'0B','0C'],['[2]',0n,74n,'4B375B315D','6C176B375B315D']]],
 ['window scalar consumer', `SELECT a,subtype(jsonb_group_array(a) OVER w),subtype(jsonb_group_object('k',a) OVER w),json_array(jsonb_group_object('k',a) OVER w,json_group_array(a) OVER w) FROM t WINDOW w AS (ORDER BY a ROWS 1 PRECEDING) ORDER BY a`, [['[1]',0n,74n,'[{"k":"[1]"},["[1]"]]'],['[2]',0n,74n,'[{"k":"[1]","k":"[2]"},["[1]","[2]"]]']]],
];

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) {
 for (const [label,sql,expected] of cases) test(`JSON aggregate subtype ${encoding}: ${label}`, async()=>{
  const bytes=readFileSync(new URL(`./fixtures/positioned-arrow-${encoding}.db`,import.meta.url));
  const prior=globalThis.fetch;
  let db;
  try {
   globalThis.fetch=async()=>new Response(bytes);
   db=await open('https://fixture.invalid/json-aggregate-subtype');
  } finally { globalThis.fetch=prior; }
  try {
   const {statement}=db.prepare(sql);
   try {
    for (let pass=0;pass<2;pass++) {
     const actual=[];
     for (let state;(state=await statement.step())!=='done';) {
      assert.equal(state,'row');
      actual.push(Array.from({length:statement.columnCount},(_,i)=>[
       statement.columnType(i),statement.column(i),
      ]));
     }
     assert.deepEqual(actual,expected.map(row=>row.map(value=>[
      typeof value==='bigint'?'integer':typeof value==='string'?'text':'blob',value,
     ])));
     if (pass===0) statement.reset();
    }
   } finally { statement.finalize(); }
  } finally { db.close(); }
 });
}

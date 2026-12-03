import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createPositionedProjection} from '../../src/internal/select-projection.ts';

const source={table:{columns:[{name:'x'}]}};
const direct={source,columnIndex:0,resolution:'direct',expression:{reduction:{}}};

test('positioned projection owns physical slots, REAL, merged exits and phase fallback',()=>{
 const ops=[]; let cursor=4, next=9;
 const project=createPositionedProjection({ops,allocate:()=>next++,
   bindColumn:(_source,index)=>({kind:'column',index,cursor,...(index>=0?{physicalColumnIndex:2,affinity:'real'}:{})}),
   compileColumn:()=>assert.fail('expected a direct read'),compileResult:()=>21});
 project.emitProjection([direct,{...direct,columnIndex:-1},{...direct,resolution:'coalesce',mergedSources:[{source,columnIndex:0},{source,columnIndex:0}]}],1,false);
 cursor=5;
 project.emitProjection([direct],4,true);
 assert.deepEqual(ops,[
   {code:'Column',p1:2,p2:1,p3:4},{code:'RealAffinity',p1:1},{code:'Rowid',p1:4,p2:2},
   {code:'Column',p1:2,p2:9,p3:4},{code:'RealAffinity',p1:9},{code:'NotNull',p1:9,p2:3,jump:10},
   {code:'Column',p1:2,p2:10,p3:4},{code:'RealAffinity',p1:10},{code:'NotNull',p1:10,p2:3,jump:10},
   {code:'Null',p2:3},{code:'Copy',p1:21,p2:4},
 ]);
});

test('positioned snapshots share emission and retain source order, demand and identity',()=>{
 const ops=[], retained=[]; let next=5;
 const other={table:{columns:[{name:'y'}]}};
 const project=createPositionedProjection({ops,range:count=>{const first=next;next+=count;return first;},allocate:()=>next++,
   bindColumn:(s,i)=>i<0?{kind:'column',index:i,cursor:s===source?2:3}:{kind:'register',register:19},
   compileColumn:expr=>expr.register});
 project.emitSnapshots([source,other],s=>s===source,(s,first,identity)=>retained.push([s,first,identity,ops.length]));
 assert.deepEqual(ops,[{code:'Copy',p1:19,p2:5},{code:'Rowid',p1:2,p2:6},{code:'Null',p2:7},{code:'Rowid',p1:3,p2:8}]);
 assert.deepEqual(retained,[[source,5,6,2],[other,7,8,4]]);
});

test('positioned WHERE caller hands live projection and snapshots into delivery, not ordinary scan',()=>{
 const text=readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const body=text.slice(text.indexOf('function compileInnerTableSelect('),text.indexOf('delivery.finish()',text.indexOf('function compileInnerTableSelect(')));
 assert.match(body,/compileTermPredicate\(term\)[^\n]*\n  const projection=createPositionedProjection/);
 assert.match(body,/createSelectDelivery[\s\S]*emitProjection:!owner\?\.consumeRow&&owner\?\.destination\?\.kind!=='exists'\?\(\)=>projection\.emitProjection/);
 assert.match(body,/projection\.emitSnapshots[\s\S]*owner\.consumeRow![\s\S]*delivery\.innerLoop\(\);\s*const joinedBodyEnd/);
 assert.match(body,/delivery\.continueAt\(levels\.at\(-1\)!\.nextAt\)[\s\S]*delivery\.sortTail\(/);
 assert.doesNotMatch(text.slice(text.indexOf('function compileTableSelectProducer(')),/createPositionedProjection\(/);
});

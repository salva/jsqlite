import test from 'node:test';
import assert from 'node:assert/strict';
import {transientColumnNames} from '../../src/internal/resolve.ts';
test('select.c unique transient names share resolver and producer owner',()=>{
 const input=['x:','x:','X:','x:1','x:'];
 assert.deepEqual(transientColumnNames(input),['x:','x:1','X:2','x:3','x:4']);
 assert.deepEqual(input,['x:','x:','X:','x:1','x:']);
 assert.ok(Object.isFrozen(transientColumnNames(input)));
 assert.deepEqual(transientColumnNames(['x:9','x:9']),['x:9','x:1']);
 assert.deepEqual(transientColumnNames(['Ä','ä','A','a']),['Ä','ä','A','a:1']);
});
test('SQLite assigns 1-based fallback names before collision handling',()=>{
 assert.deepEqual(transientColumnNames(['COLUMN2','TrUe',null,'false','column4','true:1']),
  ['COLUMN2','column2:1','column3','column4','column4:1','true:1']);
});
test('select.c randomizes after suffix four and wraps unsigned counter',t=>{
 let calls=0,seed=100;
 t.mock.method(globalThis.crypto,'getRandomValues',array=>{calls++;array[0]=seed;return array;});
 assert.deepEqual(transientColumnNames(['x','x','x','x','x']),['x','x:1','x:2','x:3','x:4']);
 assert.equal(calls,1);
 calls=0;
 assert.deepEqual(transientColumnNames(['x','x','x','x','x','x']),['x','x:1','x:2','x:3','x:4','x:101']);
 assert.equal(calls,3);
 calls=0;seed=0xffffffff;
 assert.deepEqual(transientColumnNames(['x','x','x','x','x','x']),['x','x:1','x:2','x:3','x:4','x:0']);
 assert.equal(calls,2);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sqlitePatternCompare} from '../../src/internal/pattern.ts';
const cases=JSON.parse(fs.readFileSync(new URL('./cases/pattern-class-state.json',import.meta.url)));
let checks=0;
for(const [pattern,input,expected] of cases){
  if(pattern===null||input===null)continue; // NULL propagation belongs to Function.
  assert.equal(sqlitePatternCompare(pattern,input,'glob',null),Boolean(expected),JSON.stringify({pattern,input}));
  checks++;
}
console.log(JSON.stringify({outcome:'pass',primitiveChecks:checks}));

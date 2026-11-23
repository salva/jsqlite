import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

const {fixtures,cases}=JSON.parse(readFileSync(new URL('./cases/physical-where-schedule-native.json',import.meta.url)));
const error=(phase,{kind,code,extendedCode,message})=>({phase,kind,code,extendedCode,message});
const keys=[':gone',':discard',':live','?1','?5','?8'];
const access={scan:'Rewind',false:'Rewind',point:'SeekRowid',range:'SeekRowidRange',index:'IndexSeekPrefix',indexRange:'IndexSeekPrefix',in:'InListValue',or:'IndexSeekPrefix',overlap:'IndexSeekPrefix',limit:'SeekRowid',subquery:'SeekRowid',volatile:'SeekRowid',guard:'SeekRowid'};
function checkProgram(db,sql,id){
  const ops=compileTableSelect(parseSql(sql).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER).ops;
  const pos=ops.findIndex(op=>op.code===access[id]);
  assert.ok(pos>=0,`${id}: expected access operation`);
  const functions=ops.flatMap((op,i)=>op.code==='Function'||op.code==='PureFunc'?[i]:[]);
  if(['false','subquery','volatile'].includes(id)){
    assert.ok(functions.length&&functions.every(i=>i>pos),`${id}: keep function in positioned path`);
  }else if(id!=='overlap'){
    assert.equal(functions.length,1,`${id}: exactly one emitted function, not a residual duplicate`);
    assert.ok(functions[0]<pos,`${id}: function before positioning`);
  }
  const guard=ops.findIndex(op=>op.code==='IfNot'&&op.residual&&op.p2>pos);
  if(!['subquery','volatile'].includes(id))assert.ok(guard>=0&&guard<pos,`${id}: pre-loop exit`);
  if(id==='limit')assert.ok(ops.some((op,i)=>i<functions[0]&&op.code==='IfNot'&&op.p2>pos));
  if(['or','overlap'].includes(id)){
    assert.equal(ops.filter(op=>op.code==='Gosub').length,2);
    assert.equal(ops.filter(op=>op.code==='RowSetTest').length,2);
  }
}

for(const fixture of fixtures)test(`physical WHERE schedule and NULL-test construction: ${fixture.encoding}`,async()=>{
  const bytes=readFileSync(new URL(`../../${fixture.db}`,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),fixture.sha256);
  assert.equal(bytes.readUInt32BE(56),fixture.header);
  const fetch=globalThis.fetch;
  let db;
  try{
    globalThis.fetch=async()=>new Response(bytes);
    db=await open('https://fixture.invalid/physical-where');
    for(const {id,sql,...expected} of cases){
      if(expected.error){assert.throws(()=>db.prepare(sql),e=>{assert.deepEqual(error('prepare',e),expected.error,sql);return true;});continue;}
      if(access[id])checkProgram(db,sql,id);
      const {statement:st}=db.prepare(sql);
      try{
        assert.deepEqual([Array.from({length:st.parameterCount},(_,i)=>st.parameterName(i+1)),keys.map(k=>st.parameterIndex(k))],expected.params,sql);
        assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>['name','declaredType','database','table','origin'].map(k=>st.columnMetadata(i)[k])),expected.cols,sql);
        for(const [pass,want] of expected.runs.entries()){
          for(let i=1;i<=st.parameterCount;i++)st.bind(i,BigInt(i+100*pass));
          const rows=[];let end,reset=0;
          try{
            while((end=await st.step())==='row')rows.push(Array.from({length:st.columnCount},(_,i)=>{
              const type=st.columnType(i),value=st.column(i);
              return [type,type==='integer'?String(value):type==='blob'?Array.from(value):value];
            }));
          }catch(e){end=error('step',e);}
          try{st.reset();}catch(e){reset=error('reset',e);}
          assert.deepEqual({rows,end,reset},want,sql);
        }
      }finally{st.finalize();}
      assert.equal(expected.finalize,0,sql);
    }
  }finally{try{db?.close();}finally{globalThis.fetch=fetch;}}
});

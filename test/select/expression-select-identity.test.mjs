import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenize,encodeSql} from '../../src/internal/tokenize.ts';
import {jsonTableInputReady} from '../../src/internal/json-table-plan.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {expressionStructurallyEqual,expandAndResolveSelect,resolvedProducerProjection,resolvedExpressionAffinity,resolvedIndexExpressionCarrier,resolvedColumnCarrier,resolvedGeneratedExpressionCarrier,resolvedExpressionCarrier} from '../../src/internal/resolve.ts';
test('scalar OVER diagnostics defer to a later aborting name error',()=>{
 for(const [sql,message] of [
  ['SELECT abs(unknown_function()) OVER ()','no such function: unknown_function'],
  ['SELECT abs(row_number()) OVER ()','misuse of window function row_number()'],
  ['SELECT unknown_function(abs(1) OVER ())','abs() may not be used as a window function'],
  ['SELECT abs(1,2) OVER ()','abs() may not be used as a window function'],
  ['SELECT unknown_function() OVER ()','no such function: unknown_function'],
 ])assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map()}),e=>e.message===message,sql);
 assert.throws(()=>expandAndResolveSelect(parseSql('SELECT abs(1) OVER () + missing').statement,{tables:new Map()}),e=>e.message==='no such column: missing');
});
test('IN resolves child names before LHS, but admits width after LHS names',()=>{
 for(const [sql,message] of [
  ['SELECT missing_left IN (SELECT missing_right)','no such column: missing_right'],
  ['SELECT missing_left IN (SELECT 1,2)','no such column: missing_left'],
  ['SELECT (1,2) IN (SELECT missing_right)','no such column: missing_right'],
  ['SELECT 1 IN (SELECT 1,2)','sub-select returns 2 columns - expected 1'],
 ])assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map()}),e=>e.message===message,sql);
 for(const sql of ['SELECT (1,2) IN (SELECT 1,2)','SELECT (SELECT 1,2) IN (SELECT 1,2)'])
  assert.doesNotThrow(()=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map()}),sql);
});
test('metadata module declarations preserve Result1 and SchemaOpt hidden slots',()=>{
 const resolve=sql=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map()});
 const table=resolve("SELECT * FROM pragma_table_info('sqlite_schema')");
 assert.deepEqual(table.result.map(r=>r.name),['cid','name','type','notnull','dflt_value','pk']);
 assert.deepEqual(table.result.map(r=>r.descriptor.declaredType),[null,null,null,null,null,null]);
 assert.equal(table.sources[0].table.columns.length,8);
 const hidden=resolve("SELECT arg,schema FROM pragma_table_info('sqlite_schema')");
 assert.deepEqual(hidden.result.map(r=>r.columnIndex),[6,7]);
 assert.deepEqual(hidden.result.map(r=>r.descriptor.declaredType),['','']);
 const db=resolve('SELECT * FROM pragma_database_list');
 assert.deepEqual(db.result.map(r=>r.name),['seq','name','file']);
 assert.equal(db.sources[0].table.columns.length,3);
});
test('JSON module declarations retain hidden addresses without star publication',()=>{
 for(const name of ['json_each','json_tree','jsonb_each','jsonb_tree']){
  const resolve=cols=>expandAndResolveSelect(parseSql(`SELECT ${cols} FROM ${name}('[7]')`).statement,{tables:new Map()});
  const star=resolve('*');
  assert.deepEqual(star.result.map(r=>r.name),['key','value','type','atom','id','parent','fullkey','path']);
  assert.equal(star.sources[0].table.columns.length,10);
  const explicit=resolve('json,root');
  assert.deepEqual(explicit.result.map(r=>r.columnIndex),[8,9]);
  assert.deepEqual(explicit.result.map(r=>r.descriptor.declaredType),['','']);
 }
});
test('ON right-source validation follows linked nested cursor identity',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['t1',table]])};
 for(const [join,condition,error] of [
  ['LEFT JOIN','(SELECT z.a)=y.a','ON clause references tables to its right'],
  ['JOIN','(SELECT z.a)=y.a',null],
  ['LEFT JOIN','(SELECT a FROM t1 z LIMIT 1)=y.a',null],
  ['LEFT JOIN','(SELECT missing)=y.a','no such column: missing'],
 ]){
  const run=()=>expandAndResolveSelect(parseSql(`SELECT x.a FROM t1 x ${join} t1 y ON ${condition} JOIN t1 z ON 1`).statement,schema);
  if(error)assert.throws(run,e=>e.message===error);else assert.doesNotThrow(run);
 }
 for(const sql of [
  'SELECT x.a FROM t1 x JOIN t1 y ON z.a=y.a RIGHT JOIN t1 z ON 1',
  'SELECT x.a FROM t1 x JOIN t1 y ON z.a=y.a FULL JOIN t1 z ON 1',
 ])assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,schema),e=>e.message==='ON clause references tables to its right');
 for(const [argument,error] of [
  ['(SELECT z.a)','table-function argument references tables to its right'],
  ['(SELECT a FROM t1 z LIMIT 1)',null],
 ]){
  const run=()=>expandAndResolveSelect(parseSql(`SELECT x.a FROM t1 x LEFT JOIN json_each(${argument}) j ON 1 JOIN t1 z ON 1`).statement,schema);
  if(error)assert.throws(run,e=>e.message===error);else assert.doesNotThrow(run);
 }
});
test('expression child validates every VALUES width before scalar or EXISTS admission',()=>{
 for(const sql of ['SELECT EXISTS(VALUES(1),(2,3))','SELECT (VALUES(1),(2,3))','SELECT EXISTS(VALUES(1,2),(3))']){
  assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map(),views:new Map()}),error=>error.message==='all VALUES must have the same number of terms',sql);
 }
});
test('compound producer width errors precede scalar consumer width admission',()=>{
 for(const op of ['UNION ALL','UNION','INTERSECT','EXCEPT']){
  for(const wrapper of ['SELECT (%s)','SELECT EXISTS(%s)']){
   const sql=wrapper.replace('%s',`SELECT 1,2 ${op} SELECT 3`);
   assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,{tables:new Map(),views:new Map()}),error=>error.message===`SELECTs to the left and right of ${op} do not have the same number of result columns`,sql);
  }
 }
 assert.throws(()=>expandAndResolveSelect(parseSql('SELECT (SELECT 1,2 UNION ALL SELECT 3,4)').statement,{tables:new Map(),views:new Map()}),error=>error.message==='sub-select returns 2 columns - expected 1');
});
test('VALUES row carriers retain later correlated children before destination truncation',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['t1',table]]),views:new Map()};
 for(const sql of ['SELECT (VALUES(1),((SELECT x.a))) FROM t1 x','SELECT EXISTS(VALUES(1),((SELECT x.a))) FROM t1 x']){
  const plan=expandAndResolveSelect(parseSql(sql).statement,schema);
  const child=plan.nested[0],rows=child.valuesRowPlans;
  assert.equal(rows.length,2);
  assert.equal(rows[0].correlated,false);
  assert.equal(rows[1].correlated,true);
  assert.equal(child.correlated,true);
  assert.equal(rows[1].nested[0].columnUses[0].source,plan.sources[0]);
  assert.ok(child.nested.includes(rows[1].nested[0]));
  assert.equal(child.result,rows[1].result);
  assert.ok(Object.isFrozen(rows));
 }
 for(const sql of ['SELECT (VALUES(1),((SELECT missing)))','SELECT EXISTS(VALUES(1),((SELECT missing)))'])assert.throws(()=>expandAndResolveSelect(parseSql(sql).statement,schema),e=>e.message==='no such column: missing');
});
test('LIMIT OFFSET nested SELECT resolution cannot capture enclosing source',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['t1',table]]),views:new Map()};
 for(const suffix of ['LIMIT (SELECT x.a)','LIMIT 1 OFFSET (SELECT x.a)'])assert.throws(()=>expandAndResolveSelect(parseSql('SELECT x.a FROM t1 x '+suffix).statement,schema),e=>e.message==='no such column: x.a');
 for(const suffix of ['LIMIT (SELECT y.a FROM t1 y)','LIMIT 1 OFFSET (SELECT y.a FROM t1 y)']){
  const plan=expandAndResolveSelect(parseSql('SELECT x.a FROM t1 x '+suffix).statement,schema);
  assert.equal(plan.nested.length,1);
  const child=plan.nested[0];
  assert.equal(child.correlated,false);
  assert.equal(child.columnUses[0].source,child.sources[0]);
  assert.notEqual(child.sources[0],plan.sources[0]);
 }
});
test('FULL USING deferred affinity belongs to first merged column, not value arm',()=>{
 const make=(name,affinity)=>({kind:'table',name,tableName:name,rootPage:2,columns:[{name:'a',declaredType:affinity.toUpperCase(),affinity,collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]});
 const schema={tables:new Map([['t1',make('t1','text')],['t2',make('t2','integer')]]),views:new Map()};
 for(const [from,expected] of [['t1 FULL JOIN t2 USING(a)','text'],['t2 FULL JOIN t1 USING(a)','integer']]){
  const plan=expandAndResolveSelect(parseSql(`SELECT a, (a), a COLLATE binary, +a FROM ${from}`).statement,schema);
  for(let i=0;i<3;i++)assert.equal(resolvedExpressionAffinity(plan.result[i].expression.reduction,plan),expected);
  assert.equal(resolvedExpressionAffinity(plan.result[3].expression.reduction,plan),undefined);
 }
});
test('catalog alternate qualifiers remain hidden by explicit source alias',()=>{
 const table={kind:'table',name:'sqlite_master',tableName:'sqlite_master',rootPage:1,columns:[{name:'name',declaredType:'TEXT',affinity:'text',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['sqlite_master',table]]),views:new Map()};
 for(const name of ['sqlite_master','sqlite_schema']){
  assert.throws(()=>expandAndResolveSelect(parseSql(`SELECT ${name}.name FROM sqlite_master AS x`).statement,schema),e=>e.message===`no such column: ${name}.name`);
  const plan=expandAndResolveSelect(parseSql(`SELECT ${name}.name FROM sqlite_master`).statement,schema);
  assert.equal(plan.columnUses[0].source,plan.sources[0]);
 }
 const plan=expandAndResolveSelect(parseSql('SELECT x.name FROM sqlite_master AS x').statement,schema);
 assert.equal(plan.columnUses[0].source,plan.sources[0]);
});
test('table-function argument-only outer reference marks child correlated',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['t1',table]])};
 const plan=expandAndResolveSelect(parseSql('SELECT x.a, (SELECT j.value FROM json_each(x.a) j) FROM t1 x').statement,schema);
 assert.equal(plan.nested.length,1);
 const child=plan.nested[0];
 assert.equal(child.correlated,true);
 const use=child.columnUses.find(use=>use.source===plan.sources[0]);
 assert.ok(use);
 assert.equal(use.selectDepth,1);
 assert.notEqual(child.sources[0],plan.sources[0]);
});
test('FULL USING star expansion keeps merged carrier distinct from explicit column',()=>{
 const make=name=>({kind:'table',name,tableName:name,rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]});
 const schema={tables:new Map([['l',make('l')],['r',make('r')]])};
 for(const projection of ['*','l.*','r.*']){
  const plan=expandAndResolveSelect(parseSql(`SELECT ${projection} FROM l FULL JOIN r USING(a)`).statement,schema);
  assert.equal(plan.result.length,1);
  assert.equal(plan.result[0].resolution,'coalesce');
  assert.deepEqual(plan.result[0].mergedSources.map(ref=>ref.source),plan.sources);
 }
 for(const [projection,index] of [['l.a',0],['r.a',1]]){
  const plan=expandAndResolveSelect(parseSql(`SELECT ${projection} FROM l FULL JOIN r USING(a)`).statement,schema);
  assert.equal(plan.result[0].resolution,'direct');
  assert.equal(plan.result[0].source,plan.sources[index]);
 }
});
test('function diagnostics follow source pre-order while names abort',()=>{
 for(const [expression,message] of [
  ['row_number(missing)','no such column: missing'],
  ['row_number(1)','wrong number of arguments to function row_number()'],
  ['lag(missing)','no such column: missing'],
  ['row_number() + unknown_function()','no such function: unknown_function'],
  ['unknown_function() + row_number()','misuse of window function row_number()'],
  ['row_number() + rank(1)','wrong number of arguments to function rank()'],
  ['rank(1) + row_number()','misuse of window function row_number()'],
 ])assert.throws(()=>expandAndResolveSelect(parseSql(`SELECT ${expression}`).statement,{tables:new Map()}),e=>e.message===message);
});
test('result name errors retain priority over bare window misuse',()=>{
 for(const expression of ['missing + row_number()','row_number() + missing']){
  assert.throws(()=>expandAndResolveSelect(parseSql(`SELECT ${expression}`).statement,{tables:new Map()}),error=>error.message==='no such column: missing');
 }
});
test('CAST resolver affinity consumes raw typetoken semantic spans',()=>{
 for(const [type,affinity] of [
  ['','numeric'],['""','numeric'],['REAL /*INT*/','real'],
  ['REAL /*INT*/ CHAR','integer'],['REAL /*BLOB*/ CHAR','text'],
  ['BLOB /*INT*/ (5)','integer'],['"REAL INT"','integer'],
 ]){
  const plan=expandAndResolveSelect(parseSql(`SELECT CAST(1 AS ${type})`).statement,{tables:new Map(),views:new Map()});
  assert.equal(resolvedExpressionAffinity(plan.result[0].expression.reduction,plan),affinity,type);
 }
});
test('resolved column affinity follows address through aliases and scalar SELECT',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,integerPrimaryKey:null,primaryKey:[],storageKey:[],indexes:[],withoutRowid:false,columns:[{name:'a',declaredType:'TEXT',affinity:'text',collation:null},{name:'b',declaredType:null,affinity:'blob',collation:null}]};
 const schema={tables:new Map([['t1',table]]),views:new Map()};
 for(const [sql,expected] of [
  ['SELECT rowid,a,b FROM t1',['integer','text','blob']],
  ['SELECT ((rowid)),a COLLATE binary,+a FROM t1',['integer','text',undefined]],
  ['SELECT (SELECT rowid FROM t1),(SELECT a FROM t1)',['integer','text']],
  ['SELECT a AS x FROM t1 ORDER BY x',['text']],
 ]){
  const plan=expandAndResolveSelect(parseSql(sql).statement,schema);
  assert.deepEqual(plan.result.map(item=>resolvedExpressionAffinity(item.expression.reduction,plan)),expected,sql);
 }
});
test('stored index StringToId converts only root or immediate COLLATE string',()=>{
 const table={kind:'table',name:'t1',primaryKey:[],storageKey:[],withoutRowid:false,columns:[{name:'a',affinity:'integer'}]};
 const source={table,cursorId:-1,tableName:'t1',alias:'kept'};
 for(const [sql,column] of [["'a'",true],["(('a'))",true],["('a') COLLATE binary",true],["'a' COLLATE binary COLLATE nocase",false],["'a'||''",false]]){
  const expression=parseSql(`SELECT ${sql}`).statement.result[0];
  const carrier=resolvedIndexExpressionCarrier(source,expression);
  assert.equal(!!carrier.column,column,sql);
  if(column){assert.equal(carrier.column.source,source);assert.equal(carrier.column.columnIndex,0);}
 }
});
test('synthetic column carrier preserves logical source and rowid address',()=>{
 const source={cursorId:19,alias:'original'};
 for(const columnIndex of [-1,0,3]){
  const carrier=resolvedColumnCarrier(source,columnIndex);
  assert.equal(carrier.column.source,source);
  assert.equal(carrier.column.columnIndex,columnIndex);
  assert.equal(carrier.column.selectDepth,0);
  assert.equal(carrier.column.expression,carrier.reduction);
  assert.deepEqual(carrier.children,[]);
 }
});
test('generated carrier checks unreached registration but defers conditional date purity',()=>{
 for(const [sql,error] of [['CASE WHEN 0 THEN random() ELSE a END',true],["CASE WHEN 0 THEN datetime('now') ELSE a END",false],["datetime('now')",false]]){
  const expr=parseSql(`SELECT ${sql}`).statement.result[0];
  const table={kind:'table',name:'t1',primaryKey:[],storageKey:[],withoutRowid:false,columns:[{name:'a',affinity:'integer'},{name:'b',affinity:'blob',generatedExpr:expr,generatedStorage:'virtual'}]};
  const source={table,cursorId:-1,tableName:'t1',alias:null};
  if(error){assert.throws(()=>resolvedGeneratedExpressionCarrier(source,1),/non-deterministic functions prohibited in generated columns/);continue;}
  const carrier=resolvedGeneratedExpressionCarrier(source,1);
  const visit=node=>{assert.equal(node.selfReference,'generated');if(node.column)assert.equal(node.column.source,source);node.children.forEach(visit);};
  visit(carrier);
 }
});
test('alias carrier substitutes resolved expression while preserving parenthesized use edge',()=>{
 const alias=parseSql('SELECT ((answer))').statement.result[0].reduction;
 const target=parseSql('SELECT 17+2').statement.result[0].reduction;
 let inner=alias;
 while(inner.signature==='expr ::= LP expr RP')inner=inner.children.find(x=>x.kind==='reduction'&&x.signature.startsWith('expr ::='));
 for(const key of [alias,inner]){
  const carrier=resolvedExpressionCarrier({columnUses:[],aliasUses:new Map([[key,target]])},alias);
  assert.equal(carrier.reduction,target);
  assert.equal(carrier.sourceReduction,alias);
  assert.equal(carrier.column,null);
  assert.ok(Object.isFrozen(carrier));
 }
});
test('scalar carrier does not fabricate SELECT ownership or generated purity',()=>{
 const reduction=parseSql('SELECT ((abs(1)))').statement.result[0].reduction;
 const carrier=resolvedExpressionCarrier({columnUses:[],aliasUses:new Map(),nested:[]},reduction);
 const visit=node=>{
  assert.equal(node.select,undefined);
  assert.equal(node.selfReference,undefined);
  assert.ok(Object.isFrozen(node));
  node.children.forEach(visit);
 };
 visit(carrier);
 assert.equal(carrier.sourceReduction,reduction);
});
test('nested SELECT carrier retains resolver-owned correlated plan without conflating equal syntax',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const plan=expandAndResolveSelect(parseSql('SELECT ((SELECT x.a)), ((SELECT x.a)) FROM t1 x').statement,{tables:new Map([['t1',table]]),views:new Map()});
 assert.equal(plan.nested.length,2);
 const carriers=plan.result.map(item=>resolvedExpressionCarrier(plan,item.expression.reduction));
 for(let i=0;i<2;i++){
  assert.equal(carriers[i].select,plan.nested[i]);
  assert.equal(carriers[i].select.correlated,true);
  assert.equal(carriers[i].sourceReduction,plan.result[i].expression.reduction);
  assert.equal(carriers[i].select.columnUses[0].source,plan.sources[0]);
 }
 assert.notEqual(carriers[0].select,carriers[1].select);
});
test('module input readiness requires positioned external identity, not lexical scope',()=>{
 const table={kind:'table',name:'t1',tableName:'t1',rootPage:2,columns:[{name:'a',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[]};
 const schema={tables:new Map([['t1',table]]),views:new Map()};
 for(const sql of ['SELECT x.a FROM t1 x','SELECT (SELECT x.a) FROM t1 x']){
  const plan=expandAndResolveSelect(parseSql(sql).statement,schema);
  const carrier=resolvedExpressionCarrier(plan,plan.result[0].expression.reduction);
  assert.equal(jsonTableInputReady(carrier,new Set()),false);
  assert.equal(jsonTableInputReady(carrier,new Set([{...plan.sources[0]}])),false);
  assert.equal(jsonTableInputReady(carrier,new Set([plan.sources[0]])),true);
 }
 const local=expandAndResolveSelect(parseSql('SELECT (SELECT y.a FROM t1 y)').statement,schema);
 assert.equal(jsonTableInputReady(resolvedExpressionCarrier(local,local.result[0].expression.reduction),new Set()),true);
});
test('QNUMBER semantic production normalizes tokens without changing lexical spans',()=>{
 const sql='SELECT 2_147_483_648,1_2.5,0x8000_0000';
 const raw=tokenize(encodeSql(sql)).filter(t=>t.kind==='integer'||t.kind==='float');
 const plan=parseSql(sql).statement;
 for(let i=0;i<raw.length;i++){
  const semantic=plan.result[i].tokens[0];
  assert.equal(semantic.text,raw[i].text.replaceAll('_',''));
  assert.equal(semantic.startByte,raw[i].startByte);
  assert.equal(semantic.endByte,raw[i].endByte);
  assert.ok(raw[i].text.includes('_'));
 }
 for(const expression of ['1__2','1_.2','0x1__2'])assert.throws(()=>parseSql(`SELECT ${expression}`),/unrecognized token/);
});
test('integer expression comparison respects EP_IntValue rather than runtime int64 equality',()=>{
 for(const [left,right,equal] of [
  ['1','01',true],['0x1','1',true],['2147483647','0x7fffffff',true],
  ['2147483648','02147483648',false],['2147483648','0x80000000',false],
  ['9223372036854775807','09223372036854775807',false],
  ['0x80000000','0X80000000',false],['2147483648','2147483648',true],
  ['2_147_483_648','2147483648',true],['0x8000_0000','0x80000000',true],
  ['2_147_483_648','02147483648',false],['1_2.5','12.5',true],
  ['1.2e1_0','1.2e10',true],['1_2.5','12.50',false],
 ]){
  const plan=parseSql(`SELECT ${left},${right}`).statement;
  assert.equal(expressionStructurallyEqual(plan.result[0],plan.result[1],[],false),equal,`${left} versus ${right}`);
 }
});
test('resolved column identity overrides spelling for window expression comparison',()=>{
 const plan=parseSql('SELECT a,x.a,b,x.b').statement;
 const expressions=plan.result.map(value=>value.reduction);
 const source={cursorId:7};
 const uses=expressions.map((expression,i)=>({expression,source,columnIndex:i<2?0:1,selectDepth:0}));
 const equal=(i,j,bindings=uses)=>expressionStructurallyEqual(plan.result[i],plan.result[j],[],false,bindings);
 assert.equal(equal(0,1),true);
 assert.equal(equal(0,2),false);
 assert.equal(equal(2,3),true);
 assert.equal(equal(0,1,[uses[0]]),false,'one unresolved side is not spelling equality');
 assert.equal(equal(0,1,[uses[0],{...uses[1],source:{cursorId:8}}]),false,'different cursor');
 assert.equal(equal(0,1,[uses[0],{...uses[1],selectDepth:1}]),false,'different scope');
});
test('selected RHS projection remaps original ORDER identities, not reduced ordinals',()=>{
 const original=expandAndResolveSelect(parseSql('SELECT 10 AS a,20 AS b,30 AS c ORDER BY 3,2,1').statement,{tables:new Map(),views:new Map()});
 assert.deepEqual(original.orderResultColumns,[2,1,0]);
 for(const fields of [[2,0],[1,1]]){
  const source={...original.source,result:fields.map(i=>original.result[i].expression)};
  const projected=resolvedProducerProjection(original,source,fields);
  assert.deepEqual(projected.orderResultColumns,original.orderResultColumns.map(i=>fields.includes(i)?fields.indexOf(i):null));
  for(let i=0;i<3;i++)assert.equal(projected.aliasUses.get(original.source.orderBy[i].expr.reduction),original.result[original.orderResultColumns[i]].expression.reduction);
  assert.deepEqual(original.orderResultColumns,[2,1,0]);
  assert.equal(projected.result.length,fields.length);
 }
});
test('expr.c EP_xIsSelect never proves independent SELECT expressions equal',()=>{
 for(const expression of ['(SELECT 1)','EXISTS(SELECT 1)','1 IN (SELECT 1)','1 NOT IN (SELECT 1)','NOT EXISTS(SELECT 1)','((SELECT 1))+2']){
  const plan=parseSql(`SELECT ${expression},${expression}`).statement;
  assert.equal(expressionStructurallyEqual(plan.result[0],plan.result[1],[]),false,expression);
 }
 const plan=parseSql('SELECT 1+2,1+2').statement;
 assert.equal(expressionStructurallyEqual(plan.result[0],plan.result[1],[]),true);
});

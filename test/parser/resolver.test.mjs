import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parseSql,SqlParseError} from '../../src/internal/parse.ts';
import {expandAndResolveSelect,NameResolutionError,resolvedProducerProjection,resolvedExpressionCarrier} from '../../src/internal/resolve.ts';
const column=(name,declaredType=null,affinity='blob',collation=null)=>Object.freeze({name,declaredType,affinity,collation});
const table=(name,columns,primaryKey=[])=>{columns=Object.freeze(columns);return Object.freeze({kind:'table',name,tableName:name,rootPage:2,sql:'',columns,indexes:Object.freeze([]),withoutRowid:false,primaryKey:Object.freeze(primaryKey.map(i=>columns[i])),storageKey:Object.freeze([])})};
const schema={tables:new Map([['a',table('a',[column('x','INTEGER','integer'),column('same','TEXT','text','NOCASE')])],['b',table('b',[column('x','REAL','real'),column('y','TEXT','text'),column('same','TEXT','text')])],['t1',table('t1',[column('a','INTEGER','integer'),column('b','INTEGER','integer')])],['t2',table('t2',[column('x','INTEGER','integer'),column('y','INTEGER','integer')])],['booleans',table('booleans',[column('true'),column('false')])],['quoted',table('quoted',[column('foo'),column('x')])],['ident',table('ident',[column('x"y'),column('x`y'),column('x y'),column('Ä'),column('É'),column('z')])]])};
const resolve=sql=>expandAndResolveSelect(parseSql(sql).statement,schema);
test('derived source names determine the prior-error IS continuation',()=>{
 const outer='FILTER clause may only be used with aggregate window functions';
 for(const [sql,message] of [
  ['SELECT lag(x) FILTER (WHERE missing IS true) OVER () FROM (SELECT x AS true,x FROM a)','no such column: missing'],
  ['SELECT lag(x) FILTER (WHERE missing IS false) OVER () FROM (SELECT x AS false,x FROM a)','no such column: missing'],
  ['SELECT lag(x) FILTER (WHERE missing IS q.true) OVER () FROM (SELECT x AS true,x FROM a) AS q',outer],
  ['SELECT lag(x) FILTER (WHERE missing IS other) OVER () FROM (SELECT x AS other,x FROM a)',outer],
  ['SELECT lag(x) FILTER (WHERE missing IS column1) OVER () FROM (SELECT x AS true,x FROM a)',outer],
  ['SELECT lag(true) FILTER (WHERE missing IS true) OVER () FROM booleans',outer],
  ['SELECT sum(x) FILTER (WHERE missing IS true) OVER () FROM (SELECT x AS true,x FROM a)','no such column: missing'],
  ['SELECT q.true FROM (SELECT x AS true,x FROM a) AS q','no such column: q.true'],
 ])assert.throws(()=>resolve(sql),error=>error.message===message,sql);
 assert.equal(resolve('SELECT q.column1 FROM (SELECT x AS TRUE,x FROM a) AS q').result[0].name,'column1');
 assert.equal(resolve('SELECT x AS true FROM a').result[0].name,'true');
});
test('window clause walks follow native expression callbacks rather than the Lemon wrapper',()=>{
 const outer='FILTER clause may only be used with aggregate window functions';
 for(const [expr,message] of [
  ['missing LIKE other','no such column: other'],
  ['x LIKE x ESCAPE missing','no such column: missing'],
  ['missing NOT LIKE other',outer],
  ['x REGEXP x','no such function: REGEXP'],
  ['missing REGEXP other','no such column: other'],
  ['x -> missing','no such column: missing'],
  ['missing IS NULL','no such column: missing'],
  ['missing IS NOT NULL','no such column: missing'],
  ['missing ISNULL','no such column: missing'],
  ['missing IS other COLLATE binary','no such column: other'],
  ['missing IS (true COLLATE binary)','no such column: missing'],
  ['missing IS x',outer],
  ['missing IN (SELECT x)',outer],
  ['missing IN (SELECT other)','no such column: other'],
  ['missing NOT IN (SELECT other)',outer],
  ['missing + other',outer],
 ])assert.throws(()=>resolve(`SELECT lag(x) FILTER (WHERE ${expr}) OVER () FROM a`),{message},expr);
});
test('IS resolves a bare RHS before ordinary descent even without a Window error',()=>{
 for(const [expr,missing] of [
  ['missing IS other','other'],
  ['missing IS NOT other','other'],
  ['missing IS (other COLLATE nocase)','other'],
  ['missing IS (other+1)','missing'],
  ['missing+other','missing'],
  ['missing IS TRUE','missing'],
 ])assert.throws(()=>resolve(`SELECT sum(x) FILTER (WHERE ${expr}) OVER () FROM a`),{message:`no such column: ${missing}`},expr);
 assert.throws(()=>resolve('SELECT missing IS other FROM a'),{message:'no such column: other'});
});
test('IS pre-descent binds a column once and does not treat its name as a truth literal',()=>{
 const plan=resolve('SELECT count(*) FILTER (WHERE 2 IS (true COLLATE nocase)) OVER () FROM booleans');
 assert.deepEqual(plan.columnUses.map(use=>[use.source.table.name,use.columnIndex,use.selectDepth]),[['booleans',0,0]]);
 assert.throws(()=>resolve('SELECT lag(true) FILTER (WHERE missing IS true) OVER () FROM booleans'),{message:'FILTER clause may only be used with aggregate window functions'});
});
test('selected projection preserves removed ORDER/GROUP expressions and remaps repeated slots',()=>{
 for(const sql of ['SELECT x AS chosen,y FROM t2 GROUP BY 2 ORDER BY chosen,2','SELECT x AS chosen,y FROM t2 UNION ALL SELECT a,b FROM t1 ORDER BY 1,2']){
  const root=resolve(sql);
  for(const plan of [root,...(root.compoundArms??[])]){
   const selected=[1,0,1];
   const source={...plan.source,result:selected.map(i=>plan.result[i].expression)};
   const projected=resolvedProducerProjection(plan,source,selected);
   assert.deepEqual(projected.orderResultColumns,plan.orderResultColumns.map(i=>i===null?null:selected.indexOf(i)));
   const partial=resolvedProducerProjection(plan,{...source,result:[plan.result[0].expression]},[0]);
   for(const [index,original] of plan.orderResultColumns.entries())if(original!==null){
    assert.equal(partial.orderResultColumns[index],original===0?0:null);
    assert.equal(resolvedExpressionCarrier(partial,plan.source.orderBy[index].expr.reduction).reduction,plan.result[original].expression.reduction);
   }
   for(const group of plan.source.groupBy)assert.equal(resolvedExpressionCarrier(partial,group.reduction).reduction,resolvedExpressionCarrier(plan,group.reduction).reduction);
  }
 }
});

test('linked NameContext preserves shadowing, ambiguity, correlation depth, and unique cursors',()=>{
 const lexical=resolve('SELECT o.a,(SELECT count(*) FROM t1 WHERE a=o.a) FROM t1 o');
 assert.equal(lexical.correlated,false);assert.equal(lexical.nested.length,1);assert.equal(lexical.nested[0].correlated,true);assert.deepEqual(lexical.nested[0].sources.map(source=>source.cursorId),[1]);
 const deep=resolve('SELECT o.a,(SELECT (SELECT o.b+x FROM t2 i WHERE i.x=o.a LIMIT 1)) FROM t1 o');
 // resolve.c lookupName increments intervening NameContexts: this singleton
 // is correlated through its child and must not receive OP_Once.
 assert.equal(deep.nested[0].correlated,true);assert.equal(deep.nested[0].nested[0].correlated,true);assert.deepEqual(deep.nested[0].nested[0].sources.map(source=>source.cursorId),[1]);
 const siblings=resolve('SELECT (SELECT x FROM t2),(SELECT y FROM t2) FROM t1');
 assert.deepEqual(siblings.nested.flatMap(item=>item.sources.map(source=>source.cursorId)),[1,2]);
 assert.throws(()=>resolve('SELECT (SELECT a) FROM t1 x JOIN t1 y'),error=>error instanceof NameResolutionError&&error.message==='ambiguous column name: a');
 assert.throws(()=>resolve('SELECT (SELECT missing FROM t2) FROM t1'),error=>error instanceof NameResolutionError&&error.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT (SELECT x,y FROM t2)'),error=>error instanceof NameResolutionError&&error.message==='sub-select returns 2 columns - expected 1');
});

test('selectExpander preserves ordered duplicate names, wildcard visibility, and direct metadata',()=>{
 const r=resolve('SELECT *, b.*, a.x AS x, a.rowid FROM a JOIN b USING(x)');
 assert.deepEqual(r.result.map(x=>x.name),['x','same','y','same','x','y','same','x','rowid']);
 assert.deepEqual(r.result.map(x=>x.source?.table.name??null),['a','a','b','b','b','b','b','a','a']);
 assert.deepEqual(r.result[0].descriptor,{name:'x',declaredType:'INTEGER',database:'main',table:'a',origin:'x',affinity:'integer',collation:'BINARY'});
 assert.equal(r.result[7].descriptor.declaredType,'INTEGER');
 assert.equal(r.result[8].columnIndex,-1);
 assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.sources)&&Object.isFrozen(r.result));
});
test('compound ORDER identity uses generated reductions without token reconstruction',()=>{
 const source=readFileSync(new URL('../../src/internal/resolve.ts',import.meta.url),'utf8');
 assert.doesNotMatch(source,/\bnormalizedTokens\b/);
 assert.doesNotMatch(source,/output\.splice\(/);
 assert.match(source,/expressionStructurallyEqual/);
});


test('lookupName applies aliases, qualification, ambiguity, no-such-column, and rowid shadowing',()=>{
 assert.throws(()=>resolve('SELECT x FROM a INDEXED BY nope'),e=>e instanceof NameResolutionError&&e.message==='no such index: nope');
 assert.doesNotThrow(()=>resolve('SELECT x FROM a NOT INDEXED'));
 assert.equal(resolve('SELECT main.a.rowid FROM main.a').result[0].columnIndex,-1);
 assert.throws(()=>resolve('SELECT main.a.x FROM main.a AS aa'),e=>e instanceof NameResolutionError&&e.message==='no such column: main.a.x');
 assert.equal(resolve('SELECT main.a.x FROM main.a').result[0].source.table.name,'a');
 assert.throws(()=>resolve('SELECT x FROM temp.a'),e=>e instanceof NameResolutionError&&e.message==='no such table: temp.a');
 const collated=resolve('SELECT a.x COLLATE nocase AS c FROM a').result[0];assert.equal(collated.source.table.name,'a');assert.equal(collated.descriptor.collation,'nocase');
 assert.throws(()=>resolve('SELECT missing COLLATE absent FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b WHERE missing COLLATE absent'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON missing COLLATE absent=b.x'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.equal(resolve('SELECT a.x COLLATE missing FROM a').result[0].descriptor.collation,'missing');
 assert.equal(resolve('SELECT (a.x COLLATE nocase) FROM a').result[0].source.table.name,'a');
 assert.equal(resolve('SELECT (a.x) FROM a').result[0].source.table.name,'a');
 assert.equal(resolve('SELECT ((main.a.x)) FROM a').result[0].source.table.name,'a');
 assert.equal(resolve('SELECT main.a.x FROM a').result[0].source.table.name,'a');
 assert.throws(()=>resolve('SELECT temp.a.x FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: temp.a.x');
 assert.throws(()=>resolve('SELECT main.aa.x FROM a AS aa'),e=>e instanceof NameResolutionError&&e.message==='no such column: main.aa.x');
 assert.equal(resolve('SELECT aa.x FROM a aa').result[0].source.alias,'aa');
 assert.throws(()=>resolve('SELECT a.x FROM a aa'),e=>e instanceof NameResolutionError&&e.message==='no such column: a.x');
 assert.doesNotThrow(()=>resolve('SELECT a.x AS z,a.x+1 AS z FROM a JOIN b WHERE z>0'));
 assert.doesNotThrow(()=>resolve('SELECT a.x AS z,a.x+1 AS z FROM a JOIN b ON z=b.x'));
 assert.doesNotThrow(()=>resolve('SELECT a.x AS z,a.x+1 AS z FROM a JOIN b ON 1 GROUP BY z'));
 assert.throws(()=>resolve('SELECT a.x AS same FROM a JOIN b WHERE same>0'),e=>e instanceof NameResolutionError&&e.message==='ambiguous column name: same');
 assert.doesNotThrow(()=>resolve('SELECT a.x AS chosen FROM a JOIN b WHERE chosen>0'));
 assert.throws(()=>resolve('SELECT abs(missing,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT count(missing,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT string_agg(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function string_agg()');
 assert.doesNotThrow(()=>resolve('SELECT string_agg(x,x), group_concat(x), group_concat(x,x), count(), count(x), sum(x), total(x), avg(x), min(x), max(x), min(x,x), max(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT group_concat(x,x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function group_concat()');
 assert.throws(()=>resolve('SELECT count(x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function count()');
 assert.throws(()=>resolve('SELECT min() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function min()');
 assert.throws(()=>resolve('SELECT avg(x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function avg()');
 assert.throws(()=>resolve('SELECT sum() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sum()');
 assert.doesNotThrow(()=>resolve('SELECT sqlite_source_id(), sqlite_log(x,x), unistr(x), unistr_quote(x), substring(x,x), substring(x,x,x) FROM a'));
 assert.throws(()=>resolve('SELECT sqlite_source_id(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sqlite_source_id()');
 assert.throws(()=>resolve('SELECT sqlite_log(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sqlite_log()');
 assert.throws(()=>resolve('SELECT substring(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function substring()');
 assert.doesNotThrow(()=>resolve('SELECT sqlite_offset(x) FROM a'));
 assert.throws(()=>resolve('SELECT sqlite_offset() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sqlite_offset()');
 assert.throws(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () FROM a WHERE json_group_array(x) FILTER (WHERE x) OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function json_group_array()');
 assert.throws(()=>resolve('SELECT x FROM a HAVING json_group_array(x) FILTER (WHERE x) OVER ()'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () AS j FROM a ORDER BY j'));
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () FROM a ORDER BY json_group_array(x) FILTER (WHERE x) OVER ()'));
 assert.throws(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () AS j FROM a GROUP BY +j COLLATE binary'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function j');
 assert.throws(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () FROM a GROUP BY 1'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function json_group_array()');
 assert.throws(()=>resolve('SELECT json_group_array(x) FILTER (WHERE x) OVER () AS j FROM a GROUP BY j'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function j');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () AS p FROM a GROUP BY +p'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: percentile()');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () AS p FROM a GROUP BY +p COLLATE binary'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function p');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () AS p FROM a GROUP BY (p) COLLATE binary'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function p');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () AS p FROM a GROUP BY p COLLATE binary'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function p');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () AS p FROM a GROUP BY p'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function p');
 assert.throws(()=>resolve('SELECT percentile(x,50) OVER () FROM a GROUP BY percentile(x,50) OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function percentile()');
 assert.doesNotThrow(()=>resolve('SELECT median(x) OVER () AS z FROM a ORDER BY z COLLATE binary'));
 assert.doesNotThrow(()=>resolve('SELECT median(x) OVER () AS z FROM a ORDER BY z'));
 assert.doesNotThrow(()=>resolve('SELECT median(x) OVER () FROM a ORDER BY median(x) OVER ()'));
 assert.doesNotThrow(()=>resolve('SELECT median(x) OVER (), percentile(x,x) OVER (), percentile_cont(x,x) OVER (), percentile_disc(x,x) OVER (), json_group_array(x) OVER (), jsonb_group_array(x) OVER (), json_group_object(x,x) OVER (), jsonb_group_object(x,x) OVER () FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT median(x), percentile(x,x), percentile_cont(x,x), percentile_disc(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT median(x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function median()');
 assert.throws(()=>resolve('SELECT percentile(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function percentile()');
 // Aggregate SELECT retains NC_AllowAgg in WHERE; missing AggInfo is a codegen error.
 assert.doesNotThrow(()=>resolve('SELECT median(x) FROM a WHERE median(x)>0'));
 assert.throws(()=>resolve('SELECT x FROM a WHERE median(x)>0'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function median()');
 assert.doesNotThrow(()=>resolve('SELECT ceil(x), ceiling(x), floor(x), trunc(x), ln(x), log(x), log(x,x), log10(x), log2(x), exp(x), pow(x,x), power(x,x), mod(x,x), acos(x), asin(x), atan(x), atan2(x,x), cos(x), sin(x), tan(x), cosh(x), sinh(x), tanh(x), acosh(x), asinh(x), atanh(x), sqrt(x), radians(x), degrees(x), pi() FROM a'));
 assert.throws(()=>resolve('SELECT pi(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function pi()');
 assert.throws(()=>resolve('SELECT pow(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function pow()');
 assert.doesNotThrow(()=>resolve('SELECT sqlite_compileoption_used(x), sqlite_compileoption_get(x), sign(x) FROM a'));
 assert.throws(()=>resolve('SELECT sign() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sign()');
 assert.throws(()=>resolve('SELECT sqlite_compileoption_get() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sqlite_compileoption_get()');
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(x), jsonb_group_array(x), json_group_object(x,x), jsonb_group_object(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT json_group_array(x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function json_group_array()');
 assert.throws(()=>resolve('SELECT json_group_object(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function json_group_object()');
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(x) FROM a WHERE json_group_array(x)>0'));
 assert.throws(()=>resolve('SELECT x FROM a WHERE json_group_array(x)>0'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function json_group_array()');
 assert.doesNotThrow(()=>resolve('SELECT json_array_insert(x), json_array_insert(x,x,x), jsonb_array_insert(x,x,x), json_parse(x) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT json_extract(x), json_extract(x,x), jsonb_extract(x,x), json_insert(x), json_insert(x,x,x), jsonb_insert(x,x,x), json_object(), json_object(x,x), jsonb_object(x,x), json_remove(x), json_remove(x,x), jsonb_remove(x,x), json_replace(x), json_replace(x,x,x), jsonb_replace(x,x,x), json_set(x), json_set(x,x,x), jsonb_set(x,x,x) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT json(x), jsonb(x), json_array(), json_array(x,x), jsonb_array(x), json_array_length(x), json_array_length(x,x), json_error_position(x), json_patch(x,x), jsonb_patch(x,x), json_pretty(x), json_pretty(x,x), json_quote(x), json_type(x), json_type(x,x), json_valid(x), json_valid(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT json() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function json()');
 assert.throws(()=>resolve('SELECT json_patch(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function json_patch()');
 assert.doesNotThrow(()=>resolve('SELECT like(x,x), like(x,x,x), glob(x,x), load_extension(x), load_extension(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT like(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function like()');
 assert.throws(()=>resolve('SELECT glob(x,x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function glob()');
 assert.throws(()=>resolve('SELECT load_extension() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function load_extension()');
 assert.doesNotThrow(()=>resolve('SELECT date(), date(x,x), time(x), datetime(x), julianday(x), unixepoch(x), strftime(x), strftime(x,x), timediff(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT timediff(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function timediff()');
 assert.doesNotThrow(()=>resolve('SELECT iif(x,1), iif(x,1,0), iif(x,1,x,2,0), if(x,1,0) FROM a'));
 assert.throws(()=>resolve('SELECT iif(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function iif()');
 assert.doesNotThrow(()=>resolve('SELECT subtype(x), round(x), round(x,x), concat(x), concat(x,x), concat_ws(x,x), concat_ws(x,x,x), ifnull(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT concat() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function concat()');
 assert.throws(()=>resolve('SELECT concat_ws(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function concat_ws()');
 assert.throws(()=>resolve('SELECT round() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function round()');
 assert.throws(()=>resolve('SELECT concat_ws() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function concat_ws()');
 assert.throws(()=>resolve('SELECT ifnull(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function ifnull()');
 assert.doesNotThrow(()=>resolve('SELECT ltrim(x), ltrim(x,x), rtrim(x), trim(x,x), instr(x,x), printf(x), format(x,x), unhex(x), unhex(x,x) FROM a'));
 assert.throws(()=>resolve('SELECT trim() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function trim()');
 assert.throws(()=>resolve('SELECT instr(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function instr()');
 assert.doesNotThrow(()=>resolve('SELECT quote(x), zeroblob(x), randomblob(x), random(), sqlite_version(), changes(), total_changes(), last_insert_rowid() FROM a'));
 assert.throws(()=>resolve('SELECT random(x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function random()');
 assert.throws(()=>resolve('SELECT quote() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function quote()');
 assert.doesNotThrow(()=>resolve('SELECT lower(x), upper(x) FROM a'));
 assert.throws(()=>resolve('SELECT lower() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function lower()');
 assert.throws(()=>resolve('SELECT upper(x,x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function upper()');
 assert.throws(()=>resolve('SELECT abs(a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function abs()');
 assert.throws(()=>resolve('SELECT row_number() OVER () FROM a GROUP BY 1'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT row_number() OVER () FROM a GROUP BY +1'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.doesNotThrow(()=>resolve('SELECT row_number() OVER () FROM a ORDER BY 1'));
 assert.throws(()=>resolve('SELECT row_number() OVER () AS r FROM a WHERE r'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function r');
 assert.throws(()=>resolve('SELECT row_number() OVER () AS r FROM a GROUP BY r'),e=>e instanceof NameResolutionError&&e.message==='misuse of aliased window function r');
 assert.throws(()=>resolve('SELECT a.x AS y,sum(a.x) OVER (PARTITION BY y) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: y');
 assert.throws(()=>resolve('SELECT a.x FROM a WHERE row_number() OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT a.x FROM a WHERE rank() OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function rank()');
 assert.throws(()=>resolve('SELECT sum(a.x) FROM a HAVING nth_value(a.x,1) OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function nth_value()');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY row_number() OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a ORDER BY row_number() OVER ()'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER missing FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such window: missing');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ORDER BY missing),w AS (ORDER BY a.x)'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ORDER BY a.x),w AS (ORDER BY missing)'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (missing ORDER BY a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such window: missing');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (w ORDER BY a.x) FROM a WINDOW w AS (ORDER BY a.x)'),e=>e instanceof NameResolutionError&&e.message==='cannot override ORDER BY clause of window: w');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (w PARTITION BY a.x) FROM a WINDOW w AS (PARTITION BY a.x)'),e=>e instanceof NameResolutionError&&e.message==='cannot override PARTITION clause of window: w');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (w ROWS CURRENT ROW) FROM a WINDOW w AS (ROWS CURRENT ROW)'),e=>e instanceof NameResolutionError&&e.message==='cannot override frame specification of window: w');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (w ORDER BY a.x) FROM a WINDOW w AS (PARTITION BY a.x)'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (RANGE 1 PRECEDING)'),e=>e instanceof NameResolutionError&&e.message==='RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ORDER BY a.x,a.x RANGE 1 PRECEDING)'),e=>e instanceof NameResolutionError&&e.message==='RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ORDER BY a.x RANGE 1 PRECEDING)'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ROWS BETWEEN CURRENT ROW AND 1 PRECEDING)'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (ORDER BY a.x),w1 AS (PARTITION BY a.x),w2 AS (w1 ORDER BY a.x)'));
 assert.throws(()=>parseSql('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (PARTITION BY a.x),w1 AS (ORDER BY a.x),w2 AS (w1 ORDER BY a.x)'),e=>e instanceof SqlParseError&&e.message==='cannot override ORDER BY clause of window: w1');
 assert.throws(()=>parseSql('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (ROWS CURRENT ROW),w2 AS (w1)'),e=>e instanceof SqlParseError&&e.message==='cannot override frame specification of window: w1');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (ORDER BY a.x),w2 AS (w1 ROWS CURRENT ROW)'));
 assert.throws(()=>parseSql('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (ORDER BY a.x),w2 AS (w1 ORDER BY a.x)'),e=>e instanceof SqlParseError&&e.message==='cannot override ORDER BY clause of window: w1');
 assert.throws(()=>parseSql('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (PARTITION BY a.x),w2 AS (w1 PARTITION BY a.x)'),e=>e instanceof SqlParseError&&e.message==='cannot override PARTITION clause of window: w1');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w2 FROM a WINDOW w1 AS (PARTITION BY a.x),w2 AS (w1 ORDER BY a.x)'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (PARTITION BY missing)'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (ORDER BY missing)'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER w FROM a WINDOW w AS (PARTITION BY a.x)'));
 assert.doesNotThrow(()=>resolve('SELECT row_number() OVER (),sum(a.x) OVER () FROM a'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ROWS BETWEEN CURRENT ROW AND 1 PRECEDING) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ROWS BETWEEN 1 FOLLOWING AND CURRENT ROW) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ROWS BETWEEN 1 FOLLOWING AND 1 PRECEDING) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (ROWS BETWEEN CURRENT ROW AND 1 FOLLOWING) FROM a'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (RANGE 1 PRECEDING) FROM a'),e=>e instanceof NameResolutionError&&e.message==='RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x,a.x RANGE 1 PRECEDING) FROM a'),e=>e instanceof NameResolutionError&&e.message==='RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x RANGE 1 PRECEDING) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (RANGE CURRENT ROW) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (ROWS missing PRECEDING) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (ROWS BETWEEN missing PRECEDING AND CURRENT ROW) FROM a'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (PARTITION BY missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ORDER BY missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT median(json_group_array(x) OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function json_group_array()');
 assert.throws(()=>resolve('SELECT row_number(missing) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT nosuch(row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such function: nosuch');
 assert.throws(()=>resolve('SELECT abs(row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='abs() may not be used as a window function');
 assert.throws(()=>resolve('SELECT median(x) OVER w FROM a WINDOW w AS (PARTITION BY row_number() OVER ())'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT abs(x) FILTER (WHERE row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='abs() may not be used as a window function');
 assert.throws(()=>resolve('SELECT lag(x) FILTER (WHERE row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT median(row_number() OVER ()) FILTER (WHERE x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT median(x) OVER (ORDER BY rank() OVER ()) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function rank()');
 assert.throws(()=>resolve('SELECT median(x) OVER (PARTITION BY row_number() OVER ()) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT median(row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT median(x) FILTER (WHERE row_number() OVER ()) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.doesNotThrow(()=>resolve('SELECT median(x) FILTER (WHERE median(x)) OVER () FROM a'));
 assert.throws(()=>resolve('SELECT median(x) FILTER (WHERE missing) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT percentile(x,missing) FILTER (WHERE x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.doesNotThrow(()=>resolve('SELECT median(x) FILTER (WHERE x) OVER (), percentile(x,50) FILTER (WHERE x) OVER () FROM a'));
 assert.throws(()=>resolve('SELECT row_number(1) FILTER (WHERE a.x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function row_number()');
 assert.throws(()=>resolve('SELECT lag() FILTER (WHERE missing) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function lag()');
 assert.throws(()=>resolve('SELECT lag(missing) FILTER (WHERE a.x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT row_number() FILTER (WHERE missing) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT row_number() FILTER (WHERE a.x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='FILTER clause may only be used with aggregate window functions');
 assert.throws(()=>resolve('SELECT lag(a.x) FILTER (WHERE a.x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='FILTER clause may only be used with aggregate window functions');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x ROWS BETWEEN CURRENT ROW AND 1 PRECEDING) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x ROWS BETWEEN 1 FOLLOWING AND CURRENT ROW) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.throws(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x ROWS BETWEEN 1 FOLLOWING AND 1 PRECEDING) FROM a'),e=>e instanceof SqlParseError&&e.message==='unsupported frame specification');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) OVER (ORDER BY a.x ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) FILTER (WHERE a.x) OVER () FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT rank() OVER (),dense_rank() OVER (),percent_rank() OVER (),cume_dist() OVER (),ntile(2) OVER (),lag(a.x) OVER (),lead(a.x,1,0) OVER (),first_value(a.x) OVER (),last_value(a.x) OVER (),nth_value(a.x,1) OVER () FROM a'));
 assert.throws(()=>resolve('SELECT rank(1) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function rank()');
 assert.throws(()=>resolve('SELECT abs(a.x) OVER (ORDER BY missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='abs() may not be used as a window function');
 assert.throws(()=>resolve('SELECT abs(a.x) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='abs() may not be used as a window function');
 assert.throws(()=>resolve('SELECT sum(missing) OVER () FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.doesNotThrow(()=>resolve('SELECT char(),char(a.x,65) FROM a'));
 assert.throws(()=>resolve('SELECT char(missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT mystery(a.x) FILTER (WHERE missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such function: mystery');
 assert.throws(()=>resolve('SELECT mystery(missing) FILTER (WHERE a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT mystery(a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such function: mystery');
 assert.throws(()=>resolve('SELECT mystery(missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) FILTER (WHERE a.x) FROM a HAVING 1'));
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(a.x) FILTER (WHERE a.x) FROM a HAVING 1'));
 assert.doesNotThrow(()=>resolve('SELECT percentile(a.x,50) FILTER (WHERE a.x) FROM a HAVING 1'));
 assert.doesNotThrow(()=>resolve('SELECT sum(sum(x)) OVER () FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT json_group_array(median(x)) OVER () FROM a'));
 assert.throws(()=>resolve('SELECT sum(a.x) OVER () FROM a HAVING 1'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT json_group_array(a.x) OVER () FROM a HAVING 1'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT percentile(a.x,50) OVER () FROM a HAVING 1'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT json_group_array(json_group_object(x,x)) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function json_group_object()');
 assert.throws(()=>resolve('SELECT percentile(median(x),x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function median()');
 assert.throws(()=>resolve('SELECT json_group_array(x) FILTER (WHERE median(x)) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function median()');
 assert.throws(()=>resolve('SELECT sum(sum(a.x)) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function sum()');
 assert.doesNotThrow(()=>resolve('SELECT abs(sum(a.x)),max(sum(a.x),a.x),sum(abs(a.x)) FROM a'));
 assert.throws(()=>resolve('SELECT abs(a.x) FILTER (WHERE a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='FILTER may not be used with non-aggregate abs()');
 assert.throws(()=>resolve('SELECT min(a.x,a.x) FILTER (WHERE a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='FILTER may not be used with non-aggregate min()');
 assert.throws(()=>resolve('SELECT sum(a.x) FILTER (WHERE count(a.x)) FROM a'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function count()');
 assert.throws(()=>resolve('SELECT sum(a.x) FILTER (WHERE missing) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT sum(*) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sum()');
 assert.throws(()=>resolve('SELECT abs(*) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function abs()');
 assert.throws(()=>resolve('SELECT min(*) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function min()');
 assert.throws(()=>resolve('SELECT min() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function min()');
 assert.throws(()=>resolve('SELECT max() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function max()');
 assert.doesNotThrow(()=>resolve('SELECT min(a.x,a.x),max(a.x,a.x,a.x) FROM a'));
 assert.throws(()=>resolve('SELECT count(a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function count()');
 assert.throws(()=>resolve('SELECT sum() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sum()');
 assert.throws(()=>resolve('SELECT sum(a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function sum()');
 assert.doesNotThrow(()=>resolve('SELECT min(DISTINCT a.x,a.x),coalesce(DISTINCT a.x,a.x) FROM a'));
 // select.c:resetAccumulator diagnoses this after resolution. Public prepare
 // rejection is covered by select-entry-context.test.mjs.
 assert.doesNotThrow(()=>resolve('SELECT group_concat(DISTINCT a.x,a.x) FROM a'));
 assert.throws(()=>resolve('SELECT group_concat(a.x,a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function group_concat()');
 assert.throws(()=>resolve('SELECT a.x FROM a WHERE sum(a.x)>0'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function sum()');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON count(*)>0'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function count()');
 // resolve.c: lookupName/resolveAlias admit the copy in an aggregate SELECT.
 // Public prepare tests cover expr.c's later demanded-unbound diagnostic.
 for(const sql of ['SELECT sum(a.x) AS z FROM a WHERE z','SELECT abs(sum(a.x)) AS z FROM a WHERE z+0']){
  const plan=resolve(sql);
  assert.deepEqual([...plan.aliasUses.values()],[plan.result[0].expression.reduction],sql);
 }
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a JOIN b ON z'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT row_number() OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function row_number()');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT sum(1) OVER ()'),e=>e instanceof NameResolutionError&&e.message==='misuse of window function sum()');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT sum(1)'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function sum()');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT count(*)'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate function count()');
 assert.throws(()=>resolve('SELECT a.x AS z FROM a LIMIT z'),e=>e instanceof NameResolutionError&&e.message==='no such column: z');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT abs(missing)'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a LIMIT 1 OFFSET missing'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 const orderOnly=resolve('SELECT a.x FROM a ORDER BY sum(a.x)');
 assert.equal(orderOnly.aggregateSelect,false);
 assert.deepEqual([...orderOnly.aggregateUses.values()],[0]);
 assert.equal(resolve('SELECT sum(a.x) AS total FROM a ORDER BY total').aggregateSelect,true);
 assert.doesNotThrow(()=>resolve('SELECT sum(a.x) FROM a ORDER BY sum(a.x)'));
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a GROUP BY a.x ORDER BY sum(a.x)'));
 assert.doesNotThrow(()=>resolve('SELECT a.x!=1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x<>1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x==1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x=1'));
 assert.throws(()=>resolve('SELECT [true] FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: true');
 assert.throws(()=>resolve('SELECT `false` FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: false');
 assert.doesNotThrow(()=>resolve('SELECT "true" FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT "foo", +"foo", "foo"||x FROM a'));
 const quotedColumn=resolve('SELECT "foo" FROM quoted');
 assert.equal(quotedColumn.result[0].source.table.name,'quoted');
 assert.throws(()=>resolve('SELECT a."foo" FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: a.foo');
 assert.throws(()=>resolve('SELECT ? FROM a UNION ALL SELECT x FROM a ORDER BY ?'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT x FROM a UNION ALL SELECT x FROM a ORDER BY x COLLATE bogus'),e=>e instanceof NameResolutionError&&e.message==='no such collation sequence: bogus');
 assert.doesNotThrow(()=>resolve('SELECT x FROM a UNION ALL SELECT x FROM a ORDER BY x COLLATE nocase'));
 assert.doesNotThrow(()=>resolve('SELECT ?1 FROM a UNION ALL SELECT x FROM a ORDER BY ?1'));
 assert.throws(()=>resolve('SELECT ?1 FROM a UNION ALL SELECT x FROM a ORDER BY ?2'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT :p FROM a UNION ALL SELECT x FROM a ORDER BY :p'));
 assert.throws(()=>resolve('SELECT :p FROM a UNION ALL SELECT x FROM a ORDER BY @p'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT ?, ?1, :p, @p, $p FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT 123, 0x10, current_date, CURRENT_TIME, current_timestamp FROM a'));
 assert.doesNotThrow(()=>resolve("SELECT 1.0, 1e0, NULL, x'AB' FROM a"));
 assert.throws(()=>resolve("SELECT x'AB' FROM a UNION ALL SELECT x FROM a ORDER BY x'ab'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT 1.0 FROM a UNION ALL SELECT x FROM a ORDER BY 1.00'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT NULL FROM a UNION ALL SELECT x FROM a ORDER BY null'));
 assert.doesNotThrow(()=>resolve('SELECT TRUE, false FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT \'foo\' FROM a UNION ALL SELECT x FROM a ORDER BY "foo"'));
 assert.doesNotThrow(()=>resolve('SELECT "foo" FROM a UNION ALL SELECT x FROM a ORDER BY \'foo\''));
 assert.doesNotThrow(()=>resolve('SELECT +"foo" FROM a UNION ALL SELECT x FROM a ORDER BY +\'foo\''));
 assert.doesNotThrow(()=>resolve('SELECT a.x IS TRUE FROM a UNION ALL SELECT a.x FROM a ORDER BY x IS TRUE'));
 assert.throws(()=>resolve('SELECT a.x IS TRUE FROM a UNION ALL SELECT a.x FROM a ORDER BY x IS 1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 const booleanColumns=resolve('SELECT TRUE, false FROM booleans');
 assert.equal(booleanColumns.result[0].source.table.name,'booleans');
 assert.equal(booleanColumns.result[1].source.table.name,'booleans');
 assert.throws(()=>resolve('SELECT (a.x COLLATE nocase)+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT a.x IS NOT 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x != 1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NOT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x NOTNULL'));
 assert.throws(()=>resolve('SELECT a.x IS NOT 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x != 1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NOT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x NOTNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x NOT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x NOTNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x ISNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY x+01'));
 assert.throws(()=>resolve('SELECT a.x+1.0 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY x+1.00'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY x+1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY main.a.x+1'));
 assert.throws(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY z.x+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT likely() FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function likely()');
 assert.throws(()=>resolve('SELECT likely(a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function likely()');
 assert.doesNotThrow(()=>resolve('SELECT likelihood(a.x,1e-999) FROM a'));
 assert.throws(()=>resolve('SELECT likelihood(a.x,1e999) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.doesNotThrow(()=>resolve('SELECT likelihood(a.x,5e-1) FROM a'));
 assert.doesNotThrow(()=>resolve('SELECT likelihood(a.x,((.5))) FROM a'));
 assert.throws(()=>resolve('SELECT likelihood(a.x,5.) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.throws(()=>resolve('SELECT likelihood(a.x,+0.5) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.throws(()=>resolve('SELECT likelihood(a.x,a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.throws(()=>resolve('SELECT likelihood(a.x,-0.1) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.throws(()=>resolve('SELECT likelihood(a.x,1.1) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.throws(()=>resolve('SELECT likelihood(a.x,1) FROM a'),e=>e instanceof NameResolutionError&&e.message==='second argument to likelihood() must be a constant between 0.0 and 1.0');
 assert.doesNotThrow(()=>resolve('SELECT likelihood(a.x,(0.5)) FROM a'));
 assert.throws(()=>resolve('SELECT likelihood(a.x) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function likelihood()');
 assert.throws(()=>resolve('SELECT likelihood(a.x,0.5,1) FROM a'),e=>e instanceof NameResolutionError&&e.message==='wrong number of arguments to function likelihood()');
 assert.throws(()=>resolve('SELECT likelihood(missing,0.5,1) FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.doesNotThrow(()=>resolve('SELECT likely(a.x) FROM a UNION ALL SELECT a.x FROM a ORDER BY x'));
 assert.doesNotThrow(()=>resolve('SELECT unlikely(a.x) FROM a UNION ALL SELECT a.x FROM a ORDER BY x'));
 assert.doesNotThrow(()=>resolve('SELECT likelihood(a.x,0.5) FROM a UNION ALL SELECT a.x FROM a ORDER BY x'));
 assert.throws(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY likely(x)'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY x COLLATE binary COLLATE nocase'));
 assert.doesNotThrow(()=>resolve('SELECT a.x COLLATE binary COLLATE nocase FROM a UNION ALL SELECT a.x FROM a ORDER BY x'));
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY a.x COLLATE nocase'));
 assert.doesNotThrow(()=>resolve('SELECT a.x AS y FROM a UNION ALL SELECT a.x FROM a ORDER BY y COLLATE nocase'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY (a.x+1)'));
 assert.throws(()=>resolve('SELECT a.x IS NOT 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x != 1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NOT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x NOTNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x NOT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x NOTNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY x ISNULL'));
 assert.doesNotThrow(()=>resolve('SELECT a.x IS DISTINCT FROM 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x IS NOT 1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x IS NOT DISTINCT FROM 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x IS 1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x == 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x = 1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x <> 1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x != 1'));
 assert.throws(()=>resolve('SELECT a.x+(-9223372036854775808) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+-09223372036854775808'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+(-9223372036854775808) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+-9223372036854775808'));
 assert.throws(()=>resolve('SELECT a.x+(-9223372036854775809) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+-09223372036854775809'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+(-1_0) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+-10'));
 assert.throws(()=>resolve('SELECT a.x+9223372036854775808 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+09223372036854775808'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+18446744073709551616 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+18446744073709551616'));
 assert.throws(()=>resolve('SELECT a.x+0x8000000000000000 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+9223372036854775808'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+1_0 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+10'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+0x1_0 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+16'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+000 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+0'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+01 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+1'));
 assert.doesNotThrow(()=>resolve('SELECT a.x+0x10 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+16'));
 assert.doesNotThrow(()=>resolve('SELECT ABS(a.x) FROM a UNION ALL SELECT a.x FROM a ORDER BY abs(x)'));
 assert.throws(()=>resolve('SELECT i."Ä"+1 FROM ident i UNION ALL SELECT i.z FROM ident i ORDER BY "ä"+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT i."É"+1 FROM ident i UNION ALL SELECT i.z FROM ident i ORDER BY "é"+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT i."x""y"+1 FROM ident i UNION ALL SELECT i.z FROM ident i ORDER BY [x"y]+1'));
 assert.doesNotThrow(()=>resolve('SELECT i.`x``y`+1 FROM ident i UNION ALL SELECT i.z FROM ident i ORDER BY "x`y"+1'));
 assert.doesNotThrow(()=>resolve('SELECT i.[x y]+1 FROM ident i UNION ALL SELECT i.z FROM ident i ORDER BY `X Y`+1'));
 assert.doesNotThrow(()=>resolve('SELECT b."true" FROM booleans b UNION ALL SELECT b.false FROM booleans b ORDER BY true'));
 assert.doesNotThrow(()=>resolve('SELECT b.[TRUE] FROM booleans b UNION ALL SELECT b.false FROM booleans b ORDER BY `true`'));
 assert.doesNotThrow(()=>resolve('SELECT a."x"+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY [x]+1'));
 assert.doesNotThrow(()=>resolve('SELECT a.[x]+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY `x`+1'));
 assert.doesNotThrow(()=>resolve('SELECT a.X+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+1'));
 assert.doesNotThrow(()=>resolve('SELECT abs(a.x) FROM a UNION ALL SELECT a.x FROM a ORDER BY "abs"(x)'));
 assert.throws(()=>resolve('SELECT a.x+:p FROM a UNION ALL SELECT a.x FROM a ORDER BY x+:P'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x+$p::x(y) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+$p::x(y)'));
 assert.throws(()=>resolve('SELECT a.x+$p::x(y) FROM a UNION ALL SELECT a.x FROM a ORDER BY x+$p::X(y)'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT a.x+?01 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+?1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve("SELECT x'AB' FROM a UNION ALL SELECT a.x FROM a ORDER BY X'AB'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve("SELECT x'AB' FROM a UNION ALL SELECT a.x FROM a ORDER BY x'ab'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve("SELECT x'ab' FROM a UNION ALL SELECT a.x FROM a ORDER BY X'ab'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve("SELECT x'4142' FROM a UNION ALL SELECT a.x FROM a ORDER BY x'4142'"));
 assert.throws(()=>resolve('SELECT TRUE FROM a UNION ALL SELECT a.x FROM a ORDER BY true'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT FALSE FROM a UNION ALL SELECT a.x FROM a ORDER BY false'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT CURRENT_DATE FROM a UNION ALL SELECT a.x FROM a ORDER BY current_date'));
 assert.doesNotThrow(()=>resolve('SELECT NULL FROM a UNION ALL SELECT a.x FROM a ORDER BY null'));
 assert.doesNotThrow(()=>resolve("SELECT 'A' FROM a UNION ALL SELECT a.x FROM a ORDER BY 'A'"));
 assert.throws(()=>resolve("SELECT 'A' FROM a UNION ALL SELECT a.x FROM a ORDER BY 'a'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT CAST(a.x AS double precision) FROM a UNION ALL SELECT a.x FROM a ORDER BY CAST(x AS double PRECISION)'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT CAST(a.x AS unsigned big int) FROM a UNION ALL SELECT a.x FROM a ORDER BY CAST(x AS unsigned BIG int)'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT CAST(a.x AS decimal(10,2)) FROM a UNION ALL SELECT a.x FROM a ORDER BY CAST(x AS DECIMAL(10,2))'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT CAST(a.x AS varchar(10)) FROM a UNION ALL SELECT a.x FROM a ORDER BY CAST(x AS VARCHAR(10))'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT a.x+1e0 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+1.0'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x COLLATE nocase FROM a UNION ALL SELECT a.x FROM a ORDER BY x COLLATE rtrim'));
 assert.doesNotThrow(()=>resolve('SELECT (a.x+1) COLLATE nocase FROM a UNION ALL SELECT a.x FROM a ORDER BY (x+1) COLLATE rtrim'));
 assert.throws(()=>resolve('SELECT (a.x COLLATE nocase)+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY (x COLLATE rtrim)+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x COLLATE nosuch FROM a UNION ALL SELECT a.x FROM a ORDER BY x')); // ORDER compiler acquires the comparator, not NameContext.
 assert.doesNotThrow(()=>resolve("SELECT 1+(a.x NOT LIKE 'a') FROM a UNION ALL SELECT a.x FROM a ORDER BY 1+NOT (x LIKE 'a')"));
 assert.doesNotThrow(()=>resolve("SELECT 2*(a.x NOT GLOB 'a') FROM a UNION ALL SELECT a.x FROM a ORDER BY 2*NOT (x GLOB 'a')"));
 assert.doesNotThrow(()=>resolve("SELECT (a.x NOT LIKE 'a') FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT (x LIKE 'a')"));
 assert.doesNotThrow(()=>resolve('SELECT (a.x NOT IN (1,2)) FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT (x IN (1,2))'));
 assert.doesNotThrow(()=>resolve("SELECT a.x NOT LIKE 'a' FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x LIKE 'a'"));
 assert.doesNotThrow(()=>resolve("SELECT a.x NOT LIKE 'a' ESCAPE '!' FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x LIKE 'a' ESCAPE '!'"));
 assert.doesNotThrow(()=>resolve("SELECT a.x NOT GLOB 'a' FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x GLOB 'a'"));
 assert.doesNotThrow(()=>resolve('SELECT a.x NOT BETWEEN 1 AND 2 FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x BETWEEN 1 AND 2'));
 assert.doesNotThrow(()=>resolve('SELECT a.x NOT IN (1,2) FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x IN (1,2)'));
 assert.throws(()=>resolve("SELECT a.x LIKE 'a' FROM a UNION ALL SELECT a.x FROM a ORDER BY x GLOB 'a'"),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve("SELECT a.x LIKE 'a' FROM a UNION ALL SELECT a.x FROM a ORDER BY x LIKE 'a'"));
 assert.doesNotThrow(()=>resolve("SELECT a.x LIKE 'a' ESCAPE '!' FROM a UNION ALL SELECT a.x FROM a ORDER BY x LIKE 'a' ESCAPE '!'"));
 assert.doesNotThrow(()=>resolve("SELECT a.x GLOB 'a' FROM a UNION ALL SELECT a.x FROM a ORDER BY x GLOB 'a'"));
 assert.doesNotThrow(()=>resolve('SELECT ~a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY ~x'));
 assert.doesNotThrow(()=>resolve('SELECT NOT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY NOT x'));
 assert.doesNotThrow(()=>resolve('SELECT (a.x)+1 FROM a UNION ALL SELECT a.x FROM a ORDER BY x+1'));
 assert.doesNotThrow(()=>resolve('SELECT CAST(a.x AS TEXT) FROM a UNION ALL SELECT a.x FROM a ORDER BY CAST(x AS TEXT)'));
 assert.doesNotThrow(()=>resolve('SELECT CASE WHEN a.x THEN a.x+1 ELSE 0 END FROM a UNION ALL SELECT a.x FROM a ORDER BY CASE WHEN x THEN x+1 ELSE 0 END'));
 assert.doesNotThrow(()=>resolve('SELECT abs(a.x+1) FROM a UNION ALL SELECT a.x FROM a ORDER BY abs(x+1)'));
 assert.doesNotThrow(()=>resolve("SELECT a.x||'q' FROM a UNION ALL SELECT a.x FROM a ORDER BY x||'q'"));
 assert.doesNotThrow(()=>resolve('SELECT ((a.x+1))*2 FROM a UNION ALL SELECT a.x FROM a ORDER BY (x+1)*2'));
 assert.doesNotThrow(()=>resolve('SELECT (a.x) BETWEEN 1 AND 2 FROM a UNION ALL SELECT a.x FROM a ORDER BY x BETWEEN 1 AND 2'));
 assert.doesNotThrow(()=>resolve('SELECT a.x IN (1,2) FROM a UNION ALL SELECT a.x FROM a ORDER BY x IN (1,2)'));
 assert.doesNotThrow(()=>resolve('SELECT (a.x+1) FROM a UNION ALL SELECT a.x FROM a ORDER BY ((x)+1)'));
 assert.doesNotThrow(()=>resolve('SELECT (a.x+1)*2 FROM a UNION ALL SELECT a.x FROM a ORDER BY (x+1)*2'));
 assert.doesNotThrow(()=>resolve('SELECT ((a.x)+1)*2 FROM a UNION ALL SELECT a.x FROM a ORDER BY (x+1)*2'));
 assert.throws(()=>resolve('SELECT a.x+1 FROM a UNION ALL SELECT a.x+2 FROM a ORDER BY +a.x+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x AS y FROM a ORDER BY y'));
 assert.throws(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY missing'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT a.x FROM a UNION ALL SELECT a.x FROM a ORDER BY a.x+1'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term does not match any column in the result set');
 assert.throws(()=>resolve('SELECT a.x FROM a ORDER BY missing'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a ORDER BY 2'),e=>e instanceof NameResolutionError&&e.message==='1st ORDER BY term out of range - should be between 1 and 1');
 assert.doesNotThrow(()=>resolve('SELECT a.x AS z FROM a ORDER BY z'));
 assert.throws(()=>resolve('SELECT a.x FROM a HAVING missing'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT a.x FROM a HAVING count(*)>0'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT min(a.x,b.y) FROM a JOIN b HAVING missing'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT max(a.x,b.y) FROM a JOIN b HAVING missing'),e=>e instanceof NameResolutionError&&e.message==='HAVING clause on a non-aggregate query');
 assert.throws(()=>resolve('SELECT min(a.x) FROM a HAVING missing'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT count(*) FROM a HAVING missing'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON onbad=1 WHERE wbad=1 GROUP BY gbad HAVING hbad'),e=>e instanceof NameResolutionError&&e.message==='no such column: hbad');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON onbad=1 WHERE wbad=1 GROUP BY gbad'),e=>e instanceof NameResolutionError&&e.message==='no such column: wbad');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON onbad=1 GROUP BY gbad'),e=>e instanceof NameResolutionError&&e.message==='no such column: onbad');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON 1 GROUP BY gbad'),e=>e instanceof NameResolutionError&&e.message==='no such column: gbad');
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a GROUP BY z+0'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT abs(sum(a.x)) AS z FROM a GROUP BY 1+z'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a GROUP BY +z'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a GROUP BY z COLLATE nocase'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT abs(sum(a.x)) AS z FROM a GROUP BY (z COLLATE binary)'),e=>e instanceof NameResolutionError&&e.message==='misuse of aggregate: sum()');
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a GROUP BY (z)'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT sum(a.x) AS z FROM a GROUP BY z'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT abs(sum(a.x)) AS z FROM a GROUP BY z'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY sum(a.x)'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY abs(sum(a.x))'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT count(*) FROM a GROUP BY 1'),e=>e instanceof NameResolutionError&&e.message==='aggregate functions are not allowed in the GROUP BY clause');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY 0'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.throws(()=>resolve('SELECT a.x,a.x+1 FROM a GROUP BY 3'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 2');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY (2)'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY 2 COLLATE nocase'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY +2'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a GROUP BY 2147483648'));
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a GROUP BY -2147483648'));
 assert.throws(()=>resolve('SELECT a.x FROM a GROUP BY -1'),e=>e instanceof NameResolutionError&&e.message==='1st GROUP BY term out of range - should be between 1 and 1');
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a GROUP BY 1'));
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b WHERE missing+1'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b WHERE rowid>0'),e=>e instanceof NameResolutionError&&e.message==='ambiguous column name: rowid');
 assert.throws(()=>resolve('SELECT missing+1 FROM a JOIN b'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT outmissing FROM a JOIN b ON onmissing=1'),e=>e instanceof NameResolutionError&&e.message==='no such column: outmissing');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON onmissing=1 WHERE wheremissing=1'),e=>e instanceof NameResolutionError&&e.message==='no such column: wheremissing');
 assert.throws(()=>resolve('SELECT a.x+x FROM a JOIN b'),e=>e instanceof NameResolutionError&&e.message==='ambiguous column name: x');
 assert.throws(()=>resolve('SELECT same FROM a JOIN b ON 1'),e=>e instanceof NameResolutionError&&e.message==='ambiguous column name: same');
 assert.throws(()=>resolve('SELECT nope FROM a'),e=>e instanceof NameResolutionError&&e.message==='no such column: nope');
 const shadowSchema={tables:new Map([['a',table('a',[column('rowid','TEXT','text')])]])};
 assert.equal(expandAndResolveSelect(parseSql('SELECT rowid,_rowid_ FROM a').statement,shadowSchema).result[0].columnIndex,0);
 assert.equal(expandAndResolveSelect(parseSql('SELECT rowid,_rowid_ FROM a').statement,shadowSchema).result[1].columnIndex,-1);
 assert.equal(expandAndResolveSelect(parseSql('SELECT rowid FROM a JOIN b ON 1').statement,{tables:new Map([['a',table('a',[column('v')])],['b',table('b',[column('rowid','TEXT','text')])]])}).result[0].source.table.name,'b');
});
test('NATURAL and USING synthesize merged visibility and validate both sides',()=>{
 const natural=resolve('SELECT * FROM a NATURAL JOIN b');
 assert.deepEqual(natural.sources[1].using,['x','same']);
 assert.deepEqual(natural.result.map(x=>x.name),['x','same','y']);
 assert.equal(resolve('SELECT x FROM a JOIN b USING(x)').result[0].source.table.name,'a');
 assert.equal(resolve('SELECT x FROM a RIGHT JOIN b USING(x)').result[0].source.table.name,'b');
 // Resolver retains the annotation and resolves both children; comparator
 // acquisition belongs to prepare's selected consumer (source-resolution.test).
 assert.equal(resolve('SELECT a.x FROM a JOIN b ON a.x COLLATE missing=b.x').sources.length,2);
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a JOIN b ON a.x COLLATE nocase=b.x'));
 assert.doesNotThrow(()=>resolve('SELECT a.x FROM a JOIN b ON main.a.x=b.x'));
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON temp.a.x=b.x'),e=>e instanceof NameResolutionError&&e.message==='no such column: temp.a.x');
 assert.throws(()=>resolve('SELECT a.x AS same FROM a JOIN b ON same=b.x'),e=>e instanceof NameResolutionError&&e.message==='ambiguous column name: same');
 assert.doesNotThrow(()=>resolve('SELECT a.x AS chosen FROM a JOIN b ON chosen=b.x'));
 assert.throws(()=>resolve('SELECT a.x AS chosen FROM a JOIN b ON missing=b.x'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 assert.throws(()=>resolve('SELECT a.x FROM a LEFT JOIN b ON b.x=c.x JOIN b AS c ON 1'),e=>e instanceof NameResolutionError&&e.message==='ON clause references tables to its right');
 assert.throws(()=>resolve('SELECT a.x FROM a JOIN b ON b.x=missing JOIN b AS c ON 1'),e=>e instanceof NameResolutionError&&e.message==='no such column: missing');
 const full=resolve('SELECT x FROM a FULL JOIN b USING(x)').result[0];
 assert.equal(full.resolution,'coalesce');assert.equal(full.source,null);assert.deepEqual(full.descriptor,{name:'x',declaredType:null,database:null,table:null,origin:null,affinity:'integer',collation:'BINARY'});assert.deepEqual(full.mergedSources.map(x=>x.source.table.name),['a','b']);
 assert.throws(()=>resolve('SELECT * FROM a JOIN b USING(nope)'),e=>e instanceof NameResolutionError&&e.message==='cannot join using column nope - column not present in both tables');
 assert.throws(()=>resolve('SELECT * FROM a NATURAL JOIN b USING(x)'),e=>e instanceof NameResolutionError&&e.message==='a NATURAL join may not have an ON or USING clause');
});

test('INTEGER PRIMARY KEY resolves to rowid storage while retaining declared metadata',()=>{
 const ipk=column('id','INTEGER','integer');const t=table('ipk',[ipk,column('v','TEXT','text')],[0]);const local={tables:new Map([['ipk',t]])};const r=expandAndResolveSelect(parseSql('SELECT id FROM ipk').statement,local).result[0];assert.equal(r.columnIndex,-1);assert.deepEqual(r.descriptor,{name:'id',declaredType:'INTEGER',database:'main',table:'ipk',origin:'id',affinity:'integer',collation:'BINARY'});
 const aliased=expandAndResolveSelect(parseSql('SELECT id AS renamed FROM ipk').statement,local).result[0];assert.equal(aliased.columnIndex,-1);assert.equal(aliased.descriptor.name,'renamed');assert.equal(aliased.descriptor.origin,'id');assert.equal(aliased.descriptor.declaredType,'INTEGER');
});
test('transient SrcItem descriptor hides implicit rowid but preserves explicit rowid columns',()=>{
 const transient={...table('d',[column('x')]),rootPage:0,noVisibleRowid:true};
 for(const name of ['rowid','_rowid_','oid'])assert.throws(()=>expandAndResolveSelect(parseSql(`SELECT d.${name} FROM d`).statement,schema,null,0,new Map([[0,transient]])),/no such column/);
 const explicit={...transient,columns:[column('rowid','TEXT','text')]};
 const plan=expandAndResolveSelect(parseSql('SELECT d.rowid FROM d').statement,schema,null,0,new Map([[0,explicit]]));
 assert.equal(plan.result[0].columnIndex,0);
 assert.equal(resolve('SELECT a.rowid FROM a').result[0].columnIndex,-1);
});
test('expr.c resolved affinity follows column CAST COLLATE but not unary plus',async()=>{
 const {resolvedExpressionAffinity}=await import('../../src/internal/resolve.ts');
 for(const [sql,expected] of [['SELECT x FROM a','integer'],['SELECT x COLLATE NOCASE FROM a','integer'],['SELECT +x FROM a',undefined],['SELECT CAST(x AS TEXT) FROM a','text'],['SELECT CAST(x AS DOUBLE PRECISION) FROM a','real'],['SELECT 1 FROM a',undefined]]){
  const plan=resolve(sql);assert.equal(resolvedExpressionAffinity(plan.result[0].expression.reduction,plan),expected,sql);
 }
});
test('nested compound transient SrcItem has no visible implicit rowid',()=>{
 for(const name of ['rowid','_rowid_','oid'])assert.throws(()=>resolve(`SELECT (SELECT d.${name} FROM (SELECT x FROM a UNION ALL SELECT x FROM b) d LIMIT 0)`),/no such column/);
 const explicit=resolve('SELECT (SELECT d.rowid FROM (SELECT x AS rowid FROM a UNION ALL SELECT x FROM b) d LIMIT 1)');
 assert.equal(explicit.nested[0].result[0].columnIndex,0);
});
test('scalar SELECT affinity uses linked resolved producer, not sibling or IN/EXISTS',async()=>{
 const {resolvedExpressionAffinity}=await import('../../src/internal/resolve.ts');
 const plan=resolve('SELECT (SELECT x FROM a LIMIT 1),(SELECT x FROM b LIMIT 1),(SELECT o.x FROM b LIMIT 1) FROM a o');
 assert.deepEqual(plan.result.map(result=>resolvedExpressionAffinity(result.expression.reduction,plan)),['integer','real','integer']);
 for(const sql of ['SELECT EXISTS(SELECT x FROM a)','SELECT 1 IN (SELECT x FROM a)','SELECT +(SELECT x FROM a)']){const p=resolve(sql);assert.equal(resolvedExpressionAffinity(p.result[0].expression.reduction,p),undefined);}
});
test('expr.c datatype mask differs from affinity and unions CASE output branches',async()=>{
 const {resolvedExpressionDataType}=await import('../../src/internal/resolve.ts');
 for(const [expr,mask] of [["NULL",0],["'a'",2],["x'01'",4],["1",1],["?",7],["x",5],["CAST(x AS TEXT)",6],["+'a'",2],["'a'||'b'",6],["CASE WHEN 1 THEN 'a' WHEN 0 THEN x'01' ELSE 3 END",7]]){const p=resolve(`SELECT ${expr} FROM a`);assert.equal(resolvedExpressionDataType(p.result[0].expression.reduction,p),mask,expr);}
});
test('compound affinity conflict includes arms after the first affinity owner',async()=>{
 const {resolvedCompoundAffinity}=await import('../../src/internal/resolve.ts');
 const plans=expressions=>expressions.map(expr=>resolve(`SELECT ${expr} FROM a`));
 assert.equal(resolvedCompoundAffinity(plans(['x',"'text'"]),0),'blob');
 assert.equal(resolvedCompoundAffinity(plans(["CAST(x AS TEXT)",'1']),0),'blob');
 assert.equal(resolvedCompoundAffinity(plans(['NULL','x','NULL']),0),'integer');
 assert.equal(resolvedCompoundAffinity(plans(["CAST(x AS BLOB)",'x']),0),'blob');
});

test('compound numeric CAST exposes FLEXNUM without collapsing REAL',async()=>{const {resolvedCompoundAffinity}=await import('../../src/internal/resolve.ts');assert.equal(resolvedCompoundAffinity([resolve('SELECT CAST(1 AS REAL)'),resolve('SELECT 2')],0),'flexnum');});
test('compound FLEXNUM CAST identity peels parser parentheses but not COLLATE',async()=>{
 const {resolvedCompoundAffinity}=await import('../../src/internal/resolve.ts');
 for(const [expr,expected] of [['CAST(1 AS REAL)','flexnum'],['((CAST(1 AS REAL)))','flexnum'],['CAST(1 AS REAL) COLLATE BINARY','real']])assert.equal(resolvedCompoundAffinity([resolve(`SELECT ${expr}`),resolve('SELECT 2')],0),expected,expr);
});
test('function datatype is unknown, independent of function name and scalar result type',async()=>{
 const {resolvedExpressionDataType,resolvedCompoundAffinity}=await import('../../src/internal/resolve.ts');
 for(const expression of ["lower('A')",'abs(1)',"coalesce(NULL,'a')",'count(*)']){const p=resolve(`SELECT ${expression} FROM a`);assert.equal(resolvedExpressionDataType(p.result[0].expression.reduction,p),7,expression);}
 const numeric=resolve('SELECT x FROM a'),fn=resolve("SELECT lower('A')");assert.equal(resolvedCompoundAffinity([numeric,fn],0),'blob');
});
test('TK_VECTOR affinity and datatype follow first resolved field without admitting row-value output',async()=>{
 const {resolvedExpressionAffinity,resolvedExpressionDataType}=await import('../../src/internal/resolve.ts');
 const p=resolve('SELECT (x,2) FROM a');assert.equal(resolvedExpressionAffinity(p.result[0].expression.reduction,p),'integer');assert.equal(resolvedExpressionDataType(p.result[0].expression.reduction,p),5);
});
test('nested scalar compound descriptor shares cross-arm affinity scan',async()=>{
 const {resolvedExpressionAffinity}=await import('../../src/internal/resolve.ts');
 for(const [producer,affinity] of [['SELECT x FROM a UNION ALL SELECT NULL','integer'],["SELECT x FROM a UNION ALL SELECT 'a'",'blob'],['SELECT ((CAST(1 AS REAL))) AS x UNION ALL SELECT 2','flexnum']]){
  const p=resolve(`SELECT (SELECT d.x FROM (${producer}) d LIMIT 1)`);assert.equal(resolvedExpressionAffinity(p.result[0].expression.reduction,p),affinity,producer);
 }
});
test('nested compound descriptor preserves first direct column collation',async()=>{
 const {resolvedImplicitCollation}=await import('../../src/internal/resolve.ts');
 const direct=resolve('SELECT same FROM a');assert.equal(resolvedImplicitCollation(direct.result[0].expression.reduction,direct),'NOCASE');
 const p=resolve('SELECT (SELECT d.same FROM (SELECT same FROM a UNION ALL SELECT same FROM b) d LIMIT 1)');
 assert.equal(p.nested[0].sources[0].table.columns[0].collation,'NOCASE');
 const reverse=resolve('SELECT (SELECT d.same FROM (SELECT same FROM b UNION ALL SELECT same FROM a) d LIMIT 1)');assert.equal(reverse.nested[0].sources[0].table.columns[0].collation,'binary');
});
test('nested descriptor explicit collation follows expression flags, not scalar SELECT contents',async()=>{
 const {resolvedExpressionCollation}=await import('../../src/internal/resolve.ts');
 for(const [expr,expected] of [["'a' COLLATE NOCASE",'NOCASE'],["lower('a' COLLATE RTRIM)",'RTRIM'],["('a' COLLATE NOCASE)||('b' COLLATE RTRIM)",'NOCASE'],["(SELECT 'a' COLLATE NOCASE)",undefined]]){const p=resolve(`SELECT ${expr}`);assert.equal(resolvedExpressionCollation(p.result[0].expression.reduction,p),expected,expr);}
 const p=resolve("SELECT (SELECT d.x FROM (SELECT 'a' COLLATE NOCASE AS x UNION ALL SELECT 'b') d LIMIT 1)");assert.equal(p.nested[0].sources[0].table.columns[0].collation,'NOCASE');
});
test('vector collation uses first field even if later field has explicit COLLATE',async()=>{
 const {resolvedExpressionCollation}=await import('../../src/internal/resolve.ts');
 for(const [expr,expected] of [["(same,'a' COLLATE RTRIM)",'NOCASE'],["(1,'a' COLLATE NOCASE)",undefined],["(same,2,3)",'NOCASE']]){const p=resolve(`SELECT ${expr} FROM a`);assert.equal(resolvedExpressionCollation(p.result[0].expression.reduction,p),expected,expr);}
});
test('compound collation uses first non-null resolved arm, including BINARY columns',async()=>{
 const {resolvedCompoundCollation}=await import('../../src/internal/resolve.ts');
 const plans=sqls=>sqls.map(resolve);
 assert.equal(resolvedCompoundCollation(plans(["SELECT 1",'SELECT same FROM a']),0),'NOCASE');
 assert.equal(resolvedCompoundCollation(plans(['SELECT same FROM b','SELECT same FROM a']),0),'binary');
 assert.equal(resolvedCompoundCollation(plans(["SELECT 'a' COLLATE RTRIM",'SELECT same FROM a']),0),'RTRIM');
});
test('nested compound transient declared type follows affinity conflict and standard names',()=>{
 for(const [producer,declaredType] of [['SELECT x FROM a UNION ALL SELECT NULL','INTEGER'],["SELECT x FROM a UNION ALL SELECT 'a'",'BLOB'],['SELECT CAST(1 AS REAL) AS x UNION ALL SELECT 2','NUM']]){
 const p=resolve(`SELECT (SELECT d.x FROM (${producer}) d LIMIT 1)`);assert.equal(p.nested[0].sources[0].table.columns[0].declaredType,declaredType,producer);
 }
});
test('columnType scalar SELECT uses linked child, CAST and arithmetic have no column type',async()=>{
 const {resolvedExpressionDeclaredType}=await import('../../src/internal/resolve.ts');
 for(const [sql,expected] of [['SELECT (SELECT x FROM a)','INTEGER'],['SELECT (SELECT x) FROM a','INTEGER'],['SELECT CAST(x AS REAL) FROM a',null],['SELECT +x FROM a',null],['SELECT (x) FROM a','INTEGER']]){const p=resolve(sql);assert.equal(resolvedExpressionDeclaredType(p.result[0].expression.reduction,p),expected,sql);}
});
test('scalar SELECT result metadata inherits linked column provenance, not CAST or unary plus',()=>{
 for(const sql of ['SELECT (SELECT x FROM a) AS chosen','SELECT (SELECT x) AS chosen FROM a']){
 const p=resolve(sql),d=p.result[0].descriptor;assert.equal(d.name,'chosen');assert.equal(d.declaredType,'INTEGER');assert.equal(d.database,'main');assert.equal(d.table,'a');assert.equal(d.origin,'x');
 }
 for(const sql of ['SELECT CAST(x AS REAL) FROM a','SELECT +x FROM a','SELECT lower(x) FROM a']){const d=resolve(sql).result[0].descriptor;assert.equal(d.declaredType,null);assert.equal(d.origin,null);}
});
test('derived scalar column provenance follows first producer expression, not transient alias',()=>{
 const p=resolve('SELECT (SELECT d.x FROM (SELECT 2 AS x UNION ALL SELECT x FROM a) d LIMIT 1) AS chosen');
 assert.equal(p.result[0].descriptor.table,'a');assert.equal(p.result[0].descriptor.origin,'x');assert.equal(p.result[0].descriptor.database,'main');
 const q=resolve('SELECT (SELECT d.x FROM (SELECT 1 AS x UNION ALL SELECT 2) d LIMIT 1)');
 assert.equal(q.result[0].descriptor.table,null);assert.equal(q.result[0].descriptor.declaredType,null);
});
test('columnType metadata has one linked scalar owner for type and provenance',async()=>{
 const {resolvedExpressionMetadata}=await import('../../src/internal/resolve.ts');
 for(const [sql,type,origin] of [['SELECT ((SELECT x FROM a LIMIT 1))','INTEGER','x'],['SELECT (SELECT o.x) FROM a o','INTEGER','x'],['SELECT +(SELECT x FROM a LIMIT 1)',null,null],['SELECT CAST((SELECT x FROM a LIMIT 1) AS TEXT)',null,null],['SELECT abs((SELECT x FROM a LIMIT 1))',null,null]]){
  const p=resolve(sql),m=resolvedExpressionMetadata(p.result[0].expression.reduction,p);assert.equal(m.declaredType,type);assert.equal(m.origin,origin);
 }
});
test('columnType treats resolved FULL USING coalesce as function, not first column use',async()=>{
 const {resolvedExpressionMetadata}=await import('../../src/internal/resolve.ts');
 for(const sql of ['SELECT x FROM a FULL JOIN b USING(x)','SELECT (x) FROM a FULL JOIN b USING(x)','SELECT (SELECT x FROM a FULL JOIN b USING(x) LIMIT 1)']){
  const p=resolve(sql);assert.deepEqual({...resolvedExpressionMetadata(p.result[0].expression.reduction,p),name:undefined,affinity:undefined,collation:undefined},{declaredType:null,database:null,table:null,origin:null,name:undefined,affinity:undefined,collation:undefined});
 }
});
test('FULL USING deferred function retains first affinity/collation but generic datatype',async()=>{
 const {resolvedExpressionAffinity,resolvedExpressionDataType,resolvedExpressionCollation}=await import('../../src/internal/resolve.ts');
 for(const sql of ['SELECT same FROM a FULL JOIN b USING(same)','SELECT (same) FROM a FULL JOIN b USING(same)','SELECT (SELECT same FROM a FULL JOIN b USING(same) LIMIT 1)']){
  const p=resolve(sql),e=p.result[0].expression.reduction;assert.equal(resolvedExpressionAffinity(e,p),'text');assert.equal(resolvedExpressionDataType(e,p),sql.includes('SELECT (SELECT')?6:7);
  if(!sql.includes('SELECT (SELECT'))assert.equal(resolvedExpressionCollation(e,p)?.toLowerCase(),'nocase');
 }
});
test('deferred coalesce semantic binding survives caller peeling parentheses',async()=>{
 const {resolvedExpressionAffinity,resolvedExpressionDataType,resolvedExpressionCollation,resolvedExpressionMetadata}=await import('../../src/internal/resolve.ts');
 const p=resolve('SELECT ((same)) FROM a FULL JOIN b USING(same)');let e=p.result[0].expression.reduction;
 while(e.signature==='expr ::= LP expr RP')e=e.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 assert.equal(resolvedExpressionAffinity(e,p),'text');assert.equal(resolvedExpressionDataType(e,p),7);assert.equal(resolvedExpressionCollation(e,p)?.toLowerCase(),'nocase');assert.equal(resolvedExpressionMetadata(e,p).declaredType,null);
});
test('lookupName records deferred FULL USING ownership outside result EList',async()=>{
 const {resolvedExpressionDataType,resolvedExpressionMetadata}=await import('../../src/internal/resolve.ts');
 const p=resolve("SELECT 1 FROM a FULL JOIN b USING(same) WHERE same='a'");const use=p.columnUses.find(use=>use.source.table.name==='a'&&use.columnIndex===1);assert.ok(use);
 assert.equal(resolvedExpressionDataType(use.expression,p),7);assert.equal(resolvedExpressionMetadata(use.expression,p).declaredType,null);assert.equal(use.mergedSources.length,2);
});

// resolve.c vector-size comparison and expr.c scalar/IN consumer ownership.
test('nested SELECT width follows generated consumer through parentheses',()=>{
 for(const sql of ['SELECT ((SELECT x,y FROM t2))', 'SELECT abs((SELECT x,y FROM t2))'])
  assert.throws(()=>resolve(sql),error=>error instanceof NameResolutionError&&error.message==='sub-select returns 2 columns - expected 1');
 for(const sql of ['SELECT ((SELECT x,y FROM t2))=((SELECT x,y FROM t2))',
  'SELECT (SELECT x,y FROM t2) IN (SELECT x,y FROM t2)',
  'SELECT EXISTS(SELECT x,y FROM t2)'])assert.doesNotThrow(()=>resolve(sql));
});

test('WindowUpdate precedes separate effective-list walks and respects prior argument errors',()=>{
 const cases=[
  ['lag(x) FILTER (WHERE missing) OVER (PARTITION BY p ORDER BY q)','no such column: missing'],
  ['lag(x) FILTER (WHERE missing) OVER (ORDER BY rank() OVER ())','no such column: missing'],
  ['lag(x) FILTER (WHERE row_number() OVER ()) OVER (w)','misuse of window function row_number()', 'ORDER BY x'],
  ['lag(x) FILTER (WHERE missing) OVER w','no such column: missing','ORDER BY p'],
  ['lag(missing) OVER w','no such column: missing','ORDER BY p'],
  ['abs(x) OVER w','abs() may not be used as a window function','ORDER BY p'],
  ['lag(missing) FILTER (WHERE other) OVER (ORDER BY p)','no such column: other'],
  ['lag(x) FILTER (WHERE missing) OVER absent','no such column: missing'],
  ['lag(x) FILTER (WHERE 1) OVER (absent ORDER BY x)','FILTER clause may only be used with aggregate window functions'],
  ['lag(x) OVER (ORDER BY q RANGE 1 PRECEDING)','no such column: q'],
 ];
 for(const [expression,message,window] of cases){
  const sql=`SELECT ${expression} FROM a${window?` WINDOW w AS (${window})`:''}`;
  assert.throws(()=>resolve(sql),{message},sql);
 }
 const inherited=resolve('SELECT sum(x) OVER (w RANGE 1 PRECEDING) FROM a WINDOW w AS (ORDER BY x)').windows[0];
 assert.equal(inherited.orderBy[0].tokens[0].text,'x');
 assert.equal(inherited.frame.type,'range');
});

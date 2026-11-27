import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {open} from '../../src/index.ts';
import {builtinFunction} from '../../src/internal/functions.ts';
import {parseSql,SqlParseError} from '../../src/internal/parse.ts';
const args=n=>Array(n).fill('NULL').join(',');
const overflowCases=[
 ...['printf','NoSuchPolicyFn','abs','"MiXeD"'].map(name=>[`SELECT ${name}(${args(1001)})`,`too many arguments on function ${name}`]),
 [`SELECT abs(missing,${args(1000)})`,'too many arguments on function abs'],
 [`SELECT NoSuchPolicyFn(abs(${args(1001)}),${args(1000)})`,'too many arguments on function abs'],
 [`SELECT printf(${args(1001)}) FROM nonexistent`,'too many arguments on function printf'],
 [`SELECT printf(${args(1001)} ORDER BY missing)`,'too many arguments on function printf'],
 [`SELECT printf(${args(1001)}) OVER ()`,'too many arguments on function printf'],
 [`WITH c AS (SELECT printf(${args(1001)})) SELECT * FROM c`,'too many arguments on function printf'],
 [`VALUES(printf(${args(1001)}))`,'too many arguments on function printf'],
 [`CREATE VIEW v AS SELECT printf(${args(1001)})`,'too many arguments on function printf']
];
test('function construction limit owns generated production before resolution',()=>{
 for(const [sql,message] of overflowCases)assert.throws(()=>parseSql(sql),e=>e instanceof SqlParseError&&e.message===message);
 for(const suffix of ['', ' ORDER BY missing'])assert.doesNotThrow(()=>parseSql(`SELECT printf(${args(1000)}${suffix})`));
});
function structure(file){
 const url=new URL(`../../src/internal/${file}`,import.meta.url);
 const tree=ts.createSourceFile(file,fs.readFileSync(url,'utf8'),ts.ScriptTarget.Latest,true);
 assert.equal(tree.parseDiagnostics.length,0,`cannot parse ${file}`);
 return tree;
}
function* nodes(node){
 yield node;
 const children=[];
 ts.forEachChild(node,child=>{children.push(child);});
 for(const child of children)yield* nodes(child);
}
function unwrap(node){
 while(ts.isParenthesizedExpression(node))node=node.expression;
 return node;
}
const id=(node,name)=>ts.isIdentifier(node)&&node.text===name;
const method=(node,name)=>ts.isPropertyAccessExpression(node)&&node.name.text===name;
function declaration(scope,name){
 const matches=[...nodes(scope)].filter(node=>ts.isVariableDeclaration(node)&&id(node.name,name));
 assert.equal(matches.length,1,`expected one ${name} declaration`);
 assert.ok(matches[0].initializer,`missing ${name} initializer`);
 return matches[0];
}
const init=(scope,name)=>unwrap(declaration(scope,name).initializer);
function literal(node){
 node=unwrap(node);
 assert.ok(ts.isStringLiteralLike(node),`expected literal name, got ${node.getText()}`);
 return node.text;
}
function rawNames(source){
 // Follow the actual Map producer back through its spread/frozen definition arrays.
 const map=init(source,'byName');
 assert.ok(ts.isNewExpression(map)&&id(map.expression,'Map'));
 const mathRow=init(source,'M');
 assert.ok(ts.isArrowFunction(mathRow)&&ts.isCallExpression(mathRow.body)&&id(mathRow.body.expression,'definition')&&
  ts.isIdentifier(mathRow.parameters[0].name)&&id(mathRow.body.arguments[0],mathRow.parameters[0].name.text),
 'expected math row to forward its name to definition');
 const input=unwrap(map.arguments[0]);
 assert.ok(ts.isCallExpression(input)&&method(input.expression,'map'));
 function names(node){
  node=unwrap(node);
  if(ts.isIdentifier(node))return names(init(source,node.text));
  if(ts.isCallExpression(node)&&method(node.expression,'freeze')&&id(node.expression.expression,'Object'))return names(node.arguments[0]);
  assert.ok(ts.isArrayLiteralExpression(node)&&node.elements.length,'expected nonempty raw descriptor array');
  return node.elements.flatMap(element=>{
   if(ts.isSpreadElement(element))return names(element.expression);
   const row=unwrap(element);
   assert.ok(ts.isCallExpression(row)&&(id(row.expression,'definition')||id(row.expression,'M')),'expected raw descriptor definition');
   return [literal(row.arguments[0])];
  });
 }
 return names(input.expression.expression);
}
function testedNames(expression){
 const names=[];
 const isName=node=>id(unwrap(node),'name')||id(unwrap(node),'ownerName');
 for(const node of nodes(expression)){
  if(ts.isCallExpression(node)&&method(node.expression,'includes')&&node.arguments.length===1&&isName(node.arguments[0])){
   const list=unwrap(node.expression.expression);
   assert.ok(ts.isArrayLiteralExpression(list),'expected resolver name list');
   names.push(...list.elements.map(literal));
  }else if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken){
   if(isName(node.left))names.push(literal(node.right));
   if(isName(node.right))names.push(literal(node.left));
  }
 }
 assert.ok(names.length,'expected noncatalog name checks');
 return names;
}
test('resolver does not duplicate ordinary descriptor names',()=>{
 const catalog=new Set();
 for(const name of rawNames(structure('functions.ts'))){
  assert.ok(!catalog.has(name),`duplicate raw descriptor: ${name}`);
  assert.equal(builtinFunction(name)?.name,name,`raw descriptor not keyed by name: ${name}`);
  catalog.add(name);
 }
 const resolver=structure('resolve.ts');
 let scope=declaration(resolver,'scalarDefinition').parent;
 while(!ts.isBlock(scope))scope=scope.parent;
 const arity=init(scope,'valid');
 assert.ok(ts.isConditionalExpression(arity)&&ts.isCallExpression(unwrap(arity.whenTrue))&&
  id(unwrap(arity.whenTrue).expression,'builtinFunctionAccepts'),'expected descriptor-first arity selection');
 // Only the exact one-argument aggregate/window roles may overlap the scalar catalog.
 const overloads=['min','max'];
 for(const [role,expression,allowed=[]] of [
  ['known-name',init(scope,'known')],
  ['fallback arity',arity.whenFalse,overloads],
  ['window-only arity',init(scope,'ownerArityValid')],
  ['window diagnostic',init(scope,'window'),overloads],
  ['window capability',init(scope,'windowCapable'),overloads],
 ]){
  for(const name of testedNames(expression))
   assert.ok(!catalog.has(name)||allowed.includes(name),`descriptor overlaps resolver ${role}: ${name}`);
 }
});
for(const enc of ['utf8','utf16le','utf16be'])test(`descriptor diagnostics and overload lifecycle ${enc}`,async()=>{
 const g=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${g}/generated/subquery-${enc}.db`,import.meta.url));
 const old=globalThis.fetch;let db;try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/policy');}finally{globalThis.fetch=old;}
 try{
  for(const suffix of ['']){const s=db.prepare(`SELECT printf(${args(1000)}${suffix})`).statement;try{assert.equal(await s.step(),'row');assert.equal(s.column(0),null);assert.equal(await s.step(),'done');}finally{s.finalize();}}
  for(const [sql,message] of overflowCases)assert.throws(()=>db.prepare(sql),e=>e.kind==='sqlite'&&e.code===1&&e.message===message);
  for(const [sql,message] of [
   ['SELECT CoNcAt()','wrong number of arguments to function CoNcAt()'],
   ['SELECT CoNcAt_Ws(1)','wrong number of arguments to function CoNcAt_Ws()'],
   ['SELECT NoSuchPolicyFn(1)','no such function: NoSuchPolicyFn'],
   ['SELECT NoSuchPolicyFn(missing)','no such column: missing'],
   ['SELECT abs(missing,2)','no such column: missing'],
   ['SELECT abs(1,2) OVER ()','abs() may not be used as a window function'],
   ['SELECT abs(missing,2) OVER ()','no such column: missing'],
   ['SELECT min(1,2) FILTER (WHERE 0)','FILTER may not be used with non-aggregate min()'],
   ['SELECT max(1,2) FILTER (WHERE 0)','FILTER may not be used with non-aggregate max()'],
   ['SELECT min(1,2) OVER ()','min() may not be used as a window function'],
   ['SELECT max(1,2) OVER ()','max() may not be used as a window function'],
   ['SELECT abs(1) FILTER (WHERE 1)','FILTER may not be used with non-aggregate abs()'],
   ['SELECT abs(1) OVER ()','abs() may not be used as a window function']
  ])assert.throws(()=>db.prepare(sql),e=>e.code===1&&e.message===message,sql);
  for(const [expr,type,value] of [
   ["concat('x')",'text','x'],["concat_ws(':','x')",'text','x'],
   ['min(1) FILTER (WHERE 0)','null',null],['max(1) FILTER (WHERE 0)','null',null],
  ]){
   const s=db.prepare(`SELECT ${expr}`).statement;
   try{
    assert.equal(await s.step(),'row',expr);
    assert.equal(s.columnType(0),type,expr);
    assert.equal(s.column(0),value,expr);
    assert.equal(await s.step(),'done',expr);
   }finally{s.finalize();}
  }
  for(const expr of ['min(?1)','max(?1)','min(?1,9)','max(?1,0)','abs(?1)']){
   const s=db.prepare(`SELECT ${expr} AS v`).statement;
   try{
    assert.deepEqual(s.columnMetadata(0),{name:'v',declaredType:null,database:null,table:null,origin:null});
    for(const v of [1n,7n]){s.bind(1,v);assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),v);assert.equal(await s.step(),'done');await s.reset();}
   }finally{s.finalize();}
  }
 }finally{db.close();}
});

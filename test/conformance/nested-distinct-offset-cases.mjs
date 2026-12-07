// C1198 cases plus raw Set bounds, successful Set recovery and affinity.
export const cases=[];
const min='-9223372036854775808';
const add=(name,sql,bindings=[],rebind=null)=>cases.push({name,sql,bindings,rebind});
const wrap=(body,outer='')=>`SELECT (${body}) AS retained${outer}`;
add('exact',wrap('SELECT DISTINCT abs(-9223372036854775808) LIMIT 1 OFFSET 1'));
for(const [name,outer] of [['scalar',''],['physical',' FROM storage_values LIMIT 1']]){
 const mem=(id,tail,bindings=[min],rebind=null,distinct=true)=>add(`${name}-${id}`,wrap(`SELECT ${distinct?'DISTINCT ':''}abs(?1) ${tail}`,outer),bindings,rebind);
 mem('recover','LIMIT ?2 OFFSET ?3',[min,'1','1'],['-7','1','0']);
 mem('where-recover','WHERE ?4 LIMIT ?2 OFFSET ?3',[min,'1','1','1'],['-7','1','0','1']);
 mem('ordinary','LIMIT 1 OFFSET 1',[min],null,false);
 mem('offset0','LIMIT 1 OFFSET 0');
 mem('where','WHERE NULL LIMIT 1 OFFSET 1');
 mem('zero','LIMIT 0 OFFSET NULL');
 mem('skip-success','LIMIT 1 OFFSET 1',['-7']);
 mem('offset-admission','WHERE 0 LIMIT 1 OFFSET NULL');
 mem('limit-admission','LIMIT NULL OFFSET abs(?1)');
 mem('normalized-fraction','LIMIT 0.5 OFFSET 1');
 for(const offset of [1,0])add(`${name}-exists-${offset}`,`SELECT EXISTS(SELECT DISTINCT abs(?1) LIMIT 1 OFFSET ${offset}) AS retained${outer}`,[min]);
 const set=(id,tail,bindings=[min],rebind=null,distinct=true)=>add(`${name}-set-${id}`,`SELECT 7 IN (SELECT ${distinct?'DISTINCT ':''}abs(?1) ${tail}) AS retained${outer}`,bindings,rebind);
 set('skip-overflow','LIMIT 1 OFFSET 1');
 set('recover','WHERE ?4 LIMIT ?2 OFFSET ?3',[min,'1','1','1'],['-7','1','0','1']);
 set('ordinary','LIMIT 1 OFFSET 1',[min],null,false);
 set('offset0','LIMIT 1 OFFSET 0');
 set('where','WHERE NULL LIMIT 1 OFFSET 1');
 set('zero','LIMIT 0 OFFSET NULL');
 set('skip-success','LIMIT -1 OFFSET 1',['-7']);
 set('offset-admission','WHERE 0 LIMIT 1 OFFSET NULL');
 set('limit-admission','LIMIT NULL OFFSET abs(?1)');
 set('raw-fraction','LIMIT 0.5 OFFSET abs(?1)');
 add(`${name}-set-affinity`,`SELECT '7' IN (SELECT DISTINCT CAST(abs(?1) AS INTEGER) LIMIT 1 OFFSET 0) AS retained${outer}`,['-7']);
}

// Shared cases consumed by the public lifecycle check and pinned ctypes oracle.
export const originalA8LimitCases = [
  // parse.y: only the direct COMMA separator swaps LIMIT/OFFSET roles.
  {sql:'SELECT 1 LIMIT max(0,0)',rows:[]},
  {sql:'SELECT 1 LIMIT min(1,2) OFFSET 0',rows:[[1]]},
  {sql:'SELECT 1 LIMIT 0,min(1,2)',rows:[[1]]},
  {sql:'SELECT 1 LIMIT min(1,2) OFFSET max(0,0)',rows:[[1]]},
  {sql:'SELECT 1 LIMIT max(0,0),min(1,2)',rows:[[1]]},
  {sql:'SELECT 1 LIMIT (SELECT max(1,2)) OFFSET (SELECT min(0,1))',rows:[[1]]},
  {sql:'SELECT 1 LIMIT (SELECT min(0,1)),(SELECT max(1,2))',rows:[[1]]},
  {sql:'SELECT 1 LIMIT min(-1,-2) OFFSET max(-2,-1)',rows:[[1]]},
  {sql:'SELECT 1 LIMIT max(-2,-1),min(-1,-2)',rows:[[1]]},
  ...['SELECT 1','SELECT (SELECT 1','SELECT EXISTS(SELECT 1','SELECT 1 IN (SELECT 1'].flatMap((prefix,i)=>[0,1].map(limit=>({
   sql:prefix+" LIMIT "+limit+" OFFSET json_extract('bad',char(36))"+(i?")":""),
   ...(limit?{error:1}:{rows:i===0?[]:[[i===1?null:0]]}),
  }))),
  {sql:"SELECT 1 LIMIT 0 OFFSET 'x'",rows:[]},
  {sql:'SELECT 1 LIMIT 0 OFFSET NULL',rows:[]},
  {sql:"SELECT 1 LIMIT 0.0 OFFSET 'x'",rows:[]},
  {sql:"SELECT 1 LIMIT '0' OFFSET 'x'",rows:[]},
  {sql:"SELECT 1 LIMIT NULL OFFSET 'x'",error:20},
  {sql:"SELECT 1 LIMIT 1.5 OFFSET 'x'",error:20},
  {sql:"SELECT 1 LIMIT -1 OFFSET 'x'",error:20},
  {sql:'SELECT 1 LIMIT 1 OFFSET NULL',error:20},
  {sql:'SELECT 1 LIMIT -1 OFFSET -2',rows:[[1]]},
  {sql:'SELECT 1 LIMIT ? OFFSET ?',bindings:[0,'bad'],rows:[]},
  {sql:'SELECT 1 LIMIT ? OFFSET ?',bindings:[1,'bad'],error:20},
  {sql:'SELECT 1 LIMIT ? OFFSET ?',bindings:[-1,1],rows:[]},
  {sql:"SELECT (SELECT 1 LIMIT 0 OFFSET 'x')",rows:[[null]]},
  {sql:"SELECT v FROM (SELECT 1 AS v LIMIT 0 OFFSET NULL)",rows:[]},
  {sql:"SELECT count(*) OVER () FROM storage_values LIMIT 0 OFFSET 'x'",rows:[]},
  {sql:"SELECT 1 UNION ALL SELECT 2 LIMIT 0 OFFSET 'x'",rows:[]},
];

// Full conformance includes controls beyond the fixed original A8 cohort.
export const limitCases = [
  ...originalA8LimitCases,
  // Positioned multi-source delivery: both WHERE continuation and sorter drain.
  ...['', ' ORDER BY b.k COLLATE BINARY,a.k COLLATE BINARY'].flatMap(order=>{
   const sql=`SELECT a.k='min' AS matched FROM storage_values a CROSS JOIN storage_values b WHERE a.k='min' AND b.k IN ('min','max')${order} LIMIT ? OFFSET ?`;
   const metadata=[{name:'matched',declaredType:null,database:null,table:null,origin:null}];
   return [{sql,metadata,bindings:[1,1],rows:[[1]]},
           {sql,metadata,bindings:[0,'bad'],rows:[]},
           {sql,metadata,bindings:[1,'bad'],error:20}];
  }),
  // Positive LIMIT + OFFSET overflows the signed int64 sorter capacity.
  {sql:'SELECT v FROM (SELECT 1 AS v UNION ALL SELECT 2 UNION ALL SELECT 3) ORDER BY v DESC LIMIT 9223372036854775807 OFFSET 1',rows:[[2],[1]]},
];

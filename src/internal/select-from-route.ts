import type {SelectNode} from './parse.ts';
import type {SchemaGraph} from './schema.ts';
import {sqliteAsciiFold, sqlName} from './sqlite-case.ts';

export type FromSubqueryRouteFacts=Readonly<{sourceCount:number;index:number;joinFromLeft:SelectNode["from"]["items"][number]["joinFromLeft"];nextCross:boolean;leftOfRightJoin:boolean;updateFrom:boolean;coroutineOptimization:boolean;isCte:boolean|null;cteMaterialized:boolean|null;cteUseCount:number|null;cteNotMaterialized:boolean|null;earlierSubquery:boolean|null;selfJoinView:boolean|null}>;
// select.c:7290-7295 walks SrcItems, including expanded views/CTEs.
// A physical prefix is not a subquery; every crossed join edge is a barrier.
export function precedingFromCoroutineBarrier(select:SelectNode,index:number,schema:SchemaGraph):boolean {
 const derived=select.from.derivedSources??(select.from.derived?[select.from.derived]:[]);
 for(let i=index;i>0;i--){
  const edge=select.from.items[i]!.joinFromLeft;
  if(edge.outer||edge.left||edge.right||edge.cross)return true;
  const prior=i-1,item=select.from.items[prior]!;
  if(derived.some(source=>source.index===prior)||select.from.cteDerived?.some(source=>source.index===prior)||schema.views.has(sqliteAsciiFold(sqlName(item.tableName))))return true;
 }
 return false;
}
/** Direct translation of select.c:fromClauseTermCanBeCoroutine conditions 1a-c/2a-b/3-5. */
export function fromClauseTermCanBeCoroutine(f:FromSubqueryRouteFacts):boolean{if(f.isCte===null||f.selfJoinView===null||f.earlierSubquery===null)return false;if(f.isCte){if(f.cteMaterialized===null||f.cteUseCount===null||f.cteNotMaterialized===null)return false;if(f.cteMaterialized)return false;if(f.cteUseCount>=2&&!f.cteNotMaterialized)return false;}if(f.leftOfRightJoin||!f.coroutineOptimization||f.selfJoinView)return false;if(f.index===0){if(f.sourceCount===1)return true;if(f.nextCross)return true;if(f.updateFrom)return false;return true;}if(f.updateFrom||f.joinFromLeft.outer||f.joinFromLeft.cross||f.earlierSubquery)return false;return true;}

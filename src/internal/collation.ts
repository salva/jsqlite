import {JSQLiteError} from './sqlite-error.ts';
import type {BuiltinCollation} from './comparison.ts';

// expr.c sqlite3BinaryCompareCollSeq. A flagged operand owns the lookup
// even if no sequence is found. The caller supplies any default.
export function selectComparisonCollation<T>(leftExplicit:boolean,rightExplicit:boolean,left:()=>T|undefined,right:()=>T|undefined):T|undefined {
 return leftExplicit?left():rightExplicit?right():left()??right();
}

export function builtinCollation(name:string):BuiltinCollation|undefined {
 return name==='binary'||name==='nocase'||name==='rtrim'?name:undefined;
}

// callback.c sqlite3GetCollSeq: acquire at a comparator or type-info consumer,
// not when attaching TK_COLLATE or publishing expression metadata.
export function requireCollation(name:string):BuiltinCollation {
 const coll=builtinCollation(name);
 if(!coll)throw new JSQLiteError('sqlite',`no such collation sequence: ${name}`,{code:1,extendedCode:257});
 return coll;
}

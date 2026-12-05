import {JSQLiteError} from './sqlite-error.ts';
import type {BuiltinCollation} from './comparison.ts';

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

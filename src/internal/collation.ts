import {JSQLiteError} from './sqlite-error.ts';
import type {BuiltinCollation} from './comparison.ts';

// callback.c sqlite3GetCollSeq: acquire at a comparator consumer, not when
// attaching TK_COLLATE or publishing expression metadata.
export function requireCollation(name:string):BuiltinCollation {
 if(name!=='binary'&&name!=='nocase'&&name!=='rtrim')throw new JSQLiteError('sqlite',`no such collation sequence: ${name}`,{code:1,extendedCode:257});
 return name;
}

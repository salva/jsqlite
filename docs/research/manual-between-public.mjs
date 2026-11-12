import fs from 'node:fs';
import path from 'node:path';
// Reuse the exact G32 public harness without adopting any later engine/harness.
// Arguments: authenticated own-Git G32 clone; native capture JSON.
const root=path.resolve(process.argv[2]),capture=path.resolve(process.argv[3]);
let source=fs.readFileSync(path.join(root,'test/conformance/row-vector/public.mjs'),'utf8');
source=source.replace("path.join(root,'test/conformance/row-vector/native.json')",JSON.stringify(capture));
source=source.replace('`test/fixtures/row-vector/pairs-${encoding}.db`','`neighbor-${encoding}.db`');
const target=path.join(root,'test/conformance/row-vector/generated-manual-public.mjs');
if(fs.existsSync(target)&&fs.readFileSync(target,'utf8')!==source)throw Error('existing different owned runner');
fs.writeFileSync(target,source);
await import(target);

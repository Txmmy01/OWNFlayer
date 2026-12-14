import {readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('..',import.meta.url));
function collect(dir){return readdirSync(dir).flatMap(entry=>{const full=join(dir,entry);if(statSync(full).isDirectory())return entry==='node_modules'?[]:collect(full);return /\.(?:c|m)?js$/.test(entry)?[full]:[];});}
const files=['src','test','scripts'].flatMap(dir=>collect(join(root,dir)));
let failed=false;
for(const file of files){const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit',cwd:root});if(result.status!==0)failed=true;}
if(failed)process.exit(1);
console.log(`Syntax OK (${files.length} files, Node ${process.versions.node})`);
const tests=spawnSync(process.execPath,['--test'],{stdio:'inherit',cwd:root});
process.exit(tests.status??1);

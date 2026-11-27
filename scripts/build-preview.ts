import fs from 'node:fs/promises';
import path from 'node:path';
import {createDatabase,seedPilotWorkspaces} from '../packages/db/src/index.ts';
import {buildApiServer} from '../apps/api/src/app.ts';
async function main(){
 const handle=await createDatabase({databaseUrl:'',pglitePath:'memory://'});
 await seedPilotWorkspaces(handle.db);
 const app=await buildApiServer({db:handle.db,enableLogger:false});
 await app.ready();
 const list=await app.inject({method:'GET',url:'/api/projects'});
 if(list.statusCode!==200)throw new Error(list.body);
 const projects=JSON.parse(list.body).projects;
 const urls=['/api/tenant','/api/projects','/api/benchmarks/network','/api/secrets','/api/audit-logs',...projects.flatMap((p:{id:string})=>['/api/projects/'+p.id+'/overview','/api/projects/'+p.id+'/content'])];
 for(const url of urls){const result=await app.inject({method:'GET',url});if(result.statusCode!==200)throw new Error(url+' '+result.statusCode+' '+result.body);const out=path.join('apps/web/dist/preview-data',url+'.json');await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,result.body);}
 await app.close();await handle.close();
 console.log('Read-only seeded snapshots generated for '+projects.length+' projects.');
}
main().catch(e=>{console.error(e);process.exit(1)});

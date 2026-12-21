// Run from apps/web. Isolated loopback process with no existing owner credentials or data.
import {createServer} from 'vite'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import android from '../../../packages/fixtures/android.json' with {type:'json'}
const dir=mkdtempSync(join(tmpdir(),'reach-check-'))
const python=process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python'
const token=randomBytes(32).toString('hex')
const options={cwd:'../../backend',env:{...process.env,AR_DATABASE_URL:'sqlite+aiosqlite:///'+join(dir,'db.sqlite').replaceAll('\\','/'),AR_OWNERS:JSON.stringify({fixture:token}),AR_ORIGINS:'[]'}}
const server=await createServer({server:{middlewareMode:true},appType:'custom'})
let child
try{
execFileSync(python,['-m','alembic','upgrade','head'],options)
child=spawn(python,['-m','uvicorn','app.main:app','--host','127.0.0.1','--port','0','--no-access-log'],options)
const origin=await new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(new Error('startup timeout')),20000)
 child.stderr.on('data',line=>{
 const url=line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)
 if(url){clearTimeout(timer);resolve(url[0])}
 })
 child.on('exit',()=>{clearTimeout(timer);reject(new Error('server stopped'))})
})
const {relay}=await server.ssrLoadModule('/src/relay.ts')
const client=relay(origin)
await client.sync('fixture',android,null,'first-operation',token,true)
assert.deepEqual(await client.load('fixture',token),android)
const grant=await client.share('fixture',token,60,true)
const view=await client.guest(grant.link)
assert.equal(view.contrast,android.capture.contrast)
assert.equal(view.device,undefined)
await client.revoke(grant.path.split('/').pop(),token)
await assert.rejects(client.guest(grant.link),/404/)
console.log('Loopback API passed: migration, sync, load, scoped guest access, revocation')
}finally{
if(child&&child.exitCode===null){const exit=once(child,'exit');child.kill();await exit}
await server.close()
rmSync(dir,{recursive:true,force:true})
}

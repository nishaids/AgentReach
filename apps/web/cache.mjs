import {readdirSync,writeFileSync} from 'node:fs'
const files=['/index.html','/mark.svg',...readdirSync('dist/assets').map(n=>'/assets/'+n)]
writeFileSync('dist/sw.js',`
const KEY='reach-${Date.now()}'
const files=${JSON.stringify(files)}
self.oninstall=e=>e.waitUntil(caches.open(KEY).then(c=>c.addAll(files)))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('reach-')&&k!==KEY).map(k=>caches.delete(k)))).then(()=>clients.claim()))
self.onfetch=e=>{
 const u=new URL(e.request.url)
 if(u.origin!==location.origin||e.request.method!=='GET')return
 const key=e.request.mode==='navigate'?'/index.html':u.pathname
 if(files.includes(key))e.respondWith(caches.open(KEY).then(c=>c.match(key)).then(r=>r||fetch(e.request)))
}`)

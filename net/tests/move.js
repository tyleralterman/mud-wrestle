const {chromium}=require('playwright-core'),http=require('http'),fs=require('fs'),assert=require('assert'),mk=require('./relay');
(async()=>{const src=fs.readFileSync('/home/claude/mud-wrestle/net/mudnet.js','utf8');
http.createServer((q,r)=>{if(q.url=='/mudnet.js'){r.setHeader('content-type','text/javascript');return r.end(src)}r.setHeader('content-type','text/html');r.end('<script src=/mudnet.js></script>')}).listen(9300);await mk(9301);await mk(9302);
const br=await chromium.launch({executablePath:'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',args:['--no-sandbox']});
const go=async(p,url,listen=true)=>{await p.goto(url);await p.evaluate(async l=>{MudNet.relays=['ws://localhost:9301','ws://localhost:9302'];window.mv=[];const c=MudNet.codeFromUrl();window.net=c?await MudNet.join(c,{}):await MudNet.host({});window.listen=()=>net.on('opponentMove',m=>mv.push([performance.now(),m]));if(l)listen()},listen);return p.evaluate(()=>net.shareUrl)};
const ph=async()=>{const p=await(await br.newContext()).newPage();p.on('pageerror',e=>{console.log('ERR',e);process.exitCode=1});return p};
const A=await ph(),B=await ph();const url=await go(A,'http://localhost:9300/');
await A.evaluate(()=>net.move({x:-1}));await go(B,url,false);await B.waitForFunction(()=>net.status=='connected');
await A.evaluate(()=>net.move({x:-2}));await B.waitForTimeout(300);await B.evaluate(()=>listen());await B.waitForFunction(()=>mv.length);
assert.deepEqual(await B.evaluate(()=>mv.map(m=>m[1])),[{x:-2}]);console.log('ok joiner gets only latest');
const n=await A.evaluate(async()=>{let c=0;const orig=net.relays[0].publish.bind(net.relays[0]);net.relays[0].publish=(t,d)=>{c++;orig(t,d)};const t=performance.now();let i=0;while(performance.now()-t<3000){net.move({x:i++});await new Promise(r=>setTimeout(r,16))}net.move({x:'end'});await new Promise(r=>setTimeout(r,400));const busy=c;c=0;for(let k=0;k<100;k++){net.move({x:'end'});await new Promise(r=>setTimeout(r,20))}return[busy,c]});
await B.waitForFunction(()=>mv.at(-1)[1].x=='end');const xs=await B.evaluate(()=>mv.slice(1,-1).map(m=>m[1].x));
assert(xs.every((x,i)=>!i||x>xs[i-1]));assert(xs.length>=20&&xs.length<=28,xs.length);assert(n[1]<=2);console.log('ok ordered, no dupes:',xs.length,'in 3 s; sends busy/idle',n);
assert(!(await B.evaluate(()=>JSON.stringify([net.s,localStorage]))).includes('"x"'));console.log('ok nothing stored');
await go(B,url);await B.waitForFunction(()=>mv.length&&mv.at(-1)[1].x=='end');await B.evaluate(()=>net.move({y:1}));await A.waitForFunction(()=>mv.length&&mv.at(-1)[1].y==1);console.log('ok after reload, both ways');
await A.reload();await go(A,url);await A.evaluate(()=>net.move({x:7}));await B.waitForFunction(()=>mv.at(-1)[1].x==7);console.log('ok mover reloads');
await Promise.all([A.evaluate(()=>{net.pick('shove');for(let i=0;i<50;i++)net.move({x:i})}),B.evaluate(()=>net.pick('grab'))]);await B.waitForFunction(()=>net.round==2);console.log('ok picks while moving');
process.exit()})().catch(e=>{console.log('FAIL',e);process.exit(1)})

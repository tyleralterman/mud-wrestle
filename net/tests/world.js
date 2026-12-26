// Run beside relay.js with `npm i aedes ws playwright-core`: node world.js [path to mudnet.js]
const {chromium}=require('playwright-core'),http=require('http'),fs=require('fs'),assert=require('assert'),mk=require('./relay');
const file=process.argv[2]||__dirname+'/../mudnet.js',U='http://localhost:9400/';let open=true;
(async()=>{
 http.createServer((q,r)=>{if(q.url.startsWith('/mudnet.js')){r.setHeader('content-type','text/javascript');return r.end(fs.readFileSync(file))}if(q.url.startsWith('/net/world.json'))return r.end(JSON.stringify({open}));r.setHeader('content-type','text/html');r.end('<script src=/mudnet.js></script>')}).listen(9400);
 await mk(9401);const r2=await mk(9402);
 const br=await chromium.launch({executablePath:process.env.CHROME||'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',args:['--no-sandbox']});
 const ok=m=>console.log('ok',m);const all=[];
 const ph=async(prof,st,opts={})=>{const p=await(await br.newContext()).newPage();p.on('pageerror',e=>{console.log('ERR',e);process.exitCode=1});p.on('console',m=>/MudNet /.test(m.text())&&console.log('  ',m.text()));await p.goto(U);
  await p.evaluate(([prof,st,opts])=>{MudNet.relays=['ws://localhost:9401','ws://localhost:9402'];window.ev=[];window.known={character:['clive','thinker'],parts:['horns','duck'],move:['shove','grab','dodge']};
   window.w=MudNet.world(prof,{known,...opts});w.on('match',({net,player})=>{window.net=net;ev.push(['match',player.id]);window.got=[];for(const e of['reveal','makeover','message','opponentMove','opponent','status'])net.on(e,d=>got.push([e,d]))});w.on('nomatch',d=>ev.push(['nomatch',d.id]));w.move(st)},[prof,st,opts]);all.push(p);return p};
 const until=(p,f,a,t=9000)=>p.waitForFunction(f,a,{timeout:t,polling:20});
 const id=p=>p.evaluate(()=>w.id);const ev=p=>p.evaluate(()=>ev);
 const at=(x,z=0,q='pit',mode='walk')=>({x,z,q,mode,yaw:0,v:0,h:0});
 let t=Date.now();
 const [A,B,C]=await Promise.all([ph({character:'clive',name:3,parts:['horns','evil']},at(0)),ph({character:'thinker',name:'<img src=x>',build:'9'},at(1)),ph({character:'clive',name:7},at(10))]);
 const F=await ph({character:'clive',name:8},at(0,-90,'dunes'));
 for(const p of[A,B,C])await until(p,()=>w.players.length===2);await until(A,()=>w.online.length===3);ok('three see each other, fourth is in another place '+(Date.now()-t)+'ms');
 const [a,b,c]=[await id(A),await id(B),await id(C)];
 assert.deepEqual(await A.evaluate(()=>w.players.map(p=>[p.id,p.profile])),[[b,{character:'thinker',name:0,parts:[]}],[c,{character:'clive',name:7,parts:[]}]]);
 assert.deepEqual(await B.evaluate(a=>w.players.find(p=>p.id===a).profile.parts,a),['horns']);ok('nearest first, text and unknown parts dropped');
 await A.evaluate(()=>w.move({x:.5,z:0,q:'pit',mode:'walk'}));await until(B,a=>w.players.find(p=>p.id===a).state.x===.5,a);ok('movement arrives');
 // far bump refused by the other phone
 assert(await A.evaluate(c=>w.bump(c),c));await until(A,()=>ev.some(e=>e[0]=='nomatch'));assert.deepEqual(await ev(C),[]);ok('cannot pull in someone far away');
 // both bump at once
 t=Date.now();await Promise.all([A.evaluate(b=>w.bump(b),b),B.evaluate(a=>w.bump(a),a)]);await Promise.all([until(A,()=>window.net?.status==='connected'),until(B,()=>window.net?.status==='connected')]);ok('double bump, connected in '+(Date.now()-t)+'ms');
 assert.equal((await ev(A)).filter(e=>e[0]=='match').length,1);assert.equal((await ev(B)).filter(e=>e[0]=='match').length,1);
 const s=await Promise.all([A,B].map(p=>p.evaluate(()=>[net.code,net.seed,net.side])));assert.equal(s[0][0],s[1][0]);assert.equal(s[0][1],s[1][1]);assert.notEqual(s[0][2],s[1][2]);ok('one match, same seed, sides differ');
 await until(C,()=>w.players.filter(p=>p.busy).length===2);assert(!(await C.evaluate(a=>w.bump(a),a)));ok('others see both as busy');
 await A.evaluate(()=>net.pick('shove'));await B.evaluate(()=>net.pick('constructor'));await until(A,()=>got.some(g=>g[0]=='reveal'));
 assert.deepEqual(await A.evaluate(()=>got.find(g=>g[0]=='reveal')[1]),{round:1,me:'shove',them:null});
 await B.evaluate(()=>{net.pickMakeover({self:'horns',other:'bogus'});net.send('next',{to:'roam',html:'<b>rude words</b>',n:1e99,__proto__x:1});net.send('sneaky words here',{});net.setProfile({build:'999',name:'rude'})});
 await until(A,()=>got.filter(g=>g[0]=='message').length===2);const g=await A.evaluate(()=>got);
 assert.deepEqual(g.find(x=>x[0]=='makeover')[1],{by:'them',self:'horns',other:null});assert.deepEqual(g.filter(x=>x[0]=='message').map(x=>x[1]),[{type:'next',data:{to:'roam',html:null,n:1e6}},{type:null,data:{}}]);
 assert(!JSON.stringify(g).match(/rude|999|sneaky/));assert.equal(await A.evaluate(()=>Object.keys(localStorage).length),0);ok('match messages cleaned, nothing stored');
 await A.evaluate(()=>net.close());await until(B,()=>net.status==='left');await B.evaluate(()=>net.close());await until(C,()=>w.players.every(p=>!p.busy));ok('leaving ends the match at once');
 assert(!(await A.evaluate(b=>w.bump(b),b)));ok('no instant rematch');
 // walk out of place, puddle, block
 await B.evaluate(()=>w.move({x:0,z:-90,q:'dunes',mode:'walk'}));await until(F,()=>w.players.length===1);await until(A,()=>w.players.length===1);ok('changing place');
 await C.evaluate(()=>w.move({x:1,z:0,q:'pit',mode:'puddle'}));await until(A,()=>w.players[0].state.mode==='puddle');assert(!(await A.evaluate(c=>w.bump(c),c)));ok('cannot bump a puddle');
 await C.evaluate(()=>w.move({x:1,z:0,q:'pit',mode:'walk'}));await until(A,()=>w.players[0].state.mode==='walk');
 r2.kill();await C.evaluate(a=>w.block(a),a);await A.evaluate(c=>w.bump(c),c);await until(A,()=>ev.filter(e=>e[0]=='nomatch').length===2);assert.deepEqual(await C.evaluate(()=>w.players),[]);ok('block works, with one relay down');
 // hostile page: floods, forged ids, forged letters
 const X=await ph({character:'clive',name:1},at(3));await until(X,()=>w.online.length>=3);
 const real=await A.evaluate(c=>w.all.get(c).view.state.x,c);
 await X.evaluate(async([a,c])=>{const enc=new TextEncoder(),put=(t,o)=>w.hub.publish('mudwrestle/world1/'+t,enc.encode(typeof o=='string'?o:JSON.stringify(o)));
  let copy;await new Promise(r=>{const f=w.hearSeen;w.hub.topics.get('mudwrestle/world1/all').onData=d=>{try{const m=JSON.parse(new TextDecoder().decode(d));if(m.id===c){copy=m;r()}}catch{}f(d)}});
  const d=JSON.parse(copy.d);for(const ch of[{n:d.n+5,s:{x:80,z:0,q:'pit'}},{n:d.n+6,bye:1}])for(const sig of[copy.sig,(await w.body()).sig])put('all',{...copy,d:JSON.stringify({...d,...ch}),sig});
  const mine=await w.body();put('all',{...mine,id:c});put('all',{...copy,k:mine.k,w:mine.w});
  put('all','{');put('all','null');put('to/'+a,'[]');put('to/'+a,{v:1,id:c,k:copy.k,kind:'ask',n:'a'.repeat(16),proof:'0'})},[a,c]);
 await A.waitForTimeout(400);assert.equal(await A.evaluate(c=>w.all.get(c)?.view.state.x,c),real);assert.equal(await A.evaluate(()=>w.busy||false),false);ok('nobody can move, remove or bump as someone else');
 await X.evaluate(async()=>{const s=w.state,me=[w.id,w.pub,w.penPub];const made=[];for(let i=0;i<300;i++){const pen=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const b=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const wk=b(await crypto.subtle.exportKey('raw',pen.publicKey)),id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('player'+w.pub+wk)))].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,20);
   const d=JSON.stringify({n:Date.now(),me:{character:'clive',name:1},s:{x:4+Math.random(),z:0,q:'pit',mode:'walk'}});made.push({v:1,id,k:w.pub,w:wk,d,sig:b(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pen.privateKey,new TextEncoder().encode('mudnet1'+d)))})}
  window.flood=(async()=>{for(let r=0;r<10;r++){for(const m of made)w.hub.publish('mudwrestle/world1/at/pit',new TextEncoder().encode(JSON.stringify(m)));await new Promise(r=>setTimeout(r,60))}})()});
 const lag=await A.evaluate(async()=>{let worst=0,l=performance.now();for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,16));const n=performance.now();worst=Math.max(worst,n-l);l=n}return worst});
 const n=await A.evaluate(()=>[w.online.length,w.players.length]);assert(n[0]<=40&&n[1]<=8);console.log('ok flood of 3000 messages from 300 fakes: tracked',n,'worst pause',Math.round(lag)+'ms');
 assert(await A.evaluate(c=>w.players.some(p=>p.id===c),c));ok('the real neighbour is still there');
 await X.evaluate(()=>w.leave());await until(A,()=>w.online.length<=3,0,20000);ok('fakes fade out');
 // world off + fake
 open=false;const O=await ph({character:'clive'},at(0));await until(O,()=>w.status==='off');ok('off switch');
 const K=await ph({character:'clive'},at(0),{fake:3});await until(K,()=>w.players.length===3);await K.evaluate(()=>w.bump('fake0'));await until(K,()=>window.net?.status==='connected');ok('fake world');
 console.log(process.exitCode?'FAILED':'ALL PASS');process.exit()
})().catch(e=>{console.log('FAIL',e);process.exit(1)});

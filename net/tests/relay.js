const {WebSocketServer,createWebSocketStream}=require('ws');const http=require('http');
module.exports=async(port)=>{const m=require('aedes');const b=m.Aedes?.createBroker?await m.Aedes.createBroker():new (m.Aedes||m)();
const s=http.createServer();const w=new WebSocketServer({server:s,handleProtocols:()=>'mqtt'});
w.on('connection',c=>{const st=createWebSocketStream(c);st.on('error',()=>{});b.handle(st)});
await new Promise(r=>s.listen(port,r));return{kill(){w.clients.forEach(c=>c.terminate());s.close()}}}

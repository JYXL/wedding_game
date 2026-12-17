// Both the gateway and the game server receive the body of an upload.
// A 32 MiB song needs over two minutes on a 2 Mbit/s uplink.
export function isMediaUpload(method,path){
  return method==='POST'&&(path==='/api/admin/welcome'||path==='/api/admin/music/upload'||path==='/api/admin/money-bgm/upload');
}

export function configureTimeouts(server){
  server.headersTimeout=10000;
  server.keepAliveTimeout=5000;
  server.requestTimeout=180000;
  // Node's requestTimeout is server-wide. Keep the short body deadline on
  // all other routes without imposing a deadline on the response stream.
  server.prependListener('request',req=>{
    if(req.complete||isMediaUpload(req.method,req.url.split('?')[0]))return;
    const timer=setTimeout(()=>{if(!req.complete)req.destroy()},15000);
    timer.unref();
    req.once('close',()=>clearTimeout(timer));
  });
}

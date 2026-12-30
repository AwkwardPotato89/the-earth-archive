'use strict';
importScripts('wacz-files.js');
let manifestPromise;
function manifest(){return manifestPromise ||= fetch('../data/collection.json').then(r=>{if(!r.ok)throw Error('Manifest unavailable');return r.json()}).then(m=>m.resources.filter(r=>/^collection\/[\w.]+\/data\/[\w.-]+\.wacz$/.test(r.path)&&Number.isSafeInteger(r.bytes)))}
self.onmessage=async ({data:d})=>{
  if(d.action==='search'){
    let seen=0,scanned=0,completed=0,failed=[],rows=[];
    try{
      const resources=(await manifest()).filter(r=>!d.package||r.name===d.package);
      for(const resource of resources){
        try{
          const w=await new Wacz(resource).init();
          for await(const r of w.records()){
            scanned++;
            if(!matches(r,d.q,d.kind,d.includeErrors,d.exact))continue;
            if(seen>=d.offset&&rows.length<d.limit){const row={...r,package:resource.name,path:resource.path,group:mediaGroup(r),name:displayName(r.url)};rows.push(row);self.postMessage({action:'row',row})}
            seen++;
          }
          completed++;
        }catch(e){failed.push({package:resource.name,message:e.message})}
        self.postMessage({action:'progress',seen,scanned,completed,failed,total:resources.length});
      }
      self.postMessage({action:'done',seen,scanned,completed,failed,total:resources.length})
    }catch(e){self.postMessage({action:'error',message:e.message})}
  }else if(d.action==='download'){
    try{const resource=(await manifest()).find(r=>r.name===d.row.package);if(!resource)throw Error('Archive package missing');const w=await new Wacz(resource).init();const result=await w.captured(d.row);const data=result.payload.slice();self.postMessage({action:'file',data,mime:result.mime},[data.buffer])}catch(e){self.postMessage({action:'error',message:e.message})}
  }
};

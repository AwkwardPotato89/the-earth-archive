'use strict';
const $=id=>document.getElementById(id),q=$('file-query'),kind=$('kind'),pkg=$('package'),status=$('status'),results=$('results'),warn=$('warnings'),progress=$('progress'),PAGE=25;
let worker,offset=0,lastQuery=null,total=0,shown=0;
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e}
function link(label,url,cls){const a=el('a',label,cls);a.href=url;return a}
function preserve(r){return 'https://lil.law.harvard.edu/epa-archive-mirror/?'+new URLSearchParams({url:r.url,ts:r.ts,wacz:r.package})}
function state(busy){results.setAttribute('aria-busy',String(busy));$('cancel').hidden=!busy;$('submit').disabled=busy;$('prev').disabled=busy||offset===0;$('next').disabled=busy||offset+PAGE>=total}
function filename(r,mime){let n=r.name.replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g,'_').slice(0,180)||'epa-capture';if(!/\.[a-z0-9]{1,6}$/i.test(n)){if(/pdf/i.test(mime))n+='.pdf';else if(/html/i.test(mime))n+='.html';else if(/csv/i.test(mime))n+='.csv';else if(/json/i.test(mime))n+='.json'}return n}
function save(row,button,msg){
  button.disabled=true;msg.textContent='Retrieving only this captured file…';
  const w=new Worker('assets/file-worker.js');
  function fail(text){button.disabled=false;msg.textContent=text;w.terminate()}
  w.onerror=()=>fail('File retrieval failed. Try opening the preserved copy.');
  w.onmessage=({data:d})=>{if(d.action==='error'){fail(d.message);return}if(d.action==='file'){try{const blob=new Blob([d.data],{type:'application/octet-stream'}),a=el('a');a.href=URL.createObjectURL(blob);a.download=filename(row,d.mime);document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},30000);msg.textContent='Captured file prepared for download. Open historical files with care.';button.disabled=false;w.terminate()}catch(e){fail(e.message)}}};
  w.postMessage({action:'download',row});
}
function card(row){
  const e=el('article',undefined,'result'),h=el('h3',row.name,'file-name');
  e.append(el('div',row.group+' · '+row.mime,'type'),h,el('p',row.url,'meta'));
  e.append(el('p','Captured '+row.ts.slice(0,4)+'-'+row.ts.slice(4,6)+'-'+row.ts.slice(6,8)+(row.status?' · HTTP '+row.status:'')+' · Harvard Public Data Project','meta'));
  const actions=el('div',undefined,'actions'),button=el('button','Download captured file','btn'),msg=el('p','','download-state');msg.setAttribute('role','status');button.type='button';button.onclick=()=>save(row,button,msg);
  if(row.status&&row.status!=='-'&&!/^2/.test(row.status)){button.disabled=true;msg.textContent='This is an archived error or redirect, not an intact original file.'}
  actions.append(button,link('Open preserved copy',preserve(row),'btn alt'));e.append(actions,msg);
  const detail=el('details');detail.append(el('summary','Source and capture details'),el('p','Original publisher: U.S. EPA'),el('p','Package: '+row.package),el('p','Capture timestamp: '+row.ts),el('p','Index digest: '+(row.digest||'Not available')),link('Source inventory','https://source.coop/harvard-lil/epa-archive'));e.append(detail);return e
}
function search(nextOffset=0,opts=null){
  if(worker)worker.terminate();offset=nextOffset;shown=0;total=0;results.replaceChildren();warn.hidden=true;progress.hidden=false;progress.value=0;$('pagination').hidden=true;state(true);
  lastQuery=opts||{q:q.value.trim(),kind:kind.value,package:pkg.value,includeErrors:$('errors').checked,exact:$('exact').checked};
  status.textContent='Reading archive indexes…';
  const p=new URLSearchParams();for(const [k,v] of Object.entries(lastQuery))if(v)p.set(k,String(v));history.replaceState(null,'',location.pathname+(p.size?'?'+p.toString():''));
  worker=new Worker('assets/file-worker.js');
  worker.onerror=()=>{status.textContent='The file search could not start. Try again, or use the preserved archive.';state(false);progress.hidden=true};
  worker.onmessage=({data:d})=>{
    if(d.action==='row'){results.append(card(d.row));shown++;return}
    if(d.action==='error'){status.textContent='Search failed: '+d.message;state(false);progress.hidden=true;return}
    if(d.action==='progress'||d.action==='done'){progress.max=d.total||1;progress.value=d.completed+d.failed.length;total=d.seen;status.textContent=d.seen.toLocaleString()+' matching captures · '+d.completed+' of '+d.total+' packages searched'+(d.action==='progress'?'…':'');
      if(d.failed.length){warn.hidden=false;warn.textContent='Some packages could not be searched. Results are incomplete. '+d.failed.map(f=>f.package+': '+f.message).join('; ')}
      if(d.action==='done'){state(false);progress.hidden=true;worker.terminate();worker=null;if(!shown){results.append(el('div',d.failed.length?'No matches in the packages that loaded. Try again or browse Harvard directly.':'No matching captures. Try another file name or broaden the filters.','empty'))}if(d.seen>PAGE){$('pagination').hidden=false;$('page-number').textContent='Showing '+(offset+1)+'–'+(offset+shown)+' of '+d.seen.toLocaleString();$('next').disabled=offset+PAGE>=d.seen}}
    }
  };
  worker.postMessage({action:'search',...lastQuery,offset,limit:PAGE})
}
$('file-form').onsubmit=e=>{e.preventDefault();search()};
$('cancel').onclick=()=>{worker?.terminate();worker=null;state(false);progress.hidden=true;status.textContent='Search stopped. Results shown so far are incomplete.'};
$('next').onclick=()=>search(offset+PAGE,lastQuery);$('prev').onclick=()=>search(Math.max(0,offset-PAGE),lastQuery);
const params=new URLSearchParams(location.search);q.value=(params.get('q')||'').slice(0,1000);kind.value=params.get('kind')||'';$('errors').checked=params.get('includeErrors')==='true';$('exact').checked=params.get('exact')==='true';
fetch('data/collection.json').then(r=>r.json()).then(m=>{for(const x of m.resources){const o=el('option',x.name);o.value=x.name;pkg.append(o)}pkg.value=params.get('package')||'';if(params.has('q')||params.has('kind')||params.has('package'))search()}).catch(()=>{if(params.has('q'))search()});

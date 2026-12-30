/* Original Earth Archive WACZ range reader. No package-wide download. */
'use strict';
const WACZ_BASE='https://data.source.coop/harvard-lil/epa-archive/';
const utf8=new TextDecoder();
const u16=(b,o)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint16(o,true);
const u32=(b,o)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(o,true);
function u64(b,o){const n=Number(new DataView(b.buffer,b.byteOffset,b.byteLength).getBigUint64(o,true));if(!Number.isSafeInteger(n))throw Error('Archive offset exceeds safe integer');return n}
async function decompress(b,format){return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer())}
class Wacz {
  constructor(resource){this.resource=resource;this.url=WACZ_BASE+resource.path;this.size=resource.bytes;this.entries=new Map();this.offsets=new Map()}
  async range(start,length){
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(length)||start<0||length<1||start+length>this.size)throw Error('Invalid archive byte range');
    const end=start+length-1,r=await fetch(this.url,{headers:{Range:'bytes='+start+'-'+end},signal:AbortSignal.timeout(120000)});
    if(r.status!==206){await r.body?.cancel();throw Error('Host did not support partial download (HTTP '+r.status+')')}
    const cr=r.headers.get('Content-Range');if(cr&&!cr.startsWith('bytes '+start+'-'+end+'/')){await r.body?.cancel();throw Error('Wrong byte range returned')}
    const b=new Uint8Array(await r.arrayBuffer());if(b.length!==length)throw Error('Incomplete byte range');return b
  }
  async init(){
    const n=Math.min(this.size,65557),tail=await this.range(this.size-n,n);let p=-1;
    for(let i=tail.length-22;i>=0;i--)if(u32(tail,i)===0x06054b50&&i+22+u16(tail,i+20)===tail.length){p=i;break}
    if(p<0)throw Error('ZIP directory not found');
    let size=u32(tail,p+12),off=u32(tail,p+16);
    if(size===0xffffffff||off===0xffffffff||u16(tail,p+10)===65535){
      const locPos=this.size-n+p-20,loc=await this.range(locPos,20);if(u32(loc,0)!==0x07064b50)throw Error('ZIP64 locator missing');
      const z=await this.range(u64(loc,8),56);if(u32(z,0)!==0x06064b50)throw Error('ZIP64 directory missing');size=u64(z,40);off=u64(z,48)
    }
    if(size>32*1024*1024)throw Error('ZIP directory too large');
    const dir=await this.range(off,size);let i=0;
    while(i+46<=dir.length&&u32(dir,i)===0x02014b50){
      const nameLen=u16(dir,i+28),extraLen=u16(dir,i+30),commentLen=u16(dir,i+32),name=utf8.decode(dir.subarray(i+46,i+46+nameLen));
      let compressed=u32(dir,i+20),plain=u32(dir,i+24),local=u32(dir,i+42);
      let x=i+46+nameLen,limit=x+extraLen;
      while(x+4<=limit){const id=u16(dir,x),len=u16(dir,x+2);let k=x+4;if(k+len>limit)throw Error('Invalid ZIP extra field');if(id===1){if(plain===0xffffffff){plain=u64(dir,k);k+=8}if(compressed===0xffffffff){compressed=u64(dir,k);k+=8}if(local===0xffffffff){local=u64(dir,k);k+=8}}x+=4+len}
      this.entries.set(name,{name,compressed,plain,local,method:u16(dir,i+10)});i+=46+nameLen+extraLen+commentLen
    }
    if(!this.entries.size)throw Error('No ZIP entries found');return this
  }
  async start(e){if(!this.offsets.has(e.name)){const b=await this.range(e.local,30);if(u32(b,0)!==0x04034b50)throw Error('Invalid local ZIP record');this.offsets.set(e.name,e.local+30+u16(b,26)+u16(b,28))}return this.offsets.get(e.name)}
  async entry(e){
    if(!e.compressed)return new Uint8Array();
    if(e.compressed>192*1024*1024)throw Error('Index is too large for this browser');
    const b=await this.range(await this.start(e),e.compressed);
    if(e.method===0)return b;if(e.method===8)return decompress(b,'deflate-raw');throw Error('Unsupported ZIP compression')
  }
  async *records(){
    const cdx=[...this.entries.values()].filter(e=>/^indexes\/.*\.(cdxj?|cdxj?\.gz)$/i.test(e.name));
    if(!cdx.length)throw Error('No CDX index found in package');
    const blocks=new Map();
    for(const e of this.entries.values())if(/^indexes\/.*\.idx$/i.test(e.name)){
      const text=utf8.decode(await this.entry(e));
      for(const line of text.split(/\r?\n/)){const at=line.indexOf('{');if(at<0)continue;try{const v=JSON.parse(line.slice(at));if(typeof v.filename!=='string'||!Number.isSafeInteger(Number(v.offset))||!Number.isSafeInteger(Number(v.length)))continue;const key=v.filename.split('/').pop();if(!blocks.has(key))blocks.set(key,[]);blocks.get(key).push([Number(v.offset),Number(v.length)])}catch{}}
    }
    for(const e of cdx){
      const bytes=await this.entry(e),parts=blocks.get(e.name.split('/').pop());
      if(e.name.endsWith('.gz')&&parts?.length){
        // A compressed CDX can contain multiple independent gzip members.
        const ranges=parts.sort((a,b)=>a[0]-b[0]);let end=0;
        for(const [offset,length] of ranges){if(offset!==end||length<=0||offset+length>bytes.length)throw Error('Invalid CDX block coverage');end=offset+length;yield*parseCDX(utf8.decode(await decompress(bytes.subarray(offset,end),'gzip')))}
        if(end!==bytes.length)throw Error('Incomplete CDX block coverage')
      }else if(e.name.endsWith('.gz')){
        const plain=await decompress(bytes,'gzip');yield*parseCDX(utf8.decode(plain))
      }else yield*parseCDX(utf8.decode(bytes))
    }
  }
  async captured(r){
    const entry=this.entries.get(r.filename)||this.entries.get('archive/'+r.filename)||[...this.entries.values()].find(e=>e.name.startsWith('archive/')&&e.name.endsWith('/'+r.filename));
    if(!entry||entry.method!==0)throw Error('WARC entry unavailable for individual retrieval');
    const off=Number(r.offset),len=Number(r.length);if(!Number.isSafeInteger(off)||!Number.isSafeInteger(len)||off<0||len<1||off+len>entry.compressed)throw Error('Invalid WARC record range');
    if(len>512*1024*1024)throw Error('This individual file is too large for browser extraction. Open the preserved copy instead.');
    let b=await this.range((await this.start(entry))+off,len);
    if(b[0]===31&&b[1]===139)b=await decompress(b,'gzip');
    return parseWarc(b,r)
  }
}
function* parseCDX(text){
  for(const line of text.split(/\r?\n/)){
    const m=line.match(/^\S+\s+(\d{14})\s+(\{.*\})\s*$/);if(!m)continue;
    let d;try{d=JSON.parse(m[2])}catch{continue}
    if(typeof d.url!=='string'||!/^https?:\/\//i.test(d.url)||!d.filename||!Number.isFinite(Number(d.offset))||!Number.isFinite(Number(d.length)))continue;
    yield {url:d.url,ts:m[1],mime:d.mime||'application/octet-stream',status:String(d.status||''),digest:d.digest||'',filename:d.filename,offset:Number(d.offset),length:Number(d.length)}
  }
}
function headerEnd(b,start=0){for(let i=start;i+3<b.length&&i<start+1024*1024;i++){if(b[i]===13&&b[i+1]===10&&b[i+2]===13&&b[i+3]===10)return [i,i+4];if(b[i]===10&&b[i+1]===10)return [i,i+2]}throw Error('Invalid capture headers')}
function headers(b,from,to){const lines=utf8.decode(b.subarray(from,to)).split(/\r?\n/);let h={};for(const l of lines.slice(1)){const k=l.indexOf(':');if(k>0)h[l.slice(0,k).toLowerCase()]=l.slice(k+1).trim()}return {first:lines[0],h}}
function dechunk(b){let p=0,total=0,chunks=[];while(p<b.length){let e=p;while(e<b.length&&b[e]!==10)e++;if(e>=b.length)throw Error('Invalid chunked response');let s=utf8.decode(b.subarray(p,e)).trim().split(';')[0];if(!/^[0-9a-f]+$/i.test(s))throw Error('Invalid chunk size');const n=parseInt(s,16);p=e+1;if(!n){const out=new Uint8Array(total);let o=0;for(const c of chunks){out.set(c,o);o+=c.length}return out}if(p+n>b.length)throw Error('Truncated chunk');chunks.push(b.subarray(p,p+n));total+=n;p+=n;if(b[p]===13)p++;if(b[p++]!==10)throw Error('Invalid chunk terminator')}throw Error('Incomplete chunked response')}
async function parseWarc(b,r){
  const [we,ws]=headerEnd(b),w=headers(b,0,we);
  if(!w.first.startsWith('WARC/'))throw Error('Invalid WARC capture');
  const target=(w.h['warc-target-uri']||'').replace(/^<|>$/g,'');if(target!==r.url)throw Error('Capture URL does not match its index');
  const type=w.h['warc-type'];if(type==='revisit')throw Error('This capture references another archived payload. Open the preserved copy to replay it.');
  const warcLength=Number(w.h['content-length']);if(!Number.isSafeInteger(warcLength)||warcLength<0||ws+warcLength>b.length)throw Error('Incomplete WARC capture');
  let payload=b.subarray(ws,ws+warcLength),mime=r.mime;
  if(type==='response'){
    const [he,hs]=headerEnd(payload),http=headers(payload,0,he);if(!/^HTTP\//.test(http.first))throw Error('Invalid HTTP capture');
    const status=Number(http.first.split(' ')[1]);if(status<200||status>=300)throw Error('This capture is an HTTP '+status+' response, not an intact original file');
    payload=payload.subarray(hs);mime=http.h['content-type']||mime;
    if(/chunked/i.test(http.h['transfer-encoding']||'')){payload=dechunk(payload)}
    const enc=(http.h['content-encoding']||'').toLowerCase();
    if(enc==='gzip'&&payload[0]===31&&payload[1]===139)payload=await decompress(payload,'gzip');
    else if(enc==='deflate'){try{payload=await decompress(payload,'deflate')}catch{throw Error('Captured content encoding could not be decoded')}}
    else if(enc&&enc!=='identity'&&enc!=='gzip')throw Error('Capture uses '+enc+' encoding. Open the preserved copy instead.');
  }else if(type!=='resource')throw Error('Unsupported capture type '+type);
  return {payload,mime,warcType:type}
}
function displayName(url){try{const u=new URL(url);let path=u.pathname;let name=path.split('/').filter(Boolean).pop()||u.hostname;try{name=decodeURIComponent(name)}catch{}return name}catch{return url}}
function mediaGroup(r){const m=r.mime.toLowerCase(),p=r.url.split(/[?#]/)[0].toLowerCase();if(m.includes('pdf')||p.endsWith('.pdf'))return 'PDF';if(m.includes('html')||/\.html?$/.test(p))return 'Web page';if(m.startsWith('image/')||/\.(png|jpe?g|gif|svg|webp|tiff?)$/.test(p))return 'Image';if(m.startsWith('audio/')||m.startsWith('video/')||/\.(mp3|mp4|wav|mov|avi|webm)$/.test(p))return 'Audio/video';if(/\.(csv|tsv|json|xml|xlsx?|zip|db|shp|geojson|txt|dat|gz|nc|sql|mdb)$/.test(p)||/csv|json|spreadsheet|zip|xml|tab-separated|database/.test(m))return 'Data';return 'Other'}
function normalized(s){return String(s).toLowerCase().replace(/[+_\-]/g,' ')}
function matches(r,q,kind,includeErrors,exact){if(kind&&mediaGroup(r)!==kind)return false;if(!includeErrors&&r.status&&r.status!=='-'&&!/^2/.test(r.status))return false;if(exact)return r.url===q;let decoded=r.url;try{decoded=decodeURIComponent(decoded)}catch{}const hay=normalized(decoded+' '+r.mime);return normalized(q).trim().split(/\s+/).filter(Boolean).every(t=>hay.includes(t))}
if(typeof module!=='undefined')module.exports={Wacz,parseCDX,parseWarc,mediaGroup,matches,displayName};

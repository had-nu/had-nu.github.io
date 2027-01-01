import { compareBytes, compareLines, frequencies, transform, descriptor, strictText, pngDimensions, validateCrop } from './core/operations.js';
import { asBytes, checkSize, hex } from './core/inspect.js';
import { safeName } from './core/unicode.js';
import { sha256 } from './core/integrity.js';
const $=id=>document.getElementById(id);
let source=null, journal=[], generation=0, busy=false, derived=null, crop=null, bitmap=null, pointer=null;
const urls=new Set();
const maxOps=100;
const visible=id=>$(id);
const add=(tag,text,parent)=>{const n=document.createElement(tag); n.textContent=text; parent?.append(n);return n};
const summary=(name,bytes,hash,kind)=>({name,kind,sizeBytes:bytes,sha256:hash});
const display=obj=>JSON.stringify(obj,null,2).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const sourceInfo=()=>summary(source.source.name,source.bytes.length,source.hash,source.source.kind);
function record(operation,parameters,result) {
  if(journal.length>=maxOps) throw new Error('Session log limit reached. Export the log and clear the session before continuing.');
  journal.push({operation,utc:new Date().toISOString(),source:sourceInfo(),parameters,result});
  renderJournal();
}
function renderJournal() {
  $('journal-status').textContent=journal.length+' / '+maxOps+' recorded operations';
  $('journal-list').replaceChildren();
  for(const entry of journal) add('li',entry.utc+' · '+entry.operation+' · '+safeName(entry.source.name),$('journal-list'));
}
const buttonIds=['compare-run','compare-choose','freq-run','transform-run','crop-load','crop-run'];
function sync() {
  for(const id of buttonIds) $(id).disabled=busy||!source||journal.length>=maxOps;
  $('derived-download').disabled=busy||!derived;
  $('crop-download').disabled=busy||!crop;
}
async function run(target,fn) {
  if(busy||!source||journal.length>=maxOps) return;
  const token=generation;
  const active=()=>generation===token;
  busy=true;sync();$(target).textContent='Working locally…';
  try {await fn(active);}
  catch(e){if(active()){const message=e?.message||'Operation failed.';$(target).textContent=message;if(journal.length<maxOps)record('failed-'+target,{operation:target},{error:message});}}
  finally{if(active()){busy=false;sync();}}
}
function save(bytes,name,type='application/octet-stream') {
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  urls.add(url);
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url);},1500);
}
export function clearTools() {
  generation++; busy=false; source=derived=crop=pointer=null;
  journal=[]; bitmap?.close(); bitmap=null;
  for(const url of urls)URL.revokeObjectURL(url); urls.clear();
  $('operations').hidden=true;$('crop-controls').hidden=true;
  $('crop-canvas').width=$('crop-canvas').height=0;
  $('compare-text').value=$('compare-file').value='';
  for(const id of ['compare-output','freq-output','transform-output','crop-output','crop-status','journal-list','journal-status']) $(id).replaceChildren();
  for(const n of document.querySelectorAll('#operations details')) n.open=false;
  sync();
}
export function setSource(input) {
  clearTools(); source=input;
  record('inspect',{decoder:'strict UTF-8; BOM preserved'}, {validUTF8:input.text!==null,markerCount:input.count});
  $('operations').hidden=false;sync();
}
async function compare(kind,value) {
  await run('compare-output',async active=>{
    let bytes,name;
    if(kind==='file'){
      checkSize(value.size);bytes=new Uint8Array(await value.arrayBuffer());name=value.name;
      if(bytes.length!==value.size) throw new Error('File size changed during read.');
    }else{bytes=asBytes(value);name='Second text input'}
    if(!active())return;
    const other=await descriptor(bytes,name,kind);
    if(!active())return;
    const result=compareBytes(source.bytes,bytes);
    let lines=null;try{lines=compareLines(source.text,strictText(bytes))}catch{}
    record('compare',{method:'aligned byte offsets and LF-separated lines (when valid UTF-8 <=1 Mi UTF-16 units)',detailLimit:100}, {other,...result,lines});
    $('compare-output').textContent=(result.identical?'Identical bytes':'Differing offsets: '+result.differingOffsets)+'\nSecond SHA-256: '+other.sha256+'\nFirst / last differing offset: '+(result.first??'—')+' / '+(result.last??'—')+'\nDetails (decimal offset, original → second):\n'+result.differences.map(d=>d.offset+'  '+(d.left??'—')+' → '+(d.right??'—')).join('\n')+(result.omitted?'\nOmitted: '+result.omitted:'')+(lines?'\n\nDiffering lines (aligned): '+lines.differingLines+'\nFirst differing line numbers: '+lines.differences.map(x=>x.line).join(', '):'');
    $('compare-text').value='';
  });
}
$('compare-run').onclick=()=>compare('text',$('compare-text').value);
$('compare-choose').onclick=()=>$('compare-file').click();
$('compare-file').onchange=()=>{const f=$('compare-file').files[0];$('compare-file').value='';if(f)compare('file',f)};
function frequencyTable(parent,title,data,show=20) {
  if(!data) return;
  add('h3',title+' · '+data.distinct+' distinct',parent);
  const t=document.createElement('table');parent.append(t);
  const h=t.createTHead().insertRow();add('th','Value',h);add('th','Count',h);
  const body=t.createTBody();
  for(const row of data.rows.slice(0,show)){const tr=body.insertRow();add('td',row.value,tr);add('td',row.count,tr);}
  if(data.distinct>show)add('p','Showing first '+show+' here; see log for retained details.',parent);
}
$('freq-run').onclick=()=>run('freq-output',async active=>{
  await new Promise(r=>setTimeout(r,0)); if(!active())return;
  const results=frequencies(source.bytes,source.text);
  // Raw line previews are for local display only. Do not retain in export.
  const logResult={...results,repeatedLines:results.repeatedLines?{...results.repeatedLines,rows:results.repeatedLines.rows.map(({count,lengthUTF16})=>({count,lengthUTF16}))}:null};
  record('frequencies',{adjacentPairs:'overlapping',lines:'LF-separated, CR retained, <=1 Mi UTF-16 units',detailLimit:100},logResult);
  const out=$('freq-output');out.replaceChildren();
  frequencyTable(out,'Bytes (hex)',results.bytes,256);
  frequencyTable(out,'Adjacent pairs (hex)',results.adjacentBytePairs);
  frequencyTable(out,'Code points',results.characters);
  if(results.repeatedLines){
    add('h3','Repeated lines · '+results.repeatedLines.repeated,out);
    for(const row of results.repeatedLines.rows.slice(0,20))add('p',row.count+' × '+row.preview+' ('+row.lengthUTF16+' UTF-16 units)',out);
  }else if(source.text!==null)add('p','Line frequency skipped: text exceeds the 1 Mi UTF-16 unit limit.',out);
});
$('transform-run').onclick=()=>run('transform-output',async active=>{
  derived=null;
  const op=$('transform-op').value;
  const bytes=transform(source.bytes,op);
  const info=await descriptor(bytes,'derived-'+op+'.bin','derived');
  if(!active())return;
  derived={bytes,info};
  record(op,{whitespace:'ASCII tab, LF, CR and space ignored for decoding',reversal:'Unicode code points, no normalization'},info);
  let preview;
  try {preview=Array.from(strictText(bytes.subarray(0,256)),c=>{const cp=c.codePointAt(0);return cp>=32&&cp<=126?c:'\\u{'+hex(cp,4)+'}'}).join('');}
  catch {preview=Array.from(bytes.subarray(0,128),v=>hex(v)).join(' ')}
  $('transform-output').textContent='Bytes: '+info.sizeBytes+'\nSHA-256: '+info.sha256+'\nPreview (bounded):\n'+preview;
});
$('derived-download').onclick=()=>{if(derived)save(derived.bytes,derived.info.name)};
const rect=()=>({x:Number($('crop-x').value),y:Number($('crop-y').value),w:Number($('crop-w').value),h:Number($('crop-h').value)});
function draw() {
  if(!bitmap)return;
  const canvas=$('crop-canvas'),ctx=canvas.getContext('2d');
  ctx.drawImage(bitmap,0,0);
  try{const r=validateCrop(bitmap.width,bitmap.height,rect());ctx.strokeStyle='#ff605e';ctx.lineWidth=Math.max(2,canvas.width/300);ctx.strokeRect(r.x,r.y,r.w,r.h)}catch{}
}
$('crop-load').onclick=()=>run('crop-status',async active=>{
  crop=null;bitmap?.close();bitmap=null;$('crop-controls').hidden=true;
  const dim=pngDimensions(source.bytes);
  const img=await createImageBitmap(new Blob([source.bytes],{type:'image/png'}));
  if(!active()){img.close();return;}
  if(img.width!==dim.width||img.height!==dim.height){img.close();throw new Error('Decoded image differs from PNG header dimensions.')}
  bitmap=img;
  const canvas=$('crop-canvas');canvas.width=img.width;canvas.height=img.height;
  $('crop-x').value=0;$('crop-y').value=0;$('crop-w').value=img.width;$('crop-h').value=img.height;
  $('crop-controls').hidden=false;$('crop-status').textContent=img.width+' × '+img.height+' px. Select a region.';
  $('crop-output').textContent='';draw();
});
for(const k of ['x','y','w','h']) $('crop-'+k).oninput=()=>{crop=null;$('crop-output').textContent='';sync();draw()};
function position(event) {
  const c=$('crop-canvas'),b=c.getBoundingClientRect();
  return {x:Math.max(0,Math.min(c.width,Math.round((event.clientX-b.left)*c.width/b.width))),y:Math.max(0,Math.min(c.height,Math.round((event.clientY-b.top)*c.height/b.height)))};
}
$('crop-canvas').onpointerdown=e=>{if(!bitmap||busy)return; pointer=position(e);e.target.setPointerCapture(e.pointerId)};
$('crop-canvas').onpointermove=e=>{if(!pointer)return;const p=position(e);$('crop-x').value=Math.min(p.x,pointer.x);$('crop-y').value=Math.min(p.y,pointer.y);$('crop-w').value=Math.abs(p.x-pointer.x);$('crop-h').value=Math.abs(p.y-pointer.y);crop=null;$('crop-output').textContent='';sync();draw()};
for(const event of ['pointerup','pointercancel']) $('crop-canvas').addEventListener(event,()=>{pointer=null});
$('crop-run').onclick=()=>run('crop-output',async active=>{
  crop=null;
  if(!bitmap)throw new Error('Open the source PNG first.');
  const r=validateCrop(bitmap.width,bitmap.height,rect()), canvas=document.createElement('canvas');
  canvas.width=r.w;canvas.height=r.h;canvas.getContext('2d').drawImage(bitmap,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG encoding failed.')),'image/png'));
  canvas.width=canvas.height=0;
  if(!active())return;
  // Crop is bounded independently: 8 MP RGBA may produce up to roughly 32 MiB PNG.
  if(blob.size>36*1024*1024)throw new Error('Derived PNG exceeds 36 MiB.');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const info=summary('crop.png',bytes.length,await sha256(bytes),'derived');
  if(!active())return;
  crop={bytes,info};
  record('crop',{...r,sourceWidth:bitmap.width,sourceHeight:bitmap.height,format:'PNG'},info);
  $('crop-output').textContent='Crop '+r.w+' × '+r.h+' at ('+r.x+', '+r.y+')\nBytes: '+info.sizeBytes+'\nSHA-256: '+info.sha256;
});
$('crop-download').onclick=()=>{if(crop)save(crop.bytes,'crop.png','image/png')};
function exportLog(format) {
  const report={schema:'web-forensic-workbench/session-1',exportUtc:new Date().toISOString(),operations:journal};
  let body=display(report);
  if(format==='md') body='# Web Forensic Workbench — session log\n\n'+journal.map((entry,i)=>'## '+(i+1)+'. '+entry.operation+'\n\n```json\n'+display(entry).replace(/```/g,'\\u0060\\u0060\\u0060')+'\n```\n').join('\n');
  if(format==='txt')body='Web Forensic Workbench — session log\nExport UTC: '+report.exportUtc+'\n\n'+journal.map((entry,i)=>(i+1)+'. '+display(entry)).join('\n\n');
  save(body,'workbench-session.'+format,format==='json'?'application/json':'text/plain;charset=utf-8');
}
for(const type of ['json','txt','md']) $('journal-'+type).onclick=()=>exportLog(type);

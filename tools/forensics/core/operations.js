import { limit, checkSize, asBytes, hex } from './inspect.js';
import { sha256 } from './integrity.js';

export const detailLimit = 100;
export const operations = ['base64-encode','base64-decode','hex-encode','hex-decode','reverse-text'];
export function strictText(bytes) {
  return new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes);
}
function ascii(bytes) {
  return strictText(bytes).replace(/[\t\n\r ]/g, '');
}
function base64(bytes) {
  let binary = '';
  for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export function transform(bytes, op) {
  checkSize(bytes.length);
  if (!operations.includes(op)) throw new Error('Unsupported operation.');
  if (op === 'base64-encode') {
    checkSize(4*Math.ceil(bytes.length/3));
    return asBytes(base64(bytes));
  }
  if (op === 'base64-decode') {
    const s=ascii(bytes);
    if (s.length%4 || /[^A-Za-z0-9+/=]/.test(s) || /=[^=]/.test(s) || s.endsWith('===')) throw new Error('Invalid canonical Base64 (standard alphabet and padding required).');
    let decoded; try{decoded=atob(s)}catch{throw new Error('Invalid canonical Base64.');}
    const result=Uint8Array.from(decoded,x=>x.charCodeAt(0));
    if (base64(result)!==s) throw new Error('Invalid Base64 padding bits.');
    return result;
  }
  if (op === 'hex-encode') {
    checkSize(bytes.length*2);
    return asBytes(Array.from(bytes,x=>hex(x)).join(''));
  }
  if (op === 'hex-decode') {
    const s=ascii(bytes);
    if (s.length%2 || /[^0-9a-fA-F]/.test(s)) throw new Error('Invalid hexadecimal: complete byte pairs required.');
    const result=new Uint8Array(s.length/2);
    for(let i=0;i<result.length;i++) result[i]=parseInt(s.slice(i*2,i*2+2),16);
    return result;
  }
  const text=strictText(bytes);
  // Reverse Unicode code points, not bytes or grapheme clusters.
  const chunks=[];
  let end=text.length;
  while(end>0) {
    let start=end-1;
    if(text.charCodeAt(start)>=0xDC00&&text.charCodeAt(start)<=0xDFFF) start--;
    chunks.push(text.slice(start,end));
    end=start;
  }
  return asBytes(chunks.join(''));
}
export function compareBytes(a,b) {
  checkSize(a.length); checkSize(b.length);
  let changed=0, first=null, last=null;
  const differences=[];
  for(let i=0;i<Math.max(a.length,b.length);i++) {
    if(a[i]===b[i]) continue;
    changed++;
    first??=i; last=i;
    if(differences.length<detailLimit) differences.push({offset:i, left:i<a.length?hex(a[i]):null, right:i<b.length?hex(b[i]):null});
  }
  return {identical:changed===0,differingOffsets:changed,first,last,omitted:changed-differences.length,differences};
}
function ranked(values, label, top) {
  const rows=[];
  for(let i=0;i<values.length;i++) if(values[i]) rows.push({value:label(i),count:values[i]});
  rows.sort((a,b)=>b.count-a.count);
  return {distinct:rows.length,omitted:Math.max(0,rows.length-top),rows:rows.slice(0,top)};
}
export function compareLines(left, right) {
  if(left===null||right===null||left.length>1024*1024||right.length>1024*1024)return null;
  const a=left.split('\n'),b=right.split('\n');
  let changed=0;const differences=[];
  for(let i=0;i<Math.max(a.length,b.length);i++){
    if(a[i]===b[i])continue;
    changed++;
    if(differences.length<detailLimit)differences.push({line:i+1,leftUTF16:a[i]?.length??null,rightUTF16:b[i]?.length??null});
  }
  return {leftLines:a.length,rightLines:b.length,differingLines:changed,omitted:changed-differences.length,differences};
}
export function frequencies(bytes, text) {
  checkSize(bytes.length);
  const counts=new Uint32Array(256), pairs=new Uint32Array(65536);
  for(let i=0;i<bytes.length;i++) {
    counts[bytes[i]]++;
    if(i) pairs[bytes[i-1]*256+bytes[i]]++;
  }
  const result={bytes:ranked(counts,i=>hex(i),256),adjacentBytePairs:ranked(pairs,i=>hex(i,4),detailLimit),characters:null,repeatedLines:null};
  if(text!==null) {
    const chars=new Uint32Array(0x110000);
    for(const c of text) chars[c.codePointAt(0)]++;
    result.characters=ranked(chars,i=>'U+'+hex(i,4),detailLimit);
    // Exact line content, excluding LF; retain CR and all other characters.
    if(text.length<=1024*1024) {
      const lines=new Map();
      for(const line of text.split('\n')) lines.set(line,(lines.get(line)||0)+1);
      const repeated=[...lines].filter(([_,n])=>n>1).sort((a,b)=>b[1]-a[1]);
      // Do not export raw lines; display counts and a bounded escaped preview locally.
      result.repeatedLines={distinct:lines.size,repeated:repeated.length,omitted:Math.max(0,repeated.length-detailLimit),rows:repeated.slice(0,detailLimit).map(([v,n])=>({preview:[...v.slice(0,80)].map(c=>{const cp=c.codePointAt(0);return cp>=32&&cp<=126?c:'\\u{'+hex(cp,4)+'}'}).join(''),count:n,lengthUTF16:v.length}))};
    }
  }
  return result;
}
export async function descriptor(bytes,name,kind) {
  checkSize(bytes.length);
  return {name,kind,sizeBytes:bytes.length,sha256:await sha256(bytes)};
}
export function validateCrop(width,height,rect) {
  const {x,y,w,h}=rect;
  if (![x,y,w,h].every(Number.isSafeInteger)||x<0||y<0||w<1||h<1||x+w>width||y+h>height) throw new Error('Crop must be a non-empty rectangle inside the source image.');
  return rect;
}
// PNG-only: validate dimensions before invoking browser image decoding.
export function pngDimensions(bytes) {
  checkSize(bytes.length);
  const signature=[137,80,78,71,13,10,26,10];
  if(bytes.length<33||!signature.every((v,i)=>bytes[i]===v)||String.fromCharCode(...bytes.subarray(12,16))!=='IHDR') throw new Error('Import a PNG screenshot; other image types are not supported by this crop tool.');
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(d.getUint32(8)!==13) throw new Error('Invalid PNG header.');
  const width=d.getUint32(16),height=d.getUint32(20);
  if(!width||!height||width>4096||height>4096||width*height>8*1024*1024) throw new Error('PNG dimensions exceed the crop limit (4096 per side, 8 megapixels).');
  let offset=8,foundEnd=false;
  while(offset+12<=bytes.length) {
    const length=d.getUint32(offset);
    if(length>bytes.length-offset-12)throw new Error('Truncated PNG chunk.');
    const type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    if(type==='acTL')throw new Error('Animated PNG is not supported.');
    if(type==='IEND'){foundEnd=true;break;}
    offset+=length+12;
  }
  if(!foundEnd)throw new Error('PNG IEND not found.');
  return {width,height};
}

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createUnit,validateUnit,digest,sourceDigest,WebDiagnostic} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
import {captureUnicodeRanges,CSSUnicodeError,cssUnicodeIdentity} from '@ink/web-runtime/css-unicode-range';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
export function raiseUnicodeRanges(source,{filename='<unicode-range>',maxRanges=65535}={}){
  let capture;try{capture=captureUnicodeRanges(source,{maxRanges});}catch(error){if(error instanceof CSSUnicodeError)throw new WebDiagnostic(error.code,error.message);throw error;}
  return createUnit({dialect:'css',source,filename,tree:{type:'UnicodeRangeList',ranges:capture.ranges,spans:capture.spans,normalized_sha256:sourceDigest(capture.normalized)},parser:{name:'ink-css-unicode-range',version:'1',context:'unicodeRange',implementation_sha256:implementation,kernel:cssUnicodeIdentity},diagnostics:[]});
}
function concat(parts){if(parts.length===0)return '[]';if(parts.length===1)return parts[0];const middle=Math.floor(parts.length/2);return concat(parts.slice(0,middle))+'.concat('+concat(parts.slice(middle))+')';}
export function emitUnicodeRangesInk(unit){
  validateUnit(unit,new Set(['css']));if(unit.parser.context!=='unicodeRange'||unit.tree.type!=='UnicodeRangeList'||unit.parser.implementation_sha256!==implementation)throw new WebDiagnostic('css-unicode-input','Expected a source capture from this unicode-range frontend');
  if(raiseUnicodeRanges(unit.source,{filename:unit.filename}).identity!==unit.identity)throw new WebDiagnostic('css-unicode-input','Range data does not match its source and ordinary parser');
  const identity=digest({input:unit.identity,implementation}),module='Ink.Web.CSSUnicode_'+identity,files={},chunks=[];
  for(let i=0;i<unit.tree.ranges.length;i+=64){const name=`raised-${identity}-code-${chunks.length}.ink`,alias='data'+chunks.length;files[name]=`module ${module}_${chunks.length};\nimport ${JSON.stringify(runtimeFile('css-unicode-range.ink'))} as ranges;\nfn values()->List<ranges.Range>{return [${unit.tree.ranges.slice(i,i+64).map(r=>`ranges.Range{first:${r.first},last:${r.last}}`)}];}\n`;chunks.push({name,alias});}
  return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-unicode-range.ink'))} as ranges;\n`+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+`fn css_unicode_ranges()->List<ranges.Range>{return ${concat(chunks.map(c=>c.alias+'.values()'))};}\nfn css_unicode_contains(point:u32)->Bool{return ranges.contains_any(css_unicode_ranges(),point);}\n`,files,exports:[{source:'ranges',ink:'css_unicode_ranges'},{source:'contains',ink:'css_unicode_contains'}],frontend:{format:'ink-web-css-unicode-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,ranges:unit.tree.ranges.length},scope:'Ordinary Ink Unicode font descriptor parsing and range membership data through an existing generic lowering. No glyph cmap/font selection/loading/layout/complete CSSOM/source-equivalence/performance claim.'};
}

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as css from 'css-tree';
import {createUnit,validateUnit,digest,WebDiagnostic,sourceDigest} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const units=value=>Array.from({length:value.length},(_,i)=>value.charCodeAt(i));
const nameStart=char=>char!==undefined&&(/[a-z_]/i.test(char)||char.charCodeAt(0)>=128);
const escape=(a,b)=>a==='\\'&&b!==undefined&&b!=='\n';
const identifierStart=(a,b,c)=>a==='-'?(nameStart(b)||b==='-'||escape(b,c)):(nameStart(a)||escape(a,b));
export function preprocessCSS(source){
  let value='';for(let i=0;i<source.length;i++){const code=source.charCodeAt(i);
    if(code===13){if(source.charCodeAt(i+1)===10)i++;value+='\n';}
    else if(code===12)value+='\n';
    else if(code===0)value+='\ufffd';
    else if(code>=0xd800&&code<=0xdbff){const next=source.charCodeAt(i+1);if(next>=0xdc00&&next<=0xdfff)value+=source[i]+source[++i];else value+='\ufffd';}
    else if(code>=0xdc00&&code<=0xdfff)value+='\ufffd';else value+=source[i];
  }return value;
}
export function raiseComponentValues(source,{filename='<value>',maxTokens=65535}={}){
  if(typeof source!=='string'||!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>65535)throw new WebDiagnostic('css-component-input','Expected source text and a token budget1..65535');
  if(source.length>8_000_000)throw new WebDiagnostic('source-budget','CSS source exceeds16MB of UTF16 units');
  const normalized=preprocessCSS(source),tokens=[];
  css.tokenize(normalized,(kind,start,end)=>{
    if(kind===0||kind===25)return;
    if(tokens.length>=maxTokens)throw new WebDiagnostic('css-budget','Component token budget exceeded');
    const raw=normalized.slice(start,end);let value=raw,number='',flags=0;
    if(kind===1)value=css.ident.decode(raw);else if(kind===2)value=css.ident.decode(raw.slice(0,-1));
    else if(kind===3||kind===4)value=css.ident.decode(raw.slice(1));else if(kind===5)value=css.string.decode(raw);
    else if(kind===7)value=css.url.decode(raw);else if(kind===11)value=raw.slice(0,-1);
    if([10,11,12].includes(kind)){const matched=/^[+-]?(?:\d*\.\d+|\d+)(?:[eE][+-]?\d+)?/.exec(raw);if(!matched)throw new WebDiagnostic('css-component-token','Invalid numeric token');number=matched[0];if(kind===12)value=css.ident.decode(raw.slice(number.length));if(kind!==11&&!/[.eE]/.test(number))flags=1;}
    if(kind===4&&identifierStart(raw[1],raw[2],raw[3]))flags=1;
    if(kind<1||kind>24)throw new WebDiagnostic('css-component-token','Unknown tokenizer token kind');
    tokens.push({kind,raw:units(raw),value:units(value),number:units(number),flags});
  });
  return createUnit({dialect:'css',source,filename,tree:{type:'ComponentValues',tokens,preprocessed_sha256:sourceDigest(normalized)},parser:{name:'css-tree',version:'3.2.1',context:'componentValues',implementation_sha256:implementation},diagnostics:[]});
}
const render=token=>`components.Token{kind:${token.kind},raw:[${token.raw}],value:[${token.value}],number:[${token.number}],flags:${token.flags}}`;
function concatenate(parts){if(parts.length===0)return '[]';if(parts.length===1)return parts[0];const middle=Math.floor(parts.length/2);return concatenate(parts.slice(0,middle))+'.concat('+concatenate(parts.slice(middle))+')';}
export function emitComponentValuesInk(unit){
  validateUnit(unit,new Set(['css']));if(unit.parser.context!=='componentValues'||unit.tree.type!=='ComponentValues'||unit.parser.implementation_sha256!==implementation)throw new WebDiagnostic('css-component-input','Expected component values from this pinned tokenizer frontend');
  const recaptured=raiseComponentValues(unit.source,{filename:unit.filename});if(recaptured.identity!==unit.identity)throw new WebDiagnostic('css-component-input','Captured token data does not match its source/tokenizer');
  const identity=digest({input:unit.identity,implementation}),module='Ink.Web.CSSComponents_'+identity,files={},chunks=[];
  for(let i=0;i<unit.tree.tokens.length;i+=64){const name=`raised-${identity}-code-${chunks.length}.ink`,alias='data'+chunks.length;files[name]=`module ${module}_${chunks.length};\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\nfn values()->List<components.Token>{return [${unit.tree.tokens.slice(i,i+64).map(render)}];}\n`;chunks.push({name,alias});}
  return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\n`+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+
    `fn css_tokens()->List<components.Token>{return ${concatenate(chunks.map(c=>c.alias+'.values()'))};}\nfn css_components()->Result<components.Indexed,components.Failure>{return components.index(css_tokens());}\n`,files,
    exports:[{source:'tokens',ink:'css_tokens'},{source:'components',ink:'css_components'}],frontend:{format:'ink-web-css-component-values-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,tokens:unit.tree.tokens.length},
    scope:'Pinned lexical preprocessing/token capture and ordinary balanced component indexing. Raw spellings and decoded values remain distinct; no source correspondence, runtime text lexer, property grammar, substitution/defaulting or full CSS claim.'};
}
export {render as renderComponentToken};

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createUnit,validateUnit,digest,WebDiagnostic,sourceDigest} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
import {captureCSS,preprocessCSS,CSSSyntaxError,cssSyntaxIdentity} from '@ink/web-runtime/css';
export {preprocessCSS};
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
export function raiseComponentValues(source,{filename='<value>',maxTokens=65535,profile='current'}={}){
  let capture;
  try{capture=captureCSS(source,{maxTokens,profile});}catch(error){if(error instanceof CSSSyntaxError)throw new WebDiagnostic(error.code,error.message);throw error;}
  return createUnit({dialect:'css',source,filename,tree:{type:'ComponentValues',tokens:capture.tokens,preprocessed_sha256:sourceDigest(capture.preprocessed)},parser:{name:'ink-css-syntax',version:'1',context:'componentValues',profile,implementation_sha256:implementation,kernel:cssSyntaxIdentity},diagnostics:[]});
}
const render=token=>`components.Token{kind:${token.kind},raw:[${token.raw}],value:[${token.value}],number:[${token.number}],flags:${token.flags}}`;
function concatenate(parts){if(parts.length===0)return '[]';if(parts.length===1)return parts[0];const middle=Math.floor(parts.length/2);return concatenate(parts.slice(0,middle))+'.concat('+concatenate(parts.slice(middle))+')';}
export function emitComponentValuesInk(unit){
  validateUnit(unit,new Set(['css']));if(unit.parser.context!=='componentValues'||unit.tree.type!=='ComponentValues'||unit.parser.implementation_sha256!==implementation)throw new WebDiagnostic('css-component-input','Expected component values from this pinned tokenizer frontend');
  const recaptured=raiseComponentValues(unit.source,{filename:unit.filename,profile:unit.parser.profile});if(recaptured.identity!==unit.identity)throw new WebDiagnostic('css-component-input','Captured token data does not match its source/tokenizer');
  const identity=digest({input:unit.identity,implementation}),module='Ink.Web.CSSComponents_'+identity,files={},chunks=[];
  for(let i=0;i<unit.tree.tokens.length;i+=64){const name=`raised-${identity}-code-${chunks.length}.ink`,alias='data'+chunks.length;files[name]=`module ${module}_${chunks.length};\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\nfn values()->List<components.Token>{return [${unit.tree.tokens.slice(i,i+64).map(render)}];}\n`;chunks.push({name,alias});}
  return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\n`+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+
    `fn css_tokens()->List<components.Token>{return ${concatenate(chunks.map(c=>c.alias+'.values()'))};}\nfn css_components()->Result<components.Indexed,components.Failure>{return components.index(css_tokens());}\n`,files,
    exports:[{source:'tokens',ink:'css_tokens'},{source:'components',ink:'css_components'}],frontend:{format:'ink-web-css-component-values-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,tokens:unit.tree.tokens.length},
    scope:'Capture from a pinned generic JavaScript lowering of ordinary Ink default CSS tokenization, with explicit character profile and raw/decoded values; emits ordinary balanced component indexing. No property grammar, substitution/defaulting, canonical CSSOM, source correspondence or full CSS claim.'};
}
export {render as renderComponentToken};

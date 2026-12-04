import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createUnit,validateUnit,digest,sourceDigest,WebDiagnostic} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
import {captureMath,mathOptions,CSSMathError,cssMathIdentity} from '@ink/web-runtime/css-math';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
export function raiseMath(source,{filename='<math>',...options}={}){
 let capture,settings;try{settings=mathOptions(options);capture=captureMath(source,settings);}catch(error){if(error instanceof CSSMathError)throw new WebDiagnostic(error.code,error.message);throw error;}
 return createUnit({dialect:'css',source,filename,tree:{type:'MathCalculation',calculation:capture.graph,tokens:capture.tokens,source_indices:capture.source_indices,spans:capture.spans,family:capture.family,normalized_sha256:sourceDigest(capture.normalized)},parser:{name:'ink-css-math',version:'1',context:'math',options:settings,implementation_sha256:implementation,kernel:cssMathIdentity},diagnostics:[]});
}
const signature=s=>`types.Signature{powers:[${s.powers.map(p=>(p.negative?'0-':'')+'Int('+p.magnitude+')')}],hint:${s.hint}}`;
const token=t=>`components.Token{kind:${t.kind},raw:[${t.raw}],value:[${t.value}],number:[${t.number}],flags:${t.flags}}`;
const node=n=>`math.Node{kind:${n.kind},children:[${n.children}],token:${token(n.token)},signature:${signature(n.signature)},start:${n.start},end:${n.end},option:${n.option}}`;
function concat(parts){if(!parts.length)return '[]';if(parts.length===1)return parts[0];const half=Math.floor(parts.length/2);return concat(parts.slice(0,half))+'.concat('+concat(parts.slice(half))+')';}
export function emitMathInk(unit){
 validateUnit(unit,new Set(['css']));if(unit.parser.context!=='math'||unit.tree.type!=='MathCalculation'||unit.parser.implementation_sha256!==implementation)throw new WebDiagnostic('css-math-input','Expected a capture from this CSS math frontend');
 const recaptured=raiseMath(unit.source,{filename:unit.filename,...unit.parser.options});if(recaptured.identity!==unit.identity)throw new WebDiagnostic('css-math-input','Calculation data does not match its original source/context and ordinary parser');
 const identity=digest({input:unit.identity,implementation}),module='Ink.Web.CSSMath_'+identity,graph=unit.tree.calculation,files={},chunks=[];
 for(let start=0;start<graph.nodes.length;start+=16){const name=`raised-${identity}-code-${chunks.length}.ink`,alias='part'+chunks.length;files[name]=`module ${module}_${chunks.length};\n`+[['css-math-parser.ink','math'],['css-math-types.ink','types'],['css-components.ink','components']].map(([file,alias])=>'import '+JSON.stringify(runtimeFile(file))+' as '+alias+';\n').join('')+`fn values()->List<math.Node>{return [${graph.nodes.slice(start,start+16).map(node)}];}\n`;chunks.push({name,alias});}
 const source=`module ${module};\n`+[['css-math-parser.ink','math'],['css-math-types.ink','types'],['css-math-frontend.ink','front']].map(([file,alias])=>'import '+JSON.stringify(runtimeFile(file))+' as '+alias+';\n').join('')+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+`fn css_math_calculation()->math.Calculation{return math.Calculation{nodes:${concat(chunks.map(c=>c.alias+'.values()'))},root:${graph.root},start:${graph.start},end:${graph.end},context:types.Context{percentages:${graph.context.percentages},basis:${graph.context.basis}}};}\nfn css_math_data()->Result<front.Graph,front.Failure>{return front.describe(css_math_calculation());}\nfn css_math_family()->u32{return ${unit.tree.family};}\n`;
 return {source,files,exports:[{source:'calculation',ink:'css_math_calculation'},{source:'data',ink:'css_math_data'},{source:'family',ink:'css_math_family'}],frontend:{format:'ink-web-css-math-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,nodes:graph.nodes.length,family:unit.tree.family},scope:'Source-bound ordinary calculation tree and exact typed exponent/context data through existing generic Ink lowerings. CSS source output preserves the original capture; emitted tree spans use filtered token indices. No numeric evaluation/simplification, top-level clamping/rounding, production declaration/CSSOM/host integration, whole source-equivalence or performance claim.'};
}

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {definitionSyntax} from 'css-tree';
import {createUnit,validateUnit,digest,WebDiagnostic} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const units=s=>Array.from({length:s.length},(_,i)=>s.charCodeAt(i));
const MAX=4294967295;
function definitions(input){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype)throw new WebDiagnostic('css-value-grammar-definitions','Expected ordinary source-definition records');
 const result={};for(const [key,value]of Object.entries(input).sort(([a],[b])=>a.localeCompare(b))){if(!key||typeof value!=='string')throw new WebDiagnostic('css-value-grammar-definitions','Definitions require nonempty names and source strings');Object.defineProperty(result,key,{value,enumerable:true});}return result;
}
export function raiseValueGrammar(source,{filename='<value-definition>',types={},properties={},maxNodes=65535}={}){
 if(typeof source!=='string')throw new WebDiagnostic('css-value-grammar-input','Expected CSS value-definition source');
 if(!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535)throw new WebDiagnostic('css-value-grammar-budget','maxNodes must be1..65535');
 types=definitions(types);properties=definitions(properties);const nodes=[],references=[],bound=new Map();
 const add=(kind,name='',children=[],extra={})=>{if(nodes.length>=maxNodes)throw new WebDiagnostic('css-value-grammar-budget','Value-definition graph exceeds maxNodes');nodes.push({kind,name:units(name),children,min:0,max:0,comma:false,range:[],...extra});return nodes.length-1;};
 const parse=text=>{try{return definitionSyntax.parse(text)}catch(e){throw new WebDiagnostic('css-value-grammar-syntax',e.message)}};
 function unlisted(ast){return ast.type==='Multiplier'&&ast.comma?ast.term:ast.type==='Group'&&ast.combinator===' '&&ast.terms.length===1?{...ast,terms:[unlisted(ast.terms[0])]}:ast;}
 function reference(node){
  const family=node.type==='Property'?'properties':'types',table=family==='types'?types:properties,tag=family+':'+node.name;
  // A range annotation is a semantic predicate, not a grouping hint. It must
  // be checked by the ordinary type provider even when a syntax is available.
  if(node.opts)return add(5,(family==='properties'?'property:':'')+node.name,[],{range:units(JSON.stringify(node.opts))});
  if(Object.hasOwn(table,node.name)){
   if(!bound.has(tag)){const id=add(12);bound.set(tag,id);const ast=parse(table[node.name]);nodes[id].children=[visit(family==='properties'?unlisted(ast):ast)];references.push({family,name:node.name,resolved:true});}
   return add(12,'',[bound.get(tag)]);
  }
  references.push({family,name:node.name,resolved:false});return add(5,(family==='properties'?'property:':'')+node.name);
 }
 function visit(node){
  if(node.type==='Group'){
   const kind={' ':6,'|':7,'&&':8,'||':9}[node.combinator];if(!kind)throw new WebDiagnostic('css-value-grammar-combinator','Unsupported grammar combinator');
   const id=add(kind,'',node.terms.map(visit));return node.disallowEmpty?add(11,'',[id]):id;
  }
  if(node.type==='Multiplier')return add(10,'',[visit(node.term)],{min:node.min,max:node.max===0?MAX:node.max,comma:node.comma});
  if(node.type==='Type'||node.type==='Property')return reference(node);
  if(node.type==='Keyword')return add(1,node.name);
  if(node.type==='AtKeyword')return add(2,node.name);
  if(node.type==='Function')return add(3,node.name);
  if(node.type==='Comma')return add(4,',');
  if(node.type==='Token')return add(4,node.value);
  if(node.type==='String'){const text=node.value.slice(1,-1);return text.length===1?add(4,text):add(5,'literal:'+text);}
  throw new WebDiagnostic('css-value-grammar-node','Unsupported definition-syntax node: '+node.type);
 }
 const root=visit(parse(source));
 return createUnit({dialect:'css',source,filename,tree:{type:'ValueGrammar',graph:{nodes,root},definitions:{types,properties},references},parser:{name:'css-tree',version:'3.2.1',context:'valueDefinition',implementation_sha256:implementation,maxNodes,property_reference:'without-top-level-comma'},diagnostics:[]});
}
function concatenate(parts){if(parts.length===0)return '[]';if(parts.length===1)return parts[0];const m=Math.floor(parts.length/2);return concatenate(parts.slice(0,m))+'.concat('+concatenate(parts.slice(m))+')';}
const render=n=>`grammar.Node{kind:${n.kind},name:[${n.name}],children:[${n.children}],min:${n.min},max:${n.max},comma:${n.comma},range:[${n.range}]}`;
export function emitValueGrammarInk(unit){
 validateUnit(unit,new Set(['css']));if(unit.parser.context!=='valueDefinition'||unit.tree.type!=='ValueGrammar'||unit.parser.implementation_sha256!==implementation)throw new WebDiagnostic('css-value-grammar-unit','Expected this frontend value-definition capture');
 const recaptured=raiseValueGrammar(unit.source,{filename:unit.filename,...unit.tree.definitions,maxNodes:unit.parser.maxNodes});if(recaptured.identity!==unit.identity)throw new WebDiagnostic('css-value-grammar-unit','Grammar graph does not match its source and declared definitions');
 const identity=digest({input:unit.identity,implementation}),module='Ink.Web.CSSValueGrammar_'+identity,files={},chunks=[];
 for(let i=0;i<unit.tree.graph.nodes.length;i+=48){const name=`raised-${identity}-code-${chunks.length}.ink`,alias='data'+chunks.length;files[name]=`module ${module}_${chunks.length};\nimport ${JSON.stringify(runtimeFile('css-value-grammar.ink'))} as grammar;\nfn nodes()->List<grammar.Node>{return [${unit.tree.graph.nodes.slice(i,i+48).map(render)}];}\n`;chunks.push({name,alias});}
 return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-value-grammar.ink'))} as grammar;\n`+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+`fn css_value_grammar()->grammar.Graph{return grammar.Graph{nodes:${concatenate(chunks.map(c=>c.alias+'.nodes()'))},root:${unit.tree.graph.root}};}\n`,files,exports:[{source:'grammar',ink:'css_value_grammar'}],frontend:{format:'ink-web-css-value-grammar-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,nodes:unit.tree.graph.nodes.length,references:unit.tree.references},scope:'Pinned CSS definition-syntax capture into ordinary Ink grammar data. Type/range predicates are explicit ordinary-library requests; no property value, shorthand expansion, serialization, source-equivalence or complete CSS conformance claim.'};
}

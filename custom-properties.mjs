import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as css from 'css-tree';
import {validateUnit,digest,WebDiagnostic} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
import {emitStylesheetCandidatesInk} from './stylesheet.mjs';
import {raiseComponentValues,renderComponentToken,preprocessCSS} from './components.mjs';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const units=value=>'['+Array.from({length:value.length},(_,i)=>value.charCodeAt(i))+']';
function concatenate(parts){if(!parts.length)return '[]';if(parts.length===1)return parts[0];const mid=Math.floor(parts.length/2);return concatenate(parts.slice(0,mid))+'.concat('+concatenate(parts.slice(mid))+')';}
const lower=value=>value.replace(/[A-Z]/g,ch=>ch.toLowerCase());
export function emitCustomPropertiesInk(unit,{inline,namespaces,matchingBudget=10_000_000}={}){
  validateUnit(unit,new Set(['css']));
  if(inline!==undefined){validateUnit(inline,new Set(['css']));if(inline.parser.context!=='declarationList'||inline.tree.type!=='DeclarationList'||inline.diagnostics.length)throw new WebDiagnostic('css-custom-input','Inline CSS requires a declarationList capture without recovery');}
  const stylesheet=emitStylesheetCandidatesInk(unit,{namespaces,budget:matchingBudget}),sources=[],inlineDeclarations=[];
  for(const [ruleIndex,rule]of stylesheet.program.rules.entries())for(const declaration of rule.declarations){
    if(preprocessCSS(declaration.property)!==declaration.property)throw new WebDiagnostic('css-custom-input','Property-name input preprocessing remains unsupported by this stylesheet capture');
    const tokens=raiseComponentValues(declaration.value,{filename:unit.filename+'#value-'+declaration.source});sources.push({source:declaration.source,rule:ruleIndex,name:declaration.property,raw:declaration.value,unit:tokens});
  }
  for(const [index,node]of (inline?.tree.children??[]).entries()){
    if(node.type!=='Declaration')throw new WebDiagnostic('css-custom-input','Inline style input contains a non-declaration');
    const name=css.ident.decode(preprocessCSS(node.property)),value=inline.source.slice(node.value.loc.start.offset,node.value.loc.end.offset),tokens=raiseComponentValues(value,{filename:inline.filename+'#value-'+index});
    inlineDeclarations.push({name:name.startsWith('--')?name:lower(name),important:node.important,order:index,source:index,unit:tokens});
  }
  const identity=digest({unit:unit.identity,inline:inline?.identity??null,stylesheet:stylesheet.frontend.translation_identity,values:sources.map(source=>source.unit.identity),inlineValues:inlineDeclarations.map(source=>source.unit.identity),implementation}),module='Ink.Web.CSSCustomStyle_'+identity,files={...stylesheet.files},styleSource=`raised-${identity}-code-0.ink`;files[styleSource]=stylesheet.source;
  const groups=[];
  for(let offset=0;offset<sources.length;offset+=12){const name=`raised-${identity}-code-${groups.length+1}.ink`,alias='values'+groups.length,group=sources.slice(offset,offset+12);let body=`module ${module}_Values_${groups.length};\nimport ${JSON.stringify(runtimeFile('css-custom-style.ink'))} as custom;\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\n`;
    const entries=[];for(const [local,source]of group.entries()){
      const chunks=[];for(let index=0;index<source.unit.tree.tokens.length;index+=64){const fn='tokens_'+local+'_'+chunks.length;body+=`fn ${fn}()->List<components.Token>{return [${source.unit.tree.tokens.slice(index,index+64).map(renderComponentToken)}];}\n`;chunks.push(fn+'()');}
      entries.push(`custom.Source{source:${source.source},rule:${source.rule},name:${units(source.name)},raw:${units(source.raw)},tokens:${concatenate(chunks)}}`);
    }
    files[name]=body+`fn values()->List<custom.Source>{return [${entries}];}\n`;groups.push({name,alias});
  }
  const inlineName=`raised-${identity}-code-${groups.length+1}.ink`;let inlineBody=`module ${module}_Inline;\nimport ${JSON.stringify(runtimeFile('css-custom-style.ink'))} as custom;\nimport ${JSON.stringify(runtimeFile('css-custom-properties.ink'))} as variables;\nimport ${JSON.stringify(runtimeFile('css-components.ink'))} as components;\nimport ${JSON.stringify(runtimeFile('css-cascade.ink'))} as cascade;\n`;
  const inlineEntries=[];
  for(const [local,entry]of inlineDeclarations.entries()){
    const chunks=[];for(let index=0;index<entry.unit.tree.tokens.length;index+=64){const fn='tokens_'+local+'_'+chunks.length;inlineBody+=`fn ${fn}()->List<components.Token>{return [${entry.unit.tree.tokens.slice(index,index+64).map(renderComponentToken)}];}\n`;chunks.push(fn+'()');}
    inlineEntries.push(`custom.Inline{name:${units(entry.name)},declaration:variables.Declaration{tokens:${concatenate(chunks)},weight:cascade.Weight{..cascade.default_weight(),important:${entry.important},attached:true,order:${entry.order}},rule:4294967295,source:${entry.source},animation_tainted:false}}`);
  }
  files[inlineName]=inlineBody+`fn values()->List<custom.Inline>{return [${inlineEntries}];}\n`;
  return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-custom-style.ink'))} as custom;\nimport ${JSON.stringify(runtimeFile('css-custom-properties.ink'))} as variables;\nimport ${JSON.stringify(runtimeFile('dom-tree.ink'))} as tree;\nimport ${JSON.stringify('./'+styleSource)} as stylesheet;\nimport ${JSON.stringify('./'+inlineName)} as inline;\n`+groups.map(group=>'import '+JSON.stringify('./'+group.name)+' as '+group.alias+';\n').join('')+
    `fn css_custom_style()->custom.Style{return custom.Style{schema:1,stylesheet:stylesheet.css_stylesheet(),sources:${concatenate(groups.map(group=>group.alias+'.values()'))}};}\n`+
    `fn css_custom_inline()->List<custom.Inline>{return inline.values();}\n`+
    `fn css_custom_properties(store:tree.Store,scope:u32,node:u32,parent:variables.Environment,include_inline:Bool,profile:variables.Profile,limits:variables.Limits)->Result<variables.Environment,custom.Failure>{return custom.evaluate(css_custom_style(),if include_inline {css_custom_inline()} else {[]},store,scope,node,parent,profile,limits,${matchingBudget});}\n`,files,
    exports:[{source:'customProperties',ink:'css_custom_properties'},{source:'style',ink:'css_custom_style'}],
    frontend:{format:'ink-web-css-custom-properties-frontend-v1',translation_identity:identity,implementation_sha256:implementation,stylesheet:stylesheet.frontend,values:sources.map(source=>({source:source.source,rule:source.rule,name:source.name,input:source.unit.identity,source_sha256:source.unit.source_sha256})),inline: inline?{input:inline.identity,values:inlineDeclarations.map(source=>({name:source.name,input:source.unit.identity,source_sha256:source.unit.source_sha256}))}:null},
    values:sources,inlineDeclarations,
    scope:'Ordinary unregistered custom-property matching, eligibility/defaulting and token substitution with explicit current/literal-name argument profiles. CSS-wide rollback uses source rule/layer metadata; inheritance takes already computed parent values. Not runtime text parsing, registered/animation-tainted properties, other arbitrary-substitution functions/spread/variable units, general longhand/shorthand grammar/computed styles, full CSS/host/source correspondence or performance acceptance.'};
}

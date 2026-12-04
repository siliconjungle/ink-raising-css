import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as css from 'css-tree';
import {validateUnit,WebDiagnostic,digest} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';
import {raise} from './index.mjs';
import {emitSelectorBatchInk} from './selectors.mjs';
const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const units=value=>'['+Array.from({length:value.length},(_,i)=>value.charCodeAt(i)).join(',')+']';
const lower=value=>value.replace(/[A-Z]/g,ch=>ch.toLowerCase());
const concat=parts=>parts.length===0?'[]':parts.length===1?parts[0]:concat(parts.slice(0,Math.floor(parts.length/2)))+'.concat('+concat(parts.slice(Math.floor(parts.length/2)))+')';

// This raises CSS syntax and matches declarations. It deliberately does not
// label raw property values as validated/expanded cascade declarations.
export function emitStylesheetCandidatesInk(unit,{namespaces={},budget=10_000_000,maxRules=2048,maxDeclarations=65535}={}){
  validateUnit(unit,new Set(['css']));
  const fail=(node,message,code='css-stylesheet-unsupported')=>{throw new WebDiagnostic(code,message,{filename:unit.filename,start:node?.loc?.start?.offset??0,length:node?.loc?node.loc.end.offset-node.loc.start.offset:0});};
  if(unit.parser.context!=='stylesheet'||unit.tree.type!=='StyleSheet'||unit.diagnostics.length)fail(unit.tree,'Stylesheet raising requires a stylesheet without parser recovery','css-stylesheet-syntax');
  if(!Number.isSafeInteger(budget)||budget<1||!Number.isInteger(maxRules)||maxRules<1||maxRules>2048||!Number.isInteger(maxDeclarations)||maxDeclarations<1||maxDeclarations>65535)fail(null,'Invalid stylesheet budget','css-configuration');
  if(!namespaces||![Object.prototype,null].includes(Object.getPrototypeOf(namespaces))||Object.keys(namespaces).some(key=>!key||key==='*'||typeof namespaces[key]!=='string'))fail(null,'Expected named namespace prefixes','css-configuration');
  namespaces=Object.assign(Object.create(null),namespaces);
  const root={children:[],named:new Map(),path:[]},layers=[],rules=[],selectorUnits=[];let declarationOrder=0,namespaceAllowed=true;
  function layerPath(node){
    const parts=[];let start=0;
    for(let i=0;i<node.name.length;i++){
      if(node.name[i]==='\\'){
        if(/[0-9a-f]/i.test(node.name[i+1]??'')){let n=0;while(n<6&&/[0-9a-f]/i.test(node.name[i+1]??'')){i++;n++;}if(/[\t\n\f\r ]/.test(node.name[i+1]??''))i++;}
        else i++;
      }else if(node.name[i]==='.'){parts.push(css.ident.decode(node.name.slice(start,i)));start=i+1;}
    }
    parts.push(css.ident.decode(node.name.slice(start)));if(parts.some(name=>!name))fail(node,'Invalid layer name','css-stylesheet-syntax');return parts;
  }
  function namedLayer(parent,path){
    for(const name of path){let child=parent.named.get(name);if(!child){child={children:[],named:new Map(),path:parent.path.concat(name)};parent.children.push(child);parent.named.set(name,child);}parent=child;}return parent;
  }
  function visit(nodes,parent,top){
    for(const node of nodes){
      if(node.type==='Rule'){
        namespaceAllowed=false;if(node.prelude?.type!=='SelectorList')fail(node,'Expected a static selector list');
        const source=unit.source.slice(node.prelude.loc.start.offset,node.prelude.loc.end.offset),index=selectorUnits.length;
        selectorUnits.push(raise(source,{filename:unit.filename+'#selector-'+node.prelude.loc.start.offset,context:'selectorList'}));
        const declarations=[];
        for(const item of node.block.children){
          if(item.type!=='Declaration')fail(item,'Nested style rules and declaration-block at-rules remain unsupported');
          const decoded=css.ident.decode(item.property),property=decoded.startsWith('--')?decoded:lower(decoded);
          const value=unit.source.slice(item.value.loc.start.offset,item.value.loc.end.offset);
          declarations.push({property,value,important:item.important,order:declarationOrder,source:declarationOrder});declarationOrder++;
          if(declarationOrder>maxDeclarations)fail(item,'Stylesheet declaration budget exceeded','css-budget');
        }
        rules.push({program:index,parent,declarations});if(rules.length>maxRules)fail(node,'Stylesheet rule budget exceeded','css-budget');continue;
      }
      if(node.type!=='Atrule')fail(node,'Unsupported stylesheet node');
      const name=lower(css.ident.decode(node.name));
      if(name==='namespace'){
        if(!top||!namespaceAllowed||node.block)fail(node,'Namespace declarations must precede style rules','css-stylesheet-syntax');
        const parts=node.prelude?.children??[];
        if(parts.length!==2||parts[0].type!=='Identifier'||!['String','Url'].includes(parts[1].type))fail(node,'Only explicit named namespace declarations are supported');
        namespaces[css.ident.decode(parts[0].name)]=parts[1].value;continue;
      }
      if(name!=='layer')fail(node,'Unsupported stylesheet at-rule: @'+name);
      const parts=node.prelude?.children??[];
      if(parts.length>1||parts.length===1&&parts[0].type!=='LayerList')fail(node,'Invalid layer prelude','css-stylesheet-syntax');
      const names=parts[0]?.children??[];
      if(!node.block){if(names.length===0)fail(node,'Layer statements require names','css-stylesheet-syntax');for(const layer of names)namedLayer(parent,layerPath(layer));continue;}
      namespaceAllowed=false;if(names.length>1)fail(node,'Layer blocks have at most one name','css-stylesheet-syntax');
      let layer;if(names.length)layer=namedLayer(parent,layerPath(names[0]));else{layer={children:[],named:new Map(),path:parent.path.concat(null)};parent.children.push(layer);}
      visit(node.block.children,layer,false);
    }
  }
  visit(unit.tree.children,root,true);
  function flatten(node){for(const child of node.children)flatten(child);if(node!==root){node.ordinal=layers.length;layers.push({path:node.path,ordinal:node.ordinal});}}
  flatten(root);
  const programRules=rules.map(rule=>({program:rule.program,layer:rule.parent===root?null:rule.parent.ordinal,declarations:rule.declarations}));
  const batch=selectorUnits.length?emitSelectorBatchInk(selectorUnits,{namespaces,budget}):null;
  const identity=digest({unit:unit.identity,rules:programRules,layers,namespaces,budget,batch:batch?.frontend.translation_identity??null,implementation}),module='Ink.Web.CSSStylesheet_'+identity,files={...(batch?.files??{})};
  let batchImport='',batchValue='[]';if(batch){const name=`raised-${identity}-code-0.ink`;files[name]=batch.source;batchImport='import '+JSON.stringify('./'+name)+' as batch;\n';batchValue='batch.css_programs()';}
  const chunks=[];
  for(let i=0;i<programRules.length;i+=16){const name=`raised-${identity}-code-${chunks.length+1}.ink`,alias='rules'+chunks.length;
    let body=`module ${module}_Rules_${chunks.length};\nimport ${JSON.stringify(runtimeFile('css-stylesheet.ink'))} as sheet;\n`;
    const entries=programRules.slice(i,i+16).map((rule,local)=>{
      const declarations=[];for(let start=0;start<rule.declarations.length;start+=64){const fn='declarations_'+local+'_'+declarations.length;
        body+=`fn ${fn}()->List<sheet.SyntaxDeclaration>{return [${rule.declarations.slice(start,start+64).map(d=>`sheet.SyntaxDeclaration{property:${units(d.property)},value:${units(d.value)},important:${d.important},order:${d.order},source:${d.source}}`).join(',')}];}\n`;declarations.push(fn+'()');}
      return `sheet.Rule{program:${rule.program},layer:${rule.layer===null?'None':'Some('+rule.layer+')'},declarations:${concat(declarations)}}`;
    });
    files[name]=body+`fn values()->List<sheet.Rule>{return [${entries.join(',')}];}\n`;chunks.push({name,alias});}
  return {source:`module ${module};\nimport ${JSON.stringify(runtimeFile('css-stylesheet.ink'))} as sheet;\nimport ${JSON.stringify(runtimeFile('css-cascade.ink'))} as cascade;\nimport ${JSON.stringify(runtimeFile('dom-tree.ink'))} as tree;\n`+batchImport+chunks.map(c=>'import '+JSON.stringify('./'+c.name)+' as '+c.alias+';\n').join('')+
    `fn css_stylesheet()->sheet.Stylesheet{return sheet.Stylesheet{schema:1,programs:${batchValue},rules:${concat(chunks.map(c=>c.alias+'.values()'))}};}\n`+
    `fn css_candidates(store:tree.Store,scope:u32,node:u32,origin:cascade.Origin,context:u32)->Result<List<sheet.Candidate>,sheet.Failure>{return sheet.candidates(css_stylesheet(),store,scope,node,origin,context,${budget});}\n`,files,
    exports:[{source:'candidates',ink:'css_candidates'}],program:{schema:1,rules:programRules,layers},
    frontend:{format:'ink-web-css-stylesheet-candidates-frontend-v1',translation_identity:identity,implementation_sha256:implementation,parser:unit.parser,namespaces,budget,selectors:batch?.frontend??null,declarations:declarationOrder,layers},
    scope:'Static stylesheet selector matching and unvalidated declaration candidates with ordered normal/important layer metadata. Not property grammar, shorthand/alias expansion, CSS-wide rollback, variables/inheritance/computed styles, conditions/imports/scope/nesting/shadow or full CSS/platform/source correspondence.'};
}

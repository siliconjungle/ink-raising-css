import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as css from 'css-tree';
import {validateUnit,WebDiagnostic,digest} from '@ink/web-ir';
import {runtimeFile} from '@ink/web-runtime';

const implementation=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const units=value=>Array.from({length:value.length},(_,index)=>value.charCodeAt(index));
const add=(a,b)=>a.map((value,index)=>value+b[index]);
const greater=(a,b)=>a[0]>b[0]||a[0]===b[0]&&(a[1]>b[1]||a[1]===b[1]&&a[2]>b[2]);
const max=list=>list.reduce((best,current)=>greater(current,best)?current:best,[0,0,0]);
const lower=value=>value.replace(/[A-Z]/g,character=>String.fromCharCode(character.charCodeAt(0)+32));
const forward={' ':11,'>':12,'+':13,'~':14},inverse={' ':15,'>':16,'+':17,'~':18};
const blank=()=>({operation:0,left:0,right:0,name:[],namespace:0,uri:[],value:[],flags:0,a:'0',b:'0'});
const renderRule=entry=>'selectors.Rule{'+Object.entries(entry).map(([name,value])=>name+':'+(Array.isArray(value)?'['+value.join(',')+']':value)).join(',')+'}';
const renderSelector=entry=>`selectors.Selector{rule:${entry.rule},specificity:selectors.Specificity{ids:${entry.specificity.ids},classes:${entry.specificity.classes},types:${entry.specificity.types}}}`;
function concatenate(expressions){if(!expressions.length)return '[]';if(expressions.length===1)return expressions[0];const middle=Math.floor(expressions.length/2);return concatenate(expressions.slice(0,middle))+'.concat('+concatenate(expressions.slice(middle))+')';}

export function emitSelectorInk(unit,{namespaces={},budget=10_000_000,maxRules=4096}={}){
  validateUnit(unit,new Set(['css']));
  const fail=(node,message,code='css-semantic-unsupported')=>{throw new WebDiagnostic(code,message,{filename:unit.filename,start:node?.loc?.start?.offset??0,length:node?.loc?node.loc.end.offset-node.loc.start.offset:0});};
  if(unit.parser.context!=='selectorList'||unit.tree.type!=='SelectorList')fail(unit.tree,'Executable selector raising requires selectorList context');
  if(unit.diagnostics.length)fail(unit.tree,'Selector capture contains parser recovery diagnostics','css-selector-syntax');
  if(!Number.isSafeInteger(budget)||budget<1||!Number.isInteger(maxRules)||maxRules<1||maxRules>65535)fail(null,'Invalid selector execution/rule budget','css-configuration');
  if(!namespaces||![Object.prototype,null].includes(Object.getPrototypeOf(namespaces))||Object.entries(namespaces).some(([name,uri])=>!name||name==='*'||typeof uri!=='string'))fail(null,'Supply explicit named namespace prefixes; default namespaces remain unsupported','css-configuration');
  namespaces={...namespaces};
  const rules=[];
  function emit(fields){if(rules.length>=maxRules)fail(null,'Selector rule budget exceeded','css-budget');const id=rules.length;rules.push({...blank(),...fields});return id;}
  function union(entries){return entries.reduce((id,entry)=>id===null?entry.id:emit({operation:9,left:id,right:entry.id}),null);}
  function qualified(raw,attribute,node){
    let at=-1;for(let i=0;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='|'){at=i;break;}}
    const prefix=at<0?null:raw.slice(0,at),local=at<0?raw:raw.slice(at+1);
    let namespace=attribute?1:0,uri=[];
    if(prefix==='')namespace=1;
    else if(prefix==='*')namespace=0;
    else if(prefix!==null){const name=css.ident.decode(prefix);if(!Object.hasOwn(namespaces,name))fail(node,'Unresolved selector namespace prefix: '+name,'css-namespace');uri=units(namespaces[name]);namespace=uri.length?2:1;}
    return {namespace,uri,name:local==='*'?[]:units(css.ident.decode(local))};
  }
  function coefficient(raw,node){const value=BigInt(raw??'0');if(value< -2147483647n||value>2147483647n)fail(node,'Selector coefficients outside the initial exact signed31-bit domain remain unsupported','css-selector-range');return value.toString();}
  function list(node,context={}){
    if(node?.type!=='SelectorList'||!node.children?.length)fail(node,'Expected a nonempty selector list','css-selector-syntax');
    return node.children.map(selector=>complex(selector,context));
  }
  function simple(node,context){
    if(node.type==='TypeSelector'){const name=qualified(node.name,false,node);return {id:emit({operation:1,...name}),specificity:[0,0,name.name.length?1:0]};}
    if(node.type==='IdSelector'||node.type==='ClassSelector')return {id:emit({operation:node.type==='IdSelector'?2:3,name:units(css.ident.decode(node.name))}),specificity:node.type==='IdSelector'?[1,0,0]:[0,1,0]};
    if(node.type==='AttributeSelector'){
      const matcher={null:0,'=':1,'~=':2,'|=':3,'^=':4,'$=':5,'*=':6}[node.matcher],flag=node.flags===null?null:lower(css.ident.decode(node.flags));
      if(matcher===undefined||flag!==null&&!['i','s'].includes(flag)||node.matcher===null&&flag!==null)fail(node,'Invalid attribute selector matcher/flag','css-selector-syntax');
      const value=node.value===null?'':node.value.type==='String'?node.value.value:css.ident.decode(node.value.name);
      return {id:emit({operation:4,...qualified(node.name.name,true,node),right:matcher,value:units(value),flags:flag==='i'?1:flag==='s'?2:0}),specificity:[0,1,0]};
    }
    if(node.type!=='PseudoClassSelector')fail(node,'Selector form has no ordinary executable implementation yet: '+node.type);
    const name=lower(css.ident.decode(node.name)),children=node.children;
    if(['root','scope'].includes(name)){
      if(children!==null)fail(node,'Unexpected pseudo-class arguments','css-selector-syntax');
      if(name==='scope'&&context.inHas)fail(node,'Explicit :scope inside :has requires additional anchor/scope validation');
      return {id:emit({operation:name==='root'?5:6}),specificity:[0,1,0]};
    }
    if(['is','where','not','has'].includes(name)){
      if(children?.length!==1||children[0].type!=='SelectorList')fail(node,'Malformed logical selector list','css-selector-syntax');
      if(name==='has'&&context.inHas)fail(node,'Nested :has is not a valid relational selector','css-selector-syntax');
      const entries=list(children[0],{...context,...(name==='has'?{relative:true,inHas:true}:{relative:false})});
      let id=union(entries);if(name==='not')id=emit({operation:10,left:id});
      return {id,specificity:name==='where'?[0,0,0]:max(entries.map(entry=>entry.specificity))};
    }
    const shorthand={'first-child':[0,false],'last-child':[1,false],'only-child':[0,true],'first-of-type':[2,false],'last-of-type':[3,false],'only-of-type':[2,true]};
    if(shorthand[name]){
      if(children!==null)fail(node,'Unexpected structural pseudo-class arguments','css-selector-syntax');
      const [flags,both]=shorthand[name],first=emit({operation:7,left:4294967295,flags,a:'0',b:'1'});
      return {id:both?emit({operation:8,left:first,right:emit({operation:7,left:4294967295,flags:flags+1,a:'0',b:'1'})}):first,specificity:[0,1,0]};
    }
    if(['nth-child','nth-last-child','nth-of-type','nth-last-of-type'].includes(name)){
      if(children?.length!==1||children[0].type!=='Nth')fail(node,'Malformed structural selector','css-selector-syntax');
      const nth=children[0],ofType=name.includes('of-type');if(nth.selector&&ofType)fail(node,'of selector lists are invalid on nth-of-type','css-selector-syntax');
      const filter=nth.selector?list(nth.selector,{...context,relative:false}):null;
      let a,b;if(nth.nth.type==='Identifier'){const keyword=lower(css.ident.decode(nth.nth.name));if(!['odd','even'].includes(keyword))fail(node,'Unknown nth keyword','css-selector-syntax');a='2';b=keyword==='odd'?'1':'0';}else if(nth.nth.type==='AnPlusB'){a=coefficient(nth.nth.a,node);b=coefficient(nth.nth.b,node);}else fail(node,'Malformed an+b expression','css-selector-syntax');
      return {id:emit({operation:7,left:filter?union(filter):4294967295,flags:(name.includes('last')?1:0)+(ofType?2:0),a,b}),specificity:add([0,1,0],filter?max(filter.map(entry=>entry.specificity)):[0,0,0])};
    }
    fail(node,'Pseudo-class requires further ordinary CSS/HTML/platform implementation: '+name);
  }
  function complex(node,context){
    if(node.type!=='Selector')fail(node,'Expected a selector','css-selector-syntax');
    const compounds=[],combinators=[];let leading=' ',current=[];
    for(const child of node.children){
      if(child.type==='Combinator'){
        if(!Object.hasOwn(forward,child.name))fail(child,'Column/unknown combinators remain unsupported');
        if(!current.length){if(!compounds.length&&context.relative&&combinators.length===0){leading=child.name;combinators.push(null);continue;}fail(child,'Unexpected combinator','css-selector-syntax');}
        compounds.push(current);current=[];combinators.push(child.name);
      }else current.push(child);
    }
    if(!current.length)fail(node,'Selector ends with a combinator','css-selector-syntax');compounds.push(current);if(combinators[0]===null)combinators.shift();
    if(combinators.length!==compounds.length-1)fail(node,'Malformed selector chain','css-selector-syntax');
    const compiled=compounds.map(items=>items.map(item=>simple(item,context)).reduce((left,right)=>left===null?right:{id:emit({operation:8,left:left.id,right:right.id}),specificity:add(left.specificity,right.specificity)},null));
    const specificity=compiled.reduce((sum,part)=>add(sum,part.specificity),[0,0,0]);
    if(context.relative){let id=compiled.at(-1).id;for(let index=compiled.length-2;index>=0;index--){const related=emit({operation:inverse[combinators[index]],left:id});id=emit({operation:8,left:compiled[index].id,right:related});}return {id:emit({operation:inverse[leading],left:id}),specificity};}
    let id=compiled[0].id;for(let index=1;index<compiled.length;index++)id=emit({operation:forward[combinators[index-1]],left:id,right:compiled[index].id});return {id,specificity};
  }
  const selectors=list(unit.tree),program={schema:1,rules,selectors:selectors.map(entry=>({rule:entry.id,specificity:{ids:entry.specificity[0],classes:entry.specificity[1],types:entry.specificity[2]}}))};
  const translationIdentity=digest({input:unit.identity,program,namespaces,budget,implementation});
  const runtime=runtimeFile('css-selectors.ink'),tree=runtimeFile('dom-tree.ink'),namespace='Ink.Web.CSSSelectors_'+translationIdentity;
  const files={},chunks=[];for(let index=0;index<rules.length;index+=64){const part=chunks.length,name=`raised-${translationIdentity}-code-${part}.ink`;files[name]=`module ${namespace}_Rules_${part};\nimport ${JSON.stringify(runtime)} as selectors;\nfn values()->List<selectors.Rule>{return [${rules.slice(index,index+64).map(renderRule).join(',')}];}\n`;chunks.push({name,alias:'rules'+part});}
  const entries=program.selectors.map(renderSelector).join(',');
  return {source:`module ${namespace};\nimport ${JSON.stringify(runtime)} as selectors;\nimport ${JSON.stringify(tree)} as tree;\n`+chunks.map(chunk=>`import ${JSON.stringify('./'+chunk.name)} as ${chunk.alias};\n`).join('')+
    `fn css_program()->selectors.Program{return selectors.Program{schema:1,rules:${concatenate(chunks.map(chunk=>chunk.alias+'.values()'))},selectors:[${entries}]};}\n`+
    `fn css_matches(store:tree.Store,scope:u32,node:u32)->Result<selectors.Match,selectors.Failure>{return selectors.matches(css_program(),store,scope,node,${budget});}\n`+
    `fn css_select(store:tree.Store,root:u32,scope:u32,include_root:Bool)->Result<List<u32>,selectors.Failure>{return selectors.select(css_program(),store,root,scope,include_root,${budget});}\n`,files,program,
    exports:[{source:'matches',ink:'css_matches'},{source:'select',ink:'css_select'}],frontend:{format:'ink-web-css-selector-frontend-v1',translation_identity:translationIdentity,implementation_sha256:implementation,parser:unit.parser,rules:rules.length,selectors:selectors.length,namespaces,budget,selector_entries:program.selectors},
    scope:'Ordinary executable CSS selector subset with dependency-ordered matching and specificity. Explicit unsupported diagnostics; not full CSS cascade/computed values/layout/paint, dynamic/shadow/pseudo-element/forgiving-list/large-coefficient acceptance or source equivalence.'};
}

export function emitSelectorBatchInk(units,options={}){
  if(!Array.isArray(units)||units.length===0||units.length>2048)throw new WebDiagnostic('css-budget','Selector batches require1..2048 captured selector units');
  const translations=units.map(unit=>emitSelectorInk(unit,options)),programs=translations.map(item=>item.program);
  if(programs.reduce((sum,program)=>sum+program.rules.length,0)>65535)throw new WebDiagnostic('css-budget','Selector batch exceeds65535 dependency rules');
  const identity=digest({inputs:units.map(unit=>unit.identity),frontends:translations.map(item=>item.frontend),implementation}),module='Ink.Web.CSSSelectorBatch_'+identity,runtime=runtimeFile('css-selectors.ink'),tree=runtimeFile('dom-tree.ink'),files={},chunks=[];
  for(let index=0;index<programs.length;index+=32){
    const part=chunks.length,name=`raised-${identity}-code-${part}.ink`,group=programs.slice(index,index+32);let body=`module ${module}_${part};\nimport ${JSON.stringify(runtime)} as selectors;\n`;
    for(const [local,program]of group.entries()){
      const rules=[];for(let offset=0;offset<program.rules.length;offset+=64){const fn='rules_'+local+'_'+rules.length;body+=`fn ${fn}()->List<selectors.Rule>{return [${program.rules.slice(offset,offset+64).map(renderRule).join(',')}];}\n`;rules.push(fn+'()');}
      body+=`fn program_${local}()->selectors.Program{return selectors.Program{schema:1,rules:${concatenate(rules)},selectors:[${program.selectors.map(renderSelector).join(',')}]};}\n`;
    }
    body+=`fn values()->List<selectors.Program>{return [${group.map((entry,local)=>'program_'+local+'()').join(',')}];}\n`;files[name]=body;chunks.push({name,alias:'data'+part});
  }
  const budget=translations[0].frontend.budget;
  return {source:`module ${module};\nimport ${JSON.stringify(runtime)} as selectors;\nimport ${JSON.stringify(tree)} as tree;\n`+chunks.map(chunk=>`import ${JSON.stringify('./'+chunk.name)} as ${chunk.alias};\n`).join('')+
      `fn css_programs()->List<selectors.Program>{return ${concatenate(chunks.map(chunk=>chunk.alias+'.values()'))};}\n`+
      `fn css_matches_at(index:u32,store:tree.Store,scope:u32,node:u32)->Result<selectors.Match,selectors.Failure>{let programs=css_programs();return if index>=length(programs) {Err(selectors.Failure.InvalidProgram)} else {selectors.matches(programs.at_or(index,selectors.empty()),store,scope,node,${budget})};}\n`,files,programs,
    exports:[{source:'programs',ink:'css_programs'},{source:'matchesAt',ink:'css_matches_at'}],frontend:{format:'ink-web-css-selector-batch-frontend-v1',translation_identity:identity,implementation_sha256:implementation,entries:translations.map((item,index)=>({input_unit:units[index].identity,source_sha256:units[index].source_sha256,frontend:item.frontend}))},
    scope:'Same captured selector programs and specificity data in bounded shared data modules. No selector/case is omitted and no host behavior or new semantic optimization law is introduced. Full CSS acceptance remains open.'};
}

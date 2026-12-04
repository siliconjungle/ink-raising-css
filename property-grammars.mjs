import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {lexer,definitionSyntax} from 'css-tree';
import {WebDiagnostic} from '@ink/web-ir';
import {raiseValueGrammar} from './value-grammar.mjs';
const bytes=readFileSync(new URL('./property-constraints.json',import.meta.url)),constraints=JSON.parse(bytes),identity=createHash('sha256').update(bytes).digest('hex');
export function withNumericPropertyConstraints(base){
 if(!base||typeof base.types!=='object'||typeof base.properties!=='object')throw new WebDiagnostic('css-property-grammar-input','Expected source-definition dictionaries');
 return {...base,types:{...base.types,...constraints.types},properties:{...base.properties,...constraints.properties},numeric_constraints:{schema:1,sha256:identity,sources:{...constraints.sources},scope:constraints.scope}};
}
export function cssValueDefinitions(){
 const types={},properties={};for(const [name,entry]of Object.entries(lexer.types))if(entry.syntax)types[name]=definitionSyntax.generate(entry.syntax);for(const [name,entry]of Object.entries(lexer.properties))if(entry.syntax)properties[name]=definitionSyntax.generate(entry.syntax);
 return withNumericPropertyConstraints({provider:'css-tree',version:'3.2.1',types,properties});
}
export function raisePropertyValueGrammar(property,{definitions=cssValueDefinitions(),filename='<property-grammar>',maxNodes}={}){
 if(typeof property!=='string')throw new WebDiagnostic('css-property-grammar-input','Expected a property name');
 const name=property.replace(/[A-Z]/g,c=>c.toLowerCase());if(!Object.hasOwn(definitions.properties,name))throw new WebDiagnostic('css-property-grammar-unknown','No supported property definition: '+name);
 return raiseValueGrammar(definitions.properties[name],{filename,types:definitions.types,properties:definitions.properties,maxNodes});
}

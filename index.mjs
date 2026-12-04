import * as css from 'css-tree';
import {createUnit, WebDiagnostic} from '@ink/web-ir';
import {raiseComponentValues} from './components.mjs';
import {raiseUnicodeRanges} from './unicode-range.mjs';
import {raiseValueGrammar} from './value-grammar.mjs';
import {raiseMath} from './math.mjs';
export {raiseMath,emitMathInk} from './math.mjs';
export {raiseValueGrammar,emitValueGrammarInk} from './value-grammar.mjs';
export {withNumericPropertyConstraints,cssValueDefinitions,raisePropertyValueGrammar} from './property-grammars.mjs';
export {raiseUnicodeRanges,emitUnicodeRangesInk} from './unicode-range.mjs';
export {emitSelectorInk,emitSelectorBatchInk} from './selectors.mjs';
export {emitStylesheetCandidatesInk} from './stylesheet.mjs';
export {raiseComponentValues,emitComponentValuesInk} from './components.mjs';
export {emitCustomPropertiesInk} from './custom-properties.mjs';
export function raise(source, {filename = '<source>', context = 'stylesheet', profile, maxTokens, maxRanges,types,properties,maxNodes,percentageBasis,maxDepth,maxArguments,maxSteps} = {}) {
  if (typeof source !== 'string') throw new WebDiagnostic('css-input', 'CSS source must be a string');
  if(context==='math'){
    if(profile!==undefined||maxRanges!==undefined||types!==undefined||properties!==undefined)throw new WebDiagnostic('css-configuration','Math uses a percentage basis and explicit parser budgets');
    return raiseMath(source,{filename,percentageBasis,maxTokens,maxNodes,maxDepth,maxArguments,maxSteps});
  }
  if(percentageBasis!==undefined||maxDepth!==undefined||maxArguments!==undefined||maxSteps!==undefined)throw new WebDiagnostic('css-configuration','Math context options require math source context');
  if(context==='valueDefinition'){
    if(profile!==undefined||maxTokens!==undefined||maxRanges!==undefined)throw new WebDiagnostic('css-configuration','Value definitions use maxNodes and declared grammar definitions');
    return raiseValueGrammar(source,{filename,types,properties,maxNodes});
  }
  if(types!==undefined||properties!==undefined||maxNodes!==undefined)throw new WebDiagnostic('css-configuration','Grammar definitions require valueDefinition context');
  if(context==='unicodeRange'){if(profile!==undefined||maxTokens!==undefined)throw new WebDiagnostic('css-configuration','Unicode descriptor context uses maxRanges');return raiseUnicodeRanges(source,{filename,maxRanges});}
  if(maxRanges!==undefined)throw new WebDiagnostic('css-configuration','CSS range budgets require unicodeRange context');
  if(context==='componentValues')return raiseComponentValues(source,{filename,profile,maxTokens});
  if(profile!==undefined||maxTokens!==undefined)throw new WebDiagnostic('css-configuration','CSS token profiles and budgets require componentValues context');
  const diagnostics = [];
  let tree;
  try {
    tree = css.toPlainObject(css.parse(source, {context, filename, positions: true, parseCustomProperty: false, onParseError: d => diagnostics.push({message: d.message, offset: d.offset, line: d.line, column: d.column})}));
  } catch (error) { throw new WebDiagnostic('css-syntax', error.message, {filename, start: error.offset ?? 0}); }
  return createUnit({dialect: 'css', source, filename, tree, parser: {name: 'css-tree', version: '3.2.1', context}, diagnostics});
}

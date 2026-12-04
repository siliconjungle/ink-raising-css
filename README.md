# Ink CSS raising

`raise(source)` captures a stylesheet with css-tree3.2.1 and exact source identity.
`raise(source, {context: 'selectorList'})` captures a selector list.

`emitSelectorInk(unit, {namespaces, budget})` emits ordinary Ink matching and
selection functions over owned DOM trees. `emitSelectorBatchInk(units, options)`
shares data modules across a selector cohort. Matching/specificity live in the
ordinary runtime library; language lowerers do not implement CSS behavior.

`emitStylesheetCandidatesInk(unit, options)` emits static rule matching and raw
declaration candidates with namespace and cascade-layer metadata. Named, nested,
reopened and anonymous layers retain their order. Its candidate type differs
from the validated, expanded declarations accepted by `css-cascade.ink`.
General property grammar, aliases, shorthand expansion and computed values still
need implementation. Parser acceptance alone does not validate a property value.
Unsupported at-rules/selectors fail explicitly.

`raiseValueGrammar(source, {types, properties})`, also available through
`raise(source, {context: 'valueDefinition', types, properties})`, captures CSS
value-definition syntax as ordinary grammar data. `emitValueGrammarInk(unit)`
emits its graph in bounded source modules for `css-value-grammar.ink`. Declared
definitions are source strings; primitive/ranged types remain explicit requests
to ordinary libraries. Property references omit their top-level comma-list
multiplier. The emitter recaptures all declared source inputs before emission.
This API does not complete property grammar/typed math, shorthand expansion,
CSSOM formatting or automatic stylesheet/CLI execution. Complete platform support and a new stylesheet compiler mode are not implied.

`cssValueDefinitions()` supplies the pinned grammar catalog with an explicit
authored numeric-constraint layer. `raisePropertyValueGrammar(name, {definitions})`
looks up a known property and emits the same ordinary grammar data; property
names use ASCII case folding. Unknown properties reject explicitly. The layer
covers selected nonnegative/minimum restrictions, not all property prose rules.

Range captures preserve decimal/exponent/unit spellings without first rounding
them through JavaScript Number. Exact-zero repetitions stay distinct from
unbounded repetitions; counts outside u32 reject before Ink emission. Ordinary
numeric runtime libraries check literal ranges with exact decimal/rational
comparisons and explicitly finite binary64 cross-radian comparisons. Four
captured browser precision differences remain documented. Calculation evaluation,
context-dependent conversions, applying deferred clamping/rounding and complete numeric
property semantics remain unfinished.

`raiseMath(source, {percentageBasis})`, also available through
`raise(source, {context: 'math', percentageBasis})`, captures an ordinary typed
calculation tree. The basis is null or `length`, `angle`, `time`, `frequency`,
`resolution`, `flex` or `percent`; it is part of the capture identity.
`emitMathInk(unit)` recaptures the original source/context before emitting
bounded ordinary Ink calculation-tree modules. `lower(unit)` preserves the
original CSS source. The compiler API/CLI accepts `math` mode and the CLI
`--percentage-basis` option. Parsing/type eligibility is implemented; numeric
evaluation, canonical calculation serialization and production declaration/
computed-value integration remain open.

`raiseComponentValues(source)` or `raise(source, {context: 'componentValues'})`
captures component tokens with separate raw/decoded values, numeric spellings
and flags. Capture runs a generic JavaScript lowering of the ordinary Ink CSS
libraries through `@ink/web-runtime/css`. The default character profile is
`current`; `profile: 'legacy-characters'` selects the earlier non-ASCII name set.
The profile and exact compiler/core/artifact identities remain in capture
provenance. This is separate from custom-property argument/substitution profiles.
`emitComponentValuesInk(unit)` emits ordinary balanced-component
indexing. The CSS source output library returns this immutable capture's exact
original text. Its separate `lowerComponentValues` operation emits computed
semantic token streams using the same ordinary kernel; canonical property-specific
CSSOM formatting and comment preservation remain unfinished.

`emitCustomPropertiesInk(stylesheet, {inline, namespaces, matchingBudget})`
emits ordinary unregistered custom-property matching, eligibility, substitution,
inheritance and CSS-wide defaulting/rollback. Optional `inline` is a separate
`declarationList` capture. Its generated `css_custom_properties` function takes
an owned DOM store, scope/node IDs, already computed parent environment, inline
selection, explicit current/legacy profile and resource limits. Combine matched
declarations from multiple sheets before computing them; separate per-sheet
environments cannot be merged to implement a stylesheet cascade.

Each emitter returns `source`, declared sibling `files`, `exports`, `frontend`
provenance and its precise scope. Keep the generated files together. The
`@ink/web-compiler` API admits selector, stylesheet-candidates, component-values
or custom-properties output through a caller-supplied Ink compiler; source-format
output uses `@ink/lowering-css`.

This is a development library. Full CSS, DOM/browser behavior, style resolution,
layout/paint, native hosts, source correspondence and arbitrary web application
acceptance remain unfinished. Selected finite cross-target checks do not close
those requirements.

`raiseUnicodeRanges(source)` or `raise(source, {context: "unicodeRange"})`
validates a Unicode font descriptor with the ordinary Ink kernel.
`emitUnicodeRangesInk(unit)` emits range and membership definitions; the compiler
API/CLI accepts `unicode-range` mode. This standalone descriptor entry does not
complete automatic stylesheet/font-face/host integration or font loading/layout.

Install this development library from `git+https://github.com/siliconjungle/ink-raising-css.git`. Internal dependencies use full Git commit pins. An npm registry release and complete web-platform support are not implied.

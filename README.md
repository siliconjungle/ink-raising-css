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
Property grammar, aliases, shorthand expansion, CSS-wide rollback and computed
values still need implementation. Parser acceptance alone does not validate a
property value. Unsupported at-rules/selectors fail explicitly.

Each emitter returns `source`, declared sibling `files`, `exports`, `frontend`
provenance and its precise scope. Keep the generated files together. The
`@ink/web-compiler` API admits selector or stylesheet-candidates output through a
caller-supplied Ink compiler; source-format output uses `@ink/lowering-css`.

This is a development library. Full CSS, DOM/browser behavior, style resolution,
layout/paint, native hosts, source correspondence and arbitrary web application
acceptance remain unfinished. Selected finite cross-target checks do not close
those requirements.

Install this development library from `git+https://github.com/siliconjungle/ink-raising-css.git`. Internal dependencies use full Git commit pins. An npm registry release and complete web-platform support are not implied.

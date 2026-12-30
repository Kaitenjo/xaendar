# Interop

A library of components built by Xaendar and used from the other frameworks, as an application installs it. CI runs it.

- `library`: a workspace with one library, `@acme/ui`, built with its wrappers (`wrappers` in `xaendar.json`): a component
  with a required input, slots, an event and a method, one whose first render needs its inputs, two with a model a form
  binds, a field of a form disabled by its attribute, a group listening to its options, a generic one.
- `angular`, `vue`: an application each, using every kind of binding of the wrappers. `errors.component.ts`, `Errors.vue`
  and `Tags.vue` hold what the compiler of the framework has to refuse.
- `verify.mjs` builds the library with the packages of `dist/@xaendar`, installs each application from its lockfile, and
  checks its types, the HTML of its server, what its bundle leaves out of Xaendar and its bindings in happy-dom.

```bash
npm run build:projects           # the packages, first and after each change of theirs
npm run test:interop             # both applications
node interop/verify.mjs vue      # one
```

To try a new version of a framework, change the `package.json` of its application and run
`npm install --package-lock-only --ignore-scripts` there.

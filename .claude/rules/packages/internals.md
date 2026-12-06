---
paths:
  - "packages/internals/**"
---

# @xaendar/internals

The logic several packages must apply alike, written once. A peerDependency of every package using it (pinned to the release, like the other peers), so an application has one copy and never declares it. Not a public API: no page on the site, no stability across versions; applications import `@xaendar/common`, never this package. No `@xaendar/*` dependency.

A check or a rule two packages apply (the compiler and the runtime, the client and the server) is written here once, each package keeping only the code reading its own sources; never a copy in each. So:

- unsafe bindings (`describeUnsafeAttribute`, `describeUnsafeElementAttribute`) give the reasons both the compiler reports (`Binding x …`) and core throws for `@HostAttribute`, so template and host attributes agree; the attributes they read (`attributeName`, `http-equiv`) are found in any case on an element listing its attributes (`getAttributeNames`), as the server DOM keeps names as written while the browser's parser normalizes them; likewise the host directive rules (`describeDuplicateHostDirective`, `describeInputExposure`, `describeEventExposure`: rules, order and messages);
- `acceptsShadowRoot` is mirrored by the type `ShadowHostTagName` of core: change both together;
- `DEV_SOURCE`/`isSameSource` let a class replace the registered one only for the same file, which build-tools writes.
- `splitClasses` and `parseStyleDeclarations` run in linear time (a `Set`/`Map` past `LINEAR_LOOKUP_LIMIT` items): their texts may come from users, and core's class opinions go through `splitClasses`.

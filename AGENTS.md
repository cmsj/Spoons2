# AGENTS.md

This repository holds Spoons (plugins) for Hammerspoon 2, a macOS automation app scripted in JavaScript, plus tooling that lints them and generates their README and docs.

Before working on a Spoon or the tooling, read the skill in [`.agents/skills/hammerspoon2-spoons/SKILL.md`](.agents/skills/hammerspoon2-spoons/SKILL.md). It points to the Hammerspoon 2 Spoons guide, which explains how Spoons work, and describes the conventions this repository's tooling expects on top of it.

The short version:

- Each Spoon is a `Name.spoon2` directory with a `spoon.json` and an `init.js`, plus an `init.d.ts` built by `npm run build`. A Spoon written in TypeScript has an `init.ts`, and its `init.js` is built from it: edit `init.ts`, never its `init.js`. `Example.spoon2` shows the expected layout, and `TypeScriptExample.spoon2` the layout of one written in TypeScript. If they've been deleted, the template's copies are at https://github.com/Hammerspoon/Spoons2Template/tree/main/Example.spoon2 and https://github.com/Hammerspoon/Spoons2Template/tree/main/TypeScriptExample.spoon2.
- `init.js` starts with a `/** */` overview comment with an `@example`, and every export has its own `/** */` comment. The README and docs are generated from them.
- After changing a Spoon, bump its `version`, then run `npm run build`, `npm run lint`, `npm run typecheck` and `npm run readme`, and commit the files `npm run build` changed.
- Check every `hs.*` API you use against `types/hammerspoon.d.ts` (`npm run types` downloads it). Hammerspoon 2's API is not Hammerspoon 1's.

# Tasks

## 1. Theme logic and pre-paint

- [x] 1.1 Add `src/renderer/src/theme.ts` (parse, resolve, attribute, load/save, apply) with `theme.test.ts` covering default System, unrecognised values, overrides, persistence and storage failures; verify with `npm test`
- [x] 1.2 Add `src/renderer/public/theme-init.js`, load it in `<head>` of `index.html`, and add a parity test that runs the script against fake storage/document; verify with `npm test` and that `electron-vite build` copies it to `out/renderer/`

## 2. Styles and control

- [x] 2.1 Convert colour tokens in `styles.css` to `light-dark()` pairs with `color-scheme` switched by `data-theme`; verify with a test that no `prefers-color-scheme` block remains and that both `data-theme` overrides exist
- [x] 2.2 Add `components/ThemeControl.tsx` (radiogroup, OS hint under System, applies and saves on change) and render it at the bottom of the sidebar in `App.tsx`, with sticky sidebar CSS; verify with `npm run typecheck`

## 3. Integration

- [x] 3.1 Run `openspec validate t028-theme-toggle --strict`, `npm test` and `npm run typecheck`, and confirm all pass

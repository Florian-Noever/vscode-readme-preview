# vscode-readme-preview

Records the README preview GIF of a VS Code extension. A short scenario drives a real, isolated VS Code, with a visible pointer, key caps for shortcuts and cuts for window reloads. ffmpeg turns the screencast into a small looping GIF.

![Branch Compare Decorations preview, recorded with vscode-readme-preview](https://raw.githubusercontent.com/Florian-Noever/branch-compare-decorations/main/.github/preview/preview.gif)

---

## ✨ How it works

1. **Packs** the extension with the repository's own `@vscode/vsce`, the way its release does.
2. **Installs** it, with its `extensionDependencies`, into a VS Code that has its own user data and extensions folders. Your VS Code and your profile stay untouched.
3. **Builds the demo** the scenario describes in a neutral folder (`C:\Demo\<extension>` on Windows), with git isolated from your identity, signing and hooks.
4. **Records**: opens the demo, attaches through the Chrome DevTools Protocol, fixes the window at 1100×700 and runs the scenario. Setup before `startRecording()` stays out of the GIF.
5. **Encodes** with ffmpeg: one palette for the whole GIF, only the changed rectangle per frame, the real duration of every frame, and an endless loop.

---

## 🧠 Requirements

- Node.js 22.18 or later: scenario files are TypeScript that Node.js runs as it is
- VS Code: the installed one, or a version the recorder downloads (`--vscode stable`)
- ffmpeg on the PATH (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, `apt install ffmpeg`), or `FFMPEG` set to it
- `@vscode/vsce` in the extension's devDependencies

---

## 🧰 Setup in an extension repository

The tool is not on npm. Install the tarball of a [release](https://github.com/Florian-Noever/vscode-readme-preview/releases):

```bash
npm install --save-dev https://github.com/Florian-Noever/vscode-readme-preview/releases/download/v1.0.0/vscode-readme-preview-1.0.0.tgz
```

Add a script to `package.json`:

```json
"scripts": {
    "preview": "vscode-readme-preview record"
}
```

Describe the preview in `.github/preview/scenario.mts`:

```ts
import { defineScenario } from 'vscode-readme-preview';

export default defineScenario({
    prepare({ demo, git, writeFiles }) {
        writeFiles(demo, { 'README.md': '# Demo\n' });
        git(demo, 'init', '-q');
        return demo;
    },
    async run(vs) {
        await vs.startRecording();
        await vs.wait(1000);
        await vs.runCommand('base branch', 'Set Base Branch');
        await vs.click(vs.quickPickItem('origin/main'), { anchor: 'left', offsetX: 60 });
        await vs.wait(2000);
        await vs.stopRecording();
    }
});
```

Run `npm run preview`. It writes `.github/preview/preview.gif`; link it at the top of the README:

```markdown
![What the preview shows](./.github/preview/preview.gif)
```

vsce rewrites the relative link to the GitHub repository for the Marketplace. Keep `.github/**` out of the VSIX through `.vscodeignore`, or a `files` list in `package.json` that does not name it.

---

## 🎬 Scenarios

A scenario file exports `defineScenario({ ... })` as its default:

| Field | Purpose |
| --- | --- |
| `prepare(context)` | Builds the demo below `context.demo` and returns the folder or `.code-workspace` file to open |
| `run(vs, context)` | Drives VS Code; starts and stops the recording itself |
| `extensions` | Marketplace extensions to install as well; `extensionDependencies` are installed anyway |
| `settings` | User settings on top of the recorder's (dark theme, no minimap, no AI features, no update prompts, …) |
| `viewport` | Size of the recorded window, default `{ width: 1100, height: 700 }` |
| `packDependencies` | Pack production dependencies into the VSIX; leave it false for a bundled extension |

The context has `repository` (the extension's folder), `demo` (an empty folder owned by the recorder), `git` (`git(cwd, ...args)` with the recorder's configuration), `writeFiles(root, { path: content })` and, in `run`, `target` (what VS Code opened).

Node.js runs the scenario by stripping its types, so stick to [erasable syntax](https://nodejs.org/api/typescript.html#type-stripping): `import type` for types, no enums, namespaces or parameter properties. The `.mts` extension makes it an ES module whatever the repository's `package.json` says.

### The driver

| Member | What it does |
| --- | --- |
| `startRecording()`, `stopRecording()` | Keep screencast frames in between; the last frame stays a moment before the GIF loops |
| `wait(ms)` | Pause |
| `move(target)`, `hover(target)`, `click(target)` | Glide the pointer to a locator or `{ x, y }` (and click, with a ripple). Options: `anchor: 'left'`, `offsetX`, `offsetY`, `duration`, `settle`, `button` |
| `press(shortcut)`, `showKeys(shortcut)` | Press a shortcut such as `Control+Shift+P`, shown as key caps unless `{ show: false }` |
| `type(text)`, `typeInto(field, text)` | Type into the focused element, or focus a field first (needed in webviews) |
| `runCommand(query, label)` | Command palette: type `query`, run the entry whose label contains `label` |
| `openFile(path)` | Quick Open a workspace file, for the setup before recording |
| `quickInput()`, `quickPickItem(text)` | The quick input and its rows |
| `treeItem(name, scope)`, `explorerItem(name)`, `statusBarItem(text)` | Rows of lists and trees, Explorer rows, status bar entries |
| `webview()` | The content of the visible webview, e.g. a custom editor |
| `markDocument()`, `waitForReload()`, `resumeAfterReload()`, `cut(work)` | Get through a window reload and leave it out of the GIF |
| `checkpoint(name)`, `snapshot(file)` | Screenshots while working on a scenario |
| `page`, `cdp` | Playwright's page and a DevTools session, for everything else |

A window reload, e.g. after opening another workspace:

```ts
await vs.markDocument();
await vs.press('Enter');
await vs.waitForReload();
await vs.cut(async () => {
    await vs.resumeAfterReload();
    await vs.statusBarItem('Focus:').waitFor();
}, { lead: 250 });
```

---

## ⌨️ Command line

```text
vscode-readme-preview record [options]
```

| Option | Default | Effect |
| --- | --- | --- |
| `--scenario <file>` | `.github/preview/scenario.mts` | Scenario file |
| `--out <file>` | `.github/preview/preview.gif` | GIF to write |
| `--vscode <which>` | `auto` | `auto` (installed, else the latest stable), `installed`, an executable, or `stable`, `insiders` or a version such as `1.106.0`, downloaded into `.vscode-test`. `VSCODE_EXECUTABLE` sets the default |
| `--demo-root <dir>` | `C:\Demo` on Windows, a temp folder elsewhere | Where the demo is built. Its paths show up in tooltips, so keep it neutral |
| `--reuse-vsix` | off | Install the VSIX of the previous run instead of packing again |
| `--keep` | off | Keep the frames, the isolated profile and VS Code's output |
| `--checkpoints` | off | Save a screenshot at every `vs.checkpoint(name)`; implies `--keep` |

---

## 💡 Tips

- Do the setup (opening files, staging changes, collapsing trees) before `startRecording()`, with `{ show: false }` where a helper would show key caps.
- Locators wait for their element, so `await vs.quickPickItem('…').waitFor()` is the way to wait for UI.
- Notifications an extension shows end up in the GIF. That is usually right; settings can turn off other noise.
- In Windows Sandbox and other elevated sessions, VS Code adds "[Administrator]" to its title. The recorder leaves it out of the title bar.
- If a run fails, the error names the folder with a screenshot of the moment and VS Code's output.

---

## 🛠️ Development

```bash
npm ci
npm run check   # types and lint
npm test        # unit tests; the encoder test runs where ffmpeg is installed
npm run build   # dist/
```

To release, bump the version with `npm version x.y.z --no-git-tag-version` and publish a GitHub release `vx.y.z` from a commit whose CI is green. The publish workflow checks, tests and packs the tag and attaches the tarball to the release. It is not published to npm.

---

## 📜 License

Licensed under the [MIT License](./LICENSE).

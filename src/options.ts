import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

/** Where a repository keeps its scenario and its preview. */
export const DEFAULT_SCENARIO = '.github/preview/scenario.mts';
export const DEFAULT_OUTPUT = '.github/preview/preview.gif';

/** The options of `vscode-readme-preview record`. */
export interface RecordCommand {
    readonly kind: 'record';
    /** Scenario file, relative to the repository. */
    readonly scenario: string;
    /** GIF to write, relative to the repository. */
    readonly output: string;
    /** `auto`, `installed`, an executable, or `stable`, `insiders` or a version to download. */
    readonly vscode: string;
    /** Folder the demos are built in. */
    readonly demoRoot: string;
    readonly reuseVsix: boolean;
    readonly keep: boolean;
    readonly checkpoints: boolean;
}

export type Command = RecordCommand | { readonly kind: 'help' } | { readonly kind: 'version' };

export const HELP = `Usage: vscode-readme-preview record [options]

Records the README preview of the VS Code extension in the current folder: packs it, installs it
into an isolated VS Code, builds the scenario's demo, runs the scenario and writes a looping GIF.

Options:
  --scenario <file>   Scenario file (default: ${DEFAULT_SCENARIO})
  --out <file>        GIF to write (default: ${DEFAULT_OUTPUT})
  --vscode <which>    auto (default), installed, an executable, or stable, insiders or a
                      version such as 1.106.0 to download into .vscode-test.
                      VSCODE_EXECUTABLE sets the default.
  --demo-root <dir>   Folder the demo is built in (default: C:\\Demo on Windows, a temp folder
                      elsewhere). Its paths can show up in tooltips, so keep it neutral.
  --reuse-vsix        Install the VSIX packed by the previous run instead of packing again
  --keep              Keep the frames, the isolated profile and VS Code's output
  --checkpoints       Save a screenshot at every vs.checkpoint(name) of the scenario (implies --keep)
  -h, --help          Show this help
  -v, --version       Show the version

Needs ffmpeg on the PATH (or FFMPEG set to it), and @vscode/vsce in the extension's devDependencies.
`;

/** The default demo root: short and neutral, because its paths show up in hovers and quick picks. */
export function defaultDemoRoot(platform: NodeJS.Platform): string {
    return platform === 'win32' ? 'C:\\Demo' : path.join(tmpdir(), 'vscode-readme-preview-demo');
}

/** Parses the command line; throws on unknown commands or options. */
export function parseCommandLine(args: readonly string[], environment: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): Command {
    const { values, positionals } = parseArgs({
        args: [...args],
        allowPositionals: true,
        strict: true,
        options: {
            'scenario': { type: 'string' },
            'out': { type: 'string' },
            'vscode': { type: 'string' },
            'demo-root': { type: 'string' },
            'reuse-vsix': { type: 'boolean' },
            'keep': { type: 'boolean' },
            'checkpoints': { type: 'boolean' },
            'help': { type: 'boolean', short: 'h' },
            'version': { type: 'boolean', short: 'v' }
        }
    });
    if (values.help === true) {
        return { kind: 'help' };
    }
    if (values.version === true) {
        return { kind: 'version' };
    }
    if (positionals.length > 1 || (positionals[0] ?? 'record') !== 'record') {
        throw new Error(`Unknown command: ${positionals.join(' ')}. Run vscode-readme-preview --help.`);
    }
    const configured = environment.VSCODE_EXECUTABLE;
    const checkpoints = values.checkpoints === true;
    return {
        kind: 'record',
        scenario: values.scenario ?? DEFAULT_SCENARIO,
        output: values.out ?? DEFAULT_OUTPUT,
        vscode: values.vscode ?? (configured !== undefined && configured !== '' ? configured : 'auto'),
        demoRoot: values['demo-root'] ?? defaultDemoRoot(platform),
        reuseVsix: values['reuse-vsix'] === true,
        keep: values.keep === true || checkpoints,
        checkpoints
    };
}

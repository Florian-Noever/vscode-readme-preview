import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { isolatedGit, ownedDirectory, writeFiles } from './demo.js';
import { DEFAULT_VIEWPORT } from './driver.js';
import { encodeGif, findFfmpeg } from './encode.js';
import { run } from './process.js';
import { planFrames, Recording } from './recording.js';
import { BASE_SETTINGS } from './settings.js';
import { IsolatedVSCode, resolveVSCode } from './vscode.js';

import type { Driver } from './driver.js';
import type { GifResult } from './encode.js';
import type { Scenario, ScenarioContext } from './scenario.js';

/** What `record` needs. */
export interface RecordOptions {
    /** The extension's repository; its package.json is packed. */
    readonly repository: string;
    readonly scenario: Scenario;
    /** The GIF to write. */
    readonly output: string;
    /** `auto`, `installed`, an executable, or `stable`, `insiders` or a version to download. */
    readonly vscode: string;
    /** Folder the demo is built in, as `<demoRoot>/<extension name>`. */
    readonly demoRoot: string;
    /** Install the VSIX packed by the previous run instead of packing again. */
    readonly reuseVsix: boolean;
    /** Keep the frames, the isolated profile and VS Code's output. */
    readonly keep: boolean;
    /** Save the scenario's `vs.checkpoint(name)` screenshots. */
    readonly checkpoints: boolean;
    readonly log: (message: string) => void;
}

interface Manifest {
    readonly name: string;
    readonly extensionDependencies: readonly string[];
}

function readManifest(repository: string): Manifest {
    const file = path.join(repository, 'package.json');
    if (!existsSync(file)) {
        throw new Error(`${repository} has no package.json. Run the recorder in the extension's folder.`);
    }
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as { name?: unknown; extensionDependencies?: unknown };
    if (typeof manifest.name !== 'string' || manifest.name === '') {
        throw new Error(`${file} has no name.`);
    }
    const dependencies = Array.isArray(manifest.extensionDependencies) ? manifest.extensionDependencies.filter((id): id is string => typeof id === 'string') : [];
    return { name: manifest.name, extensionDependencies: dependencies };
}

/** Packs the extension with the repository's own vsce, so the VSIX is built the way its release builds it. */
function packExtension(repository: string, vsix: string, dependencies: boolean): void {
    const vsce = path.join(repository, 'node_modules', '@vscode', 'vsce', 'vsce');
    if (!existsSync(vsce)) {
        throw new Error('Packing the extension needs @vscode/vsce in its devDependencies (npm install --save-dev @vscode/vsce).');
    }
    run(process.execPath, [vsce, 'package', ...(dependencies ? [] : ['--no-dependencies']), '--out', vsix], { cwd: repository });
}

/**
 * Records a scenario: packs the extension, installs it with its extensionDependencies into an
 * isolated VS Code, builds the demo, runs the scenario and encodes what it recorded.
 */
export async function record(options: RecordOptions): Promise<GifResult> {
    const { log, scenario } = options;
    const manifest = readManifest(options.repository);
    // Missing ffmpeg should fail now, not after the whole recording
    const ffmpeg = findFfmpeg();
    const work = ownedDirectory(path.join(tmpdir(), `vscode-readme-preview-${manifest.name}`));
    const frames = path.join(work, 'frames');
    mkdirSync(frames);
    const checkpoints = options.checkpoints ? path.join(work, 'checkpoints') : undefined;
    if (checkpoints !== undefined) {
        mkdirSync(checkpoints);
    }

    const vsix = path.join(tmpdir(), `vscode-readme-preview-${manifest.name}.vsix`);
    if (!options.reuseVsix || !existsSync(vsix)) {
        log('Packing the extension…');
        packExtension(options.repository, vsix, scenario.packDependencies === true);
    }
    const vscode = new IsolatedVSCode(await resolveVSCode(options.vscode, path.join(options.repository, '.vscode-test'), log), work);
    const marketplace = manifest.extensionDependencies.filter(id => !id.startsWith('vscode.'));
    vscode.install([vsix, ...marketplace, ...(scenario.extensions ?? [])], log);
    vscode.configure({ ...BASE_SETTINGS, ...scenario.settings });

    const { git, environment } = isolatedGit(path.join(work, 'gitconfig'));
    const demo = ownedDirectory(path.join(options.demoRoot, manifest.name));
    const context: ScenarioContext = { repository: options.repository, demo, git, writeFiles };
    log(`Building the demo in ${demo}…`);
    const target = await scenario.prepare(context);

    log('Launching VS Code…');
    const recording = new Recording(frames);
    let driver: Driver | undefined;
    try {
        driver = await vscode.launch(target, { recording, environment, viewport: scenario.viewport ?? DEFAULT_VIEWPORT, checkpoints });
        await scenario.run(driver, { ...context, target });
    } catch (error) {
        await driver?.snapshot(path.join(work, 'failure.png')).catch(() => undefined);
        writeFileSync(path.join(work, 'vscode-output.log'), vscode.output);
        throw new Error(`The scenario failed. A screenshot and VS Code's output are in ${work}.`, { cause: error });
    } finally {
        await vscode.close();
    }

    const result = encodeGif(planFrames(recording.frames, recording.cuts), path.resolve(options.repository, options.output), work, ffmpeg);
    if (!options.keep) {
        rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
    return result;
}

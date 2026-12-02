import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { chromium } from 'playwright-core';

import { Driver } from './driver.js';
import { cleanEnvironment, delay, run, waitFor } from './process.js';

import type { DriverOptions } from './driver.js';
import type { ChildProcess } from 'node:child_process';
import type { Browser } from 'playwright-core';

/** Where VS Code installs itself for one user or for all users, by platform. */
export function installedVSCodeCandidates(environment: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
    switch (platform) {
        case 'win32':
            return [
                path.join(environment.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe'),
                path.join(environment.ProgramFiles ?? 'C:\\Program Files', 'Microsoft VS Code', 'Code.exe')
            ];
        case 'darwin':
            return ['/Applications/Visual Studio Code.app/Contents/MacOS/Electron'];
        default:
            return ['/usr/share/code/code', '/usr/lib/code/code', '/snap/code/current/usr/share/code/code'];
    }
}

/**
 * The `cli.js` that `bin/code` runs with ELECTRON_RUN_AS_NODE, in the flat layout and in the
 * versioned one (`<install>/<commit>/resources/...`) that Windows installs use.
 */
export function findCliScript(executable: string): string {
    const directory = path.dirname(executable);
    const launcher = path.join(directory, 'bin', 'code.cmd');
    if (existsSync(launcher)) {
        const match = /%~dp0\.\.\\([^"]*cli\.js)/.exec(readFileSync(launcher, 'utf8'));
        if (match?.[1] !== undefined) {
            // The launcher's path uses backslashes, which are no separators to path.join outside Windows
            return path.join(directory, ...match[1].split('\\'));
        }
    }
    const candidates = [
        path.join(directory, 'resources', 'app', 'out', 'cli.js'),
        path.join(directory, '..', 'Resources', 'app', 'out', 'cli.js'),
        ...readdirSync(directory).map(entry => path.join(directory, entry, 'resources', 'app', 'out', 'cli.js'))
    ];
    const script = candidates.find(candidate => existsSync(candidate));
    if (script === undefined) {
        throw new Error(`Cannot find the VS Code CLI next to ${executable}.`);
    }
    return script;
}

/**
 * The VS Code to record with. `spec` is `auto` (the installed one, else the latest stable
 * download), `installed`, an executable path, or `stable`, `insiders` or a version such as
 * `1.106.0` to download into `cachePath`.
 */
export async function resolveVSCode(spec: string, cachePath: string, log: (message: string) => void): Promise<string> {
    const installed = (): string | undefined => installedVSCodeCandidates(process.env, process.platform).find(candidate => existsSync(candidate));
    if (spec === 'auto' || spec === 'installed') {
        const found = installed();
        if (found !== undefined) {
            return found;
        }
        if (spec === 'installed') {
            throw new Error('VS Code is not installed in its usual place. Pass --vscode with its executable, or a version to download such as --vscode stable.');
        }
    } else if (existsSync(spec)) {
        return spec;
    } else if (!/^(stable|insiders|\d+\.\d+\.\d+)$/.test(spec)) {
        throw new Error(`--vscode ${spec} is neither an executable nor stable, insiders or a version such as 1.106.0.`);
    }
    const version = spec === 'auto' ? 'stable' : spec;
    log(`Downloading VS Code ${version} into ${cachePath}…`);
    const { downloadAndUnzipVSCode } = await import('@vscode/test-electron');
    return downloadAndUnzipVSCode({ version, cachePath });
}

/** How a launched VS Code is driven, besides what the driver needs. */
export interface LaunchOptions extends DriverOptions {
    /** Extra environment variables of the VS Code process, e.g. the isolated git configuration. */
    readonly environment: Readonly<Record<string, string>>;
}

/** A VS Code with its own user data and extensions folders, so the user's own VS Code and profile stay untouched. */
export class IsolatedVSCode {
    /** The last 200 kB of what VS Code printed, for a failing run. */
    public output = '';
    private readonly userData: string;
    private readonly extensions: string;
    private child: ChildProcess | undefined;
    private browser: Browser | undefined;

    public constructor(private readonly executable: string, workDirectory: string) {
        this.userData = path.join(workDirectory, 'user-data');
        this.extensions = path.join(workDirectory, 'extensions');
    }

    /** Installs VSIX files or Marketplace extension ids. */
    public install(extensions: readonly string[], log: (message: string) => void): void {
        for (const extension of extensions) {
            log(`Installing ${path.basename(extension)}…`);
            run(this.executable, [findCliScript(this.executable), `--user-data-dir=${this.userData}`, `--extensions-dir=${this.extensions}`, '--install-extension', extension, '--force'], {
                env: cleanEnvironment({ ELECTRON_RUN_AS_NODE: '1' })
            });
        }
    }

    /** Writes the user settings. */
    public configure(settings: Readonly<Record<string, unknown>>): void {
        const folder = path.join(this.userData, 'User');
        mkdirSync(folder, { recursive: true });
        writeFileSync(path.join(folder, 'settings.json'), JSON.stringify(settings, null, 4) + '\n');
    }

    /** Opens `target`, a folder or a `.code-workspace` file, and attaches to the workbench window. */
    public async launch(target: string, options: LaunchOptions): Promise<Driver> {
        const args = [
            target,
            `--user-data-dir=${this.userData}`,
            `--extensions-dir=${this.extensions}`,
            '--remote-debugging-port=0',
            '--remote-debugging-address=127.0.0.1',
            '--skip-welcome',
            '--skip-release-notes',
            '--disable-updates',
            '--disable-workspace-trust',
            '--locale=en',
            '--new-window',
            // Keep painting while other windows cover this one, or the screencast stalls
            '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows',
            '--disable-features=CalculateNativeWinOcclusion',
            // Linux CI users cannot start Chromium's setuid or namespace sandbox
            ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu-sandbox'] : [])
        ];
        const child = spawn(this.executable, args, { env: cleanEnvironment(options.environment), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false });
        this.child = child;
        const capture = (bytes: Buffer): void => {
            this.output = (this.output + bytes.toString()).slice(-200_000);
        };
        child.stdout.on('data', capture);
        child.stderr.on('data', capture);

        const portFile = path.join(this.userData, 'DevToolsActivePort');
        const port = await waitFor('the DevTools port of VS Code', () => {
            const announced = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(this.output)?.[1];
            if (announced !== undefined) {
                return announced;
            }
            const written = existsSync(portFile) ? readFileSync(portFile, 'utf8').split('\n')[0]?.trim() : undefined;
            return written === '' ? undefined : written;
        });
        const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
        this.browser = browser;
        const page = await waitFor('the workbench window', () => browser.contexts().flatMap(context => context.pages()).find(candidate => candidate.url().includes('workbench')));
        const driver = new Driver(page, await page.context().newCDPSession(page), options);
        await driver.prepareWindow();
        return driver;
    }

    /** Disconnects and ends VS Code with every process it started. */
    public async close(): Promise<void> {
        await this.browser?.close().catch(() => undefined);
        const child = this.child;
        if (child?.pid !== undefined && child.exitCode === null) {
            if (process.platform === 'win32') {
                spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
            } else {
                child.kill('SIGKILL');
            }
        }
        await delay(1500);
    }
}

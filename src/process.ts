import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import type { SpawnSyncOptionsWithStringEncoding } from 'node:child_process';

export { delay };

/** What a `waitFor` probe returns until it has a result. */
type Pending<T> = T | false | null | undefined;

/** The environment without the variables a parent VS Code sets, which would make Code.exe start as Node.js or as its CLI. */
export function cleanEnvironment(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
    const environment: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
        if (!key.startsWith('VSCODE_') && !key.startsWith('ELECTRON_')) {
            environment[key] = value;
        }
    }
    return { ...environment, ...extra };
}

/** Runs a command to completion and returns its standard output, or throws with both of its outputs. */
export function run(command: string, args: readonly string[], options: Omit<SpawnSyncOptionsWithStringEncoding, 'encoding'> = {}): string {
    const result = spawnSync(command, args, { windowsHide: true, maxBuffer: 256 * 1024 * 1024, ...options, encoding: 'utf8' });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error(`${path.basename(command)} ${args.join(' ')} failed with exit code ${String(result.status)}:\n${result.stdout}${result.stderr}`);
    }
    return result.stdout;
}

/** Polls `probe` every 100 ms until it returns a result, for at most `timeout` milliseconds. */
export async function waitFor<T>(label: string, probe: () => Pending<T> | Promise<Pending<T>>, timeout = 60_000): Promise<T> {
    const deadline = Date.now() + timeout;
    for (;;) {
        const value = await probe();
        if (value !== undefined && value !== null && value !== false) {
            return value;
        }
        if (Date.now() >= deadline) {
            throw new Error(`Timed out waiting for ${label}.`);
        }
        await delay(100);
    }
}

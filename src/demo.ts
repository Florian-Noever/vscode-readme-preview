import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { cleanEnvironment, run } from './process.js';

/** Marks a folder the recorder created, so that a later run may clear it. */
const MARKER = '.readme-preview';

/** Runs git in `cwd` with the recorder's own configuration and returns its output. */
export type Git = (cwd: string, ...args: string[]) => string;

/** Identity, no signing, LF and `main`: commits that look the same on every machine. */
const GIT_CONFIG = [
    '[user]',
    '\tname = Demo',
    '\temail = demo@example.com',
    '[commit]',
    '\tgpgsign = false',
    '[tag]',
    '\tgpgsign = false',
    '[core]',
    '\tautocrlf = false',
    '[init]',
    '\tdefaultBranch = main',
    '[advice]',
    '\tdetachedHead = false',
    ''
].join('\n');

/** Clears and recreates `directory`, refusing to clear a folder that the recorder did not create. */
export function ownedDirectory(directory: string): string {
    if (existsSync(directory)) {
        const entries = readdirSync(directory);
        if (entries.length > 0 && !entries.includes(MARKER)) {
            throw new Error(`Refusing to clear ${directory}: it was not created by vscode-readme-preview.`);
        }
        rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
    mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, MARKER), 'Created by vscode-readme-preview; cleared on its next run.\n');
    return directory;
}

/** Writes `{ 'relative/path': content }` below `root`, creating folders as needed. */
export function writeFiles(root: string, files: Readonly<Record<string, string | Uint8Array>>): void {
    for (const [relative, content] of Object.entries(files)) {
        const file = path.join(root, relative);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, content);
    }
}

/**
 * A git that ignores the user's global and system configuration (identity, signing, hooks, line
 * endings), and the environment variables that give the recorded VS Code the same configuration.
 */
export function isolatedGit(configFile: string): { readonly git: Git; readonly environment: Readonly<Record<string, string>> } {
    writeFileSync(configFile, GIT_CONFIG);
    const environment = { GIT_CONFIG_GLOBAL: configFile, GIT_CONFIG_NOSYSTEM: '1' };
    return {
        git: (cwd, ...args) => run('git', args, { cwd, env: cleanEnvironment(environment) }),
        environment
    };
}

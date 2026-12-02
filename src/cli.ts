#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { HELP, parseCommandLine } from './options.js';
import { record } from './record.js';
import { loadScenario } from './scenario.js';

function log(message: string): void {
    process.stdout.write(`[vscode-readme-preview] ${message}\n`);
}

/** An error's message, then the stack of every error that caused it, e.g. the scenario line that failed. */
function describe(error: unknown): string {
    const lines: string[] = [];
    let current: unknown = error;
    while (current !== undefined && lines.length < 10) {
        if (current instanceof Error) {
            lines.push(lines.length === 0 ? current.message : (current.stack ?? current.message));
            current = current.cause;
        } else {
            lines.push(typeof current === 'string' ? current : JSON.stringify(current));
            current = undefined;
        }
    }
    return lines.join('\nCaused by: ');
}

async function main(): Promise<number> {
    const command = parseCommandLine(process.argv.slice(2));
    switch (command.kind) {
        case 'help':
            process.stdout.write(HELP);
            return 0;
        case 'version': {
            const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
            process.stdout.write(`${manifest.version}\n`);
            return 0;
        }
        case 'record': {
            const repository = process.cwd();
            const scenario = await loadScenario(path.resolve(repository, command.scenario));
            const result = await record({ ...command, repository, scenario, log });
            log(`Wrote ${path.relative(repository, result.file)}: ${result.frames} frames, ${result.seconds.toFixed(1)} s, ${(result.bytes / 1024 / 1024).toFixed(2)} MB`);
            return 0;
        }
    }
}

main().then(code => {
    process.exitCode = code;
}, (error: unknown) => {
    process.stderr.write(`[vscode-readme-preview] ${describe(error)}\n`);
    process.exitCode = 1;
});

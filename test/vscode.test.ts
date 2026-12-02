import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { writeFiles } from '../src/demo.js';
import { findCliScript, installedVSCodeCandidates } from '../src/vscode.js';

const scratch = (): string => mkdtempSync(path.join(tmpdir(), 'vscode-readme-preview-test-'));

describe('findCliScript', () => {
    it('follows bin/code.cmd to the versioned layout of a Windows install', () => {
        const install = scratch();
        writeFiles(install, {
            'bin/code.cmd': '@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0..\\Code.exe" "%~dp0..\\661626d0e7\\resources\\app\\out\\cli.js" %*\r\n',
            '661626d0e7/resources/app/out/cli.js': ''
        });
        expect(findCliScript(path.join(install, 'Code.exe'))).toBe(path.join(install, '661626d0e7', 'resources', 'app', 'out', 'cli.js'));
    });

    it('finds the flat layout', () => {
        const install = scratch();
        writeFiles(install, { 'resources/app/out/cli.js': '' });
        expect(findCliScript(path.join(install, 'code'))).toBe(path.join(install, 'resources', 'app', 'out', 'cli.js'));
    });

    it('finds a versioned layout without a launcher', () => {
        const install = scratch();
        writeFiles(install, { 'fd90a6deb0/resources/app/out/cli.js': '' });
        expect(findCliScript(path.join(install, 'Code.exe'))).toBe(path.join(install, 'fd90a6deb0', 'resources', 'app', 'out', 'cli.js'));
    });

    it('says where it looked when there is no CLI', () => {
        const install = scratch();
        expect(() => findCliScript(path.join(install, 'Code.exe'))).toThrow(/Cannot find the VS Code CLI/);
    });
});

describe('installedVSCodeCandidates', () => {
    it('looks for a user and a system install on Windows', () => {
        expect(installedVSCodeCandidates({ LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', ProgramFiles: 'C:\\Program Files' }, 'win32')).toEqual([
            path.join('C:\\Users\\me\\AppData\\Local', 'Programs', 'Microsoft VS Code', 'Code.exe'),
            path.join('C:\\Program Files', 'Microsoft VS Code', 'Code.exe')
        ]);
    });

    it('looks in the app bundle on macOS', () => {
        expect(installedVSCodeCandidates({}, 'darwin')).toEqual(['/Applications/Visual Studio Code.app/Contents/MacOS/Electron']);
    });
});

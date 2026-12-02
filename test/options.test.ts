import { describe, expect, it } from 'vitest';

import { DEFAULT_OUTPUT, DEFAULT_SCENARIO, parseCommandLine } from '../src/options.js';

describe('parseCommandLine', () => {
    it('records with the defaults when nothing is given', () => {
        expect(parseCommandLine([], {}, 'win32')).toEqual({
            kind: 'record',
            scenario: DEFAULT_SCENARIO,
            output: DEFAULT_OUTPUT,
            vscode: 'auto',
            demoRoot: 'C:\\Demo',
            reuseVsix: false,
            keep: false,
            checkpoints: false
        });
    });

    it('takes every option', () => {
        const command = parseCommandLine(['record', '--scenario', 'preview.mts', '--out', 'docs/demo.gif', '--vscode', '1.106.0', '--demo-root', 'D:\\Demos', '--reuse-vsix', '--keep'], {}, 'win32');
        expect(command).toEqual({
            kind: 'record',
            scenario: 'preview.mts',
            output: 'docs/demo.gif',
            vscode: '1.106.0',
            demoRoot: 'D:\\Demos',
            reuseVsix: true,
            keep: true,
            checkpoints: false
        });
    });

    it('keeps the work folder when saving checkpoints', () => {
        expect(parseCommandLine(['--checkpoints'], {}, 'linux')).toMatchObject({ checkpoints: true, keep: true });
    });

    it('defaults --vscode to VSCODE_EXECUTABLE', () => {
        expect(parseCommandLine([], { VSCODE_EXECUTABLE: '/opt/code/code' }, 'linux')).toMatchObject({ vscode: '/opt/code/code' });
        expect(parseCommandLine([], { VSCODE_EXECUTABLE: '' }, 'linux')).toMatchObject({ vscode: 'auto' });
    });

    it('answers help and version', () => {
        expect(parseCommandLine(['--help'], {}, 'linux')).toEqual({ kind: 'help' });
        expect(parseCommandLine(['-v'], {}, 'linux')).toEqual({ kind: 'version' });
    });

    it('rejects unknown commands and options', () => {
        expect(() => parseCommandLine(['publish'], {}, 'linux')).toThrow(/Unknown command/);
        expect(() => parseCommandLine(['record', 'extra'], {}, 'linux')).toThrow(/Unknown command/);
        expect(() => parseCommandLine(['--fast'], {}, 'linux')).toThrow();
    });
});

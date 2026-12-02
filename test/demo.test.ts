import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { ownedDirectory, writeFiles } from '../src/demo.js';

const scratch = (): string => mkdtempSync(path.join(tmpdir(), 'vscode-readme-preview-test-'));

describe('ownedDirectory', () => {
    it('creates the folder with its marker', () => {
        const folder = path.join(scratch(), 'demo');
        expect(ownedDirectory(folder)).toBe(folder);
        expect(existsSync(path.join(folder, '.readme-preview'))).toBe(true);
    });

    it('clears a folder it created before', () => {
        const folder = ownedDirectory(path.join(scratch(), 'demo'));
        writeFileSync(path.join(folder, 'leftover.txt'), 'x');
        ownedDirectory(folder);
        expect(existsSync(path.join(folder, 'leftover.txt'))).toBe(false);
    });

    it('refuses to clear a folder it did not create', () => {
        const folder = path.join(scratch(), 'mine');
        mkdirSync(folder);
        writeFileSync(path.join(folder, 'important.txt'), 'keep me');
        expect(() => ownedDirectory(folder)).toThrow(/Refusing to clear/);
        expect(readFileSync(path.join(folder, 'important.txt'), 'utf8')).toBe('keep me');
    });

    it('takes over an empty folder', () => {
        const folder = path.join(scratch(), 'empty');
        mkdirSync(folder);
        expect(() => ownedDirectory(folder)).not.toThrow();
    });
});

describe('writeFiles', () => {
    it('writes nested files and creates their folders', () => {
        const root = scratch();
        writeFiles(root, { 'src/api/client.ts': 'export {};\n', 'README.md': '# Demo\n' });
        expect(readFileSync(path.join(root, 'src', 'api', 'client.ts'), 'utf8')).toBe('export {};\n');
        expect(readFileSync(path.join(root, 'README.md'), 'utf8')).toBe('# Demo\n');
    });
});

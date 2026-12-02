import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { defineScenario, loadScenario } from '../src/scenario.js';

const scenarioFile = (source: string): string => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'vscode-readme-preview-test-')), 'scenario.mjs');
    writeFileSync(file, source);
    return file;
};

describe('defineScenario', () => {
    it('returns the scenario as it is', () => {
        const scenario = { prepare: () => 'folder', run: async () => { /* nothing to do */ } };
        expect(defineScenario(scenario)).toBe(scenario);
    });
});

describe('loadScenario', () => {
    it('loads the default export of a scenario file', async () => {
        const scenario = await loadScenario(scenarioFile('export default { extensions: ["publisher.other"], prepare: () => "folder", run: async () => {} };\n'));
        expect(scenario.extensions).toEqual(['publisher.other']);
        expect(await scenario.prepare({ repository: '', demo: '', git: () => '', writeFiles: () => undefined })).toBe('folder');
    });

    it('says how a scenario file has to look when the default export is not a scenario', async () => {
        await expect(loadScenario(scenarioFile('export const prepare = () => "folder";\n'))).rejects.toThrow(/must export a scenario as its default/);
        await expect(loadScenario(scenarioFile('export default { prepare: () => "folder" };\n'))).rejects.toThrow(/must export a scenario as its default/);
    });
});

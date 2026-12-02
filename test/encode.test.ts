import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { encodeGif, findFfmpeg } from '../src/encode.js';
import { run } from '../src/process.js';

function availableFfmpeg(): string | undefined {
    try {
        return findFfmpeg();
    } catch {
        return undefined;
    }
}

const ffmpeg = availableFfmpeg();

describe('findFfmpeg', () => {
    it('prefers FFMPEG', () => {
        expect(findFfmpeg({ FFMPEG: '/opt/ffmpeg/bin/ffmpeg' })).toBe('/opt/ffmpeg/bin/ffmpeg');
    });
});

describe.skipIf(ffmpeg === undefined)('encodeGif', () => {
    it('writes a looping GIF with each frame\'s duration, from paths with spaces and quotes', () => {
        const binary = ffmpeg ?? 'ffmpeg';
        const folder = path.join(mkdtempSync(path.join(tmpdir(), 'vscode-readme-preview-test-')), 'it\'s a folder');
        mkdirSync(folder, { recursive: true });
        const red = path.join(folder, 'red.png');
        const blue = path.join(folder, 'blue.png');
        run(binary, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=32x24', '-frames:v', '1', red]);
        run(binary, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=32x24', '-frames:v', '1', blue]);

        const gif = path.join(folder, 'out', 'preview.gif');
        const result = encodeGif([{ file: red, duration: 500 }, { file: blue, duration: 1500 }], gif, folder, binary);

        expect(result).toMatchObject({ file: gif, frames: 2, seconds: 2 });
        const bytes = readFileSync(gif);
        expect(bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');
        expect(bytes.readUInt16LE(6)).toBe(32);
        expect(bytes.readUInt16LE(8)).toBe(24);
        expect(bytes.includes(Buffer.from('NETSCAPE2.0'))).toBe(true);
        expect(result.bytes).toBe(bytes.length);
    });
});

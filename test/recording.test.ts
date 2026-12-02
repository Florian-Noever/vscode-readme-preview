import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { planFrames, Recording } from '../src/recording.js';

const frame = (file: string, time: number): { file: string; time: number } => ({ file, time });
const timing = { frameMs: 50, holdMs: 100 };

describe('planFrames', () => {
    it('samples on a fixed grid and merges a frame that stays', () => {
        expect(planFrames([frame('a', 0), frame('b', 100)], [], timing)).toEqual([
            { file: 'a', duration: 100 },
            { file: 'b', duration: 150 }
        ]);
    });

    it('shows the latest frame at each grid point and skips the ones in between', () => {
        expect(planFrames([frame('a', 0), frame('b', 10), frame('c', 20), frame('d', 60)], [], timing)).toEqual([
            { file: 'a', duration: 50 },
            { file: 'c', duration: 50 },
            { file: 'd', duration: 100 }
        ]);
    });

    it('sorts frames that arrived out of order', () => {
        expect(planFrames([frame('b', 100), frame('a', 0)], [], timing)).toEqual([
            { file: 'a', duration: 100 },
            { file: 'b', duration: 150 }
        ]);
    });

    it('leaves out what a cut covers and closes the gap', () => {
        const frames = [frame('before', 0), frame('blank', 100), frame('loading', 200), frame('after', 300)];
        expect(planFrames(frames, [{ from: 80, to: 280 }], timing)).toEqual([
            { file: 'before', duration: 100 },
            { file: 'after', duration: 150 }
        ]);
    });

    it('shifts frames after several cuts by all of them', () => {
        const frames = [frame('a', 0), frame('x', 50), frame('b', 100), frame('y', 150), frame('c', 200)];
        const plan = planFrames(frames, [{ from: 50, to: 100 }, { from: 150, to: 200 }], timing);
        expect(plan).toEqual([
            { file: 'a', duration: 50 },
            { file: 'b', duration: 50 },
            { file: 'c', duration: 150 }
        ]);
    });

    it('holds the last frame for holdMs', () => {
        const plan = planFrames([frame('only', 0)], [], { frameMs: 70, holdMs: 2200 });
        expect(plan).toEqual([{ file: 'only', duration: 70 * 32 }]);
    });

    it('refuses an empty recording', () => {
        expect(() => planFrames([], [], timing)).toThrow(/Nothing was recorded/);
    });
});

describe('Recording', () => {
    it('stores frames as PNG files with their time since the start', () => {
        const directory = mkdtempSync(path.join(tmpdir(), 'vscode-readme-preview-test-'));
        const recording = new Recording(directory);
        recording.begin(1000);
        recording.add(Buffer.from('png bytes').toString('base64'), 1250);
        recording.add(Buffer.from('more').toString('base64'), 900);

        expect(recording.isActive).toBe(true);
        expect(recording.frames.map(entry => [path.basename(entry.file), entry.time])).toEqual([['00001.png', 250], ['00002.png', 0]]);
        expect(readFileSync(recording.frames[0]?.file ?? '', 'utf8')).toBe('png bytes');
        recording.cut(100, 300);
        expect(recording.cuts).toEqual([{ from: 100, to: 300 }]);
        recording.end();
        expect(recording.isActive).toBe(false);
    });
});

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { run } from './process.js';
import type { GifFrame } from './recording.js';

/** What `encodeGif` wrote. */
export interface GifResult {
    readonly file: string;
    readonly frames: number;
    readonly seconds: number;
    readonly bytes: number;
}

/** ffmpeg from the FFMPEG variable, the PATH, or WinGet's links folder, where `winget install Gyan.FFmpeg` puts it. */
export function findFfmpeg(environment: NodeJS.ProcessEnv = process.env): string {
    const configured = environment.FFMPEG;
    if (configured !== undefined && configured !== '') {
        return configured;
    }
    if (spawnSync('ffmpeg', ['-version'], { windowsHide: true, env: environment }).error === undefined) {
        return 'ffmpeg';
    }
    const winget = path.join(environment.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe');
    if (existsSync(winget)) {
        return winget;
    }
    throw new Error('ffmpeg was not found. Install it (winget install Gyan.FFmpeg, brew install ffmpeg, apt install ffmpeg) or set FFMPEG to its path.');
}

/** A path inside an ffconcat list: forward slashes, single-quoted. */
function quote(file: string): string {
    return `'${file.split(path.sep).join('/').replace(/'/g, '\'\\\'\'')}'`;
}

/**
 * Writes a looping GIF with one palette for the whole recording and, per frame, only the rectangle
 * that changed. Each frame keeps its own duration, so a still stretch costs a single frame.
 */
export function encodeGif(frames: readonly GifFrame[], file: string, workDirectory: string, ffmpeg = findFfmpeg()): GifResult {
    const last = frames.at(-1);
    if (last === undefined) {
        throw new Error('There are no frames to encode.');
    }
    const lines = ['ffconcat version 1.0'];
    for (const frame of frames) {
        lines.push(`file ${quote(frame.file)}`, `duration ${(frame.duration / 1000).toFixed(3)}`);
    }
    // The concat demuxer only applies a duration to a file that is followed by another one
    lines.push(`file ${quote(last.file)}`, '');
    const list = path.join(workDirectory, 'frames.ffconcat');
    writeFileSync(list, lines.join('\n'));
    mkdirSync(path.dirname(file), { recursive: true });
    run(ffmpeg, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'concat', '-safe', '0', '-i', list,
        '-filter_complex', '[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
        '-fps_mode', 'passthrough', '-loop', '0', file
    ]);
    const milliseconds = frames.reduce((sum, frame) => sum + frame.duration, 0);
    return { file, frames: frames.length, seconds: milliseconds / 1000, bytes: statSync(file).size };
}

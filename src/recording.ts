import { writeFileSync } from 'node:fs';
import path from 'node:path';

/** A screencast frame: its PNG file and when it appeared, in milliseconds since the recording started. */
export interface Frame {
    readonly file: string;
    readonly time: number;
}

/** A stretch of the recording, in milliseconds since it started, that the GIF leaves out. */
export interface Cut {
    readonly from: number;
    readonly to: number;
}

/** A frame of the GIF and how long it stays, in milliseconds. */
export interface GifFrame {
    readonly file: string;
    readonly duration: number;
}

/** The GIF's frame grid and how long its last frame stays before it loops. */
export interface Timing {
    readonly frameMs: number;
    readonly holdMs: number;
}

/** About 14 frames a second, a multiple of the 10 ms GIF delays can express, and a pause before the loop. */
export const DEFAULT_TIMING: Timing = { frameMs: 70, holdMs: 2200 };

/**
 * Samples the screencast on a fixed grid and merges the frames that stay, so a still stretch is
 * one long GIF frame. Leaves out what the cuts cover and closes their gaps. Cuts must not overlap.
 */
export function planFrames(frames: readonly Frame[], cuts: readonly Cut[], timing: Timing = DEFAULT_TIMING): GifFrame[] {
    const kept: Frame[] = [];
    for (const frame of [...frames].sort((a, b) => a.time - b.time)) {
        let shift = 0;
        let inside = false;
        for (const cut of cuts) {
            if (frame.time >= cut.from && frame.time < cut.to) {
                inside = true;
            } else if (frame.time >= cut.to) {
                shift += cut.to - cut.from;
            }
        }
        if (!inside) {
            kept.push({ file: frame.file, time: frame.time - shift });
        }
    }
    const last = kept.at(-1);
    if (last === undefined) {
        throw new Error('Nothing was recorded: call startRecording() and stopRecording() in the scenario.');
    }

    const planned: { file: string; duration: number }[] = [];
    let index = 0;
    for (let time = 0; time <= last.time + timing.holdMs; time += timing.frameMs) {
        while ((kept[index + 1]?.time ?? Infinity) <= time) {
            index++;
        }
        const file = kept[index]?.file ?? last.file;
        const previous = planned.at(-1);
        if (previous?.file === file) {
            previous.duration += timing.frameMs;
        } else {
            planned.push({ file, duration: timing.frameMs });
        }
    }
    return planned;
}

/** The frames and cuts of one recording, with the frames written to a folder as PNG files. */
export class Recording {
    public readonly frames: Frame[] = [];
    public readonly cuts: Cut[] = [];
    private startedAt = 0;
    private active = false;
    private count = 0;

    public constructor(private readonly directory: string) { }

    /** Whether screencast frames are being kept. */
    public get isActive(): boolean {
        return this.active;
    }

    /** Milliseconds since the recording started. */
    public elapsed(now = Date.now()): number {
        return Math.max(0, now - this.startedAt);
    }

    public begin(now = Date.now()): void {
        this.startedAt = now;
        this.active = true;
    }

    public end(): void {
        this.active = false;
    }

    /** Stores a base64 PNG that appeared at `timestamp`, in milliseconds since the epoch. */
    public add(png: string, timestamp: number): void {
        this.count++;
        const file = path.join(this.directory, `${String(this.count).padStart(5, '0')}.png`);
        writeFileSync(file, Buffer.from(png, 'base64'));
        this.frames.push({ file, time: this.elapsed(timestamp) });
    }

    /** Leaves the stretch between two `elapsed()` values out of the GIF. */
    public cut(from: number, to: number): void {
        this.cuts.push({ from, to });
    }
}

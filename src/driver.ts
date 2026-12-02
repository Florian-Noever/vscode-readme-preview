import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { installOverlay } from './overlay.js';
import { delay, waitFor } from './process.js';

import type { OverlayWindow } from './overlay.js';
import type { Recording } from './recording.js';
import type { CDPSession, FrameLocator, Locator, Page } from 'playwright-core';

/** Size of the recorded window, in CSS pixels. */
export interface Viewport {
    readonly width: number;
    readonly height: number;
}

/** 1100×700: room for a side bar and an editor, and still legible where GitHub shows a README at about 880 px. */
export const DEFAULT_VIEWPORT: Viewport = { width: 1100, height: 700 };

/** Where the pointer goes: an element, or a point of the viewport. */
export type Target = Locator | { readonly x: number; readonly y: number };

export interface PointOptions {
    /** Pixels to the right of the anchor. */
    readonly offsetX?: number;
    /** Pixels below the anchor. */
    readonly offsetY?: number;
    /** `left` aims at most 24 px into the element, e.g. at a row's label rather than the middle of a wide row. Default `center`. */
    readonly anchor?: 'center' | 'left';
}

export interface MoveOptions extends PointOptions {
    /** How long the pointer glides, in milliseconds. By default it depends on the distance (300-900 ms). */
    readonly duration?: number;
}

export interface ClickOptions extends MoveOptions {
    /** Pause between arriving and clicking, in milliseconds. Default 120. */
    readonly settle?: number;
    readonly button?: 'left' | 'right' | 'middle';
}

export interface PressOptions {
    /** Show the shortcut as key caps. Default true. */
    readonly show?: boolean;
}

export interface TypeOptions {
    /** Milliseconds between keys. Default 70. */
    readonly delay?: number;
}

export interface CutOptions {
    /** Also leave out this many milliseconds before the cut, e.g. the first blank frame of a reload. Default 0. */
    readonly lead?: number;
}

/** How the recorder sets up a driver. */
export interface DriverOptions {
    readonly recording: Recording;
    readonly viewport: Viewport;
    /** Folder for `checkpoint` screenshots; undefined turns them off. */
    readonly checkpoints: string | undefined;
}

const KEY_NAMES: Readonly<Record<string, string>> = {
    Control: 'Ctrl',
    Meta: 'Cmd',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Escape: 'Esc'
};

/**
 * Drives the recorded VS Code window: every mouse action moves a visible pointer, shortcuts show
 * as key caps, and the screencast runs between `startRecording` and `stopRecording`. Anything
 * the helpers do not cover is reachable through `page` (Playwright) and `cdp` (DevTools).
 */
export class Driver {
    private pointer: { x: number; y: number };
    private checkpointCount = 0;

    /** Created by the recorder; scenarios receive it. */
    public constructor(
        /** The workbench window. */
        public readonly page: Page,
        /** A DevTools session of the workbench window. */
        public readonly cdp: CDPSession,
        private readonly options: DriverOptions
    ) {
        this.pointer = { x: Math.round(options.viewport.width * 0.62), y: Math.round(options.viewport.height * 0.55) };
        this.cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
            this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
            if (this.options.recording.isActive) {
                this.options.recording.add(data, metadata.timestamp === undefined ? Date.now() : metadata.timestamp * 1000);
            }
        });
    }

    /** Fixes the viewport, makes the window act focused and draws the overlay. The recorder calls it; again after a reload through `resumeAfterReload`. */
    public async prepareWindow(): Promise<void> {
        await this.page.locator('.monaco-workbench .part.statusbar').waitFor({ state: 'visible', timeout: 120_000 });
        const { width, height } = this.options.viewport;
        await this.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await this.cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
        await this.page.evaluate(installOverlay, this.pointer);
        await delay(500);
    }

    /** Starts keeping screencast frames. Everything before it stays out of the GIF. */
    public async startRecording(): Promise<void> {
        this.options.recording.begin();
        this.options.recording.add(await this.screenshot(), Date.now());
        await this.cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    }

    /** Stops keeping frames. The GIF holds the last one for a moment before it loops. */
    public async stopRecording(): Promise<void> {
        await this.cdp.send('Page.stopScreencast');
        this.options.recording.add(await this.screenshot(), Date.now());
        this.options.recording.end();
    }

    /** Runs `work` and leaves everything it shows out of the GIF, e.g. a window reload. */
    public async cut(work: () => Promise<void>, options: CutOptions = {}): Promise<void> {
        const from = Math.max(0, this.options.recording.elapsed() - (options.lead ?? 0));
        await work();
        this.options.recording.cut(from, this.options.recording.elapsed());
    }

    /** Marks the current document, so that `waitForReload` can tell when the window reloaded. */
    public async markDocument(): Promise<void> {
        await this.page.evaluate(() => {
            document.documentElement.dataset.readmePreviewStale = 'true';
        });
    }

    /** Waits until the document marked by `markDocument` is gone, i.e. the window started to reload. */
    public async waitForReload(timeout = 60_000): Promise<void> {
        await waitFor('the window to reload', async () => {
            try {
                return await this.page.evaluate(() => document.documentElement.dataset.readmePreviewStale !== 'true');
            } catch {
                return true;
            }
        }, timeout);
    }

    /** Sets the reloaded window up again and, while recording, restarts the screencast that the reload stopped. */
    public async resumeAfterReload(): Promise<void> {
        await this.prepareWindow();
        if (this.options.recording.isActive) {
            await this.cdp.send('Page.stopScreencast').catch(() => undefined);
            this.options.recording.add(await this.screenshot(), Date.now());
            await this.cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
        }
    }

    /** Saves a screenshot named `name` when the recorder runs with `--checkpoints`, for working on a scenario. */
    public async checkpoint(name: string): Promise<void> {
        if (this.options.checkpoints === undefined) {
            return;
        }
        this.checkpointCount++;
        await this.snapshot(path.join(this.options.checkpoints, `${String(this.checkpointCount).padStart(2, '0')}-${name.replace(/[^\w.-]+/g, '-')}.png`));
    }

    /** Saves a screenshot of the window to `file`. */
    public async snapshot(file: string): Promise<void> {
        writeFileSync(file, Buffer.from(await this.screenshot(), 'base64'));
    }

    public wait(milliseconds: number): Promise<void> {
        return delay(milliseconds);
    }

    /** The viewport point `target` stands for. */
    public async point(target: Target, options: PointOptions = {}): Promise<{ x: number; y: number }> {
        const offsetX = options.offsetX ?? 0;
        const offsetY = options.offsetY ?? 0;
        if (!('waitFor' in target)) {
            return { x: target.x + offsetX, y: target.y + offsetY };
        }
        await target.waitFor({ state: 'visible' });
        const box = await target.boundingBox();
        if (box === null) {
            throw new Error('The target is not visible.');
        }
        const x = options.anchor === 'left' ? box.x + Math.min(24, box.width / 2) : box.x + box.width / 2;
        return { x: Math.round(x + offsetX), y: Math.round(box.y + box.height / 2 + offsetY) };
    }

    /** Glides the pointer to `target`; the real mouse follows the same path, so hovers happen on the way. */
    public async move(target: Target, options: MoveOptions = {}): Promise<void> {
        const to = await this.point(target, options);
        const from = this.pointer;
        const distance = Math.hypot(to.x - from.x, to.y - from.y);
        const time = options.duration ?? Math.round(Math.min(900, Math.max(300, distance * 1.1)));
        // Page functions run in the page on their own: they can only use their arguments and the page's globals
        await this.page.evaluate(([x, y, milliseconds]) => {
            (globalThis as OverlayWindow).__readmePreview?.move(x, y, milliseconds);
        }, [to.x, to.y, time] as const);
        const steps = Math.max(2, Math.round(time / 40));
        for (let step = 1; step <= steps; step++) {
            const progress = step / steps;
            const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2;
            await this.page.mouse.move(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased);
            await delay(time / steps);
        }
        this.pointer = to;
    }

    /** Moves to `target` and clicks it, with a ripple. */
    public async click(target: Target, options: ClickOptions = {}): Promise<void> {
        await this.move(target, options);
        await delay(options.settle ?? 120);
        await this.page.evaluate(() => {
            (globalThis as OverlayWindow).__readmePreview?.ripple();
        });
        const button = options.button ?? 'left';
        await this.page.mouse.down({ button });
        await delay(70);
        await this.page.mouse.up({ button });
    }

    /** Moves to `target` and stays, e.g. to show a hover. */
    public hover(target: Target, options: MoveOptions = {}): Promise<void> {
        return this.move(target, options);
    }

    /** Shows a shortcut such as `Control+Shift+P` as key caps, without pressing it. */
    public async showKeys(shortcut: string, duration = 1300): Promise<void> {
        const labels = shortcut.split('+').map(key => KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key));
        await this.page.evaluate(([list, milliseconds]) => {
            (globalThis as OverlayWindow).__readmePreview?.keys(list, milliseconds);
        }, [labels, duration] as const);
    }

    /** Presses a key or shortcut (Playwright syntax, e.g. `Control+Enter`), shown as key caps unless `show` is false. */
    public async press(shortcut: string, options: PressOptions = {}): Promise<void> {
        if (options.show ?? true) {
            await this.showKeys(shortcut);
            await delay(180);
        }
        await this.page.keyboard.press(shortcut);
    }

    /** Types into whatever has the focus. */
    public async type(text: string, options: TypeOptions = {}): Promise<void> {
        await this.page.keyboard.type(text, { delay: options.delay ?? 70 });
    }

    /**
     * Focuses `field` and types into it. Use it inside webviews, where the first click focuses the
     * webview rather than the field, so that `type` would type into nothing.
     */
    public async typeInto(field: Locator, text: string, options: TypeOptions = {}): Promise<void> {
        await field.pressSequentially(text, { delay: options.delay ?? 70 });
    }

    /** The quick input: the command palette, quick open and every quick pick. */
    public quickInput(): Locator {
        return this.page.locator('.quick-input-widget');
    }

    /** The first quick pick row whose text contains `text`. */
    public quickPickItem(text: string): Locator {
        return this.page.locator('.quick-input-widget .monaco-list-row').filter({ hasText: text }).first();
    }

    /** Opens the command palette, types `query` and runs the entry whose label contains `label`. */
    public async runCommand(query: string, label: string, options: PressOptions = {}): Promise<void> {
        const show = options.show ?? true;
        await this.press('Control+Shift+P', { show });
        await this.quickInput().waitFor({ state: 'visible' });
        await delay(show ? 350 : 100);
        await this.type(query, { delay: show ? 70 : 0 });
        await this.page.locator('.quick-input-widget .monaco-list-row.focused').filter({ hasText: label }).waitFor({ state: 'visible' });
        await delay(show ? 450 : 100);
        await this.page.keyboard.press('Enter');
    }

    /** Opens a file by its path relative to the workspace through Quick Open, without key caps: meant for the setup before recording. */
    public async openFile(relativePath: string): Promise<void> {
        await this.page.keyboard.press('Control+P');
        await this.quickInput().waitFor({ state: 'visible' });
        await this.type(relativePath, { delay: 0 });
        await this.page.locator('.quick-input-widget .monaco-list-row.focused').waitFor({ state: 'visible' });
        await delay(300);
        await this.page.keyboard.press('Enter');
        await this.page.locator('.tabs-container .tab.active').filter({ hasText: path.basename(relativePath) }).waitFor({ state: 'visible' });
    }

    /** The first visible row of a list or tree below `scope` whose label is exactly `name`. */
    public treeItem(name: string, scope = '.monaco-workbench'): Locator {
        const label = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
        return this.page.locator(`${scope} .monaco-list-row`).filter({ visible: true, has: this.page.locator('.label-name', { hasText: label }) }).first();
    }

    /** The Explorer row whose label is exactly `name`. */
    public explorerItem(name: string): Locator {
        return this.treeItem(name, '.explorer-folders-view');
    }

    /** The first status bar entry whose text contains `text`. */
    public statusBarItem(text: string): Locator {
        return this.page.locator('.part.statusbar .statusbar-item').filter({ hasText: text }).first();
    }

    /** The content of the first visible webview, e.g. a custom editor, for locators inside it. */
    public webview(): FrameLocator {
        return this.page.locator('iframe.webview.ready').filter({ visible: true }).first().contentFrame().locator('#active-frame').contentFrame();
    }

    private async screenshot(): Promise<string> {
        return (await this.cdp.send('Page.captureScreenshot', { format: 'png' })).data;
    }
}

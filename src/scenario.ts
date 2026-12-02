import { pathToFileURL } from 'node:url';

import type { Git } from './demo.js';
import type { Driver, Viewport } from './driver.js';

/** What a scenario's `prepare` receives. */
export interface ScenarioContext {
    /** The extension's repository: the folder whose package.json the recorder packs. */
    readonly repository: string;
    /** An empty folder for the demo, owned by the recorder and recreated on every run. Its path shows up in tooltips, so it is kept neutral (C:\Demo\<name> on Windows). */
    readonly demo: string;
    /** git with the recorder's own configuration: author Demo <demo@example.com>, no signing, LF, `main`. */
    readonly git: Git;
    /** Writes `{ 'relative/path': content }` below a folder. */
    readonly writeFiles: (root: string, files: Readonly<Record<string, string | Uint8Array>>) => void;
}

/** What a scenario's `run` receives: the same as `prepare`, and what VS Code opened. */
export interface RunContext extends ScenarioContext {
    /** The folder or `.code-workspace` file that `prepare` returned. */
    readonly target: string;
}

/** A README preview: the demo it needs and what happens in VS Code. */
export interface Scenario {
    /** Marketplace extensions to install as well. The extension's own extensionDependencies are installed anyway. */
    readonly extensions?: readonly string[];
    /** User settings on top of the recorder's (dark theme, no minimap, no AI features, no update prompts, …). */
    readonly settings?: Readonly<Record<string, unknown>>;
    /** Size of the recorded window. Default 1100×700. */
    readonly viewport?: Viewport;
    /** Pack the production dependencies into the VSIX. Leave it false for a bundled extension. */
    readonly packDependencies?: boolean;
    /** Builds the demo below `context.demo` and returns the folder or `.code-workspace` file VS Code opens. */
    prepare(context: ScenarioContext): string | Promise<string>;
    /** Drives VS Code. It starts and stops the recording itself, so any setup before that stays out of the GIF. */
    run(vs: Driver, context: RunContext): Promise<void>;
}

/** Returns the scenario as it is; it is there to give a scenario file its types. */
export function defineScenario(scenario: Scenario): Scenario {
    return scenario;
}

function isScenario(value: unknown): value is Scenario {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const candidate = value as Partial<Record<keyof Scenario, unknown>>;
    return typeof candidate.prepare === 'function' && typeof candidate.run === 'function';
}

/** Imports a scenario file and checks its default export. */
export async function loadScenario(file: string): Promise<Scenario> {
    const module = await import(pathToFileURL(file).href) as { default?: unknown };
    if (!isScenario(module.default)) {
        throw new Error(`${file} must export a scenario as its default: export default defineScenario({ prepare, run }).`);
    }
    return module.default;
}

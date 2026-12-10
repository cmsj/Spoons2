/**
 * Small coloured status dots, with labels, in the bottom-right corner of the primary screen beside
 * the Dock. Each one is coloured by a check you supply: a command (exit code 0 is green, anything
 * else red) or a function, run on its own interval. They're laid out in columns so they never get
 * taller than the Dock, and they show on every Space except fullscreen ones. Ported from the v1
 * `statuslets.lua` config.
 *
 * ### Statuslets
 *
 * A statuslet is an object with:
 *
 * - `name`: the label shown next to its dot
 * - `interval`: seconds between checks. Defaults to the Spoon's `interval`.
 *
 * and either:
 *
 * - `command`: the full path of an executable to run. Exit code 0 colours the dot `ok`, and any
 *   other exit code `fail`.
 * - `args`: an array of arguments for `command`, or a function returning one, called before each
 *   run (for arguments that change, like today's date)
 *
 * or:
 *
 * - `check`: a function returning (or returning a Promise of) the dot's state: `true` for `ok`,
 *   `false` for `fail`, the name of one of `colors`, or any colour `hs.canvas` accepts. A thrown
 *   error or rejected Promise colours the dot `fail`.
 *
 * @example
 * hs.spoons.use("Statuslets", {
 *     config: {
 *         statuslets: [
 *             // Green while 1.1.1.1 answers a ping, checked every minute
 *             { name: "Internet", command: "/sbin/ping", args: ["-c", "1", "-t", "5", "1.1.1.1"], interval: 60 },
 *             // Green above 20% battery, and red below
 *             { name: "Battery", check: () => hs.power.percentage > 20 },
 *         ],
 *     },
 *     start: true,
 * })
 */
declare const _exports: {
    /**
     * The statuslets to show, in order. See "Statuslets" above for what each one is.
     * @type {Statuslet[]}
     */
    statuslets: Statuslet[];
    /**
     * Seconds between checks, for statuslets without their own `interval`.
     * @type {number}
     */
    interval: number;
    /**
     * Colours for the `ok`, `fail` and `pending` states. `pending` is shown until a statuslet's
     * first check finishes. Any colour `hs.canvas` accepts.
     * @type {{ok: string|HSColor|HSCanvasColor, fail: string|HSColor|HSCanvasColor, pending: string|HSColor|HSCanvasColor}}
     */
    colors: {
        ok: string | HSColor | HSCanvasColor;
        fail: string | HSColor | HSCanvasColor;
        pending: string | HSColor | HSCanvasColor;
    };
    /**
     * The labels' colour.
     * @type {string|HSColor|HSCanvasColor}
     */
    textColor: string | HSColor | HSCanvasColor;
    /**
     * The colour of a rounded backdrop behind the statuslets, or `null` for none.
     * @type {string|HSColor|HSCanvasColor|null}
     */
    backgroundColor: string | HSColor | HSCanvasColor | null;
    /**
     * The labels' font size. It's shrunk if a single row wouldn't fit beside the Dock.
     * @type {number}
     */
    textSize: number;
    /**
     * The diameter of each dot.
     * @type {number}
     */
    dotSize: number;
    /**
     * The space around the statuslets, inside their backdrop.
     * @type {number}
     */
    padding: number;
    /**
     * The most height to use when the Dock reserves no space (because it's hidden).
     * @type {number}
     */
    fallbackHeight: number;
    /**
     * The window level to draw at: a name from `hs.canvas.windowLevels`.
     * @type {string}
     */
    level: string;
    start: typeof start;
    stop: typeof stop;
    update: typeof update;
    render: typeof render;
};
export = _exports;
export type Statuslet = {
    /**
     * The label shown next to its dot
     */
    name: string;
    /**
     * Seconds between checks. Defaults to the Spoon's `interval`.
     */
    interval?: number;
    /**
     * The full path of an executable to run. Exit code 0 colours the
     * dot `ok`, and any other exit code `fail`.
     */
    command?: string;
    /**
     * Arguments for `command`, or a function returning
     * them, called before each run
     */
    args?: string[] | (() => string[]);
    /**
     * Returns the dot's state
     */
    check?: () => StatusletState | Promise<StatusletState>;
};
export type StatusletState = boolean | string | HSColor | HSCanvasColor;
/**
 * A statuslet: give it either `command` (and optionally `args`), or `check`.
 * @typedef {Object} Statuslet
 * @property {string} name The label shown next to its dot
 * @property {number} [interval] Seconds between checks. Defaults to the Spoon's `interval`.
 * @property {string} [command] The full path of an executable to run. Exit code 0 colours the
 *   dot `ok`, and any other exit code `fail`.
 * @property {string[]|(() => string[])} [args] Arguments for `command`, or a function returning
 *   them, called before each run
 * @property {() => StatusletState|Promise<StatusletState>} [check] Returns the dot's state
 */
/**
 * A statuslet's state: `true` for `ok`, `false` for `fail`, the name of one of `colors`, or any
 * colour `hs.canvas` accepts.
 * @typedef {boolean|string|HSColor|HSCanvasColor} StatusletState
 */
declare const statuslets: {
    /**
     * The statuslets to show, in order. See "Statuslets" above for what each one is.
     * @type {Statuslet[]}
     */
    statuslets: Statuslet[];
    /**
     * Seconds between checks, for statuslets without their own `interval`.
     * @type {number}
     */
    interval: number;
    /**
     * Colours for the `ok`, `fail` and `pending` states. `pending` is shown until a statuslet's
     * first check finishes. Any colour `hs.canvas` accepts.
     * @type {{ok: string|HSColor|HSCanvasColor, fail: string|HSColor|HSCanvasColor, pending: string|HSColor|HSCanvasColor}}
     */
    colors: {
        ok: string | HSColor | HSCanvasColor;
        fail: string | HSColor | HSCanvasColor;
        pending: string | HSColor | HSCanvasColor;
    };
    /**
     * The labels' colour.
     * @type {string|HSColor|HSCanvasColor}
     */
    textColor: string | HSColor | HSCanvasColor;
    /**
     * The colour of a rounded backdrop behind the statuslets, or `null` for none.
     * @type {string|HSColor|HSCanvasColor|null}
     */
    backgroundColor: string | HSColor | HSCanvasColor | null;
    /**
     * The labels' font size. It's shrunk if a single row wouldn't fit beside the Dock.
     * @type {number}
     */
    textSize: number;
    /**
     * The diameter of each dot.
     * @type {number}
     */
    dotSize: number;
    /**
     * The space around the statuslets, inside their backdrop.
     * @type {number}
     */
    padding: number;
    /**
     * The most height to use when the Dock reserves no space (because it's hidden).
     * @type {number}
     */
    fallbackHeight: number;
    /**
     * The window level to draw at: a name from `hs.canvas.windowLevels`.
     * @type {string}
     */
    level: string;
    start: typeof start;
    stop: typeof stop;
    update: typeof update;
    render: typeof render;
};
/**
 * Redraws the statuslets, e.g. after changing a setting that changes how they look. Their
 * checks aren't run again.
 */
declare function render(): void;
/**
 * Runs every statuslet's check now, or just one of them.
 * @param {string} [name] The name of the statuslet to check. Without it, they're all checked.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
declare function update(name?: string): typeof statuslets;
/**
 * Shows the statuslets, and starts running their checks. Does nothing if they're already showing.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
declare function start(): typeof statuslets;
/**
 * Stops running the checks, and removes the statuslets.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
declare function stop(): typeof statuslets;

// Adds Statuslets to hs.spoons, for configs written in TypeScript. Generated by tools/build.js.
declare global {
    interface HSSpoons { "Statuslets": HSSpoonOf<typeof _exports> }
    namespace hs.spoons { const Statuslets: HSSpoons["Statuslets"] }
}

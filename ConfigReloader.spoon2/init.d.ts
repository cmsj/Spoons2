/**
 * Watches the Hammerspoon 2 config directory (`hs.appinfo.configDir`), and reloads the config
 * when files in it change. By default any `.js` file counts, except in hidden directories (such
 * as `.git/`) and `node_modules/`. Changes are debounced, so a burst of writes causes one reload,
 * and a loop guard stops a config that changes its own files from reloading forever. Wrap
 * long-running writes, such as `hs.spoons.updateAll()`, in `whilePaused()` to get a single
 * reload at the end.
 *
 * ### How it works
 *
 * Whether a change causes a reload:
 *
 * - Only changes that create, remove, rename or modify something count (see `events`), so
 *   metadata-only changes (Spotlight, backup tools, `touch`, quarantine xattrs) are ignored.
 * - The changed path, relative to the config directory (e.g. `init.js` or
 *   `Spoons/Foo.spoon2/init.js`), must match one of `reloadOn` and none of `ignore`. `ignore`
 *   wins. Matching relative paths means patterns don't depend on where the config lives, and a
 *   pattern for hidden files doesn't match the (often hidden) config directory itself.
 * - If macOS reports that it dropped events, it can't know what changed, so that counts too.
 *
 * Changes are debounced: the reload waits until nothing relevant has changed for `debounce`
 * seconds, so a burst of writes (an editor's save, `hs.spoons.install()` copying a Spoon in)
 * causes one reload. `maxWait` stops a steady stream of changes putting it off forever.
 *
 * For work that writes into the config directory over a longer time, such as
 * `hs.spoons.updateAll()` (which installs Spoons one batch at a time), wrap it in
 * `whilePaused()`: changes are collected while it runs, and there's at most one reload after it
 * finishes.
 *
 * A loop guard stops a config that writes a matching file into its own directory every time it
 * loads from reloading forever. A reload whose first change came within `loopSettle` seconds of
 * the watcher starting counts as "early", and after `loopLimit` early reloads in a row, `start()`
 * refuses to watch and logs an error. The next reload (manual, or after fixing the config) starts
 * watching again.
 *
 * When a whole directory is moved into or out of the config directory, macOS reports only the
 * directory, not the files inside it, and the default patterns don't match a directory.
 * `hs.spoons.install()` copies Spoons in file by file, so it isn't affected.
 *
 * @example
 * hs.spoons.use("ConfigReloader", { start: true })
 *
 * // or, configured:
 * hs.spoons.use("ConfigReloader", {
 *     config: { ignore: [/(^|\/)\./, /^scratch\//], debounce: 3 },
 *     start: true,
 * })
 *
 * // Install updates without reloading after each Spoon
 * hs.spoons.ConfigReloader.whilePaused(() => hs.spoons.updateAll())
 */
export = obj;
declare const obj: {
    /**
     * Patterns (RegExps or strings) for paths, relative to the config directory, whose changes
     * cause a reload. The default matches any `.js` file.
     * @type {(RegExp|string)[]}
     */
    reloadOn: (RegExp | string)[];
    /**
     * Patterns for relative paths whose changes never cause a reload, even if they match
     * `reloadOn`. The default matches anything with a hidden path component, such as `.git/`,
     * and anything in `node_modules/`.
     * @type {(RegExp|string)[]}
     */
    ignore: (RegExp | string)[];
    /**
     * The path watcher flags that count as a change. The default is `itemCreated`,
     * `itemRemoved`, `itemRenamed` and `itemModified`.
     * @type {string[]}
     */
    events: string[];
    /**
     * Seconds without relevant changes to wait before reloading.
     * @type {number}
     */
    debounce: number;
    /**
     * The most seconds to wait after the first change before reloading anyway.
     * @type {number}
     */
    maxWait: number;
    /**
     * Early reloads in a row before the loop guard stops watching.
     * @type {number}
     */
    loopLimit: number;
    /**
     * Seconds after `start()` in which a change makes its reload count as early.
     * @type {number}
     */
    loopSettle: number;
    /**
     * Called with the changed relative paths just before reloading. Returning `false` cancels
     * that reload.
     * @type {((paths: string[]) => boolean|void)|null}
     */
    onReload: ((paths: string[]) => boolean | void) | null;
    /**
     * The default `reloadOn`, to build on. Don't change it.
     * @type {RegExp[]}
     */
    defaultReloadOn: RegExp[];
    /**
     * The default `ignore`, to build on: e.g. `ignore: [...ConfigReloader.defaultIgnore, /^scratch\//]`.
     * Don't change it.
     * @type {RegExp[]}
     */
    defaultIgnore: RegExp[];
    /**
     * The default `events`, to build on. Don't change it.
     * @type {string[]}
     */
    defaultEvents: string[];
    start: typeof start;
    stop: typeof stop;
    isRunning: typeof isRunning;
    pause: typeof pause;
    resume: typeof resume;
    whilePaused: typeof whilePaused;
    shutdown: typeof shutdown;
};
/**
 * Starts watching the config directory. Does nothing if it's already watching, or if the loop
 * guard has stopped it.
 * @returns {typeof obj} The Spoon, so calls can be chained
 * @throws {Error} If one of the settings is invalid
 */
declare function start(): typeof obj;
/**
 * Stops watching, and forgets any changes that hadn't caused a reload yet.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function stop(): typeof obj;
/**
 * Whether the config directory is being watched.
 * @returns {boolean} `true` if it's watching
 */
declare function isRunning(): boolean;
/**
 * Holds off reloading until a matching `resume()`. Changes are still collected, and cause one
 * reload after the last `resume()`. Pauses nest.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function pause(): typeof obj;
/**
 * Undoes a `pause()`. Once nothing is paused, reloads if anything changed in the meantime.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function resume(): typeof obj;
/**
 * Pauses until `work` finishes, then resumes, so there's at most one reload afterwards.
 * @template T
 * @param {Promise<T>|(() => T|Promise<T>)} work A Promise, or a function, which may return a Promise
 * @returns {Promise<T>} A Promise that settles as `work` does
 */
declare function whilePaused<T>(work: Promise<T> | (() => T | Promise<T>)): Promise<T>;
/**
 * Called by Hammerspoon 2 when the config is reloaded or it quits. Stops watching.
 */
declare function shutdown(): void;

// Adds ConfigReloader to hs.spoons, for configs written in TypeScript. Generated by tools/build.js.
declare global {
    interface HSSpoons { "ConfigReloader": HSSpoonOf<typeof obj> }
    namespace hs.spoons { const ConfigReloader: HSSpoons["ConfigReloader"] }
}

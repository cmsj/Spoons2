/**
 * An Alfred-like launcher built on `hs.chooser`, where the first word you type picks what to
 * search. Each feature is a plugin in `Seal.spoon2/plugins/`, and only the ones you list in
 * `plugins` are loaded. You can add your own plugins in `<config dir>/seal_plugins`. Ported from
 * the Hammerspoon v1 Spoon.
 *
 * | Plugin | Keyword | What it does |
 * | --- | --- | --- |
 * | `apps` | *(none)* | Launches or focuses applications (on by default) |
 * | `calc` | *(none)* | Live calculator with functions, constants and hex/binary/octal numbers; choosing the result copies it (on by default) |
 * | `pasteboard` | `pb` | Searchable clipboard history, saved to disk, skipping entries that password managers mark as secret |
 * | `filesearch` | `file` | Spotlight file name search under your home directory |
 * | `vpn` | `vpn` | Lists and connects the VPN services macOS knows about |
 * | `screencapture` | `cap` | Takes a screenshot of a selection or the full screen to the clipboard |
 * | `useractions` | your own | Opens a URL with your query filled in, e.g. `g <text>` for a web search |
 *
 * Plugin settings are prefixed with the plugin's name and an underscore: every setting whose key
 * starts with that is passed to the plugin without the prefix, so `pasteboard_historySize`
 * reaches the pasteboard plugin as `historySize`. See the top of each file in `plugins/` for the
 * settings it takes. Settings are read when `start()` loads the plugins, so changes made later
 * take effect the next time `start()` is called (after `stop()`).
 *
 * v2's `hs.chooser` has no toolbar, so v1's toolbar (whose only feature was a "hide toolbar"
 * button) is gone.
 *
 * ### Writing a plugin
 *
 * A plugin is a file whose `module.exports` is an object with any of:
 *
 * - `defaults`: default values for the plugin's settings, keyed without the `<plugin>_` prefix.
 *   `ctx.settings` is these, overridden by the user's.
 * - `start(ctx)`: called by Seal's `start()`. Begin any background work (watchers, caches).
 * - `stop(ctx)`: called by Seal's `stop()`. Stop whatever `start()` started.
 * - `queryChanged(kw, rest, ctx)`: called on every plugin when the user edits the query, and when
 *   Seal is shown. Start any asynchronous work (searches, fetches) here, and call
 *   `ctx.refresh()` when its results arrive.
 * - `query(kw, rest, ctx)`: for a query whose first word is `kw` and remainder is `rest`, return
 *   an array of rows if this plugin handles it, or `null` to pass. The first plugin (in `plugins`
 *   order) to return rows wins. This runs on every keystroke and every `ctx.refresh()`, so it
 *   must only read state, never start work: work started here would refresh, re-run it, and loop.
 * - `bare(query, ctx)`: rows to show when no plugin's `query()` handled the query. Every
 *   plugin's bare rows are shown, in `plugins` order.
 * - `select(row, ctx)`: required. Called with one of this plugin's rows when it's chosen.
 *
 * Rows are `hs.chooser` choices (`{ text, subText?, valid?, ... }`); any other fields are passed
 * back to `select()`. The `pluginId` field is reserved. `ctx` is
 * `{ name, seal, settings, refresh() }`.
 *
 * Plugins are loaded with `require()`, so a plugin's top level runs only once per config load,
 * and its module-level state survives `stop()` and `start()`. Keep the top level free of side
 * effects.
 *
 * @example
 * hs.spoons.use("Seal", {
 *     hotkeys: { toggle: [["cmd"], "space"] },
 *     start: true,
 * })
 *
 * // or, with every bundled plugin (keyword plugins first, so their keywords win):
 * hs.spoons.use("Seal", {
 *     config: {
 *         plugins: ["pasteboard", "filesearch", "vpn", "screencapture", "useractions", "calc", "apps"],
 *         pasteboard_historySize: 500,
 *         useractions_actions: {
 *             "Google": { keyword: "g", url: "https://www.google.com/search?q=${query}" },
 *             "Wikipedia": { keyword: "wp", url: "https://en.wikipedia.org/wiki/Special:Search?search=${query}" },
 *         },
 *     },
 *     hotkeys: { toggle: [["cmd"], "space"] },
 *     start: true,
 * })
 */
declare const _exports: {
    start: typeof start;
    stop: typeof stop;
    show: typeof show;
    toggle: typeof toggle;
    /**
     * The names of the plugins to load, in priority order. Only `calc` and `apps`, which have no
     * setup or background work, are loaded by default. List keyword plugins first, so their
     * keywords take priority over the default rows.
     * @type {string[]}
     */
    plugins: string[];
    /**
     * The directories searched, in order, for each plugin's `<name>.js`. By default,
     * `<config dir>/seal_plugins` and then this Spoon's `plugins` directory, so you can add your
     * own plugins (or override a bundled one) without editing the Spoon.
     * @type {string[]}
     */
    pluginSearchPaths: string[];
    /**
     * The loaded plugins' modules, keyed by name. Filled in by `start()`; don't change it.
     * @type {Object<string, SealPlugin>}
     */
    loadedPlugins: Record<string, SealPlugin>;
    bindings: {
        /** Shows Seal. */
        show: {
            pressed: () => void;
            message: string;
        };
        /** Shows Seal, or hides it if it's already showing. */
        toggle: {
            pressed: () => void;
            message: string;
        };
    };
};
export = _exports;
/**
 * Shows Seal, starting it first if it isn't running.
 */
declare function show(): void;
/**
 * Shows Seal, or hides it if it's already showing. Starts it first if it isn't running.
 * @param {string} [prefix] A keyword to start the query with, e.g. `"pb"` to search the
 *   pasteboard history
 */
declare function toggle(prefix?: string): void;
/**
 * Loads the plugins named in `plugins`, and starts their background work. Does nothing if Seal
 * is already running. `show()` and `toggle()` call it if it hasn't been called.
 * @returns {typeof seal} The Spoon, so calls can be chained
 */
declare function start(): typeof seal;
/**
 * Hides Seal, and stops the plugins' background work.
 * @returns {typeof seal} The Spoon, so calls can be chained
 */
declare function stop(): typeof seal;
export type SealContext = {
    /**
     * The plugin's name
     */
    name: string;
    /**
     * The Seal Spoon
     */
    seal: typeof seal;
    /**
     * The plugin's `defaults`, overridden by the user's settings
     */
    settings: Record<string, any>;
    /**
     * Re-runs the query, e.g. when asynchronous results arrive
     */
    refresh: () => void;
};
export type SealRow = HSChooserChoice & Record<string, any>;
export type SealPlugin = {
    /**
     * Default values for the plugin's settings
     */
    defaults?: Record<string, any>;
    /**
     * Called by Seal's `start()`
     */
    start?: (ctx: SealContext) => void;
    /**
     * Called by Seal's `stop()`
     */
    stop?: (ctx: SealContext) => void;
    /**
     * Called when
     * the query changes, and when Seal is shown
     */
    queryChanged?: (kw: string, rest: string, ctx: SealContext) => void;
    /**
     * Rows for a
     * query this plugin handles, or `null` to pass
     */
    query?: (kw: string, rest: string, ctx: SealContext) => SealRow[] | null;
    /**
     * Rows to show when no
     * plugin's `query()` handled the query
     */
    bare?: (query: string, ctx: SealContext) => SealRow[] | null;
    /**
     * Called with one of this plugin's
     * rows when it's chosen
     */
    select: (row: SealRow, ctx: SealContext) => void;
};
/**
 * What Seal passes to a plugin's functions.
 * @typedef {Object} SealContext
 * @property {string} name The plugin's name
 * @property {typeof seal} seal The Seal Spoon
 * @property {Object<string, any>} settings The plugin's `defaults`, overridden by the user's settings
 * @property {() => void} refresh Re-runs the query, e.g. when asynchronous results arrive
 */
/**
 * A row a plugin shows: an `hs.chooser` choice, with any other fields passed back to `select()`.
 * @typedef {HSChooserChoice & Record<string, any>} SealRow
 */
/**
 * A Seal plugin's `module.exports`. See "Writing a plugin" above.
 * @typedef {Object} SealPlugin
 * @property {Object<string, any>} [defaults] Default values for the plugin's settings
 * @property {(ctx: SealContext) => void} [start] Called by Seal's `start()`
 * @property {(ctx: SealContext) => void} [stop] Called by Seal's `stop()`
 * @property {(kw: string, rest: string, ctx: SealContext) => void} [queryChanged] Called when
 *   the query changes, and when Seal is shown
 * @property {(kw: string, rest: string, ctx: SealContext) => SealRow[]|null} [query] Rows for a
 *   query this plugin handles, or `null` to pass
 * @property {(query: string, ctx: SealContext) => SealRow[]|null} [bare] Rows to show when no
 *   plugin's `query()` handled the query
 * @property {(row: SealRow, ctx: SealContext) => void} select Called with one of this plugin's
 *   rows when it's chosen
 */
declare const seal: {
    start: typeof start;
    stop: typeof stop;
    show: typeof show;
    toggle: typeof toggle;
    /**
     * The names of the plugins to load, in priority order. Only `calc` and `apps`, which have no
     * setup or background work, are loaded by default. List keyword plugins first, so their
     * keywords take priority over the default rows.
     * @type {string[]}
     */
    plugins: string[];
    /**
     * The directories searched, in order, for each plugin's `<name>.js`. By default,
     * `<config dir>/seal_plugins` and then this Spoon's `plugins` directory, so you can add your
     * own plugins (or override a bundled one) without editing the Spoon.
     * @type {string[]}
     */
    pluginSearchPaths: string[];
    /**
     * The loaded plugins' modules, keyed by name. Filled in by `start()`; don't change it.
     * @type {Object<string, SealPlugin>}
     */
    loadedPlugins: Record<string, SealPlugin>;
    bindings: {
        /** Shows Seal. */
        show: {
            pressed: () => void;
            message: string;
        };
        /** Shows Seal, or hides it if it's already showing. */
        toggle: {
            pressed: () => void;
            message: string;
        };
    };
};

// Adds Seal to hs.spoons, for configs written in TypeScript. Generated by tools/build.js.
declare global {
    interface HSSpoons { "Seal": HSSpoonOf<typeof _exports> }
    namespace hs.spoons { const Seal: HSSpoons["Seal"] }
}

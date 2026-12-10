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

// Only the plugins with no setup or background work are on by default. The others are opted into
// by listing them, e.g. plugins: ["pasteboard", "filesearch", "vpn", "screencapture", "useractions",
// "calc", "apps"] (keyword plugins first, so their keywords take priority over default rows).
const defaultPlugins = ["calc", "apps"]

let chooser = null
let started = false
let loaded = []  // [{ name, plugin, ctx }] in priority order

// ---------------------------------------------------------------------------
// Plugin loading
// ---------------------------------------------------------------------------

function findPlugin(name) {
    for (const dir of seal.pluginSearchPaths) {
        const resolved = hs.fs.pathToAbsolute(dir)  // expands ~; null if the directory is missing
        if (resolved && hs.fs.isFile(`${resolved}/${name}.js`)) return `${resolved}/${name}.js`
    }
    return null
}

// The plugin's defaults, overridden by each of Seal's own properties named `<plugin>_<setting>`
function pluginSettings(name, plugin) {
    const prefix = `${name}_`
    const settings = { ...plugin.defaults }
    for (const [key, value] of Object.entries(seal)) {
        if (key.startsWith(prefix) && key.length > prefix.length && value !== undefined) {
            settings[key.slice(prefix.length)] = value
        }
    }
    return settings
}

function makeContext(name, plugin) {
    return {
        name,
        seal,
        settings: pluginSettings(name, plugin),
        refresh() {
            if (chooser) chooser.refreshChoices()
        },
    }
}

function loadPlugins() {
    loaded = []
    for (const name of seal.plugins) {
        const path = findPlugin(name)
        if (!path) {
            console.error(`[Seal] couldn't find plugin '${name}' in ${seal.pluginSearchPaths.join(", ")}`)
            continue
        }
        try {
            const plugin = require(path)
            if (typeof plugin?.select !== "function") {
                console.error(`[Seal] plugin '${name}' (${path}) has no select() function`)
                continue
            }
            loaded.push({ name, plugin, ctx: makeContext(name, plugin) })
        } catch (err) {
            console.error(`[Seal] couldn't load plugin '${name}' (${path}): ${err.message}`)
        }
    }
    seal.loadedPlugins = Object.fromEntries(loaded.map(({ name, plugin }) => [name, plugin]))
    console.log(`[Seal] loaded plugins: ${loaded.map((p) => p.name).join(", ")}`)
}

// Calls a plugin hook, logging (rather than propagating) anything it throws, so one broken plugin
// can't take the rest of Seal down with it.
function callPlugin(entry, hook, ...args) {
    const fn = entry.plugin[hook]
    if (typeof fn !== "function") return undefined
    try {
        return fn.call(entry.plugin, ...args, entry.ctx)
    } catch (err) {
        console.error(`[Seal] plugin '${entry.name}' ${hook}() failed: ${err.message}`)
        return undefined
    }
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

function tagRows(rows, name) {
    return rows.map((row) => ({ ...row, pluginId: name }))
}

function parseQuery(query) {
    const trimmed = query.trim()
    const spaceIndex = trimmed.indexOf(" ")
    const keyword = spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex)
    const rest = spaceIndex === -1 ? "" : trimmed.slice(spaceIndex + 1)
    return { trimmed, keyword, rest }
}

function notifyQueryChanged(query) {
    const { keyword, rest } = parseQuery(query)
    for (const entry of loaded) callPlugin(entry, "queryChanged", keyword, rest)
}

function computeRows(query) {
    const { trimmed, keyword, rest } = parseQuery(query)

    for (const entry of loaded) {
        const rows = callPlugin(entry, "query", keyword, rest)
        if (Array.isArray(rows)) return tagRows(rows, entry.name)
    }

    const rows = []
    for (const entry of loaded) {
        const bare = callPlugin(entry, "bare", trimmed)
        if (Array.isArray(bare)) rows.push(...tagRows(bare, entry.name))
    }
    return rows
}

function onSelect(item) {
    if (!item) return
    const entry = loaded.find((p) => p.name === item.pluginId)
    if (entry) callPlugin(entry, "select", item)
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function ensureChooser() {
    if (chooser) return
    chooser = hs.chooser.create()
    chooser.placeholder = "Seal"
    chooser.setChoices((query) => computeRows(query))
    chooser.onSelect = onSelect
    // The chooser re-runs computeRows() itself on every keystroke; this is only for side effects
    chooser.onQueryChange = (query) => notifyQueryChanged(query)
}

/**
 * Shows Seal, starting it first if it isn't running.
 */
function show() {
    if (!started) start()
    notifyQueryChanged(chooser.query)
    chooser.show()
}

/**
 * Shows Seal, or hides it if it's already showing. Starts it first if it isn't running.
 * @param {string} [prefix] A keyword to start the query with, e.g. `"pb"` to search the
 *   pasteboard history
 */
function toggle(prefix) {
    if (!started) start()
    if (chooser.isVisible) {
        chooser.hide()
        return
    }
    chooser.query = prefix ? `${prefix} ` : ""  // setting query doesn't fire onQueryChange
    notifyQueryChanged(chooser.query)
    chooser.show()
}

/**
 * Loads the plugins named in `plugins`, and starts their background work. Does nothing if Seal
 * is already running. `show()` and `toggle()` call it if it hasn't been called.
 * @returns {typeof seal} The Spoon, so calls can be chained
 */
function start() {
    if (started) return seal
    started = true
    ensureChooser()
    loadPlugins()
    for (const entry of loaded) callPlugin(entry, "start")
    console.log("[Seal] started")
    return seal
}

/**
 * Hides Seal, and stops the plugins' background work.
 * @returns {typeof seal} The Spoon, so calls can be chained
 */
function stop() {
    if (!started) return seal
    started = false
    if (chooser) chooser.hide()
    for (const entry of loaded) callPlugin(entry, "stop")
    console.log("[Seal] stopped")
    return seal
}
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

const seal = module.exports = {
    start, stop, show, toggle,

    /**
     * The names of the plugins to load, in priority order. Only `calc` and `apps`, which have no
     * setup or background work, are loaded by default. List keyword plugins first, so their
     * keywords take priority over the default rows.
     * @type {string[]}
     */
    plugins: [...defaultPlugins],

    /**
     * The directories searched, in order, for each plugin's `<name>.js`. By default,
     * `<config dir>/seal_plugins` and then this Spoon's `plugins` directory, so you can add your
     * own plugins (or override a bundled one) without editing the Spoon.
     * @type {string[]}
     */
    pluginSearchPaths: [`${hs.appinfo.configDir}/seal_plugins`, `${__dirname}/plugins`],

    /**
     * The loaded plugins' modules, keyed by name. Filled in by `start()`; don't change it.
     * @type {Object<string, SealPlugin>}
     */
    loadedPlugins: {},

    bindings: {
        /** Shows Seal. */
        show: { pressed: () => show(), message: "Show" },
        /** Shows Seal, or hides it if it's already showing. */
        toggle: { pressed: () => toggle(), message: "Toggle" }
    }
}

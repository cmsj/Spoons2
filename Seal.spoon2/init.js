// Seal — an Alfred-like keyword launcher built on hs.chooser, ported from the v1 Seal Spoon.
//
// As in v1, this file is only the core: the chooser, plugin loading, and dispatch. Each unit of
// functionality is a plugin in its own file, and only the plugins named in the `plugins` setting
// are loaded (when start() is called). v2's hs.chooser has no toolbar API, so v1's toolbar (whose
// only feature was a "hide toolbar" button) is gone.
//
// Typed queries are dispatched by their first word (the keyword). With every bundled plugin loaded:
//
//   <nothing>       -> apps, plus a live calculator result (calc, apps — the only defaults)
//   pb <text>       -> pasteboard history (pasteboard)
//   file <text>     -> Spotlight file search (filesearch)
//   vpn             -> list/connect VPN services (vpn)
//   cap             -> screenshot actions (screencapture)
//   <useraction>    -> keyword configured in the `useractions_actions` setting (useractions)
//
// Settings — set them with hs.spoons.use()'s `config` option, or directly on the Spoon:
//
//   plugins            Names of the plugins to load, in priority order (see defaultPlugins)
//   pluginSearchPaths  Directories searched, in order, for <name>.js. Defaults to
//                      <config dir>/seal_plugins, then this Spoon's plugins directory, so you can
//                      add your own plugins (or override a bundled one) without editing the Spoon.
//   <plugin>_<name>    A setting for one plugin: every setting whose key starts with the plugin's
//                      name and an underscore is passed to that plugin, without the prefix (so
//                      `pasteboard_historySize` reaches the pasteboard plugin as `historySize`).
//                      See the top of each file in plugins/ for the settings it takes.
//
// Settings are read when start() loads the plugins, so changes made later take effect the next
// time start() is called (after stop()).
//
// Hotkeys: `show` shows Seal, and `toggle` shows it or hides it if it's already showing.
//
// Usage:
//   hs.spoons.use("Seal", {
//       source: "cmsj/Spoons2",
//       hotkeys: { toggle: [["cmd"], "space"] },
//       start: true,
//   })
//
//   // or, with every bundled plugin (keyword plugins first, so their keywords win):
//   hs.spoons.use("Seal", {
//       source: "cmsj/Spoons2",
//       config: {
//           plugins: ["pasteboard", "filesearch", "vpn", "screencapture", "useractions", "calc", "apps"],
//           pasteboard_historySize: 500,
//           useractions_actions: {
//               "Google": { keyword: "g", url: "https://www.google.com/search?q=${query}" },
//               "Wikipedia": { keyword: "wp", url: "https://en.wikipedia.org/wiki/Special:Search?search=${query}" },
//           },
//       },
//       hotkeys: { toggle: [["cmd"], "space"] },
//       start: true,
//   })
//
// Writing a plugin — a file whose module.exports is an object with any of:
//
//   defaults               {object} Default values for this plugin's settings, keyed without the
//                          `<plugin>_` prefix. ctx.settings is these, overridden by the user's.
//   start(ctx)             Called by Seal's start(). Begin any background work (watchers, caches).
//   stop(ctx)              Called by Seal's stop(). Stop whatever start() started.
//   queryChanged(kw, rest, ctx)
//                          Called on every plugin when the user edits the query, and when Seal is
//                          shown. Start any asynchronous work (searches, fetches) here, and call
//                          ctx.refresh() when its results arrive.
//   query(kw, rest, ctx)   For a query whose first word is `kw` and remainder is `rest`: return an
//                          array of rows if this plugin handles it, or null to pass. The first
//                          plugin (in `plugins` order) to return rows wins. This runs on every
//                          keystroke and every ctx.refresh(), so it must only read state, never
//                          start work: work started here would refresh, re-run it, and loop.
//   bare(query, ctx)       Rows to show when no plugin's query() handled the query. Every plugin's
//                          bare rows are shown, in `plugins` order.
//   select(row, ctx)       Required. Called with one of this plugin's rows when it's chosen.
//
// Rows are hs.chooser choices ({ text, subText?, valid?, ... }); any other fields are passed back
// to select(). The `pluginId` field is reserved. `ctx` is { name, seal, settings, refresh() };
// call refresh() to re-run the query once asynchronous results arrive.
//
// Plugins are loaded with require(), so a plugin's top level runs only once per config load and
// its module-level state survives stop()/start(). Keep the top level free of side effects.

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

function show() {
    if (!started) start()
    notifyQueryChanged(chooser.query)
    chooser.show()
}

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

function start() {
    if (started) return seal
    started = true
    ensureChooser()
    loadPlugins()
    for (const entry of loaded) callPlugin(entry, "start")
    console.log("[Seal] started")
    return seal
}

function stop() {
    if (!started) return seal
    started = false
    if (chooser) chooser.hide()
    for (const entry of loaded) callPlugin(entry, "stop")
    console.log("[Seal] stopped")
    return seal
}

const seal = module.exports = {
    start, stop, show, toggle,

    // Settings
    plugins: [...defaultPlugins],
    pluginSearchPaths: [`${hs.appinfo.configDir}/seal_plugins`, `${__dirname}/plugins`],

    // Filled in by start(): the loaded plugins' modules, keyed by name
    loadedPlugins: {},

    // Actions for bindHotkeys(), which hs.spoons.load() provides. As in v1, toggle hides Seal if
    // it's already showing.
    bindings: {
        show: { pressed: () => show(), message: "Show" },
        toggle: { pressed: () => toggle(), message: "Toggle" }
    }
}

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

const LOG = "[ConfigReloader]"
const STATE_KEY = "ConfigReloader.loopGuard"
// A load that starts this many seconds after our last reload wasn't caused by it (it was a
// manual reload, or a relaunch), so it doesn't count towards the loop guard
const RELOAD_STARTUP_ALLOWANCE = 15
// Flags meaning macOS dropped events, so we can't tell what changed
const DROPPED_FLAGS = ["mustScanSubDirs", "userDropped", "kernelDropped"]
// How many changed paths to name in the log line before summarising the rest
const LOG_PATH_LIMIT = 5

const defaultReloadOn = [/\.js$/]
const defaultIgnore = [/(^|\/)\./, /(^|\/)node_modules\//]
const defaultEvents = ["itemCreated", "itemRemoved", "itemRenamed", "itemModified"]

const obj = {
    /**
     * Patterns (RegExps or strings) for paths, relative to the config directory, whose changes
     * cause a reload. The default matches any `.js` file.
     * @type {(RegExp|string)[]}
     */
    reloadOn: [...defaultReloadOn],

    /**
     * Patterns for relative paths whose changes never cause a reload, even if they match
     * `reloadOn`. The default matches anything with a hidden path component, such as `.git/`,
     * and anything in `node_modules/`.
     * @type {(RegExp|string)[]}
     */
    ignore: [...defaultIgnore],

    /**
     * The path watcher flags that count as a change. The default is `itemCreated`,
     * `itemRemoved`, `itemRenamed` and `itemModified`.
     * @type {string[]}
     */
    events: [...defaultEvents],

    /**
     * Seconds without relevant changes to wait before reloading.
     * @type {number}
     */
    debounce: 1.5,

    /**
     * The most seconds to wait after the first change before reloading anyway.
     * @type {number}
     */
    maxWait: 10,

    /**
     * Early reloads in a row before the loop guard stops watching.
     * @type {number}
     */
    loopLimit: 3,

    /**
     * Seconds after `start()` in which a change makes its reload count as early.
     * @type {number}
     */
    loopSettle: 5,

    /**
     * Called with the changed relative paths just before reloading. Returning `false` cancels
     * that reload.
     * @type {((paths: string[]) => boolean|void)|null}
     */
    onReload: null,

    /**
     * The default `reloadOn`, to build on. Don't change it.
     * @type {RegExp[]}
     */
    defaultReloadOn,

    /**
     * The default `ignore`, to build on: e.g. `ignore: [...ConfigReloader.defaultIgnore, /^scratch\//]`.
     * Don't change it.
     * @type {RegExp[]}
     */
    defaultIgnore,

    /**
     * The default `events`, to build on. Don't change it.
     * @type {string[]}
     */
    defaultEvents,

    start, stop, isRunning, pause, resume, whilePaused, shutdown,
}

let watcher = null
let root = null          // the config directory, with symlinks resolved, as FSEvents reports it
let compiled = null      // { reloadOn, ignore, events } compiled by start()
let startedAt = 0        // Date.now() when watching started
let timer = null         // the debounce timer
let pending = null       // { paths: Set<string>, firstAt: ms } while a reload is due
let pauseDepth = 0

// MARK: - Helpers

function toRegExp(pattern, setting) {
    if (pattern instanceof RegExp) return pattern
    if (typeof pattern === "string") {
        try {
            return new RegExp(pattern)
        } catch (e) {
            throw new Error(`${LOG} ${setting} has an invalid pattern ${JSON.stringify(pattern)}: ${e.message}`, { cause: e })
        }
    }
    throw new Error(`${LOG} ${setting} must contain only RegExps or strings, not ${JSON.stringify(pattern)}`)
}

function compile() {
    for (const name of ["reloadOn", "ignore", "events"]) {
        if (!Array.isArray(obj[name])) throw new Error(`${LOG} ${name} must be an array`)
    }
    for (const name of ["debounce", "maxWait", "loopSettle"]) {
        if (typeof obj[name] !== "number" || !(obj[name] >= 0)) throw new Error(`${LOG} ${name} must be a number of seconds`)
    }
    if (!Number.isInteger(obj.loopLimit) || obj.loopLimit < 1) throw new Error(`${LOG} loopLimit must be a whole number of at least 1`)
    if (obj.onReload !== null && typeof obj.onReload !== "function") throw new Error(`${LOG} onReload must be a function or null`)
    return {
        reloadOn: obj.reloadOn.map(p => toRegExp(p, "reloadOn")),
        ignore: obj.ignore.map(p => toRegExp(p, "ignore")),
        events: new Set(obj.events),
    }
}

// path relative to the config directory, "" for the directory itself, or null if it's outside it
function relative(path) {
    if (path === root) return ""
    if (path.startsWith(root + "/")) return path.slice(root.length + 1)
    return null
}

function isRelevant(rel) {
    if (compiled.ignore.some(re => re.test(rel))) return false
    return compiled.reloadOn.some(re => re.test(rel))
}

function describe(paths) {
    const list = [...paths]
    const shown = list.slice(0, LOG_PATH_LIMIT).join(", ")
    return list.length > LOG_PATH_LIMIT ? `${shown} and ${list.length - LOG_PATH_LIMIT} more` : shown
}

// MARK: - Loop guard

function readGuard() {
    try {
        const raw = hs.userdefaults.get(STATE_KEY)
        if (typeof raw !== "string") return { count: 0, at: 0 }
        const state = JSON.parse(raw)
        return { count: Number(state.count) || 0, at: Number(state.at) || 0 }
    } catch (e) {
        return { count: 0, at: 0 }
    }
}

function writeGuard(count) {
    try {
        hs.userdefaults.set(STATE_KEY, JSON.stringify({ count, at: Date.now() }))
    } catch (e) {
        console.warn(`${LOG} couldn't save the loop guard's state: ${e.message}`)
    }
}

// MARK: - Reloading

function cancelTimer() {
    if (timer) { timer.stop(); timer = null }
}

function schedule() {
    cancelTimer()
    if (!pending || pauseDepth > 0) return
    const waited = (Date.now() - pending.firstAt) / 1000
    const delay = Math.max(0, Math.min(obj.debounce, obj.maxWait - waited))
    timer = hs.timer.doAfter(delay, fire)
}

function fire() {
    timer = null
    if (!pending || pauseDepth > 0) return
    const { paths, firstAt } = pending
    pending = null

    if (obj.onReload) {
        let result
        try {
            result = obj.onReload([...paths])
        } catch (e) {
            console.error(`${LOG} onReload threw, reloading anyway: ${e.message}`)
        }
        if (result === false) {
            console.log(`${LOG} onReload cancelled the reload for: ${describe(paths)}`)
            return
        }
    }

    const early = (firstAt - startedAt) / 1000 < obj.loopSettle
    const guard = readGuard()
    writeGuard(early ? guard.count + 1 : 0)

    console.log(`${LOG} reloading, because these changed: ${describe(paths)}`)
    hs.reload()
}

function note(rel) {
    if (!pending) pending = { paths: new Set(), firstAt: Date.now() }
    pending.paths.add(rel)
}

function handleEvents(paths, flags) {
    let changed = false
    paths.forEach((path, i) => {
        const f = flags[i] || []

        if (f.some(flag => DROPPED_FLAGS.includes(flag))) {
            note(`(events dropped under ${relative(path) || "the config directory"})`)
            changed = true
            return
        }
        if (f.includes("rootChanged")) {
            console.warn(`${LOG} the config directory ${root} was moved or deleted; reloads may stop working until Hammerspoon 2 is restarted`)
            return
        }
        if (!f.some(flag => compiled.events.has(flag))) return

        const rel = relative(path)
        if (rel === null || rel === "") return
        if (!isRelevant(rel)) return
        note(rel)
        changed = true
    })
    if (changed) schedule()
}

// MARK: - API

/**
 * Starts watching the config directory. Does nothing if it's already watching, or if the loop
 * guard has stopped it.
 * @returns {Object} The Spoon, so calls can be chained
 * @throws {Error} If one of the settings is invalid
 */
function start() {
    if (watcher) return obj
    compiled = compile()

    const guard = readGuard()
    const sinceLastReload = (Date.now() - guard.at) / 1000
    if (guard.count >= obj.loopLimit && sinceLastReload < RELOAD_STARTUP_ALLOWANCE) {
        writeGuard(0)
        console.error(`${LOG} not watching for changes: the last ${guard.count} reloads were each caused by a change within ${obj.loopSettle}s of the config loading, which looks like the config is changing its own files. Fix that, then reload to start watching again.`)
        return obj
    }
    if (guard.count > 0 && sinceLastReload >= RELOAD_STARTUP_ALLOWANCE) writeGuard(0)

    const configDir = hs.appinfo.configDir
    root = (hs.fs.pathToAbsolute(configDir) || configDir).replace(/\/+$/, "")
    startedAt = Date.now()
    watcher = hs.fs.createPathWatcher(root)
    watcher.setCallback((paths, flags) => handleEvents(paths, flags)).start()
    console.log(`${LOG} watching ${root}`)
    return obj
}

/**
 * Stops watching, and forgets any changes that hadn't caused a reload yet.
 * @returns {Object} The Spoon, so calls can be chained
 */
function stop() {
    cancelTimer()
    pending = null
    pauseDepth = 0
    if (watcher) {
        watcher.destroy()
        watcher = null
        console.log(`${LOG} stopped`)
    }
    return obj
}

/**
 * Whether the config directory is being watched.
 * @returns {boolean} `true` if it's watching
 */
function isRunning() {
    return watcher !== null
}

/**
 * Holds off reloading until a matching `resume()`. Changes are still collected, and cause one
 * reload after the last `resume()`. Pauses nest.
 * @returns {Object} The Spoon, so calls can be chained
 */
function pause() {
    pauseDepth += 1
    cancelTimer()
    return obj
}

/**
 * Undoes a `pause()`. Once nothing is paused, reloads if anything changed in the meantime.
 * @returns {Object} The Spoon, so calls can be chained
 */
function resume() {
    if (pauseDepth === 0) return obj
    pauseDepth -= 1
    if (pauseDepth === 0 && pending) {
        // Give the debounce a chance to see the end of whatever was going on
        pending.firstAt = Date.now()
        schedule()
    }
    return obj
}

/**
 * Pauses until `work` finishes, then resumes, so there's at most one reload afterwards.
 * @template T
 * @param {Promise<T>|(() => (T | Promise<T>))} work A Promise, or a function, which may return a Promise
 * @returns {Promise<T>} A Promise that settles as `work` does
 */
function whilePaused(work) {
    pause()
    /** @type {Promise<T>} */
    let result
    try {
        result = Promise.resolve(typeof work === "function" ? work() : work)
    } catch (e) {
        resume()
        return Promise.reject(e)
    }
    return result.finally(() => resume())
}

/**
 * Called by Hammerspoon 2 when the config is reloaded or it quits. Stops watching.
 */
function shutdown() {
    stop()
}

module.exports = obj

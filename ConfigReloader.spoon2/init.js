// ConfigReloader — reloads the Hammerspoon 2 config when the files in its directory change.
//
// It watches the config directory (hs.appinfo.configDir) with hs.fs.createPathWatcher(), and
// decides whether each change should cause a reload:
//   - Only changes that create, remove, rename or modify something count (see `events`), so
//     metadata-only changes (Spotlight, backup tools, `touch`, quarantine xattrs) are ignored.
//   - The changed path, relative to the config directory (e.g. "init.js" or
//     "Spoons/Foo.spoon2/init.js"), must match one of `reloadOn` and none of `ignore`. `ignore`
//     wins. Matching relative paths means patterns don't depend on where the config lives, and a
//     pattern for hidden files doesn't match the (often hidden) config directory itself.
//   - If macOS reports that it dropped events, we can't know what changed, so that counts too.
//
// Changes are debounced: the reload waits until nothing relevant has changed for `debounce`
// seconds, so a burst of writes (an editor's save, hs.spoons.install() copying a Spoon in)
// causes one reload. `maxWait` stops a steady stream of changes putting it off forever.
//
// For work that writes into the config directory over a longer time, such as
// hs.spoons.updateAll() (which downloads and installs Spoons one batch at a time), wrap it in
// whilePaused(): changes are collected while it runs, and there's at most one reload after it
// finishes.
//
// Loop guard: a config that writes a matching file into its own directory every time it loads
// would reload forever. A reload whose first change came within `loopSettle` seconds of the
// watcher starting counts as "early"; after `loopLimit` early reloads in a row, start() refuses
// to watch and logs an error. The next reload (manual, or after fixing the config) starts
// watching again.
//
// Limitation: when a whole directory is moved into or out of the config directory, macOS reports
// only the directory, not the files inside it, and the default patterns don't match a directory.
// hs.spoons.install() copies Spoons in file by file, so it isn't affected.
//
// Settings (set them directly, or with hs.spoons.use()'s config option, before start()):
//   reloadOn  - patterns (RegExps or strings) for relative paths whose changes cause a reload
//               (default: any .js file)
//   ignore    - patterns for relative paths whose changes never cause a reload, even if they
//               match reloadOn (default: anything with a hidden path component, such as .git/,
//               and anything in node_modules/)
//   events    - the pathwatcher flags that count as a change (default: itemCreated,
//               itemRemoved, itemRenamed, itemModified)
//   debounce  - seconds without relevant changes to wait before reloading (default 1.5)
//   maxWait   - most seconds to wait after the first change before reloading anyway (default 10)
//   loopLimit - early reloads in a row before the loop guard stops watching (default 3)
//   loopSettle - seconds after start() in which a change makes its reload "early" (default 5)
//   onReload  - optional function called with the changed relative paths just before reloading;
//               returning false cancels that reload
//
// Usage:
//   hs.spoons.use("ConfigReloader", { source: "cmsj/Spoons2", start: true })
//
//   // or, configured:
//   hs.spoons.use("ConfigReloader", {
//       source: "cmsj/Spoons2",
//       config: { ignore: [/(^|\/)\./, /^scratch\//], debounce: 3 },
//       start: true,
//   })
//
//   // Install updates without reloading after each Spoon
//   hs.spoons.ConfigReloader.whilePaused(() => hs.spoons.updateAll())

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
    /// Patterns for relative paths whose changes cause a reload
    reloadOn: [...defaultReloadOn],
    /// Patterns for relative paths whose changes never cause a reload. These win over reloadOn.
    ignore: [...defaultIgnore],
    /// The pathwatcher flags that count as a change
    events: [...defaultEvents],
    /// Seconds without relevant changes to wait before reloading
    debounce: 1.5,
    /// Most seconds to wait after the first change before reloading anyway
    maxWait: 10,
    /// Early reloads in a row before the loop guard stops watching
    loopLimit: 3,
    /// Seconds after start() in which a change makes its reload count as early
    loopSettle: 5,
    /// Optional (paths: string[]) => boolean|void, called before reloading. false cancels it.
    onReload: null,

    /// The defaults, to build on: e.g. ignore: [...ConfigReloader.defaultIgnore, /^scratch\//]
    defaultReloadOn,
    defaultIgnore,
    defaultEvents,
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
            throw new Error(`${LOG} ${setting} has an invalid pattern ${JSON.stringify(pattern)}: ${e.message}`)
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

/// Starts watching the config directory. Validates the settings first, throwing if one is wrong.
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

/// Stops watching, and forgets any changes that hadn't caused a reload yet.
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

/// Whether the config directory is being watched
function isRunning() {
    return watcher !== null
}

/// Holds off reloading until a matching resume(). Changes are still collected, and cause one
/// reload after the last resume(). Pauses nest.
function pause() {
    pauseDepth += 1
    cancelTimer()
    return obj
}

/// Undoes a pause(). Once nothing is paused, reloads if anything changed in the meantime.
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

/// Pauses until work finishes. work is a Promise, or a function, which may return a Promise.
/// Returns a Promise that settles as work does.
function whilePaused(work) {
    pause()
    let result
    try {
        result = Promise.resolve(typeof work === "function" ? work() : work)
    } catch (e) {
        resume()
        return Promise.reject(e)
    }
    return result.finally(() => resume())
}

obj.start = start
obj.stop = stop
obj.isRunning = isRunning
obj.pause = pause
obj.resume = resume
obj.whilePaused = whilePaused

// Called by hs.spoons before the config is torn down
obj.shutdown = function () {
    stop()
}

module.exports = obj

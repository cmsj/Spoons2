/**
 * Gives each of your favourite apps a hotkey that toggles it: pressing it launches the app if it
 * isn't running, brings it to the front if it is, or hides it if it's already at the front. All
 * of the hotkeys share one set of `modifiers`, and `apps` says which key is for which app.
 *
 * ### App names
 *
 * Use an app's name as Finder shows it in `/Applications`, without the `.app`, such as
 * `"Visual Studio Code"` (rather than `"Code"`, the name it has in the menu bar).
 *
 * @example
 * hs.spoons.use("AppHotkeys", {
 *     config: {
 *         modifiers: ["cmd", "alt", "ctrl"],
 *         apps: {
 *             "Safari": "s",
 *             "Mail": "m",
 *             "Visual Studio Code": "v",
 *         },
 *     },
 *     start: true,
 * })
 */

const obj = {
    /**
     * The modifier keys every hotkey uses: any of `"cmd"`, `"alt"`, `"ctrl"` and `"shift"`.
     * To change it while running, call `stop()` and then `start()` afterwards.
     * @type {string[]}
     */
    modifiers: ["cmd", "alt", "ctrl"],

    /**
     * The key for each app, keyed by the app's name, such as `{ "Safari": "s" }`. A key is a name
     * or character (`"s"`, `"f1"`, `"space"`), or a numeric key code. To change it while running,
     * call `stop()` and then `start()` afterwards.
     * @type {Record<string, string|number>}
     */
    apps: {},

    start, stop, toggle,
}

/** @type {HSHotkey[]|null} */
let hotkeys = null   // null when stopped

// The running app called `name`, or null
function findApp(name) {
    // An app's own name can differ from its bundle's, which is what Finder shows and `open -a`
    // uses: Visual Studio Code.app calls itself "Code". So look for either.
    return hs.application.matchingName(name)
        ?? hs.application.runningApplications().find(app =>
            app.bundlePath?.replace(/\/$/, "").endsWith(`/${name}.app`))
        ?? null
}

/**
 * Binds a hotkey for each of `apps`. Does nothing if it's already running. A hotkey that can't be
 * bound is logged to the Console, and doesn't stop the others being bound.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function start() {
    if (hotkeys) return obj

    hotkeys = []
    for (const [name, key] of Object.entries(obj.apps)) {
        const hotkey = hs.hotkey.bind(obj.modifiers, key, () => toggle(name))
        if (hotkey) hotkeys.push(hotkey)
        else console.error(`[AppHotkeys] Couldn't bind ${[...obj.modifiers, key].join("+")} for ${name}`)
    }
    return obj
}

/**
 * Removes the hotkeys.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function stop() {
    hotkeys?.forEach(hotkey => hotkey.destroy())
    hotkeys = null
    return obj
}

/**
 * Toggles an app, as its hotkey does: launches it if it isn't running, hides it if it's the
 * frontmost app, and otherwise brings it to the front. It doesn't need to be one of `apps`.
 * @param {string} name The app's name
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function toggle(name) {
    const app = findApp(name)
    if (app?.isActive && !app.isHidden) {
        app.hide()
        return obj
    }

    // Opening an app that's already running does what clicking its Dock icon does: it unhides and
    // focuses it, and asks it for a window if it has none, which activate() wouldn't.
    const args = app?.bundlePath ? [app.bundlePath] : ["-a", name]
    hs.task.runAsync("/usr/bin/open", args)
        .catch(err => console.error(`[AppHotkeys] Couldn't open ${name}: ${err.stderr?.trim() || err.message}`))
    return obj
}

module.exports = obj

/**
 * Watches for incoming macOS Screen Sharing sessions (someone viewing or controlling this Mac),
 * and calls listeners registered with `on()` when a session starts and when it ends.
 *
 * It polls for the `ScreensharingAgent` process, which runs for incoming sessions (including
 * view-only ones), not for the Screen Sharing app connecting to other Macs. If macOS keeps the
 * agent alive briefly after a session ends, the `ended` listeners are called once it exits.
 * Listeners are called only when the state changes, and the first check after `start()` counts
 * as a change, so each listener for the current state is called once at startup.
 *
 * @example
 * hs.spoons.use("ScreenSharingWatcher", {
 *     fn: (watcher) => {
 *         watcher.on("started", () => console.log("Screen sharing started"))
 *         watcher.on("ended", () => console.log("Screen sharing ended"))
 *     },
 *     start: true,
 * })
 */

const LOG = "[ScreenSharingWatcher]"
const EVENTS = ["started", "ended"]

// Listener sets, per event name
const listeners = { started: new Set(), ended: new Set() }

let timer = null          // the polling HSTimer, while started
let task = null           // the in-flight pgrep HSTask
let previousState = null  // the last observed state, or null before the first check
let errorReported = false // whether an alert has been shown since the last successful check

const spoon = module.exports = {
    /**
     * Seconds between checks for the Screen Sharing agent. Changes take effect at the next `start()`.
     * @type {number}
     */
    pollInterval: 3,

    /**
     * The name of the process to look for, matched exactly (`pgrep -x`).
     * @type {string}
     */
    processName: "ScreensharingAgent",

    /**
     * Whether the most recent check found a Screen Sharing session, or `null` before the first check.
     * @type {boolean|null}
     */
    get isSessionActive() { return previousState },

    on, off, once, start, stop,
}

/**
 * Registers a listener for an event.
 * @param {string} event `"started"` or `"ended"`
 * @param {(active: boolean) => void} listener Called with the new state when the event happens
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function on(event, listener) {
    checkEvent(event)
    if (typeof listener !== "function") throw new Error(`${LOG} listener must be a function`)
    listeners[event].add(listener)
    return spoon
}

/**
 * Removes a listener added with `on()`. A listener added with `once()` can't be removed.
 * @param {string} event `"started"` or `"ended"`
 * @param {(active: boolean) => void} listener The listener to remove
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function off(event, listener) {
    checkEvent(event)
    listeners[event].delete(listener)
    return spoon
}

/**
 * Registers a listener that is called the next time an event happens, then removed.
 * @param {string} event `"started"` or `"ended"`
 * @param {(active: boolean) => void} listener Called with the new state when the event happens
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function once(event, listener) {
    if (typeof listener !== "function") throw new Error(`${LOG} listener must be a function`)
    const wrapped = (active) => {
        off(event, wrapped)
        listener(active)
    }
    return on(event, wrapped)
}

function checkEvent(event) {
    if (!EVENTS.includes(event)) {
        throw new Error(`${LOG} unknown event "${event}" (expected ${EVENTS.join(" or ")})`)
    }
}

// One pgrep check. Skipped while the previous one is still running.
function check() {
    if (task) return

    task = hs.task.create("/usr/bin/pgrep", ["-x", spoon.processName], (code, reason, error) => {
        task = null
        if (!timer) return // stopped while pgrep was running

        // pgrep exits 0 if it found the process, 1 if it didn't, and anything else if it failed.
        if (code !== 0 && code !== 1) {
            if (reason === "launchFailed") {
                reportError(`couldn't run pgrep: ${error ?? reason}`)
            } else {
                reportError(`pgrep failed (${reason}, exit code ${code})`)
            }
            return // keep the last known state
        }
        errorReported = false
        update(code === 0)
    })
    task.start()
}

// Calls the listeners if the state has changed.
function update(active) {
    if (active === previousState) return
    previousState = active
    const event = active ? "started" : "ended"
    console.log(`${LOG} session ${event}`)
    for (const listener of [...listeners[event]]) {
        try {
            listener(active)
        } catch (e) {
            console.error(`${LOG} "${event}" listener threw: ${e.message}`)
        }
    }
}

function reportError(message) {
    console.error(`${LOG} ${message}`)
    if (!errorReported) {
        errorReported = true
        hs.ui.alert("ScreenSharingWatcher: see the Hammerspoon Console").duration(5).show()
    }
}

/**
 * Starts polling for Screen Sharing sessions, checking straight away. Does nothing if it's already started.
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function start() {
    if (timer) return spoon
    timer = hs.timer.doEvery(spoon.pollInterval, check)
    check()
    return spoon
}

/**
 * Stops polling. Does nothing if it's already stopped. The next `start()` calls the listeners for
 * the current state again.
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function stop() {
    if (!timer) return spoon
    timer.stop()
    timer = null
    previousState = null
    return spoon
}

/**
 * Starts and stops a macOS Screen Sharing session to another Mac with the `connect`,
 * `disconnect` or `toggle` hotkeys. It uses the password saved in the keychain for the configured
 * user, skips the "Select Screen Sharing Type" prompt (High Performance or Standard), and makes
 * the session window fullscreen once it connects.
 *
 * ### How it works
 *
 * Screen Sharing's AppleScript dictionary can only open a `vnc://` URL, so this Spoon opens the
 * URL itself and uses Accessibility to watch and drive the session window:
 *
 * - Connecting opens `vnc://user@host?<mode options>`. Including the username lets Screen Sharing
 *   find the password saved in the keychain, and the mode options skip the "Select Screen Sharing
 *   Type" prompt. Opening the URL while that host's session is already up just reuses its window.
 * - A session window only contains an `AXSharedScreen` element once it's connected, so that's
 *   what tells a live session apart from its sign-in sheet. Once it appears, the window is made
 *   fullscreen (Screen Sharing has no setting to open sessions fullscreen).
 * - Disconnecting closes the session window, or quits Screen Sharing if no other session is open.
 *
 * @example
 * hs.spoons.use("ScreenSharing", {
 *     config: { host: "other-mac.local", user: "me" },
 *     hotkeys: { toggle: [["cmd", "alt", "ctrl"], "s"] },
 * })
 */

const obj = {
    /**
     * The Mac to connect to: an address or hostname, optionally with `:port`. Required.
     * @type {string|null}
     */
    host: null,

    /**
     * The username to sign in as, so Screen Sharing can use the password saved in the keychain.
     * Without it, Screen Sharing asks for the password.
     * @type {string|null}
     */
    user: null,

    /**
     * `"highPerformance"` or `"standard"`. High Performance gives the session its own virtual
     * display; Standard mirrors the remote Mac's screen.
     * @type {string}
     */
    mode: "highPerformance",

    /**
     * Whether to make the session window fullscreen once it connects.
     * @type {boolean}
     */
    fullscreen: true,

    /**
     * Seconds to wait for the session to connect, including any time spent typing a password,
     * before giving up on making it fullscreen.
     * @type {number}
     */
    connectTimeout: 60,

    bindings: {
        /** Starts a session, or brings its window forward if one is already open. */
        connect: { pressed: () => { connect() }, message: "Start screen sharing" },
        /** Ends the session. */
        disconnect: { pressed: () => { disconnect() }, message: "Stop screen sharing" },
        /** Ends the session if one is open (or connecting), and otherwise starts one. */
        toggle: { pressed: () => { toggle() }, message: "Start or stop screen sharing" },
    },

    connect, disconnect, toggle, isConnected, stop,
}

const LOG = "[ScreenSharing]"
const BUNDLE_ID = "com.apple.ScreenSharing"
const POLL_INTERVAL = 0.25   // seconds between checks while waiting for the session to connect
const LAUNCH_TIMEOUT = 10    // seconds to allow Screen Sharing to launch after opening the URL

// The URL query that picks each connection type without Screen Sharing asking which to use
const MODE_QUERIES = {
    highPerformance: "quality=high&numVirtualDisplays=1",
    standard: "quality=adaptive",
}

let sessionWindowID = null   // id of the session window this Spoon opened, once it's connected
let waitTimer = null         // polls for the session to connect after connect()

function app() {
    return hs.application.matchingBundleID(BUNDLE_ID)
}

// Whether a window is a connected session, rather than a sign-in sheet, the Connections browser,
// or the untitled helper window Screen Sharing adds while a session is fullscreen
function isSession(win) {
    if (!win.isStandard) return false
    const ax = win.axElement()
    return !!ax && ax.children().some(c => c.role === "AXSharedScreen")
}

function sessionWindows() {
    const a = app()
    return a ? a.allWindows.filter(isSession) : []
}

// The session window for our host: the one this Spoon saw connect, if it's still open. Failing
// that (e.g. after Hammerspoon reloads), the only session window, if there's exactly one.
function ourSession(sessions) {
    if (sessionWindowID !== null) {
        const w = sessions.find(w => w.id === sessionWindowID)
        if (w) return w
        sessionWindowID = null
    }
    return sessions.length === 1 ? sessions[0] : null
}

function url() {
    const query = MODE_QUERIES[obj.mode]
    const user = obj.user ? `${encodeURIComponent(obj.user)}@` : ""
    return `vnc://${user}${obj.host}?${query}`
}

function stopWaiting() {
    if (waitTimer) { waitTimer.stop(); waitTimer = null }
}

function present(win) {
    sessionWindowID = win.id
    win.focus()
    if (obj.fullscreen && !win.isFullscreen) win.isFullscreen = true
}

/**
 * Starts a session to `host`, or brings its window forward if one is already open, and makes it
 * fullscreen once it connects.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function connect() {
    if (!obj.host) {
        console.error(`${LOG} host must be set`)
        return obj
    }
    if (!MODE_QUERIES[obj.mode]) {
        console.error(`${LOG} mode must be one of ${Object.keys(MODE_QUERIES).join(", ")}, not ${JSON.stringify(obj.mode)}`)
        return obj
    }

    // A connect() already in progress will finish the job; let it.
    if (waitTimer) return obj

    const before = sessionWindows()
    const existing = ourSession(before)
    if (existing && existing.id === sessionWindowID) {
        present(existing)
        return obj
    }

    const target = url()
    console.log(`${LOG} connecting to ${obj.host} (${obj.mode})`)
    if (!hs.urlevent.openURLWithBundle(target, BUNDLE_ID)) {
        console.error(`${LOG} Screen Sharing didn't accept ${target}`)
        return obj
    }

    // Wait for a session window that wasn't already open before connecting
    const known = new Set(before.map(w => w.id))
    const asked = Date.now()
    let seenRunning = false
    waitTimer = hs.timer.doEvery(POLL_INTERVAL, () => {
        // Screen Sharing quits by itself when a connection fails or its sign-in is cancelled.
        // Give it a few seconds to launch first, though.
        if (app()) {
            seenRunning = true
        } else if (seenRunning || (Date.now() - asked) / 1000 >= LAUNCH_TIMEOUT) {
            stopWaiting()
            console.log(`${LOG} Screen Sharing quit before ${obj.host} connected`)
            return
        }

        const win = sessionWindows().find(w => !known.has(w.id))
        if (win) {
            stopWaiting()
            console.log(`${LOG} connected to ${obj.host} ("${win.title}")`)
            present(win)
        } else if ((Date.now() - asked) / 1000 >= obj.connectTimeout) {
            stopWaiting()
            console.error(`${LOG} ${obj.host} hadn't connected after ${obj.connectTimeout}s; giving up waiting for it`)
        }
    })
    return obj
}

/**
 * Ends the session to `host`. Quits Screen Sharing if no other session is open, and otherwise
 * just closes this session's window.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function disconnect() {
    stopWaiting()
    const a = app()
    if (!a) return obj

    const sessions = sessionWindows()
    const ours = ourSession(sessions)
    const others = sessions.filter(w => w !== ours)
    sessionWindowID = null

    if (others.length === 0) {
        console.log(`${LOG} disconnecting; no other sessions, so quitting Screen Sharing`)
        a.kill()
    } else if (ours) {
        console.log(`${LOG} disconnecting from ${obj.host} ("${ours.title}"); ${others.length} other session(s) still open`)
        ours.close()
    } else {
        console.log(`${LOG} no session to ${obj.host} is open (${others.length} other session(s) are)`)
    }
    return obj
}

/**
 * Whether a session to `host` is open. Only reliable for sessions this Spoon started, or when
 * it's the only session open.
 * @returns {boolean} `true` if a session is open
 */
function isConnected() {
    return ourSession(sessionWindows()) !== null
}

/**
 * Disconnects if a session to `host` is open (or connecting), and otherwise connects.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function toggle() {
    if (waitTimer || isConnected()) return disconnect()
    return connect()
}

/**
 * Stops waiting for a session to connect. It doesn't end the session.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function stop() {
    stopWaiting()
    return obj
}

module.exports = obj

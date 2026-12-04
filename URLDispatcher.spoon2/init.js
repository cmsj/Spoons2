/**
 * With Hammerspoon 2 set as the default web browser, sends each `http`/`https` link to a different
 * browser or app, chosen by a pattern on the URL or by the app the link was opened from. Ported
 * from the Hammerspoon v1 Spoon.
 *
 * Each link is checked against `urlPatterns` first, then (by the name of the app it came from)
 * against `appPatterns`, and the first match's handler is called with the URL. If nothing
 * matches, the URL is opened with the `defaultHandler` app, or with the system default if there
 * isn't one. Set them all with `configure()`.
 *
 * @example
 * const inChrome = (url) => hs.urlevent.openURLWithBundle(url, "com.google.Chrome")
 * hs.spoons.use("URLDispatcher", {
 *     fn: (dispatcher) => dispatcher.configure({
 *         urlPatterns: [{ regex: /^https:\/\/meet\.google\.com\//, handler: inChrome }],
 *         appPatterns: [{ appName: "Slack", handler: inChrome }],
 *         defaultHandler: "com.apple.Safari",
 *     }),
 *     start: true,
 * })
 */

let urlPatterns = []   // [{ regex, handler }]
let appPatterns = []   // [{ appName, handler }]
let defaultHandler = null
let started = false

function matchApp(senderPID) {
    if (!senderPID) return null
    const app = hs.application.fromPID(senderPID)
    return app ? app.name : null
}

function dispatch(scheme, host, params, fullURL, senderPID) {
    for (const { regex, handler } of urlPatterns) {
        if (regex.test(fullURL)) {
            console.log(`[URLDispatcher] "${fullURL}" matched URL pattern ${regex}`)
            handler(fullURL)
            return
        }
    }

    const appName = matchApp(senderPID)
    if (appName) {
        for (const { appName: pattern, handler } of appPatterns) {
            if (appName === pattern) {
                console.log(`[URLDispatcher] "${fullURL}" matched app pattern "${pattern}" (sender: ${appName})`)
                handler(fullURL)
                return
            }
        }
    }

    if (defaultHandler) {
        hs.urlevent.openURLWithBundle(fullURL, defaultHandler)
    } else {
        hs.urlevent.openURL(fullURL)
    }
}

/**
 * Sets where links go, replacing anything set before.
 * @param {Object} options
 * @param {{regex: RegExp, handler: (url: string) => void}[]} [options.urlPatterns] URL patterns,
 *   checked in order. The first whose `regex` matches the URL has its `handler` called with it.
 * @param {{appName: string, handler: (url: string) => void}[]} [options.appPatterns] Checked, in
 *   order, when no URL pattern matches. The first whose `appName` is the name of the app the
 *   link came from has its `handler` called with it.
 * @param {string} [options.defaultHandler] The bundle ID of the app that opens links nothing
 *   else matches. Without it, they go to the system default.
 * @returns {Object} The Spoon, so calls can be chained
 */
function configure(options) {
    urlPatterns = options.urlPatterns || []
    appPatterns = options.appPatterns || []
    defaultHandler = options.defaultHandler || null
    return module.exports
}

/**
 * Starts receiving links. Hammerspoon 2 must be the default web browser.
 * @returns {Object} The Spoon, so calls can be chained
 */
function start() {
    if (started) return module.exports
    hs.urlevent.httpCallback = (scheme, host, params, fullURL, senderPID) => {
        dispatch(scheme, host, params, fullURL, senderPID)
    }
    started = true
    console.log("[URLDispatcher] started")
    return module.exports
}

/**
 * Stops receiving links.
 * @returns {Object} The Spoon, so calls can be chained
 */
function stop() {
    if (!started) return module.exports
    hs.urlevent.httpCallback = null
    started = false
    console.log("[URLDispatcher] stopped")
    return module.exports
}

module.exports = { configure, start, stop }

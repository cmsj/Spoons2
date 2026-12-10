/**
 * Masks the square corners of every screen with a small black rounded cutout, so they look like a
 * rounded-corner display. The overlays are click-through, show on every Space (including over
 * fullscreen apps), and are redrawn when screens change. Ported from the Hammerspoon v1 Spoon.
 *
 * ### How it works
 *
 * Like v1, it uses `hs.canvas` path clipping: a small canvas sits over each physical screen
 * corner, with a circle centred on the canvas's inner corner punching a hole out of an opaque
 * rectangle (`build`, `clip` and `reversePath`), which leaves only a thin curved sliver over the
 * true screen corner. The corners' radius is fixed at 12 points.
 *
 * @example
 * hs.spoons.use("RoundedCorners", { start: true })
 */

const RADIUS = 12
let cornerCanvases = []
let watchingScreens = false
const onScreensChange = () => render()

// `center` is the RADIUS x RADIUS box's INNER corner (opposite the physical screen
// corner) — the punch-out circle sweeps outward from there, leaving a black sliver only
// where the circle doesn't reach: the box's outer, physical-corner triangle.
//
// Both the box's on-screen position and its content coordinates use the same top-left
// origin, y-down convention, so "inner corner" means the same thing in both.
function makeCorner(boxX, boxY, center) {
    return hs.canvas.create({ x: boxX, y: boxY, w: RADIUS, h: RADIUS })
        .appendElements([
            { action: "build", type: "rectangle" },
            { action: "clip", type: "circle", center, radius: RADIUS, reversePath: true },
            { action: "fill", type: "rectangle", frame: { x: 0, y: 0, w: RADIUS, h: RADIUS }, fillColor: { red: 0, green: 0, blue: 0, alpha: 1 } },
            { type: "resetClip" },
        ])
        // hs.canvas.windowLevels exposes raw numeric levels (not opaque names), so this
        // can sit one level above the screen saver exactly like v1 did.
        .levelValue(hs.canvas.windowLevels.screenSaver + 1)
        // behavior() replaces the whole collection behavior, so the flags must be set
        // together. canJoinAllSpaces + fullScreenAuxiliary keeps the corners on every
        // Space of every display, including over fullscreen apps.
        .behaviorList(["canJoinAllSpaces", "fullScreenAuxiliary", "stationary", "ignoresCycle"])
        // Not click-activating: clicks never bring Hammerspoon forward, and (with a Dock
        // icon showing) it's what lets the canvas appear over fullscreen apps at all.
        .clickActivating(false)
        // Full click pass-through, so these purely decorative overlays never intercept
        // clicks meant for whatever is underneath them.
        .ignoreMouseEvents(true)
        .show()
}

/**
 * Redraws the corners on every screen. `start()` calls it, and it's called again whenever the
 * screens change.
 */
function render() {
    cornerCanvases.forEach((c) => c.destroy())
    cornerCanvases = []

    for (const screen of hs.screen.all()) {
        const f = screen.fullFrame

        cornerCanvases.push(makeCorner(f.x, f.y, { x: RADIUS, y: RADIUS }))                             // top-left
        cornerCanvases.push(makeCorner(f.x + f.w - RADIUS, f.y, { x: 0, y: RADIUS }))                   // top-right
        cornerCanvases.push(makeCorner(f.x, f.y + f.h - RADIUS, { x: RADIUS, y: 0 }))                   // bottom-left
        cornerCanvases.push(makeCorner(f.x + f.w - RADIUS, f.y + f.h - RADIUS, { x: 0, y: 0 }))         // bottom-right
    }
}

/**
 * Draws the corners, and redraws them whenever the screens change.
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function start() {
    render()
    if (!watchingScreens) {
        hs.screen.on('change', onScreensChange)
        watchingScreens = true
    }
    console.log("[RoundedCorners] started")
    return spoon
}

/**
 * Removes the corners.
 * @returns {typeof spoon} The Spoon, so calls can be chained
 */
function stop() {
    // Stop watching the screens, or the next change would draw the corners again
    if (watchingScreens) {
        hs.screen.off('change', onScreensChange)
        watchingScreens = false
    }
    cornerCanvases.forEach((c) => c.destroy())
    cornerCanvases = []
    console.log("[RoundedCorners] stopped")
    return spoon
}

const spoon = module.exports = { start, stop, render }

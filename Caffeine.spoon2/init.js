/**
 * A menubar icon (a coffee cup) that toggles preventing the display from sleeping. Click it, or
 * bind the `toggle` hotkey. Ported from the Hammerspoon v1 Spoon.
 *
 * @example
 * hs.spoons.use("Caffeine", {
 *     hotkeys: { toggle: [["cmd", "alt", "ctrl"], "c"] },   // optional: clicking the icon toggles too
 *     start: true,
 * })
 */

let menuItem = null
let active = false

function render() {
    menuItem.setIcon(HSImage.fromSymbol(active ? "cup.and.saucer.fill" : "cup.and.saucer"))
    menuItem.setTooltip(active ? "Caffeine: sleep prevented" : "Caffeine: idle")
}

/**
 * Prevents the display from sleeping, or allows it to again.
 * @param {boolean} newState `true` to prevent display sleep, `false` to allow it
 */
function setState(newState) {
    if (newState === active) return
    if (newState) {
        hs.power.preventSleep("display")
    } else {
        hs.power.allowSleep("display")
    }
    active = newState
    if (menuItem) render()
}

/**
 * Prevents the display from sleeping if it's allowed to, or allows it to if it isn't.
 */
function toggle() {
    setState(!active)
}

/**
 * Shows the menubar icon. Does nothing if it's already showing.
 * @returns {Object} The Spoon, so calls can be chained
 */
function start() {
    if (menuItem) return module.exports
    menuItem = hs.menubar.create(false)
    menuItem.setClickCallback(() => toggle())
    render()
    console.log("[Caffeine] started")
    return module.exports
}

/**
 * Allows the display to sleep again, and removes the menubar icon.
 * @returns {Object} The Spoon, so calls can be chained
 */
function stop() {
    setState(false)
    if (menuItem) { menuItem.destroy(); menuItem = null }
    console.log("[Caffeine] stopped")
    return module.exports
}

module.exports = {
    start, stop, setState, toggle,

    // Actions for bindHotkeys(), which hs.spoons.load() provides
    bindings: {
        toggle: { pressed: () => toggle(), message: "Toggle sleep prevention" }
    }
}

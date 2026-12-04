/**
 * Types the URL of Safari's frontmost document into whatever app has focus, as if you'd typed it
 * yourself, when you press the `type` hotkey. Handy for getting a link into places that don't
 * accept pasting, or that mangle rich text from the clipboard. The first time it runs, macOS asks
 * whether Hammerspoon may control Safari.
 *
 * ### How it works
 *
 * The URL is fetched with AppleScript (`hs.osascript.applescript()`), and typed with
 * `hs.eventtap.keyStrokesAsync()`, so neither blocks the rest of Hammerspoon. The hotkey fires
 * when it's released rather than pressed, so the modifiers held for it are already up when the
 * typing starts. Errors, such as Safari having no window open, are logged to the console.
 *
 * @example
 * hs.spoons.use("TypeSafariURL", {
 *     hotkeys: { type: [["cmd", "alt", "ctrl", "shift"], "u"] },
 * })
 */

const obj = {
    bindings: {
        /** Types the URL of Safari's frontmost document. */
        type: { released: () => { typeURL() }, message: "Type Safari's URL" },
    },

    typeURL,
}

/**
 * Fetches the URL of Safari's frontmost document and types it as keystrokes.
 * @returns {Promise<string|null>} Resolves to the URL that was typed, or null if none was
 */
async function typeURL() {
    try {
        const r = await hs.osascript.applescript('tell application "Safari" to return URL of document 1')
        if (!r.success || typeof r.result !== "string" || r.result === "") {
            console.error("TypeSafariURL: couldn't get Safari's URL: " + r.raw)
            return null
        }
        await hs.eventtap.keyStrokesAsync(r.result)
        return r.result
    } catch (e) {
        console.error("TypeSafariURL: " + e)
        return null
    }
}

module.exports = obj

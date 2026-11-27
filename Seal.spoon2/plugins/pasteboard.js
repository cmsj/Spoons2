// Seal plugin: pasteboard — searchable clipboard history. Selecting an entry copies it again.
//
// Settings (on the Seal object):
//   pasteboardKeyword:     keyword that opens the history (default "pb")
//   pasteboardHistorySize: how many entries to keep (default 4000)

let history = []  // [string, ...] most recent first
let ctx = null

function onChange() {
    const value = hs.pasteboard.readString()
    if (!value) return
    history = history.filter((v) => v !== value)
    history.unshift(value)
    const size = ctx.setting("pasteboardHistorySize")
    if (history.length > size) history.length = size
}

module.exports = {
    defaults: {
        pasteboardKeyword: "pb",
        pasteboardHistorySize: 4000,
    },

    start(context) {
        ctx = context
        hs.pasteboard.on("change", onChange)
    },

    stop() {
        hs.pasteboard.off("change", onChange)
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.setting("pasteboardKeyword")) return null
        const needle = text.toLowerCase()
        return history
            .filter((v) => !needle || v.toLowerCase().includes(needle))
            .slice(0, 20)
            .map((v) => ({ text: v.length > 80 ? v.slice(0, 80) + "…" : v, value: v }))
    },

    select(item) {
        hs.pasteboard.writeString(item.value)
    },
}

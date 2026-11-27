// Seal plugin: screencapture — take a screenshot to the clipboard.
//
// Settings (on the Seal object):
//   screencaptureKeyword: keyword that lists the screenshot actions (default "cap")

module.exports = {
    defaults: {
        screencaptureKeyword: "cap",
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.setting("screencaptureKeyword") || text !== "") return null
        return [
            { text: "Screenshot: selection to clipboard", args: ["-i", "-c"] },
            { text: "Screenshot: full screen to clipboard", args: ["-c"] },
        ]
    },

    select(item) {
        hs.task.create("/usr/sbin/screencapture", item.args).start()
    },
}

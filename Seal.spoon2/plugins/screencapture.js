// Seal plugin: screencapture — take a screenshot to the clipboard.
//
// Settings:
//   screencapture_keyword: keyword that lists the screenshot actions (default "cap")

module.exports = {
    defaults: {
        keyword: "cap",
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.settings.keyword || text !== "") return null
        return [
            { text: "Screenshot: selection to clipboard", args: ["-i", "-c"] },
            { text: "Screenshot: full screen to clipboard", args: ["-c"] },
        ]
    },

    select(item) {
        hs.task.create("/usr/sbin/screencapture", item.args).start()
    },
}

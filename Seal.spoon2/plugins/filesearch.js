// Seal plugin: filesearch — live Spotlight filename search under your home directory.
//
// Settings (on the Seal object):
//   fileSearchKeyword: keyword that starts a search (default "file")

let searchQuery = null
let results = []  // [{ text, subText, path }]

function runSearch(text, ctx) {
    if (searchQuery) { searchQuery.stop(); searchQuery = null }
    if (!text) { results = []; return }

    const escaped = text.replace(/"/g, '\\"')
    searchQuery = hs.spotlight.search(
        `kMDItemFSName CONTAINS[c] "${escaped}"`,
        (event) => {
            if (event !== "didFinish") return
            results = searchQuery.results().slice(0, 200).map((item) => ({
                text: item.valueForAttribute(hs.spotlight.attribute.fsName),
                subText: item.valueForAttribute(hs.spotlight.attribute.path),
                path: item.valueForAttribute(hs.spotlight.attribute.path),
            }))
            searchQuery.stop()
            ctx.refresh()
        }
    )
    searchQuery.setScopes(hs.spotlight.scope.home)
}

module.exports = {
    defaults: {
        fileSearchKeyword: "file",
    },

    stop() {
        if (searchQuery) { searchQuery.stop(); searchQuery = null }
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.setting("fileSearchKeyword")) return null
        runSearch(text, ctx)
        return results
            .slice(0, 9)
            .map((f) => ({ text: f.text, subText: f.subText, path: f.path }))
    },

    select(item) {
        hs.task.create("/usr/bin/open", [item.path]).start()
    },
}

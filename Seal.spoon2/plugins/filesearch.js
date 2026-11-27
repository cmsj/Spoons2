// Seal plugin: filesearch — live Spotlight filename search under your home directory.
//
// Settings (on the Seal object):
//   fileSearchKeyword: keyword that starts a search (default "file")

let searchQuery = null
let searchText = null  // the text results (or the search in flight) are for
let results = []       // [{ text, subText, path }]

function stopSearch() {
    if (searchQuery) { searchQuery.stop(); searchQuery = null }
}

function runSearch(text, ctx) {
    if (text === searchText) return
    stopSearch()
    searchText = text
    results = []
    if (!text) return

    const escaped = text.replace(/"/g, '\\"')
    const q = hs.spotlight.search(
        `kMDItemFSName CONTAINS[c] "${escaped}"`,
        (event) => {
            if (event !== "didFinish" || q !== searchQuery) return  // ignore superseded searches
            results = q.results().slice(0, 200).map((item) => ({
                text: item.valueForAttribute(hs.spotlight.attribute.fsName),
                subText: item.valueForAttribute(hs.spotlight.attribute.path),
                path: item.valueForAttribute(hs.spotlight.attribute.path),
            }))
            stopSearch()
            ctx.refresh()
        }
    )
    q.setScopes(hs.spotlight.scope.home)
    searchQuery = q
}

module.exports = {
    defaults: {
        fileSearchKeyword: "file",
    },

    stop() {
        stopSearch()
        searchText = null
    },

    queryChanged(keyword, text, ctx) {
        if (keyword === ctx.setting("fileSearchKeyword")) runSearch(text, ctx)
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.setting("fileSearchKeyword")) return null
        return results
            .slice(0, 9)
            .map((f) => ({ text: f.text, subText: f.subText, path: f.path }))
    },

    select(item) {
        hs.task.create("/usr/bin/open", [item.path]).start()
    },
}

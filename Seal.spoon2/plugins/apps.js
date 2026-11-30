// Seal plugin: apps — launch or focus applications (default rows, no keyword)

let appCache = []  // [{ text, bundleID }]

function refreshAppCache() {
    const q = hs.spotlight.search(
        "kMDItemContentType == 'com.apple.application-bundle'",
        (event) => {
            if (event !== "didFinish") return
            appCache = q.results().map((item) => ({
                text: item.valueForAttribute(hs.spotlight.attribute.displayName),
                bundleID: item.valueForAttribute(hs.spotlight.attribute.bundleIdentifier),
            })).filter((a) => a.text && a.bundleID)
            q.stop()
            console.log(`[Seal] cached ${appCache.length} apps`)
        }
    )
    q.setScopes(hs.spotlight.scope.applications)
}

module.exports = {
    start() {
        refreshAppCache()
    },

    bare(text) {
        const needle = text.toLowerCase()
        return appCache
            .filter((a) => !needle || a.text.toLowerCase().includes(needle))
            .slice(0, 9)
            .map((a) => ({ text: a.text, subText: a.bundleID, bundleID: a.bundleID }))
    },

    select(item) {
        hs.application.launchOrFocus(item.bundleID)
    },
}

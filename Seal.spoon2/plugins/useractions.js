// Seal plugin: useractions — user-defined keyword -> URL template, with ${query} substituted.
//
// Settings (on the Seal object):
//   userActions: { "<Name>": { keyword: "g", url: "https://www.google.com/search?q=${query}" }, ... }

module.exports = {
    defaults: {
        userActions: {},
    },

    query(keyword, text, ctx) {
        const entry = Object.entries(ctx.setting("userActions") ?? {}).find(([, v]) => v.keyword === keyword)
        if (!entry) return null
        const [name, action] = entry
        const url = action.url.replace("${query}", encodeURIComponent(text))
        return [{ text: `${name}: ${text}`, subText: url, url, valid: text.length > 0 }]
    },

    select(item) {
        hs.urlevent.openURL(item.url)
    },
}

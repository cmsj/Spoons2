// Seal plugin: useractions — user-defined keyword -> URL template, with ${query} substituted.
//
// Settings:
//   useractions_actions: { "<Name>": { keyword: "g", url: "https://www.google.com/search?q=${query}" }, ... }

module.exports = {
    defaults: {
        actions: {},
    },

    query(keyword, text, ctx) {
        const entry = Object.entries(ctx.settings.actions ?? {}).find(([, v]) => v.keyword === keyword)
        if (!entry) return null
        const [name, action] = entry
        const url = action.url.replace("${query}", encodeURIComponent(text))
        return [{ text: `${name}: ${text}`, subText: url, url, valid: text.length > 0 }]
    },

    select(item) {
        hs.urlevent.openURL(item.url)
    },
}

// Seal plugin: vpn — connect a VPN service, as listed by `scutil --nc list` (fetched on demand).
//
// Settings (on the Seal object):
//   vpnKeyword: keyword that lists the VPN services (default "vpn")

let services = []  // [string]
let fetchInFlight = false
let wasShowing = false  // whether the last query was for this plugin

function refreshServices(ctx) {
    if (fetchInFlight) return
    fetchInFlight = true
    let output = ""
    hs.task.create("/usr/sbin/scutil", ["--nc", "list"], () => {
        fetchInFlight = false
        const names = []
        for (const line of output.split("\n")) {
            const match = line.match(/"([^"]+)"/)
            if (match) names.push(match[1])
        }
        services = names
        ctx.refresh()
    }, null, (_stream, data) => { output += data }).start()
}

module.exports = {
    defaults: {
        vpnKeyword: "vpn",
    },

    // Re-fetch each time the VPN list comes up, rather than on every keystroke or refresh
    queryChanged(keyword, text, ctx) {
        const showing = keyword === ctx.setting("vpnKeyword") && text === ""
        if (showing && !wasShowing) refreshServices(ctx)
        wasShowing = showing
    },

    query(keyword, text, ctx) {
        if (keyword !== ctx.setting("vpnKeyword") || text !== "") return null
        return services.map((name) => ({ text: `Connect: ${name}`, action: "start", name }))
    },

    select(item) {
        hs.task.create("/usr/sbin/scutil", ["--nc", item.action, item.name]).start()
    },
}

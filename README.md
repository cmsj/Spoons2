# Spoons2

My Spoons for Hammerspoon 2. Each `*.spoon2` directory is one Spoon: an `init.js` and a `spoon.json`. The comment at the top of each `init.js` documents all of its settings and methods, and has the usage example shown here.

## Using them

Each example below uses `hs.spoons.use()` with `source: "cmsj/Spoons2"`, so it downloads and installs the Spoon from this repo the first time it runs. After that, it loads the installed copy without touching the network. Settings go in `config`, hotkeys in `hotkeys`, and `start: true` starts Spoons that run in the background.

## The Spoons

| Spoon | What it does |
| --- | --- |
| [Caffeine](#caffeine) | Menubar toggle that stops the display sleeping |
| [ConfigReloader](#configreloader) | Reloads your config when its files change |
| [FocusBorder](#focusborder) | Draws a coloured border round the focused window |
| [MouseCircle](#mousecircle) | Animated effect that shows where the mouse pointer is |
| [OTP](#otp) | Copies TOTP/HOTP one-time codes to the pasteboard |
| [RoundedCorners](#roundedcorners) | Rounds the corners of every screen |
| [ScreenSharing](#screensharing) | Starts and stops a Screen Sharing session to another Mac |
| [Seal](#seal) | Alfred-like keyword launcher |
| [SpeakerUnbrick](#speakerunbrick) | Wakes up audio devices that go silent after sleep |
| [Statuslets](#statuslets) | Coloured status dots beside the Dock |
| [StreamDeckPlugin](#streamdeckplugin) | Drives keys and dials in the Elgato Stream Deck app |
| [URLDispatcher](#urldispatcher) | Sends web links to different browsers by URL or app |

### Caffeine

A menubar icon (a coffee cup) that toggles preventing the display from sleeping. Click it, or bind the `toggle` hotkey. Ported from the Hammerspoon v1 Spoon.

```js
hs.spoons.use("Caffeine", {
    source: "cmsj/Spoons2",
    hotkeys: { toggle: [["cmd", "alt", "ctrl"], "c"] },   // optional: clicking the icon toggles too
    start: true,
})
```

### ConfigReloader

Watches the Hammerspoon 2 config directory and reloads the config when files in it change. By default any `.js` file counts, except in hidden directories (such as `.git/`) and `node_modules/`. Changes are debounced so a burst of writes causes one reload, and a loop guard stops watching if the config keeps changing its own files every time it loads. Wrap long-running writes, such as `hs.spoons.updateAll()`, in `whilePaused()` to get a single reload at the end.

```js
hs.spoons.use("ConfigReloader", { source: "cmsj/Spoons2", start: true })

// or, configured:
hs.spoons.use("ConfigReloader", {
    source: "cmsj/Spoons2",
    config: { ignore: [/(^|\/)\./, /^scratch\//], debounce: 3 },
    start: true,
})

// Install updates without reloading after each Spoon
hs.spoons.ConfigReloader.whilePaused(() => hs.spoons.updateAll())
```

### FocusBorder

Draws a border round the focused window and follows it as it moves, is focused, minimised or closed. The border is click-through, shows on every Space, and is hidden for fullscreen windows. Its `color`, `width` and corner `radius` can be configured.

```js
hs.spoons.use("FocusBorder", { source: "cmsj/Spoons2", start: true })

// or, configured:
hs.spoons.use("FocusBorder", {
    source: "cmsj/Spoons2",
    config: { color: "#FF8800", width: 6 },
    start: true,
})
```

### MouseCircle

Finds the mouse pointer across every monitor when you press the `show` hotkey: the desktop dims around a spotlight on the pointer, coloured rings sweep in from the edges and land on it, and a shockwave pulses out. It draws above fullscreen apps and follows the pointer while it plays. The ring colours, dimming and sizes can be configured.

```js
hs.spoons.use("MouseCircle", {
    source: "cmsj/Spoons2",
    hotkeys: { show: [["cmd", "alt", "ctrl"], "m"] },
})

// or, configured:
hs.spoons.use("MouseCircle", {
    source: "cmsj/Spoons2",
    config: { colors: ["#FF2D95", "#00E5FF", "#FFD60A"] },
    hotkeys: { show: [["cmd", "alt", "ctrl"], "m"] },
})
```

### OTP

Copies one-time codes (TOTP and HOTP) to the pasteboard with the `copy` hotkey, showing a chooser when more than one code is set up. Secrets are kept in the keychain, never in your config, and can be either the base32 text a site shows or the `otpauth://` URI from its QR code. Optionally shows an alert and clears the code from the pasteboard after a while.

```js
hs.spoons.use("OTP", {
    source: "cmsj/Spoons2",
    config: {
        codes: [
            { name: "GitHub" },
            { name: "AWS", subText: "root account" },
            { name: "VPN", type: "hotp", digits: 8 },
        ],
    },
    hotkeys: { copy: [["cmd", "alt", "ctrl"], "o"] },
})
```

Store each code's secret once, from the Console:

```js
hs.spoons.OTP.setSecret("GitHub", "JBSW Y3DP EHPK 3PXP")
hs.spoons.OTP.setSecret("AWS", "otpauth://totp/AWS:me?secret=JBSWY3DPEHPK3PXP&issuer=AWS")
hs.spoons.OTP.setSecret("Bank", "...", { requireUserPresence: true })   // Touch ID each time
```

### RoundedCorners

Masks the square corners of every screen with a small black rounded cutout, so they look like a rounded-corner display. The overlays are click-through, show on every Space (including over fullscreen apps), and are redrawn when screens change. Ported from the Hammerspoon v1 Spoon.

```js
hs.spoons.use("RoundedCorners", { source: "cmsj/Spoons2", start: true })
```

### ScreenSharing

Starts and stops a macOS Screen Sharing session to another Mac with the `connect`, `disconnect` or `toggle` hotkeys. It uses the password saved in the keychain for the configured user, skips the "Select Screen Sharing Type" prompt (High Performance or Standard), and makes the session window fullscreen once it connects.

```js
hs.spoons.use("ScreenSharing", {
    source: "cmsj/Spoons2",
    config: { host: "other-mac.local", user: "me" },
    hotkeys: { toggle: [["cmd", "alt", "ctrl"], "s"] },
})
```

### Seal

An Alfred-like launcher built on `hs.chooser`, where the first word you type picks what to search. Each feature is a plugin in `Seal.spoon2/plugins/`, and only the ones you list are loaded. You can add your own plugins in `<config dir>/seal_plugins`.

| Plugin | Keyword | What it does |
| --- | --- | --- |
| `apps` | *(none)* | Launches or focuses applications (on by default) |
| `calc` | *(none)* | Live calculator with functions, constants and hex/binary/octal numbers; choosing the result copies it (on by default) |
| `pasteboard` | `pb` | Searchable clipboard history, saved to disk, skipping entries that password managers mark as secret |
| `filesearch` | `file` | Spotlight file name search under your home directory |
| `vpn` | `vpn` | Lists and connects the VPN services macOS knows about |
| `screencapture` | `cap` | Takes a screenshot of a selection or the full screen to the clipboard |
| `useractions` | your own | Opens a URL with your query filled in, e.g. `g <text>` for a web search |

Plugin settings are prefixed with the plugin's name, e.g. `pasteboard_historySize`. The `show` hotkey shows Seal, and `toggle` also hides it if it's already showing. Ported from the Hammerspoon v1 Spoon.

```js
hs.spoons.use("Seal", {
    source: "cmsj/Spoons2",
    hotkeys: { toggle: [["cmd"], "space"] },
    start: true,
})

// or, with every bundled plugin (keyword plugins first, so their keywords win):
hs.spoons.use("Seal", {
    source: "cmsj/Spoons2",
    config: {
        plugins: ["pasteboard", "filesearch", "vpn", "screencapture", "useractions", "calc", "apps"],
        pasteboard_historySize: 500,
        useractions_actions: {
            "Google": { keyword: "g", url: "https://www.google.com/search?q=${query}" },
            "Wikipedia": { keyword: "wp", url: "https://en.wikipedia.org/wiki/Special:Search?search=${query}" },
        },
    },
    hotkeys: { toggle: [["cmd"], "space"] },
    start: true,
})
```

### SpeakerUnbrick

Revives USB audio devices (such as AudioEngine A2+ speakers) that sometimes make no sound after the Mac wakes. Whenever the screen is unlocked, it switches the device to another sample rate for a few seconds and back, which brings it back to life. It can also be run on demand with the `unbrick` hotkey.

```js
hs.spoons.use("SpeakerUnbrick", {
    source: "cmsj/Spoons2",
    config: { deviceName: /^AudioEngine A2\+/, sampleRate: 48000 },
    hotkeys: { unbrick: [["cmd", "alt", "ctrl"], "a"] },   // optional: to unbrick on demand too
    start: true,
})
```

### Statuslets

Small coloured status dots, with labels, in the bottom-right corner of the primary screen beside the Dock. Each one is coloured by a check you supply: a command (exit code 0 is green, anything else red) or a function, run on its own interval. They're laid out in columns so they never get taller than the Dock.

```js
hs.spoons.use("Statuslets", {
    source: "cmsj/Spoons2",
    config: {
        statuslets: [
            // Green while 1.1.1.1 answers a ping, checked every minute
            { name: "Internet", command: "/sbin/ping", args: ["-c", "1", "-t", "5", "1.1.1.1"], interval: 60 },
            // Green above 20% battery, and red below
            { name: "Battery", check: () => hs.power.percentage > 20 },
        ],
    },
    start: true,
})
```

### StreamDeckPlugin

Connects your config to keys and dials in the Elgato Stream Deck app, through the "Hammerspoon 2" Stream Deck plugin. Unlike `hs.streamdeck`, it works alongside the Elgato app: you place Hammerspoon Key and Dial actions in your normal profiles and give each a name, then set their images, titles, rings and dial feedback by that name and react to presses, turns and touches. It remembers what each key should show and restores it after page switches and reconnects.

Once the Stream Deck plugin is installed:

```js
hs.spoons.use("StreamDeckPlugin", { source: "cmsj/Spoons2", start: true, fn: (deck) => {
    const mute = deck.key("mute")
    mute.on("down", () => toggleMute())
    mute.setTitle("Live")
    mute.setImage(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
        <rect width="144" height="144" fill="#c00"/></svg>`)

    const volume = deck.dial("volume")
    volume.on("rotate", (ev) => adjustVolume(ev.ticks))
    volume.setFeedback({ title: "Volume", value: "42%", indicator: 42 })
}})
```

### URLDispatcher

With Hammerspoon 2 set as the default web browser, sends each `http`/`https` link to a different browser or app, chosen by a pattern on the URL or by the app the link was opened from. Links that match nothing go to a configured default browser. Ported from the Hammerspoon v1 Spoon.

```js
const inChrome = (url) => hs.urlevent.openURLWithBundle(url, "com.google.Chrome")
hs.spoons.use("URLDispatcher", {
    source: "cmsj/Spoons2",
    fn: (dispatcher) => dispatcher.configure({
        urlPatterns: [{ regex: /^https:\/\/meet\.google\.com\//, handler: inChrome }],
        appPatterns: [{ appName: "Slack", handler: inChrome }],
        defaultHandler: "com.apple.Safari",
    }),
    start: true,
})
```

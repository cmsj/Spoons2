/**
 * Connects your config to keys and dials in the Elgato Stream Deck app, through the
 * "Hammerspoon 2" Stream Deck plugin. Unlike `hs.streamdeck`, which drives the hardware itself
 * (so the Elgato app can't run at the same time), it works alongside the Elgato app: you place
 * "Hammerspoon Key" and "Hammerspoon Dial" actions in your normal profiles, pages, folders and
 * multi-actions, and give each one a name in its settings. Your config then sets their images,
 * titles, rings and dial feedback by that name, and reacts to presses, turns and touches. One name
 * can be given to several keys (on different pages or devices, say), and they all show the same
 * thing and send the same events.
 *
 * The "Hammerspoon 2" Stream Deck plugin is required, and must be installed in the Elgato Stream
 * Deck app separately. Get it, and its installation instructions, from
 * [cmsj/Hammerspoon2StreamDeckPlugin](https://github.com/cmsj/Hammerspoon2StreamDeckPlugin).
 *
 * The plugin connects to this Spoon over a Unix domain socket, and reconnects within a second or
 * so whenever the Spoon starts listening again, e.g. after a config reload. The Spoon remembers
 * what each name should show, and puts it back whenever a key reappears (after a page or profile
 * switch, say), so you only need to set things when they change. Anything set before the plugin
 * connects, or while it's disconnected, is sent when it connects.
 *
 * ### Controls
 *
 * `key(name)`, `dial(name)` and `control(name)` return a control for every key or dial with that
 * name, and `instance(id)` one for a single placed key or dial. A control's methods each return
 * the control, so calls can be chained:
 *
 * - `setImage(image)`: an HSImage, SVG markup (a string starting `<svg`), a `data:` URL, or the
 *   absolute path of an image file. Keys are 144x144 pixels; larger HSImages are scaled down.
 *   `null` puts back the image chosen in the Elgato app.
 * - `setTitle(title)`: the title drawn over the image. `null` puts back the title from the
 *   Elgato app.
 * - `setRing(ring)`: keys only. Draws a ring round the edge of the key, on top of its image, e.g.
 *   to show that something is on. `true` uses `ringColor` and `ringWidth`; a colour (as for
 *   `ringColor`) or `{ color, width }` overrides them. `null` or `false` removes it. The ring is
 *   composited onto whatever `setImage()` was given, so an image whose edges matter should leave a
 *   margin for it. Without an image, the ring is drawn on a blank key, replacing the image chosen
 *   in the Elgato app.
 * - `setState(state)`: keys only: 0 or 1. The Elgato app lets users choose an image for each
 *   state.
 * - `setFeedback(obj)`: dials only. Values for the items of the touch strip's layout, merged into
 *   what's already shown. The default layout (`$B1`) has `title`, `icon`, `value` and `indicator`
 *   (0-100). Images (an HSImage, SVG, `data:` URL, or a file path for `icon`) work as for
 *   `setImage()`. `null` clears everything set so far.
 * - `setLayout(layout)`: dials only. One of Elgato's built-in layouts (`$X1`, `$A0`, `$A1`,
 *   `$B1`, `$B2`, `$C1`) or the path of a custom layout JSON file. `null` goes back to `$B1`.
 * - `setTriggerDescription({ rotate, push, touch, longTouch })`: dials only. What the Elgato app
 *   says each gesture does.
 * - `showAlert()`, `showOk()`: briefly show a warning triangle or (keys only) a tick.
 * - `on(event, fn)`, `off(event, fn?)`: listen for this control's events: `down`, `up` (key or
 *   dial pressed and released), `rotate` (`ev.ticks`, `ev.pressed`), `touch` (`ev.position`,
 *   `ev.hold`), `appear` and `disappear`.
 *
 * ### Events
 *
 * A control's events are also emitted by the Spoon, for every key and dial:
 *
 * - `down`, `up`, `rotate`, `touch`: as for a control.
 * - `appear`: a key or dial became visible: it was placed, or its page, folder or profile was
 *   shown, or its device was connected. When the plugin connects, there's one for every visible
 *   key and dial, with `ev.initial` set to `true`. `ev.renamed` is `true` when it's because the
 *   key's name was changed to this one.
 * - `disappear`: the opposite: removed, or its page hidden, or `ev.renamed` if renamed away. The
 *   Elgato app doesn't tell plugins whether a key was deleted or just hidden.
 * - `rename`: a key's name was changed in the Elgato app (`ev.oldName`, `ev.name`).
 * - `connect`, `disconnect`: the plugin connected or disconnected.
 * - `deviceConnected`, `deviceDisconnected`, `deviceChanged`: with `ev.device`.
 * - `error`: something went wrong in the plugin, or the two speak different protocol versions
 *   (`ev.message`).
 *
 * Every key or dial event has:
 *
 * - `name`: the name it was given in the Elgato app (`""` if it hasn't been given one yet)
 * - `id`: the Elgato app's id for this placed key or dial
 * - `instance`: its instance (see below)
 * - `control`: the control for its name, or `null` if it hasn't got one
 * - `state`: keys only: the state it's now in. `userDesiredState`: in a multi-action, the state
 *   the user chose for this step.
 *
 * ### Instances
 *
 * Each placed key or dial that's currently visible is an instance, with:
 *
 * - `id`: stays the same while it stays where it is, including across restarts. It changes if
 *   it's deleted and placed again, moved, or copied.
 * - `kind`: `"key"` or `"dial"`
 * - `name`: its name, or `""` if it hasn't been given one
 * - `device`: the device it's on: `{ id, name, type, typeName, size: { rows, columns }, connected }`
 * - `coordinates`: `{ row, column }` on the device, or `undefined` inside a multi-action
 * - `isInMultiAction`: whether it's a step in a multi-action
 * - `state`: keys only: 0 or 1
 *
 * @example
 * // Once the Stream Deck plugin (https://github.com/cmsj/Hammerspoon2StreamDeckPlugin) is installed:
 * hs.spoons.use("StreamDeckPlugin", { start: true, fn: (deck) => {
 *     const mute = deck.key("mute")
 *     mute.on("down", () => toggleMute())
 *     mute.setTitle("Live")
 *     mute.setImage(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
 *         <rect width="144" height="144" fill="#c00"/></svg>`)
 *
 *     const volume = deck.dial("volume")
 *     volume.on("rotate", (ev) => adjustVolume(ev.ticks))
 *     volume.setFeedback({ title: "Volume", value: "42%", indicator: 42 })
 * }})
 */

/**
 * A Stream Deck device.
 * @typedef {Object} StreamDeckDevice
 * @property {string} id The Elgato app's id for the device
 * @property {string} name Its name
 * @property {number} type Elgato's number for the kind of device
 * @property {string} typeName The kind of device, e.g. `"Stream Deck +"`
 * @property {{rows: number, columns: number}} size How many keys it has
 * @property {boolean} connected Whether it's connected
 */

/**
 * A placed key or dial that's currently visible.
 * @typedef {Object} StreamDeckInstance
 * @property {string} id Stays the same while it stays where it is, including across restarts
 * @property {"key"|"dial"} kind Whether it's a key or a dial
 * @property {string} name Its name, or `""` if it hasn't been given one
 * @property {StreamDeckDevice} device The device it's on
 * @property {{row: number, column: number}} [coordinates] Where it is on the device, or
 *   `undefined` inside a multi-action
 * @property {boolean} isInMultiAction Whether it's a step in a multi-action
 * @property {number} [state] Keys only: 0 or 1
 */

/**
 * An event from a key or dial, the plugin or a device. Which properties are set depends on the
 * event's `type`.
 * @typedef {Object} StreamDeckEvent
 * @property {string} type The event's name, e.g. `"down"` or `"rotate"`
 * @property {string} [name] The key or dial's name
 * @property {string} [id] The key or dial's instance id
 * @property {StreamDeckInstance} [instance] The key or dial's instance
 * @property {StreamDeckControl|null} [control] The control for its name, or `null`
 * @property {number} [state] Keys only: the state it's now in
 * @property {number} [userDesiredState] In a multi-action, the state the user chose for this step
 * @property {number} [ticks] `rotate`: how far the dial was turned (negative is anticlockwise)
 * @property {boolean} [pressed] `rotate`: whether the dial was pressed while it turned
 * @property {{x: number, y: number}} [position] `touch`: where the touch strip was touched
 * @property {boolean} [hold] `touch`: whether it was a long touch
 * @property {boolean} [initial] `appear`: `true` for each key and dial visible when the plugin connects
 * @property {boolean} [renamed] `appear`, `disappear`: `true` if it's because the key was renamed
 * @property {string} [oldName] `rename`, and `appear` or `disappear` with `renamed`: the old name
 * @property {StreamDeckDevice} [device] `deviceConnected`, `deviceDisconnected`, `deviceChanged`
 * @property {string} [message] `error`: what went wrong
 */

/**
 * A ring for `setRing()`: `true` for the default, a colour, or a colour and width. `null` or
 * `false` removes it.
 * @typedef {boolean|null|string|HSColor|HSCanvasColor|{color?: string|HSColor|HSCanvasColor, width?: number}} StreamDeckRing
 */

/**
 * Called with each event a key, dial or the Spoon emits.
 * @callback StreamDeckHandler
 * @param {StreamDeckEvent} ev The event
 * @returns {void}
 */

/** @typedef {Control} StreamDeckControl */

const PROTOCOL_VERSION = 1
const SOCKET_DIR = "Library/Application Support/Hammerspoon2"
const SOCKET_FILE = "streamdeck.sock"
// The plugin only deletes temporary files whose names start with this
const TEMP_PREFIX = "hs2-streamdeck-"
const KEY_SIZE = 144
const VISUAL_FIELDS = ["image", "title", "state", "feedback", "layout", "triggerDescription"]

let listener = null
let connection = null        // the plugin's connection, once it has said hello
let pending = null           // a connection that hasn't said hello yet
let plugin = null            // the plugin's hello
let tempCounter = 0

const names = new Map()      // name -> Control
const ids = new Map()        // id -> Control
const instances = new Map()  // id -> instance
const devices = new Map()    // id -> device
const handlers = new Map()   // event -> [fn]

const deck = module.exports = {
    /**
     * Whether to log every message to and from the plugin to the Console, at Debug level.
     * @type {boolean}
     */
    debug: false,

    /**
     * The colour of a key's ring (see `setRing()`) when it doesn't give its own, in any form
     * `hs.canvas` takes: a hex string (`"#rrggbb"` or `"#rrggbbaa"`), an HSColor, or an object such
     * as `{ red, green, blue, alpha }` (not a CSS colour name).
     * @type {string|HSColor|HSCanvasColor}
     */
    ringColor: "#34c759",

    /**
     * The width of a key's ring, in pixels of the 144x144 key, when it doesn't give its own.
     * @type {number}
     */
    ringWidth: 10,

    start, stop,

    /**
     * The control for every key with this name. The same as `control()`.
     * @param {string} name The name given to the keys in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    key: control,

    /**
     * The control for every dial with this name. The same as `control()`.
     * @param {string} name The name given to the dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    dial: control,

    /**
     * The control for every key or dial with this name. See "Controls" above for its methods.
     * @param {string} name The name given to the keys or dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    control,

    /**
     * A control for one placed key or dial. What's set on it takes precedence over what's set on
     * its name.
     * @param {string} id The instance's `id` (see "Instances" above)
     * @returns {StreamDeckControl} The control
     */
    instance: controlForId,

    /**
     * The keys and dials that are visible now.
     * @param {string} [name] Only list those with this name
     * @returns {StreamDeckInstance[]} The instances (see "Instances" above)
     */
    instances: listInstances,

    /**
     * The Stream Deck devices the Elgato app knows about.
     * @returns {StreamDeckDevice[]} The devices: `{ id, name, type, typeName, size: { rows, columns }, connected }`
     */
    devices: () => /** @type {StreamDeckDevice[]} */ ([...devices.values()]),

    /**
     * Whether the plugin is connected.
     * @returns {boolean} `true` if it's connected
     */
    isConnected: () => connection !== null,

    on, off
}

// Events

/**
 * Listens for an event from every key and dial, or for the connection and devices coming and
 * going. See "Events" above.
 * @param {string} event The event's name
 * @param {StreamDeckHandler} fn Called with the event
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
function on(event, fn) {
    addHandler(handlers, event, fn)
    return deck
}

/**
 * Stops listening for an event.
 * @param {string} event The event's name
 * @param {StreamDeckHandler} [fn] The function to remove. Without it, every function listening for
 *   the event is removed.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
function off(event, fn) {
    removeHandler(handlers, event, fn)
    return deck
}

function addHandler(map, event, fn) {
    if (typeof fn !== "function") throw new Error(`[StreamDeckPlugin] on("${event}") needs a function`)
    if (!map.has(event)) map.set(event, [])
    map.get(event).push(fn)
}

function removeHandler(map, event, fn) {
    if (!fn) { map.delete(event); return }
    const list = map.get(event)
    if (list) map.set(event, list.filter((f) => f !== fn))
}

function emitTo(map, event, ev) {
    for (const fn of map.get(event) || []) {
        try {
            fn(ev)
        } catch (err) {
            console.error(`[StreamDeckPlugin] Error in "${event}" handler: ${err && err.stack ? err.stack : err}`)
        }
    }
}

// Emits an instance's event on its id's control, its name's control, and the Spoon
function emitInstance(event, instance, extra, name) {
    if (name === undefined) name = instance.name
    const ev = Object.assign({
        type: event,
        name,
        id: instance.id,
        instance,
        control: name ? names.get(name) || null : null,
        state: instance.state
    }, extra)
    const byId = ids.get(instance.id)
    if (byId) emitTo(byId.handlers, event, ev)
    if (ev.control) emitTo(ev.control.handlers, event, ev)
    emitTo(handlers, event, ev)
}

// Controls

/**
 * A control for every key or dial with a name, or for one placed key or dial. Its methods each
 * return the control, so calls can be chained. See "Controls" in the Spoon's description.
 */
class Control {
    /** @param {{name?: string, id?: string}} target The name or instance id it controls */
    constructor(target) {
        this.target = target
        /** @type {Object<string, any>} What's been set: field -> the value as given */
        this.visual = {}
        /** @type {Map<string, StreamDeckHandler[]>} */
        this.handlers = new Map()
    }

    /** The name it controls, if it's a name's control. @returns {string|undefined} */
    get name() { return this.target.name }
    /** The instance id it controls, if it's an instance's control. @returns {string|undefined} */
    get id() { return this.target.id }

    /**
     * The visible keys and dials it controls.
     * @returns {StreamDeckInstance[]}
     */
    instances() {
        return [...instances.values()].filter((i) => this.target.id ? i.id === this.target.id : i.name === this.target.name)
    }

    /**
     * Sets the image: an HSImage, SVG markup, a `data:` URL, or an image file's absolute path.
     * @param {HSImage|string|null} image The image, or `null` for the one chosen in the Elgato app
     * @returns {this}
     */
    setImage(image) { return this.set({ image }) }
    /**
     * Sets the title drawn over the image.
     * @param {string|number|null} title The title, or `null` for the one from the Elgato app
     * @returns {this}
     */
    setTitle(title) { return this.set({ title: title == null ? null : String(title) }) }
    /**
     * Keys only: sets the state.
     * @param {number|null} state 0 or 1
     * @returns {this}
     */
    setState(state) { return this.set({ state: state == null ? null : Number(state) }) }
    /**
     * Dials only: sets the touch strip's layout.
     * @param {string|null} layout A built-in layout (`"$B1"`, say) or a layout JSON file's path
     * @returns {this}
     */
    setLayout(layout) { return this.set({ layout }) }
    /**
     * Dials only: sets what the Elgato app says each gesture does.
     * @param {{rotate?: string, push?: string, touch?: string, longTouch?: string}|null} description
     * @returns {this}
     */
    setTriggerDescription(description) { return this.set({ triggerDescription: description }) }

    /**
     * Keys only: draws a ring round the edge of the key.
     * @param {StreamDeckRing} ring `true` for `ringColor` and `ringWidth`, a colour, or `{ color, width }`
     * @returns {this}
     */
    setRing(ring) {
        if (ring == null || ring === false) {
            ring = null
        } else if (ring === true) {
            ring = {}
        } else if (typeof ring === "object" && ("color" in ring || "width" in ring)) {
            ring = { color: ring.color, width: ring.width }
        } else {
            ring = { color: /** @type {string|HSColor|HSCanvasColor} */ (ring) }    // a hex string, HSColor or colour object
        }
        return this.set({ ring })
    }

    /**
     * Dials only: values for the items of the touch strip's layout, merged into what's shown.
     * @param {Object<string, any>|null} feedback e.g. `{ title, icon, value, indicator }`, or
     *   `null` to clear everything set so far
     * @returns {this}
     */
    setFeedback(feedback) {
        if (feedback == null) {
            delete this.visual.feedback
        } else {
            this.visual.feedback = Object.assign({}, this.visual.feedback, feedback)
        }
        sendUpdate(this, { feedback })
        return this
    }

    /**
     * Sets several of the fields the other setters set at once.
     * @param {Object<string, any>} fields
     * @returns {this}
     * @private
     */
    set(fields) {
        for (const [field, value] of Object.entries(fields)) {
            if (value == null) delete this.visual[field]
            else this.visual[field] = value
        }
        sendUpdate(this, fields)
        return this
    }

    /** Briefly shows a warning triangle. @returns {this} */
    showAlert() { send({ type: "alert", target: this.target, kind: "alert" }); return this }
    /** Keys only: briefly shows a tick. @returns {this} */
    showOk() { send({ type: "alert", target: this.target, kind: "ok" }); return this }

    /**
     * Listens for this control's events.
     * @param {string} event `"down"`, `"up"`, `"rotate"`, `"touch"`, `"appear"` or `"disappear"`
     * @param {StreamDeckHandler} fn Called with the event
     * @returns {this}
     */
    on(event, fn) { addHandler(this.handlers, event, fn); return this }
    /**
     * Stops listening for this control's events.
     * @param {string} event The event's name
     * @param {StreamDeckHandler} [fn] The function to remove, or every one if not given
     * @returns {this}
     */
    off(event, fn) { removeHandler(this.handlers, event, fn); return this }
}

/**
 * The control for every key or dial with this name.
 * @param {string} name The name given to the keys or dials in the Elgato app
 * @returns {StreamDeckControl} The control
 */
function control(name) {
    if (typeof name !== "string" || !name.trim()) throw new Error("[StreamDeckPlugin] A key or dial's name must be a non-empty string")
    name = name.trim()
    let c = names.get(name)
    if (!c) {
        c = new Control({ name })
        names.set(name, c)
        send({ type: "knownNames", names: [...names.keys()] })
    }
    return c
}

/**
 * A control for one placed key or dial.
 * @param {string} id The instance's `id`
 * @returns {StreamDeckControl} The control
 */
function controlForId(id) {
    let c = ids.get(id)
    if (!c) {
        c = new Control({ id })
        ids.set(id, c)
    }
    return c
}

/**
 * The keys and dials that are visible now.
 * @param {string} [name] Only list those with this name
 * @returns {StreamDeckInstance[]} The instances
 */
function listInstances(name) {
    const all = [...instances.values()]
    return name === undefined ? all : all.filter((i) => i.name === name)
}

// Images

function isHSImage(value) {
    return value !== null && typeof value === "object" && typeof value.saveToFile === "function"
}

// Converts an image the config gave us into what the plugin accepts, noting any temporary file
// the plugin should delete once it has read it
function encodeImage(value, deleteFiles, maxSize) {
    if (!isHSImage(value)) return value
    let image = value
    const size = image.size
    if (maxSize && (size.w > maxSize || size.h > maxSize)) {
        const scale = maxSize / Math.max(size.w, size.h)
        image = image.duplicate()
        image.size = new HSSize(Math.round(size.w * scale), Math.round(size.h * scale))
    }
    if (typeof image.toDataURL === "function") return image.toDataURL()
    const path = `${hs.fs.tempDirectory().replace(/\/$/, "")}/${TEMP_PREFIX}${Date.now()}-${++tempCounter}.png`
    if (!image.saveToFile(path)) throw new Error(`Couldn't save image to ${path}`)
    deleteFiles.push(path)
    return path
}

// UTF-8 bytes of a string (this runtime has no TextEncoder)
function utf8Bytes(text) {
    const escaped = encodeURIComponent(text)
    const bytes = []
    for (let i = 0; i < escaped.length; i++) {
        if (escaped[i] === "%") {
            bytes.push(parseInt(escaped.substr(i + 1, 2), 16))
            i += 2
        } else {
            bytes.push(escaped.charCodeAt(i))
        }
    }
    return new Uint8Array(bytes)
}

// Bytes of base64 text (this runtime has no atob)
function base64Bytes(text) {
    const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    const clean = text.replace(/[^A-Za-z0-9+/]/g, "")
    const bytes = new Uint8Array(Math.floor(clean.length * 3 / 4))
    let length = 0, buffer = 0, bits = 0
    for (const ch of clean) {
        buffer = ((buffer << 6) | ALPHABET.indexOf(ch)) & 0xffffff
        bits += 6
        if (bits >= 8) {
            bits -= 8
            bytes[length++] = (buffer >> bits) & 0xff
        }
    }
    return bytes.subarray(0, length)
}

// Loads any image setImage() accepts as an HSImage, or returns null if it can't be read
function toHSImage(value) {
    if (isHSImage(value)) return value
    if (typeof value !== "string") return null
    const text = value.trimStart()
    if (text.startsWith("<svg") || text.startsWith("<?xml")) return HSImage.fromUint8Array(utf8Bytes(text))
    if (text.startsWith("data:")) {
        const comma = text.indexOf(",")
        if (comma < 0) return null
        const header = text.slice(0, comma)
        const payload = text.slice(comma + 1)
        return HSImage.fromUint8Array(/;base64$/i.test(header) ? base64Bytes(payload) : utf8Bytes(decodeURIComponent(payload)))
    }
    const path = text === "~" || text.startsWith("~/") ? hs.fs.homeDirectory().replace(/\/$/, "") + text.slice(1) : text
    return HSImage.fromPath(path)
}

// The key's image with its ring drawn on top
function ringedImage(image, ring) {
    let base = null
    if (image != null) {
        base = toHSImage(image)
        if (!base) {
            console.warn("[StreamDeckPlugin] Couldn't load the key's image to draw its ring on, so it's shown without one")
            return image
        }
    }
    const width = Number(ring.width ?? deck.ringWidth)
    const canvas = hs.canvas.create({ x: 0, y: 0, w: KEY_SIZE, h: KEY_SIZE })
    try {
        const elements = []
        if (base) elements.push({ type: "image", image: base, frame: { x: 0, y: 0, w: KEY_SIZE, h: KEY_SIZE } })
        elements.push({
            type: "rectangle",
            action: "stroke",
            strokeColor: ring.color ?? deck.ringColor,
            strokeWidth: width,
            roundedRectRadii: { xRadius: 24, yRadius: 24 },
            frame: { x: width / 2, y: width / 2, w: KEY_SIZE - width, h: KEY_SIZE - width }
        })
        canvas.appendElements(elements)
        return canvas.imageFromCanvas() || image
    } finally {
        canvas.destroy()
    }
}

// Turns a control's changed fields into an update message's fields. `visual` is everything set on
// the control, which the image needs when only its ring changed.
function encodeVisual(fields, visual) {
    const result = {}
    const deleteFiles = []
    if ("image" in fields || "ring" in fields) {
        const image = visual.ring ? ringedImage(visual.image, visual.ring) : visual.image
        result.image = image == null ? null : encodeImage(image, deleteFiles, KEY_SIZE)
    }
    for (const field of VISUAL_FIELDS) {
        if (!(field in fields) || field === "image") continue
        const value = fields[field]
        if (value == null) {
            result[field] = null
        } else if (field === "feedback") {
            const feedback = {}
            for (const [key, item] of Object.entries(value)) {
                if (isHSImage(item)) {
                    feedback[key] = encodeImage(item, deleteFiles)
                } else if (item && typeof item === "object" && isHSImage(item.value)) {
                    feedback[key] = Object.assign({}, item, { value: encodeImage(item.value, deleteFiles) })
                } else {
                    feedback[key] = item
                }
            }
            result.feedback = feedback
        } else {
            result[field] = value
        }
    }
    if (deleteFiles.length) result.deleteFiles = deleteFiles
    return result
}

// The connection

function log(message) {
    if (deck.debug) console.debug(`[StreamDeckPlugin] ${message}`)
}

function send(message) {
    if (!connection) return
    const line = JSON.stringify(message)
    log(`-> ${line.length > 300 ? line.slice(0, 300) + "…" : line}`)
    connection.write(line + "\n")
}

function sendUpdate(control, fields) {
    if (!connection) return    // it's all sent in the state message when the plugin connects
    const target = control.target
    try {
        send(Object.assign({ type: "update", target }, encodeVisual(fields, control.visual)))
    } catch (err) {
        console.error(`[StreamDeckPlugin] Couldn't update ${target.name || target.id}: ${err.message || err}`)
    }
}

function sendState() {
    const message = { type: "state", names: {}, ids: {}, knownNames: [...names.keys()] }
    const add = (into, key, c) => {
        if (Object.keys(c.visual).length === 0) return
        try {
            into[key] = encodeVisual(c.visual, c.visual)
        } catch (err) {
            console.error(`[StreamDeckPlugin] Couldn't send ${key}: ${err.message || err}`)
        }
    }
    for (const [name, c] of names) add(message.names, name, c)
    for (const [id, c] of ids) add(message.ids, id, c)
    send(message)
}

function resolveInstance(raw) {
    return {
        id: raw.id,
        kind: raw.kind,
        name: raw.name || "",
        device: devices.get(raw.device) || { id: raw.device },
        coordinates: raw.coordinates,
        isInMultiAction: !!raw.isInMultiAction,
        state: raw.state
    }
}

function handleMessage(sock, message) {
    if (sock === pending) {
        if (message.type !== "hello") return
        pending = null
        if (message.protocol !== PROTOCOL_VERSION) {
            const update = message.protocol > PROTOCOL_VERSION
                ? "the StreamDeckPlugin Spoon"
                : "the Hammerspoon 2 Stream Deck plugin, from https://github.com/cmsj/Hammerspoon2StreamDeckPlugin"
            const text = `The Stream Deck plugin (${message.plugin}) speaks protocol ${message.protocol}, ` +
                `but this Spoon speaks ${PROTOCOL_VERSION}: update ${update}`
            console.error(`[StreamDeckPlugin] ${text}`)
            emitTo(handlers, "error", { type: "error", message: text })
            // Say hello so the plugin can report it too, then leave the connection idle
            sock.write(JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION, spoon: deck.version || "?" }) + "\n")
            return
        }
        if (connection) connection.disconnect()
        connection = sock
        plugin = message
        console.info(`[StreamDeckPlugin] Stream Deck plugin ${message.plugin} connected (Stream Deck ${message.streamDeck})`)
        send({ type: "hello", protocol: PROTOCOL_VERSION, spoon: deck.version || "?" })
        return
    }
    if (sock !== connection) return

    switch (message.type) {
        case "snapshot": {
            devices.clear()
            for (const d of message.devices || []) devices.set(d.id, d)
            instances.clear()
            for (const raw of message.instances || []) instances.set(raw.id, resolveInstance(raw))
            sendState()
            emitTo(handlers, "connect", { type: "connect", plugin: plugin.plugin, streamDeck: plugin.streamDeck })
            for (const instance of instances.values()) emitInstance("appear", instance, { initial: true })
            break
        }
        case "appear": {
            const instance = resolveInstance(message.instance)
            instances.set(instance.id, instance)
            emitInstance("appear", instance, {})
            break
        }
        case "disappear": {
            const instance = instances.get(message.instance.id) || resolveInstance(message.instance)
            instances.delete(instance.id)
            emitInstance("disappear", instance, {})
            break
        }
        case "rename": {
            const instance = instances.get(message.instance.id) || resolveInstance(message.instance)
            const oldName = message.oldName || ""
            instance.name = message.instance.name || ""
            instances.set(instance.id, instance)
            if (oldName) emitInstance("disappear", instance, { renamed: true, oldName }, oldName)
            emitTo(handlers, "rename", { type: "rename", name: instance.name, oldName, id: instance.id, instance })
            if (instance.name) emitInstance("appear", instance, { renamed: true, oldName })
            break
        }
        case "keyDown":
        case "keyUp":
        case "dialDown":
        case "dialUp":
        case "dialRotate":
        case "touchTap": {
            const instance = instances.get(message.instance.id) || resolveInstance(message.instance)
            if (message.instance.state !== undefined) instance.state = message.instance.state
            const event = { keyDown: "down", keyUp: "up", dialDown: "down", dialUp: "up", dialRotate: "rotate", touchTap: "touch" }[message.type]
            const extra = {}
            for (const field of ["userDesiredState", "ticks", "pressed", "position", "hold"]) {
                if (message[field] !== undefined) extra[field] = message[field]
            }
            emitInstance(event, instance, extra)
            break
        }
        case "deviceConnected":
        case "deviceDisconnected":
        case "deviceChanged": {
            devices.set(message.device.id, message.device)
            for (const instance of instances.values()) {
                if (instance.device.id === message.device.id) instance.device = message.device
            }
            emitTo(handlers, message.type, { type: message.type, device: message.device })
            break
        }
        case "error":
            console.error(`[StreamDeckPlugin] Plugin error: ${message.message}`)
            emitTo(handlers, "error", { type: "error", message: message.message })
            break
    }
}

function onSocketEvent(event, sock, data) {
    switch (event) {
        case "connection":
            // The plugin says hello first; until it does, this is just a pending connection
            if (pending) pending.disconnect()
            pending = data
            data.readUntil("\n")
            break
        case "data": {
            const line = hs.socket.decodeText(data)
            if (sock !== pending && sock !== connection) return
            sock.readUntil("\n")
            if (line === null || !line.trim()) return
            log(`<- ${line.length > 300 ? line.slice(0, 300) + "…" : line.trimEnd()}`)
            let message
            try {
                message = JSON.parse(line)
            } catch (err) {
                console.warn(`[StreamDeckPlugin] Ignoring malformed message: ${line.slice(0, 200)}`)
                return
            }
            handleMessage(sock, message)
            break
        }
        case "error":
            if (sock === listener) console.error(`[StreamDeckPlugin] ${data}`)
            else log(`Socket error: ${data}`)
            break
        case "disconnected":
            if (sock === pending) pending = null
            if (sock === connection) {
                connection = null
                plugin = null
                instances.clear()
                console.info("[StreamDeckPlugin] Stream Deck plugin disconnected")
                emitTo(handlers, "disconnect", { type: "disconnect" })
            }
            if (sock === listener) listener = null
            break
    }
}

/**
 * Starts listening for the plugin to connect. Does nothing if it's already listening.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
function start() {
    if (listener) return deck
    const dir = `${hs.fs.homeDirectory().replace(/\/$/, "")}/${SOCKET_DIR}`
    if (!hs.fs.isDirectory(dir) && !hs.fs.mkdir(dir)) {
        console.error(`[StreamDeckPlugin] Couldn't create ${dir}`)
        return deck
    }
    listener = hs.socket.create().setCallback(onSocketEvent).listenUnix(`${dir}/${SOCKET_FILE}`)
    console.info("[StreamDeckPlugin] started")
    return deck
}

/**
 * Stops listening, which disconnects the plugin. It reconnects when `start()` is called again.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
function stop() {
    const sock = listener
    listener = null
    if (sock) sock.disconnect()   // also disconnects the plugin, which then retries until we're back
    console.info("[StreamDeckPlugin] stopped")
    return deck
}

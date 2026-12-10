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
declare const _exports: {
    /**
     * Whether to log every message to and from the plugin to the Console, at Debug level.
     * @type {boolean}
     */
    debug: boolean;
    /**
     * The colour of a key's ring (see `setRing()`) when it doesn't give its own, in any form
     * `hs.canvas` takes: a hex string (`"#rrggbb"` or `"#rrggbbaa"`), an HSColor, or an object such
     * as `{ red, green, blue, alpha }` (not a CSS colour name).
     * @type {string|HSColor|HSCanvasColor}
     */
    ringColor: string | HSColor | HSCanvasColor;
    /**
     * The width of a key's ring, in pixels of the 144x144 key, when it doesn't give its own.
     * @type {number}
     */
    ringWidth: number;
    start: typeof start;
    stop: typeof stop;
    /**
     * The control for every key with this name. The same as `control()`.
     * @param {string} name The name given to the keys in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    key: typeof control;
    /**
     * The control for every dial with this name. The same as `control()`.
     * @param {string} name The name given to the dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    dial: typeof control;
    /**
     * The control for every key or dial with this name. See "Controls" above for its methods.
     * @param {string} name The name given to the keys or dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    control: typeof control;
    /**
     * A control for one placed key or dial. What's set on it takes precedence over what's set on
     * its name.
     * @param {string} id The instance's `id` (see "Instances" above)
     * @returns {StreamDeckControl} The control
     */
    instance: typeof controlForId;
    /**
     * The keys and dials that are visible now.
     * @param {string} [name] Only list those with this name
     * @returns {StreamDeckInstance[]} The instances (see "Instances" above)
     */
    instances: typeof listInstances;
    /**
     * The Stream Deck devices the Elgato app knows about.
     * @returns {StreamDeckDevice[]} The devices: `{ id, name, type, typeName, size: { rows, columns }, connected }`
     */
    devices: () => StreamDeckDevice[];
    /**
     * Whether the plugin is connected.
     * @returns {boolean} `true` if it's connected
     */
    isConnected: () => boolean;
    on: typeof on;
    off: typeof off;
};
export = _exports;
export type StreamDeckDevice = {
    /**
     * The Elgato app's id for the device
     */
    id: string;
    /**
     * Its name
     */
    name: string;
    /**
     * Elgato's number for the kind of device
     */
    type: number;
    /**
     * The kind of device, e.g. `"Stream Deck +"`
     */
    typeName: string;
    /**
     * How many keys it has
     */
    size: {
        rows: number;
        columns: number;
    };
    /**
     * Whether it's connected
     */
    connected: boolean;
};
export type StreamDeckInstance = {
    /**
     * Stays the same while it stays where it is, including across restarts
     */
    id: string;
    /**
     * Whether it's a key or a dial
     */
    kind: "key" | "dial";
    /**
     * Its name, or `""` if it hasn't been given one
     */
    name: string;
    /**
     * The device it's on
     */
    device: StreamDeckDevice;
    /**
     * Where it is on the device, or
     * `undefined` inside a multi-action
     */
    coordinates?: {
        row: number;
        column: number;
    };
    /**
     * Whether it's a step in a multi-action
     */
    isInMultiAction: boolean;
    /**
     * Keys only: 0 or 1
     */
    state?: number;
};
export type StreamDeckEvent = {
    /**
     * The event's name, e.g. `"down"` or `"rotate"`
     */
    type: string;
    /**
     * The key or dial's name
     */
    name?: string;
    /**
     * The key or dial's instance id
     */
    id?: string;
    /**
     * The key or dial's instance
     */
    instance?: StreamDeckInstance;
    /**
     * The control for its name, or `null`
     */
    control?: StreamDeckControl | null;
    /**
     * Keys only: the state it's now in
     */
    state?: number;
    /**
     * In a multi-action, the state the user chose for this step
     */
    userDesiredState?: number;
    /**
     * `rotate`: how far the dial was turned (negative is anticlockwise)
     */
    ticks?: number;
    /**
     * `rotate`: whether the dial was pressed while it turned
     */
    pressed?: boolean;
    /**
     * `touch`: where the touch strip was touched
     */
    position?: {
        x: number;
        y: number;
    };
    /**
     * `touch`: whether it was a long touch
     */
    hold?: boolean;
    /**
     * `appear`: `true` for each key and dial visible when the plugin connects
     */
    initial?: boolean;
    /**
     * `appear`, `disappear`: `true` if it's because the key was renamed
     */
    renamed?: boolean;
    /**
     * `rename`, and `appear` or `disappear` with `renamed`: the old name
     */
    oldName?: string;
    /**
     * `deviceConnected`, `deviceDisconnected`, `deviceChanged`
     */
    device?: StreamDeckDevice;
    /**
     * `error`: what went wrong
     */
    message?: string;
};
export type StreamDeckRing = boolean | null | string | HSColor | HSCanvasColor | {
    color?: string | HSColor | HSCanvasColor;
    width?: number;
};
export type StreamDeckHandler = (ev: StreamDeckEvent) => void;
export type StreamDeckControl = Control;
declare const deck: {
    /**
     * Whether to log every message to and from the plugin to the Console, at Debug level.
     * @type {boolean}
     */
    debug: boolean;
    /**
     * The colour of a key's ring (see `setRing()`) when it doesn't give its own, in any form
     * `hs.canvas` takes: a hex string (`"#rrggbb"` or `"#rrggbbaa"`), an HSColor, or an object such
     * as `{ red, green, blue, alpha }` (not a CSS colour name).
     * @type {string|HSColor|HSCanvasColor}
     */
    ringColor: string | HSColor | HSCanvasColor;
    /**
     * The width of a key's ring, in pixels of the 144x144 key, when it doesn't give its own.
     * @type {number}
     */
    ringWidth: number;
    start: typeof start;
    stop: typeof stop;
    /**
     * The control for every key with this name. The same as `control()`.
     * @param {string} name The name given to the keys in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    key: typeof control;
    /**
     * The control for every dial with this name. The same as `control()`.
     * @param {string} name The name given to the dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    dial: typeof control;
    /**
     * The control for every key or dial with this name. See "Controls" above for its methods.
     * @param {string} name The name given to the keys or dials in the Elgato app
     * @returns {StreamDeckControl} The control
     */
    control: typeof control;
    /**
     * A control for one placed key or dial. What's set on it takes precedence over what's set on
     * its name.
     * @param {string} id The instance's `id` (see "Instances" above)
     * @returns {StreamDeckControl} The control
     */
    instance: typeof controlForId;
    /**
     * The keys and dials that are visible now.
     * @param {string} [name] Only list those with this name
     * @returns {StreamDeckInstance[]} The instances (see "Instances" above)
     */
    instances: typeof listInstances;
    /**
     * The Stream Deck devices the Elgato app knows about.
     * @returns {StreamDeckDevice[]} The devices: `{ id, name, type, typeName, size: { rows, columns }, connected }`
     */
    devices: () => StreamDeckDevice[];
    /**
     * Whether the plugin is connected.
     * @returns {boolean} `true` if it's connected
     */
    isConnected: () => boolean;
    on: typeof on;
    off: typeof off;
};
/**
 * Listens for an event from every key and dial, or for the connection and devices coming and
 * going. See "Events" above.
 * @param {string} event The event's name
 * @param {StreamDeckHandler} fn Called with the event
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
declare function on(event: string, fn: StreamDeckHandler): typeof deck;
/**
 * Stops listening for an event.
 * @param {string} event The event's name
 * @param {StreamDeckHandler} [fn] The function to remove. Without it, every function listening for
 *   the event is removed.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
declare function off(event: string, fn?: StreamDeckHandler): typeof deck;
/**
 * A control for every key or dial with a name, or for one placed key or dial. Its methods each
 * return the control, so calls can be chained. See "Controls" in the Spoon's description.
 */
declare class Control {
    target: {
        name?: string;
        id?: string;
    };
    /** @type {Object<string, any>} What's been set: field -> the value as given */
    visual: Record<string, any>;
    /** @type {Map<string, StreamDeckHandler[]>} */
    handlers: Map<string, StreamDeckHandler[]>;
    /** @param {{name?: string, id?: string}} target The name or instance id it controls */
    constructor(target: {
        name?: string;
        id?: string;
    });
    /** The name it controls, if it's a name's control. @returns {string|undefined} */
    get name(): string | undefined;
    /** The instance id it controls, if it's an instance's control. @returns {string|undefined} */
    get id(): string | undefined;
    /**
     * The visible keys and dials it controls.
     * @returns {StreamDeckInstance[]}
     */
    instances(): StreamDeckInstance[];
    /**
     * Sets the image: an HSImage, SVG markup, a `data:` URL, or an image file's absolute path.
     * @param {HSImage|string|null} image The image, or `null` for the one chosen in the Elgato app
     * @returns {this}
     */
    setImage(image: HSImage | string | null): this;
    /**
     * Sets the title drawn over the image.
     * @param {string|number|null} title The title, or `null` for the one from the Elgato app
     * @returns {this}
     */
    setTitle(title: string | number | null): this;
    /**
     * Keys only: sets the state.
     * @param {number|null} state 0 or 1
     * @returns {this}
     */
    setState(state: number | null): this;
    /**
     * Dials only: sets the touch strip's layout.
     * @param {string|null} layout A built-in layout (`"$B1"`, say) or a layout JSON file's path
     * @returns {this}
     */
    setLayout(layout: string | null): this;
    /**
     * Dials only: sets what the Elgato app says each gesture does.
     * @param {{rotate?: string, push?: string, touch?: string, longTouch?: string}|null} description
     * @returns {this}
     */
    setTriggerDescription(description: {
        rotate?: string;
        push?: string;
        touch?: string;
        longTouch?: string;
    } | null): this;
    /**
     * Keys only: draws a ring round the edge of the key.
     * @param {StreamDeckRing} ring `true` for `ringColor` and `ringWidth`, a colour, or `{ color, width }`
     * @returns {this}
     */
    setRing(ring: StreamDeckRing): this;
    /**
     * Dials only: values for the items of the touch strip's layout, merged into what's shown.
     * @param {Object<string, any>|null} feedback e.g. `{ title, icon, value, indicator }`, or
     *   `null` to clear everything set so far
     * @returns {this}
     */
    setFeedback(feedback: Record<string, any> | null): this;
    /**
     * Sets several of the fields the other setters set at once.
     * @param {Object<string, any>} fields
     * @returns {this}
     * @private
     */
    private set;
    /** Briefly shows a warning triangle. @returns {this} */
    showAlert(): this;
    /** Keys only: briefly shows a tick. @returns {this} */
    showOk(): this;
    /**
     * Listens for this control's events.
     * @param {string} event `"down"`, `"up"`, `"rotate"`, `"touch"`, `"appear"` or `"disappear"`
     * @param {StreamDeckHandler} fn Called with the event
     * @returns {this}
     */
    on(event: string, fn: StreamDeckHandler): this;
    /**
     * Stops listening for this control's events.
     * @param {string} event The event's name
     * @param {StreamDeckHandler} [fn] The function to remove, or every one if not given
     * @returns {this}
     */
    off(event: string, fn?: StreamDeckHandler): this;
}
/**
 * The control for every key or dial with this name.
 * @param {string} name The name given to the keys or dials in the Elgato app
 * @returns {StreamDeckControl} The control
 */
declare function control(name: string): StreamDeckControl;
/**
 * A control for one placed key or dial.
 * @param {string} id The instance's `id`
 * @returns {StreamDeckControl} The control
 */
declare function controlForId(id: string): StreamDeckControl;
/**
 * The keys and dials that are visible now.
 * @param {string} [name] Only list those with this name
 * @returns {StreamDeckInstance[]} The instances
 */
declare function listInstances(name?: string): StreamDeckInstance[];
/**
 * Starts listening for the plugin to connect. Does nothing if it's already listening.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
declare function start(): typeof deck;
/**
 * Stops listening, which disconnects the plugin. It reconnects when `start()` is called again.
 * @returns {typeof deck} The Spoon, so calls can be chained
 */
declare function stop(): typeof deck;

// Adds StreamDeckPlugin to hs.spoons, for configs written in TypeScript. Generated by tools/build.js.
declare global {
    interface HSSpoons { "StreamDeckPlugin": HSSpoonOf<typeof _exports> }
    namespace hs.spoons { const StreamDeckPlugin: HSSpoons["StreamDeckPlugin"] }
}

/**
 * Small coloured status dots, with labels, in the bottom-right corner of the primary screen beside
 * the Dock. Each one is coloured by a check you supply: a command (exit code 0 is green, anything
 * else red) or a function, run on its own interval. They're laid out in columns so they never get
 * taller than the Dock, and they show on every Space except fullscreen ones. Ported from the v1
 * `statuslets.lua` config.
 *
 * ### Statuslets
 *
 * A statuslet is an object with:
 *
 * - `name`: the label shown next to its dot
 * - `interval`: seconds between checks. Defaults to the Spoon's `interval`.
 *
 * and either:
 *
 * - `command`: the full path of an executable to run. Exit code 0 colours the dot `ok`, and any
 *   other exit code `fail`.
 * - `args`: an array of arguments for `command`, or a function returning one, called before each
 *   run (for arguments that change, like today's date)
 *
 * or:
 *
 * - `check`: a function returning (or returning a Promise of) the dot's state: `true` for `ok`,
 *   `false` for `fail`, the name of one of `colors`, or any colour `hs.canvas` accepts. A thrown
 *   error or rejected Promise colours the dot `fail`.
 *
 * @example
 * hs.spoons.use("Statuslets", {
 *     config: {
 *         statuslets: [
 *             // Green while 1.1.1.1 answers a ping, checked every minute
 *             { name: "Internet", command: "/sbin/ping", args: ["-c", "1", "-t", "5", "1.1.1.1"], interval: 60 },
 *             // Green above 20% battery, and red below
 *             { name: "Battery", check: () => hs.power.percentage > 20 },
 *         ],
 *     },
 *     start: true,
 * })
 */

const ROW_GAP = 4
const LABEL_GAP = 4
const COLUMN_GAP = 10
const MIN_TEXT_SIZE = 6
// An auto-hidden Dock reserves nothing (or a few points) of the screen, so a thinner reserved
// edge than this is taken to mean there's no Dock to measure.
const MIN_DOCK_THICKNESS = 20
// Resizing the Dock changes the screen's visible frame without firing hs.screen's "change"
// event, so the layout is also checked on a timer.
const LAYOUT_CHECK_INTERVAL = 30

let canvas = null
let entries = []      // { spec, color, timer, dotIndex }
let layoutKey = null
let layoutTimer = null
/**
 * A statuslet: give it either `command` (and optionally `args`), or `check`.
 * @typedef {Object} Statuslet
 * @property {string} name The label shown next to its dot
 * @property {number} [interval] Seconds between checks. Defaults to the Spoon's `interval`.
 * @property {string} [command] The full path of an executable to run. Exit code 0 colours the
 *   dot `ok`, and any other exit code `fail`.
 * @property {string[]|(() => string[])} [args] Arguments for `command`, or a function returning
 *   them, called before each run
 * @property {() => StatusletState|Promise<StatusletState>} [check] Returns the dot's state
 */

/**
 * A statuslet's state: `true` for `ok`, `false` for `fail`, the name of one of `colors`, or any
 * colour `hs.canvas` accepts.
 * @typedef {boolean|string|HSColor|HSCanvasColor} StatusletState
 */

const statuslets = module.exports = {
    /**
     * The statuslets to show, in order. See "Statuslets" above for what each one is.
     * @type {Statuslet[]}
     */
    statuslets: [],

    /**
     * Seconds between checks, for statuslets without their own `interval`.
     * @type {number}
     */
    interval: 300,

    /**
     * Colours for the `ok`, `fail` and `pending` states. `pending` is shown until a statuslet's
     * first check finishes. Any colour `hs.canvas` accepts.
     * @type {{ok: string|HSColor|HSCanvasColor, fail: string|HSColor|HSCanvasColor, pending: string|HSColor|HSCanvasColor}}
     */
    colors: { ok: "#28C940", fail: "#FF3B30", pending: "#FF9500" },

    /**
     * The labels' colour.
     * @type {string|HSColor|HSCanvasColor}
     */
    textColor: "#FFFFFF",

    /**
     * The colour of a rounded backdrop behind the statuslets, or `null` for none.
     * @type {string|HSColor|HSCanvasColor|null}
     */
    backgroundColor: null,

    /**
     * The labels' font size. It's shrunk if a single row wouldn't fit beside the Dock.
     * @type {number}
     */
    textSize: 12,

    /**
     * The diameter of each dot.
     * @type {number}
     */
    dotSize: 10,

    /**
     * The space around the statuslets, inside their backdrop.
     * @type {number}
     */
    padding: 4,

    /**
     * The most height to use when the Dock reserves no space (because it's hidden).
     * @type {number}
     */
    fallbackHeight: 48,

    /**
     * The window level to draw at: a name from `hs.canvas.windowLevels`.
     * @type {string}
     */
    level: "floating",

    start, stop, update, render
}

function label(entry) {
    return `${entry.spec.name}:`
}

function resolveColor(result) {
    const colors = statuslets.colors
    if (result === true) return colors.ok
    if (result === false || result == null) return colors.fail
    if (typeof result === "string" && colors[result]) return colors[result]
    return result
}

function setResult(entry, result) {
    if (!entries.includes(entry)) return   // stopped while the check was running
    entry.color = resolveColor(result)
    if (canvas && entry.dotIndex !== null) {
        canvas.setElementAttribute(entry.dotIndex, "fillColor", entry.color)
    }
}

function fail(entry, err) {
    console.error(`[Statuslets] ${entry.spec.name}: ${err && err.message ? err.message : err}`)
    setResult(entry, false)
}

function runCheck(entry) {
    const spec = entry.spec
    try {
        if (spec.command) {
            const args = typeof spec.args === "function" ? spec.args() : (spec.args || [])
            hs.task.create(spec.command, args, (exitCode) => setResult(entry, exitCode === 0), null, null).start()
        } else {
            Promise.resolve(spec.check()).then((result) => setResult(entry, result), (err) => fail(entry, err))
        }
    } catch (err) {
        fail(entry, err)
    }
}

// How far the Dock reaches into the screen, from whichever edge it's on
function dockThickness(screen) {
    const full = screen.fullFrame
    const visible = screen.frame
    const thickness = Math.max(
        (full.y + full.h) - (visible.y + visible.h),    // bottom
        visible.x - full.x,                             // left
        (full.x + full.w) - (visible.x + visible.w)     // right
    )
    return thickness >= MIN_DOCK_THICKNESS ? thickness : statuslets.fallbackHeight
}

// Picks the largest text size (up to `textSize`) at which at least one row fits in maxHeight,
// then as few columns as that allows, balancing the rows across them.
function computeLayout(maxHeight) {
    const s = statuslets
    for (let textSize = s.textSize; ; textSize--) {
        const labels = entries.map((entry) => canvas.minimumTextSize({ textSize }, label(entry)))
        const rowHeight = Math.ceil(Math.max(s.dotSize, ...labels.map((size) => size.h)))
        const maxRows = Math.floor((maxHeight - 2 * s.padding + ROW_GAP) / (rowHeight + ROW_GAP))
        if (maxRows >= 1 || textSize <= MIN_TEXT_SIZE) {
            const columns = Math.ceil(entries.length / Math.max(maxRows, 1))
            const rows = Math.ceil(entries.length / columns)
            return { textSize, labels, rowHeight, rows, columns }
        }
    }
}

/**
 * Redraws the statuslets, e.g. after changing a setting that changes how they look. Their
 * checks aren't run again.
 */
function render() {
    if (!canvas) return
    const s = statuslets
    const screen = hs.screen.primary()
    const full = screen.fullFrame
    const maxHeight = dockThickness(screen)
    layoutKey = [full.x, full.y, full.w, full.h, maxHeight].join(",")

    entries.forEach((entry) => { entry.dotIndex = null })
    if (entries.length === 0) {
        canvas.replaceElements([])
        return
    }

    const { textSize, labels, rowHeight, rows, columns } = computeLayout(maxHeight)
    const elements = []
    if (s.backgroundColor) {
        elements.push({ type: "rectangle", action: "fill", fillColor: s.backgroundColor, roundedRectRadii: 6 })
    }

    // Fill each column top to bottom, with labels right-aligned against their dots
    let x = s.padding
    for (let column = 0; column < columns; column++) {
        const members = entries.slice(column * rows, (column + 1) * rows)
        const firstIndex = column * rows
        const labelWidth = Math.ceil(Math.max(...members.map((_, i) => labels[firstIndex + i].w)))
        members.forEach((entry, row) => {
            const y = s.padding + row * (rowHeight + ROW_GAP)
            const labelHeight = Math.ceil(labels[firstIndex + row].h)
            elements.push({
                type: "text", text: label(entry), textSize, textColor: s.textColor,
                textAlignment: "right", textLineBreak: "clip",
                frame: { x, y: y + (rowHeight - labelHeight) / 2, w: labelWidth, h: labelHeight },
            })
            entry.dotIndex = elements.length
            elements.push({
                type: "circle", action: "fill", fillColor: entry.color, radius: s.dotSize / 2,
                center: { x: x + labelWidth + LABEL_GAP + s.dotSize / 2, y: y + rowHeight / 2 },
            })
        })
        x += labelWidth + LABEL_GAP + s.dotSize + COLUMN_GAP
    }

    const w = x - COLUMN_GAP + s.padding
    const h = 2 * s.padding + rows * rowHeight + (rows - 1) * ROW_GAP

    // Bottom-right corner, centred vertically in a Dock-height band along the bottom edge
    canvas.setFrame({ x: full.x + full.w - w, y: full.y + full.h - h - Math.floor((maxHeight - h) / 2), w, h })
    canvas.replaceElements(elements)
}

function checkLayout() {
    const screen = hs.screen.primary()
    const full = screen.fullFrame
    if ([full.x, full.y, full.w, full.h, dockThickness(screen)].join(",") !== layoutKey) render()
}

// canJoinAllSpaces without fullScreenAuxiliary already keeps the canvas off full-screen Spaces,
// but hide it there explicitly too, in case macOS ever disagrees.
function showForSpace(space) {
    if (!canvas) return
    if (space && space.type === "fullscreen") {
        canvas.hide()
    } else {
        canvas.show()
    }
}

function onScreenChange() {
    render()
    showForSpace(hs.screen.primary().currentSpace)
}

function onSpaceChange(change) {
    if (!change || !change.screen || change.screen.uuid !== hs.screen.primary().uuid) return
    showForSpace(change.to)
}

/**
 * Runs every statuslet's check now, or just one of them.
 * @param {string} [name] The name of the statuslet to check. Without it, they're all checked.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
function update(name) {
    entries.filter((entry) => name === undefined || entry.spec.name === name).forEach(runCheck)
    return statuslets
}

/**
 * Shows the statuslets, and starts running their checks. Does nothing if they're already showing.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
function start() {
    if (canvas) return statuslets

    entries = statuslets.statuslets
        .filter((spec) => {
            if (spec && spec.name && (spec.command || typeof spec.check === "function")) return true
            console.error(`[Statuslets] Ignoring a statuslet without a name, and a command or check: ${JSON.stringify(spec)}`)
            return false
        })
        .map((spec) => ({ spec, color: statuslets.colors.pending, timer: null, dotIndex: null }))

    canvas = hs.canvas.create({ x: 0, y: 0, w: 1, h: 1 })
        .level(statuslets.level)
        .behaviorList(["canJoinAllSpaces", "stationary", "ignoresCycle"])
        .ignoreMouseEvents(true)
    onScreenChange()

    hs.screen.on("change", onScreenChange)
    hs.screen.on("spaceChange", onSpaceChange)
    layoutTimer = hs.timer.doEvery(LAYOUT_CHECK_INTERVAL, checkLayout)

    for (const entry of entries) {
        entry.timer = hs.timer.doEvery(entry.spec.interval || statuslets.interval, () => runCheck(entry))
        runCheck(entry)
    }

    console.log("[Statuslets] started")
    return statuslets
}

/**
 * Stops running the checks, and removes the statuslets.
 * @returns {typeof statuslets} The Spoon, so calls can be chained
 */
function stop() {
    hs.screen.off("change", onScreenChange)
    hs.screen.off("spaceChange", onSpaceChange)
    if (layoutTimer) { layoutTimer.stop(); layoutTimer = null }
    entries.forEach((entry) => { if (entry.timer) entry.timer.stop() })
    entries = []
    if (canvas) { canvas.destroy(); canvas = null }
    layoutKey = null
    console.log("[Statuslets] stopped")
    return statuslets
}

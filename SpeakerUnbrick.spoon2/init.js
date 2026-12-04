// SpeakerUnbrick — revives an audio device that falls silent after the Mac wakes from sleep.
//
// Some USB audio devices (e.g. AudioEngine A2+ speakers) sometimes produce no sound after the
// Mac wakes up. Changing their sample rate, as you would in Audio MIDI Setup, brings them back.
// This Spoon does that whenever the screen is unlocked: it switches the device to another of its
// supported sample rates, waits a few seconds for it to settle, then switches it back to the rate
// you want.
//
// Settings (set them directly, or with hs.spoons.use()'s config option, before start()):
//   deviceName  - the device to fix. A string matches the name exactly; a RegExp matches any
//                 device whose name it matches, for devices whose names vary slightly.
//   sampleRate  - the sample rate, in Hz, the device should end up at (e.g. 48000)
//   settleTime  - seconds to stay at the other rate before switching back (default 3)
//   confirmTime - seconds to wait for the device to report the restored rate before treating
//                 the switch back as failed (default 10)
//
// Usage:
//   hs.spoons.use("SpeakerUnbrick", {
//       source: "cmsj/Spoons2",
//       config: { deviceName: /^AudioEngine A2\+/, sampleRate: 48000 },
//       hotkeys: { unbrick: [["cmd", "alt", "ctrl"], "a"] },   // optional: to unbrick on demand too
//       start: true,
//   })

const obj = {
    /// The device to fix: a string (exact name) or a RegExp (matched against the name)
    deviceName: null,
    /// The sample rate, in Hz, the device should end up at
    sampleRate: null,
    /// Seconds to stay at the other sample rate before switching back
    settleTime: 3,
    /// Seconds to wait for the device to report the restored rate before reporting a failure
    confirmTime: 10,
}

const LOG = "[SpeakerUnbrick]"

let started = false
const CONFIRM_INTERVAL = 0.25   // seconds between checks while waiting for a rate to take effect

let settleTimer = null     // pending switch back to obj.sampleRate, if a bounce is in progress
let bouncedDevice = null   // the device that timer will switch back
let confirmTimer = null    // polls the device until it reports obj.sampleRate after a restore

function nameMatches(name) {
    const want = obj.deviceName
    // Not instanceof, which fails for a RegExp made in another JS context
    if (Object.prototype.toString.call(want) === "[object RegExp]") {
        want.lastIndex = 0   // a /g or /y RegExp keeps state between test() calls
        return want.test(name)
    }
    return name === want
}

function findDevice() {
    return hs.audiodevice.allOutputDevices().find(d => nameMatches(d.name)) || null
}

// The supported rate to bounce through: the closest one to the target that isn't the target
function alternateRate(device, target) {
    const others = device.availableSampleRates.map(Number).filter(r => r !== target)
    if (others.length === 0) return null
    others.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))
    return others[0]
}

function cancelPending() {
    if (settleTimer) { settleTimer.stop(); settleTimer = null }
    if (confirmTimer) { confirmTimer.stop(); confirmTimer = null }
    bouncedDevice = null
}

// Switches the device back to obj.sampleRate. The device applies the change asynchronously, so
// reading the rate straight back can still show the old one; poll until it reports the new rate,
// and only complain if it hasn't by the time confirmTime runs out.
function restore(device) {
    device.sampleRate = obj.sampleRate
    const asked = Date.now()
    const check = () => {
        const now = Number(device.sampleRate)
        const waited = (Date.now() - asked) / 1000
        if (now === obj.sampleRate) {
            console.log(`${LOG} "${device.name}" restored to ${obj.sampleRate} Hz`)
        } else if (waited >= obj.confirmTime) {
            console.error(`${LOG} "${device.name}" is still at ${now} Hz ${obj.confirmTime}s after asking for ${obj.sampleRate} Hz`)
        } else {
            return false
        }
        if (confirmTimer) { confirmTimer.stop(); confirmTimer = null }
        return true
    }
    if (!check()) confirmTimer = hs.timer.doEvery(CONFIRM_INTERVAL, check)
}

/// Bounces the device's sample rate now: switches to another supported rate, waits settleTime
/// seconds, then switches to sampleRate. Called automatically on screen unlock once started.
function unbrick() {
    if (obj.deviceName === null || obj.deviceName === undefined || !obj.sampleRate) {
        console.error(`${LOG} deviceName and sampleRate must both be set`)
        return obj
    }

    // A bounce already in progress will finish the job; let it.
    if (settleTimer || confirmTimer) return obj

    const device = findDevice()
    if (!device) {
        console.log(`${LOG} no output device matching ${obj.deviceName}; nothing to do`)
        return obj
    }

    const rates = device.availableSampleRates.map(Number)
    if (!rates.includes(obj.sampleRate)) {
        console.error(`${LOG} "${device.name}" doesn't support ${obj.sampleRate} Hz (it supports ${rates.join(", ")})`)
        return obj
    }

    const other = alternateRate(device, obj.sampleRate)
    if (other === null) {
        console.error(`${LOG} "${device.name}" supports only ${obj.sampleRate} Hz, so there's no other rate to switch to`)
        return obj
    }

    console.log(`${LOG} "${device.name}": switching to ${other} Hz for ${obj.settleTime}s, then back to ${obj.sampleRate} Hz`)
    device.sampleRate = other
    bouncedDevice = device
    settleTimer = hs.timer.doAfter(obj.settleTime, () => {
        const d = bouncedDevice
        settleTimer = null
        bouncedDevice = null
        restore(d)
    })
    return obj
}

function onUnlock() {
    unbrick()
}

obj.start = function () {
    if (started) return obj
    hs.power.on("screensDidUnlock", onUnlock)
    started = true
    console.log(`${LOG} started, watching for ${obj.deviceName} at ${obj.sampleRate} Hz`)
    return obj
}

obj.stop = function () {
    if (!started) return obj
    hs.power.off("screensDidUnlock", onUnlock)
    // Don't leave the device stranded at the other rate (no need to wait and confirm it, though)
    const d = settleTimer ? bouncedDevice : null
    cancelPending()
    if (d) d.sampleRate = obj.sampleRate
    started = false
    console.log(`${LOG} stopped`)
    return obj
}

obj.unbrick = unbrick

// Actions for bindHotkeys(), which hs.spoons.load() provides
obj.bindings = {
    unbrick: { pressed: () => unbrick(), message: "Reset the speakers' sample rate" },
}

module.exports = obj

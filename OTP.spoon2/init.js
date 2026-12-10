/**
 * Copies one-time codes (TOTP, RFC 6238, and HOTP, RFC 4226) to the pasteboard with the `copy`
 * hotkey, showing a chooser when more than one code is set up. Optionally shows an alert, and
 * clears the code from the pasteboard after a while.
 *
 * Each code's secret is kept in the keychain, under the service "OTP" and an account named after
 * the code, so it never has to appear in your config. Everything else about a code (its type,
 * digits, period and algorithm) is in the `codes` setting.
 *
 * Store each code's secret once, from the Console, with `setSecret()`. The secret is either the
 * base32 text a site shows alongside its QR code (spaces, dashes and lowercase are fine), or the
 * QR code's `otpauth://` URI (Google's Key Uri Format). A URI's type, digits, period, algorithm
 * and counter are used for any of those the code's config doesn't give, and its issuer and
 * account are shown in the chooser.
 *
 * ### How it works
 *
 * `hs.hashing`'s HMAC functions take UTF-8 strings, so they can't be given the raw bytes of a
 * base32-decoded secret. This Spoon has its own SHA-1, SHA-256 and SHA-512 instead.
 *
 * @example
 * hs.spoons.use("OTP", {
 *     config: {
 *         codes: [
 *             { name: "GitHub" },
 *             { name: "AWS", subText: "root account" },
 *             { name: "VPN", type: "hotp", digits: 8 },
 *         ],
 *     },
 *     hotkeys: { copy: [["cmd", "alt", "ctrl"], "o"] },
 * })
 *
 * // Store each code's secret once, from the Console
 * hs.spoons.OTP.setSecret("GitHub", "JBSW Y3DP EHPK 3PXP")
 * hs.spoons.OTP.setSecret("AWS", "otpauth://totp/AWS:me?secret=JBSWY3DPEHPK3PXP&issuer=AWS")
 * hs.spoons.OTP.setSecret("Bank", "...", { requireUserPresence: true })   // Touch ID each time
 */

/**
 * A code in the `codes` setting.
 * @typedef {Object} OTPCode
 * @property {string} name What the code is called, and the keychain account its secret is
 *   stored under. Must be unique.
 * @property {"totp"|"hotp"} [type] The kind of code (default `"totp"`)
 * @property {number} [digits] How many digits the code has (default 6)
 * @property {number} [period] TOTP only: seconds each code lasts (default 30)
 * @property {"SHA1"|"SHA256"|"SHA512"} [algorithm] The hash algorithm (default `"SHA1"`)
 * @property {number} [counter] HOTP only: the counter to start from (default 0)
 * @property {string} [subText] Text shown under the name in the chooser
 */

const obj = {
    /**
     * The codes to offer, in the order the chooser lists them. Each is an object with:
     *
     * - `name`: what the code is called, and the keychain account its secret is stored under.
     *   Must be unique.
     * - `type`: `"totp"` or `"hotp"`
     * - `digits`: how many digits the code has
     * - `period`: TOTP only: seconds each code lasts
     * - `algorithm`: `"SHA1"`, `"SHA256"` or `"SHA512"`
     * - `counter`: HOTP only: the counter to start from. It's only used until the first code is
     *   made; after that the Spoon remembers the counter itself. See `resetCounter()`.
     * - `subText`: text shown under the name in the chooser
     *
     * Only `name` is needed. Anything else not given comes from the secret, if it's an otpauth
     * URI that gives it, and otherwise defaults to type `"totp"`, 6 digits, a period of 30,
     * algorithm `"SHA1"` and counter 0.
     * @type {OTPCode[]}
     */
    codes: [],

    /**
     * Whether to show an alert when a code is copied.
     * @type {boolean}
     */
    alert: true,

    /**
     * Seconds after which to clear a copied code from the pasteboard, if nothing else has been
     * copied since, or `null` to leave it there.
     * @type {number|null}
     */
    clearAfter: null,

    bindings: {
        /** Copies the only code, or shows a chooser to pick one if there's more than one. */
        copy: { pressed: () => { copy() }, message: "Copy a one-time code" },
    },

    copy, copyCode, showChooser, code, codeFor, setSecret, removeSecret, resetCounter, stop,
}

const LOG = "[OTP]"
const KEYCHAIN_SERVICE = "OTP"
const COUNTER_KEY_PREFIX = "OTP.hotpCounter."   // + code name, in hs.userdefaults
const INFO_KEY_PREFIX = "OTP.uriInfo."         // + code name: the non-secret parts of its otpauth URI

let chooser = null
let clearTimer = null
const reportedProblems = new Set()   // so each config problem is logged once, not on every use

// ---------------------------------------------------------------------------------------------
// Hashes. Each takes and returns an array of bytes.

function rotl(x, n) { return (x << n) | (x >>> (32 - n)) }
function rotr(x, n) { return (x >>> n) | (x << (32 - n)) }

// Pads a message as SHA-1 and SHA-256 need (64-byte blocks, 64-bit big-endian bit length) and
// returns it as big-endian 32-bit words
function padTo32BitWords(bytes) {
    const len = bytes.length
    const total = Math.ceil((len + 9) / 64) * 64
    const padded = new Uint8Array(total)
    padded.set(bytes)
    padded[len] = 0x80
    const bits = len * 8
    const view = new DataView(padded.buffer)
    view.setUint32(total - 8, Math.floor(bits / 0x100000000))
    view.setUint32(total - 4, bits >>> 0)
    const words = new Array(total / 4)
    for (let i = 0; i < words.length; i++) words[i] = view.getUint32(i * 4)
    return words
}

function wordsToBytes(words) {
    const out = []
    for (const w of words) out.push((w >>> 24) & 0xff, (w >>> 16) & 0xff, (w >>> 8) & 0xff, w & 0xff)
    return out
}

function sha1(bytes) {
    const m = padTo32BitWords(bytes)
    const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
    const w = new Array(80)
    for (let i = 0; i < m.length; i += 16) {
        for (let t = 0; t < 16; t++) w[t] = m[i + t]
        for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1)
        let [a, b, c, d, e] = h
        for (let t = 0; t < 80; t++) {
            let f, k
            if (t < 20) { f = (b & c) | (~b & d); k = 0x5a827999 }
            else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1 }
            else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc }
            else { f = b ^ c ^ d; k = 0xca62c1d6 }
            const tmp = (rotl(a, 5) + f + e + k + w[t]) | 0
            e = d; d = c; c = rotl(b, 30); b = a; a = tmp
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0
        h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0
    }
    return wordsToBytes(h)
}

const SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]

function sha256(bytes) {
    const m = padTo32BitWords(bytes)
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
    const w = new Array(64)
    for (let i = 0; i < m.length; i += 16) {
        for (let t = 0; t < 16; t++) w[t] = m[i + t]
        for (let t = 16; t < 64; t++) {
            const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)
            const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0
        }
        let [a, b, c, d, e, f, g, hh] = h
        for (let t = 0; t < 64; t++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
            const ch = (e & f) ^ (~e & g)
            const t1 = (hh + S1 + ch + SHA256_K[t] + w[t]) | 0
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
            const maj = (a & b) ^ (a & c) ^ (b & c)
            const t2 = (S0 + maj) | 0
            hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0
        h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0
    }
    return wordsToBytes(h)
}

// SHA-512 works on 64-bit words, so it uses BigInt. It's slow, but only ever hashes a few
// hundred bytes here.
const SHA512_K = [
    "428a2f98d728ae22", "7137449123ef65cd", "b5c0fbcfec4d3b2f", "e9b5dba58189dbbc", "3956c25bf348b538",
    "59f111f1b605d019", "923f82a4af194f9b", "ab1c5ed5da6d8118", "d807aa98a3030242", "12835b0145706fbe",
    "243185be4ee4b28c", "550c7dc3d5ffb4e2", "72be5d74f27b896f", "80deb1fe3b1696b1", "9bdc06a725c71235",
    "c19bf174cf692694", "e49b69c19ef14ad2", "efbe4786384f25e3", "0fc19dc68b8cd5b5", "240ca1cc77ac9c65",
    "2de92c6f592b0275", "4a7484aa6ea6e483", "5cb0a9dcbd41fbd4", "76f988da831153b5", "983e5152ee66dfab",
    "a831c66d2db43210", "b00327c898fb213f", "bf597fc7beef0ee4", "c6e00bf33da88fc2", "d5a79147930aa725",
    "06ca6351e003826f", "142929670a0e6e70", "27b70a8546d22ffc", "2e1b21385c26c926", "4d2c6dfc5ac42aed",
    "53380d139d95b3df", "650a73548baf63de", "766a0abb3c77b2a8", "81c2c92e47edaee6", "92722c851482353b",
    "a2bfe8a14cf10364", "a81a664bbc423001", "c24b8b70d0f89791", "c76c51a30654be30", "d192e819d6ef5218",
    "d69906245565a910", "f40e35855771202a", "106aa07032bbd1b8", "19a4c116b8d2d0c8", "1e376c085141ab53",
    "2748774cdf8eeb99", "34b0bcb5e19b48a8", "391c0cb3c5c95a63", "4ed8aa4ae3418acb", "5b9cca4f7763e373",
    "682e6ff3d6b2b8a3", "748f82ee5defb2fc", "78a5636f43172f60", "84c87814a1f0ab72", "8cc702081a6439ec",
    "90befffa23631e28", "a4506cebde82bde9", "bef9a3f7b2c67915", "c67178f2e372532b", "ca273eceea26619c",
    "d186b8c721c0c207", "eada7dd6cde0eb1e", "f57d4f7fee6ed178", "06f067aa72176fba", "0a637dc5a2c898a6",
    "113f9804bef90dae", "1b710b35131c471b", "28db77f523047d84", "32caab7b40c72493", "3c9ebe0a15c9bebc",
    "431d67c49c100d4c", "4cc5d4becb3e42b6", "597f299cfc657e2a", "5fcb6fab3ad6faec", "6c44198c4a475817",
].map(k => BigInt("0x" + k))

function sha512(bytes) {
    const MASK = (1n << 64n) - 1n
    const r = (/** @type {bigint} */ x, /** @type {bigint} */ n) => ((x >> n) | (x << (64n - n))) & MASK
    const len = bytes.length
    const total = Math.ceil((len + 17) / 128) * 128
    const p = new Uint8Array(total)
    p.set(bytes)
    p[len] = 0x80
    const bits = BigInt(len) * 8n
    for (let i = 0; i < 16; i++) p[total - 1 - i] = Number((bits >> BigInt(8 * i)) & 0xffn)

    const h = ["6a09e667f3bcc908", "bb67ae8584caa73b", "3c6ef372fe94f82b", "a54ff53a5f1d36f1",
        "510e527fade682d1", "9b05688c2b3e6c1f", "1f83d9abfb41bd6b", "5be0cd19137e2179"].map(v => BigInt("0x" + v))
    const w = new Array(80)
    for (let i = 0; i < total; i += 128) {
        for (let t = 0; t < 16; t++) {
            let v = 0n
            for (let j = 0; j < 8; j++) v = (v << 8n) | BigInt(p[i + t * 8 + j])
            w[t] = v
        }
        for (let t = 16; t < 80; t++) {
            const s0 = r(w[t - 15], 1n) ^ r(w[t - 15], 8n) ^ (w[t - 15] >> 7n)
            const s1 = r(w[t - 2], 19n) ^ r(w[t - 2], 61n) ^ (w[t - 2] >> 6n)
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) & MASK
        }
        let [a, b, c, d, e, f, g, hh] = h
        for (let t = 0; t < 80; t++) {
            const S1 = r(e, 14n) ^ r(e, 18n) ^ r(e, 41n)
            const ch = (e & f) ^ (~e & MASK & g)
            const t1 = (hh + S1 + ch + SHA512_K[t] + w[t]) & MASK
            const S0 = r(a, 28n) ^ r(a, 34n) ^ r(a, 39n)
            const maj = (a & b) ^ (a & c) ^ (b & c)
            const t2 = (S0 + maj) & MASK
            hh = g; g = f; f = e; e = (d + t1) & MASK; d = c; c = b; b = a; a = (t1 + t2) & MASK
        }
        const v = [a, b, c, d, e, f, g, hh]
        for (let j = 0; j < 8; j++) h[j] = (h[j] + v[j]) & MASK
    }
    const out = []
    for (const v of h) for (let j = 7; j >= 0; j--) out.push(Number((v >> BigInt(8 * j)) & 0xffn))
    return out
}

const ALGORITHMS = {
    SHA1: { hash: sha1, blockSize: 64 },
    SHA256: { hash: sha256, blockSize: 64 },
    SHA512: { hash: sha512, blockSize: 128 },
}

function hmac(algorithm, key, message) {
    const { hash, blockSize } = ALGORITHMS[algorithm]
    if (key.length > blockSize) key = hash(key)
    const ipad = new Array(blockSize), opad = new Array(blockSize)
    for (let i = 0; i < blockSize; i++) {
        const k = key[i] || 0
        ipad[i] = k ^ 0x36
        opad[i] = k ^ 0x5c
    }
    return hash(opad.concat(hash(ipad.concat(Array.from(message)))))
}

// ---------------------------------------------------------------------------------------------
// Codes

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

// Decodes base32 (RFC 4648) to an array of bytes, ignoring case, whitespace, dashes and padding.
// Throws on any other character.
function base32Decode(text) {
    const clean = String(text).toUpperCase().replace(/[\s=-]/g, "")
    const out = []
    let bits = 0, value = 0
    for (const ch of clean) {
        const idx = BASE32_ALPHABET.indexOf(ch)
        if (idx < 0) throw new Error(`"${ch}" isn't a base32 character`)
        value = (value << 5) | idx
        bits += 5
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 0xff)
            bits -= 8
        }
    }
    return out
}

// RFC 4226's HOTP value for a counter, as a string of `digits` digits
function hotp(key, counter, digits, algorithm) {
    const msg = new Uint8Array(8)
    const view = new DataView(msg.buffer)
    view.setUint32(0, Math.floor(counter / 0x100000000))
    view.setUint32(4, counter >>> 0)
    const mac = hmac(algorithm, key, msg)
    const offset = mac[mac.length - 1] & 0x0f
    const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]
    return String(binary % 10 ** digits).padStart(digits, "0")
}

const DEFAULTS = { type: "totp", digits: 6, period: 30, algorithm: "SHA1", counter: 0 }
const SETTING_NAMES = Object.keys(DEFAULTS)

function normaliseType(type) {
    return typeof type === "string" ? type.toLowerCase() : type
}

function normaliseAlgorithm(algorithm) {
    return typeof algorithm === "string" ? algorithm.toUpperCase().replace("-", "") : algorithm
}

// The settings a code's config gives explicitly, i.e. without defaults filled in
function explicitSettings(code) {
    const s = { name: code.name, subText: code.subText }
    for (const key of SETTING_NAMES) if (code[key] !== undefined && code[key] !== null) s[key] = code[key]
    if ("type" in s) s.type = normaliseType(s.type)
    if ("algorithm" in s) s.algorithm = normaliseAlgorithm(s.algorithm)
    return s
}

// A code's full settings: its explicit config wins, then whatever its otpauth URI says (if its
// secret is one), then the defaults
function resolveSettings(explicit, fromURI) {
    const s = { ...explicit }
    for (const key of SETTING_NAMES) {
        if (s[key] !== undefined) continue
        s[key] = fromURI && fromURI[key] !== undefined ? fromURI[key] : DEFAULTS[key]
    }
    return s
}

// Returns a description of what's wrong with a code's settings, or null if they're fine
function problemWith(s) {
    if (typeof s.name !== "string" || s.name === "") return "every code needs a name"
    if (s.type !== "totp" && s.type !== "hotp") return `${s.name}: type must be "totp" or "hotp"`
    if (!ALGORITHMS[s.algorithm]) return `${s.name}: algorithm must be one of ${Object.keys(ALGORITHMS).join(", ")}`
    if (!Number.isInteger(s.digits) || s.digits < 1 || s.digits > 9) return `${s.name}: digits must be a whole number from 1 to 9`
    if (!(s.period > 0)) return `${s.name}: period must be more than 0 seconds`
    if (!Number.isInteger(s.counter) || s.counter < 0) return `${s.name}: counter must be a whole number, 0 or more`
    return null
}

function isOtpauthURI(secret) {
    return typeof secret === "string" && /^\s*otpauth:\/\//i.test(secret)
}

function percentDecode(text, what) {
    try {
        return decodeURIComponent(text)
    } catch (e) {
        throw new Error(`the otpauth URI's ${what} isn't validly percent-encoded`, { cause: e })
    }
}

const URI_PARAMETERS = ["secret", "issuer", "algorithm", "digits", "period", "counter"]

// Parses an otpauth:// URI, as described in draft-andesco-otpauth-uri (which follows Google's Key
// Uri Format): otpauth://TYPE/[ISSUER:]ACCOUNT?secret=...&issuer=...&algorithm=...&digits=...
// &period=...&counter=...
// Returns { type, secret, issuer, issuerLabel, account } plus whichever of algorithm, digits,
// period and counter it gives. Unknown parameters are ignored. Error messages never include the
// URI, as it contains the secret.
function parseOtpauthURI(uri) {
    const match = /^otpauth:\/\/([^/?#]*)\/([^?#]*)\?([^#]*)$/i.exec(uri.trim())
    if (!match) throw new Error("the otpauth URI isn't of the form otpauth://TYPE/LABEL?PARAMETERS")
    const [, rawType, rawLabel, rawQuery] = match

    const type = rawType.toLowerCase()
    if (type !== "totp" && type !== "hotp") throw new Error(`the otpauth URI's type must be totp or hotp, not ${JSON.stringify(rawType)}`)

    // The label is ACCOUNT or ISSUER:ACCOUNT, where the colon may be percent-encoded and may be
    // followed by (encoded) spaces
    let issuerLabel = null
    let account
    const separator = /:|%3A/i.exec(rawLabel)
    if (separator) {
        issuerLabel = percentDecode(rawLabel.slice(0, separator.index), "label")
        account = percentDecode(rawLabel.slice(separator.index + separator[0].length), "label").replace(/^ +/, "")
    } else {
        account = percentDecode(rawLabel, "label")
    }
    if (account.includes(":") || (issuerLabel !== null && issuerLabel.includes(":"))) {
        throw new Error("the otpauth URI's label has more than one colon")
    }

    const params = {}
    for (const part of rawQuery.split("&")) {
        if (part === "") continue
        const eq = part.indexOf("=")
        const name = percentDecode(eq < 0 ? part : part.slice(0, eq), "parameters").toLowerCase()
        if (!URI_PARAMETERS.includes(name)) continue
        if (name in params) throw new Error(`the otpauth URI has more than one ${name} parameter`)
        params[name] = eq < 0 ? "" : percentDecode(part.slice(eq + 1), `${name} parameter`)
    }

    if (!params.secret) throw new Error("the otpauth URI has no secret parameter")
    const result = { type, secret: params.secret, issuer: params.issuer || null, issuerLabel, account }

    if (params.algorithm !== undefined) {
        result.algorithm = normaliseAlgorithm(params.algorithm)
        if (!ALGORITHMS[result.algorithm]) throw new Error(`the otpauth URI's algorithm must be one of ${Object.keys(ALGORITHMS).join(", ")}`)
    }
    const wholeNumber = name => {
        if (!/^\d+$/.test(params[name])) throw new Error(`the otpauth URI's ${name} must be a whole number`)
        return Number(params[name])
    }
    if (params.digits !== undefined) result.digits = wholeNumber("digits")
    // period means nothing for HOTP, and counter nothing for TOTP, so each is ignored for the other
    if (params.period !== undefined && type === "totp") result.period = wholeNumber("period")
    if (params.counter !== undefined && type === "hotp") result.counter = wholeNumber("counter")
    return result
}

// Takes a stored secret (base32, or an otpauth URI) and a code's explicit settings, and returns
// the key bytes, the code's full settings, and the parsed URI (or null). Throws if anything's
// wrong with them.
function prepare(secret, explicit) {
    let base32 = secret
    let uri = null
    if (isOtpauthURI(secret)) {
        uri = parseOtpauthURI(secret)
        base32 = uri.secret
    }
    const s = resolveSettings(explicit, uri)
    const problem = problemWith(s)
    if (problem) throw new Error(problem)
    const key = base32Decode(base32)
    if (key.length === 0) throw new Error("the secret is empty")
    return { key, settings: s, uri }
}

function valueAt(key, s, at) {
    if (s.type === "hotp") return hotp(key, at ?? s.counter, s.digits, s.algorithm)
    const ms = at === undefined ? Date.now() : (at instanceof Date ? at.getTime() : at)
    return hotp(key, Math.floor(ms / 1000 / s.period), s.digits, s.algorithm)
}

// The configured codes' explicit settings. Logs and leaves out any that are misconfigured. The
// settings are checked with defaults standing in for those not given, which is enough because an
// otpauth URI only ever fills in the settings that aren't given.
function configuredCodes() {
    const seen = new Set()
    const out = []
    for (const code of obj.codes || []) {
        const s = explicitSettings(code || {})
        const problem = problemWith(resolveSettings(s, null)) || (seen.has(s.name) ? `${s.name}: more than one code has this name` : null)
        if (problem) {
            if (!reportedProblems.has(problem)) console.error(`${LOG} ${problem}`)
            reportedProblems.add(problem)
            continue
        }
        seen.add(s.name)
        out.push(s)
    }
    return out
}

function counterKey(name) {
    return COUNTER_KEY_PREFIX + name
}

function infoKey(name) {
    return INFO_KEY_PREFIX + name
}

// Remembers the parts of a code's otpauth URI that the chooser shows, or that its secret is plain
// base32 (so it's TOTP unless its config says otherwise), so the chooser can show them without
// reading the secret (which might need Touch ID)
function rememberURIInfo(name, uri) {
    if (uri) {
        const info = { type: uri.type }
        const issuer = uri.issuerLabel || uri.issuer
        if (issuer) info.issuer = issuer
        if (uri.account) info.account = uri.account
        hs.userdefaults.set(infoKey(name), info)
    } else {
        hs.userdefaults.set(infoKey(name), { plain: true })
    }
}

/**
 * Works out a code from its secret, without touching the keychain or any HOTP counter.
 * @param {string} secret The base32 secret, or an otpauth:// URI
 * @param {Partial<OTPCode>} code The code's settings, as in the `codes` setting (`name` isn't needed).
 *   These override any the URI gives.
 * @param {Date|number} [at] TOTP: the time, as a Date or milliseconds since 1970 (default now).
 *   HOTP: the counter (default the code's `counter` setting).
 * @returns {string} The code
 */
function codeFor(secret, code, at) {
    const { key, settings } = prepare(secret, explicitSettings({ name: "code", ...code }))
    return valueAt(key, settings, at)
}

// Reads a code's secret and works out its current value. Resolves to { value, settings }. For an
// HOTP code, this uses up its counter's current value.
function generate(name) {
    const explicit = configuredCodes().find(c => c.name === name)
    if (!explicit) return Promise.reject(new Error(`there's no code called ${JSON.stringify(name)}`))
    return hs.keychain.get(KEYCHAIN_SERVICE, name, `copy your ${name} code`).then(secret => {
        if (secret === null) {
            throw new Error(`no secret is stored for ${name}. Store it with hs.spoons.OTP.setSecret(${JSON.stringify(name)}, "<base32 secret or otpauth:// URI>")`)
        }
        const { key, settings, uri } = prepare(secret, explicit)
        rememberURIInfo(name, uri)
        if (settings.type === "hotp") {
            const stored = hs.userdefaults.get(counterKey(name))
            const counter = typeof stored === "number" ? stored : settings.counter
            const value = valueAt(key, settings, counter)
            hs.userdefaults.set(counterKey(name), counter + 1)
            return { value, settings }
        }
        return { value: valueAt(key, settings), settings }
    })
}

/**
 * Works out the named code's current value. For an HOTP code, this uses up its counter's current
 * value, as the server expects each code to be used only once.
 * @param {string} name The code's name, as in the `codes` setting
 * @returns {Promise<string>} The code
 */
function code(name) {
    return generate(name).then(result => result.value)
}

function showAlert(message) {
    if (obj.alert) hs.ui.alert(message).duration(2).show()
}

function scheduleClear(changeCount) {
    if (clearTimer) { clearTimer.stop(); clearTimer = null }
    if (!(obj.clearAfter > 0)) return
    clearTimer = hs.timer.doAfter(obj.clearAfter, () => {
        clearTimer = null
        // Only clear it if the code is still what's on the pasteboard
        if (hs.pasteboard.changeCount === changeCount) hs.pasteboard.clear()
    })
}

/**
 * Copies the named code to the pasteboard.
 * @param {string} name The code's name, as in the `codes` setting
 * @returns {Promise<string|null>} The code, or `null` if it couldn't be copied
 */
function copyCode(name) {
    return generate(name).then(({ value, settings }) => {
        if (!hs.pasteboard.writeString(value)) throw new Error("couldn't write to the pasteboard")
        scheduleClear(hs.pasteboard.changeCount)
        if (settings.type === "totp") {
            const left = Math.ceil(settings.period - (Date.now() / 1000) % settings.period)
            showAlert(`Copied ${name} code (${left}s left)`)
        } else {
            showAlert(`Copied ${name} code`)
        }
        return value
    }).catch(err => {
        if (err && err.code === "ECANCELED") return null
        console.error(`${LOG} couldn't copy ${name}'s code: ${err && err.message}`)
        showAlert(`Couldn't copy ${name} code`)
        return null
    })
}

// The chooser's subText for a code: its own subText setting, else the issuer and account from its
// otpauth URI, else what type of code it is
function describe(s) {
    if (s.subText) return s.subText
    const stored = hs.userdefaults.get(infoKey(s.name))
    const info = stored && typeof stored === "object" ? stored : {}
    const fromURI = [info.issuer, info.account].filter(Boolean).join(" — ")
    if (fromURI) return fromURI
    const type = s.type || info.type || (info.plain ? DEFAULTS.type : null)
    if (type === "hotp") return "Counter-based code (HOTP)"
    if (type === "totp") return "Time-based code (TOTP)"
    return "One-time code"
}

/**
 * Shows a chooser of the configured codes, and copies the one picked.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function showChooser() {
    const codes = configuredCodes()
    if (!chooser) {
        chooser = hs.chooser.create()
        chooser.placeholder = "Copy which code?"
        chooser.searchSubText = true
        chooser.onSelect = item => { if (item) copyCode(item.name) }
    }
    chooser.setChoices(codes.map(s => ({ text: s.name, subText: describe(s), name: s.name })))
    chooser.query = ""
    chooser.show()
    return obj
}

/**
 * Copies the only configured code, or shows a chooser to pick one if there's more than one.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function copy() {
    const codes = configuredCodes()
    if (codes.length === 0) {
        console.error(`${LOG} no codes are configured; set hs.spoons.OTP.codes`)
        showAlert("No OTP codes are configured")
    } else if (codes.length === 1) {
        copyCode(codes[0].name)
    } else {
        showChooser()
    }
    return obj
}

/**
 * Stores a code's secret in the keychain, replacing any already stored for it.
 * @param {string} name The code's name, as in the `codes` setting
 * @param {string} secret The base32 secret (spaces, dashes and lowercase are fine), or an
 *   otpauth:// URI, whose type, digits, period, algorithm and counter are used for any of those
 *   the code's config doesn't set
 * @param {Parameters<typeof hs.keychain.set>[3]} [options] Passed to `hs.keychain.set()`: e.g. `{ requireUserPresence: true }`
 *   to need Touch ID (or your password) each time the code is copied, or
 *   `{ synchronizable: true }` to sync it through iCloud Keychain
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function setSecret(name, secret, options) {
    if (typeof name !== "string" || name === "") throw new Error("name must be a non-empty string")
    if (typeof secret !== "string") throw new Error("secret must be a string")
    let stored
    let uri = null
    if (isOtpauthURI(secret)) {
        stored = secret.trim()
        uri = parseOtpauthURI(stored)
        if (base32Decode(uri.secret).length === 0) throw new Error("the otpauth URI's secret is empty")
    } else {
        if (base32Decode(secret).length === 0) throw new Error("the secret is empty")
        stored = secret.toUpperCase().replace(/[\s=-]/g, "")
    }
    hs.keychain.set(KEYCHAIN_SERVICE, name, stored, { label: `OTP secret for ${name}`, ...options })
    rememberURIInfo(name, uri)
    console.log(`${LOG} stored the ${uri ? "otpauth URI" : "secret"} for ${name}`)
    return obj
}

/**
 * Removes a code's secret from the keychain, and forgets its HOTP counter.
 * @param {string} name The code's name
 * @returns {boolean} Whether there was a secret to remove
 */
function removeSecret(name) {
    hs.userdefaults.clear(counterKey(name))
    hs.userdefaults.clear(infoKey(name))
    return hs.keychain.remove(KEYCHAIN_SERVICE, name)
}

/**
 * Sets the counter an HOTP code will use next, e.g. to resynchronise with the server.
 * @param {string} name The code's name
 * @param {number} [value] The next counter. Without it, goes back to the counter from the code's
 *   config, or its otpauth URI.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function resetCounter(name, value) {
    if (value === undefined) {
        hs.userdefaults.clear(counterKey(name))
    } else {
        if (!Number.isInteger(value) || value < 0) throw new Error("value must be a whole number, 0 or more")
        hs.userdefaults.set(counterKey(name), value)
    }
    return obj
}

/**
 * Hides the chooser, and cancels clearing the pasteboard.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
function stop() {
    if (clearTimer) { clearTimer.stop(); clearTimer = null }
    if (chooser) { chooser.hide(); chooser = null }
    return obj
}

module.exports = obj

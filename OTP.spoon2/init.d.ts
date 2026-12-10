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
export = obj;
export type OTPCode = {
    /**
     * What the code is called, and the keychain account its secret is
     * stored under. Must be unique.
     */
    name: string;
    /**
     * The kind of code (default `"totp"`)
     */
    type?: "totp" | "hotp";
    /**
     * How many digits the code has (default 6)
     */
    digits?: number;
    /**
     * TOTP only: seconds each code lasts (default 30)
     */
    period?: number;
    /**
     * The hash algorithm (default `"SHA1"`)
     */
    algorithm?: "SHA1" | "SHA256" | "SHA512";
    /**
     * HOTP only: the counter to start from (default 0)
     */
    counter?: number;
    /**
     * Text shown under the name in the chooser
     */
    subText?: string;
};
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
declare const obj: {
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
    codes: OTPCode[];
    /**
     * Whether to show an alert when a code is copied.
     * @type {boolean}
     */
    alert: boolean;
    /**
     * Seconds after which to clear a copied code from the pasteboard, if nothing else has been
     * copied since, or `null` to leave it there.
     * @type {number|null}
     */
    clearAfter: number | null;
    bindings: {
        /** Copies the only code, or shows a chooser to pick one if there's more than one. */
        copy: {
            pressed: () => void;
            message: string;
        };
    };
    copy: typeof copy;
    copyCode: typeof copyCode;
    showChooser: typeof showChooser;
    code: typeof code;
    codeFor: typeof codeFor;
    setSecret: typeof setSecret;
    removeSecret: typeof removeSecret;
    resetCounter: typeof resetCounter;
    stop: typeof stop;
};
/**
 * Works out a code from its secret, without touching the keychain or any HOTP counter.
 * @param {string} secret The base32 secret, or an otpauth:// URI
 * @param {Partial<OTPCode>} code The code's settings, as in the `codes` setting (`name` isn't needed).
 *   These override any the URI gives.
 * @param {Date|number} [at] TOTP: the time, as a Date or milliseconds since 1970 (default now).
 *   HOTP: the counter (default the code's `counter` setting).
 * @returns {string} The code
 */
declare function codeFor(secret: string, code: Partial<OTPCode>, at?: Date | number): string;
/**
 * Works out the named code's current value. For an HOTP code, this uses up its counter's current
 * value, as the server expects each code to be used only once.
 * @param {string} name The code's name, as in the `codes` setting
 * @returns {Promise<string>} The code
 */
declare function code(name: string): Promise<string>;
/**
 * Copies the named code to the pasteboard.
 * @param {string} name The code's name, as in the `codes` setting
 * @returns {Promise<string|null>} The code, or `null` if it couldn't be copied
 */
declare function copyCode(name: string): Promise<string | null>;
/**
 * Shows a chooser of the configured codes, and copies the one picked.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function showChooser(): typeof obj;
/**
 * Copies the only configured code, or shows a chooser to pick one if there's more than one.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function copy(): typeof obj;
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
declare function setSecret(name: string, secret: string, options?: Parameters<typeof hs.keychain.set>[3]): typeof obj;
/**
 * Removes a code's secret from the keychain, and forgets its HOTP counter.
 * @param {string} name The code's name
 * @returns {boolean} Whether there was a secret to remove
 */
declare function removeSecret(name: string): boolean;
/**
 * Sets the counter an HOTP code will use next, e.g. to resynchronise with the server.
 * @param {string} name The code's name
 * @param {number} [value] The next counter. Without it, goes back to the counter from the code's
 *   config, or its otpauth URI.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function resetCounter(name: string, value?: number): typeof obj;
/**
 * Hides the chooser, and cancels clearing the pasteboard.
 * @returns {typeof obj} The Spoon, so calls can be chained
 */
declare function stop(): typeof obj;

// Adds OTP to hs.spoons, for configs written in TypeScript. Generated by tools/build.js.
declare global {
    interface HSSpoons { "OTP": HSSpoonOf<typeof obj> }
    namespace hs.spoons { const OTP: HSSpoons["OTP"] }
}

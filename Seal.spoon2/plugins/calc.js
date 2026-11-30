// Seal plugin: calc — live arithmetic result (default rows, no keyword). Uses a small safe
// evaluator rather than eval() on user input. Selecting the result copies it.
//
// Supported syntax:
//   Numbers     42  3.14  .5  1e3  2.5e-3  1_000  1,000,000  0xff  0b1010  0o17
//   Operators   + - * / % (remainder)  ^ or ** (power)  ! (factorial)  ( )
//               x × for *, ÷ for /, − for -
//   Constants   pi π e tau
//   Functions   sqrt √ cbrt abs round floor ceil exp ln log (base 10) log2
//               sin cos tan asin acos atan (radians) min(a, b, ...) max(a, b, ...)
//
// Precedence, highest first: postfix !, then ^ (right-associative, so 2^3^2 is 2^9), then unary
// minus (so -2^2 is -4, as in maths), then * / %, then + -. A trailing "=" is ignored.
//
// A result is only shown once the query is clearly a calculation (it has an operator or function),
// so typing a number or the start of an app name doesn't produce a row. The exception is a bare
// hex, binary, octal, or scientific-notation value, which is shown converted to plain decimal.

const constants = { pi: Math.PI, "π": Math.PI, e: Math.E, tau: 2 * Math.PI }

const functions = {
    sqrt: Math.sqrt, "√": Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    round: Math.round, floor: Math.floor, ceil: Math.ceil,
    exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    min: Math.min, max: Math.max,
}
const variadic = new Set(["min", "max"])

// Number literals, each anchored to the current position. Order matters: prefixed bases first,
// then comma-grouped decimals (so "1,000" isn't read as "1" then ","), then plain decimals.
const numberPatterns = [
    { re: /^0x([0-9a-f](?:_?[0-9a-f])*)/i, base: 16 },
    { re: /^0b([01](?:_?[01])*)/i, base: 2 },
    { re: /^0o([0-7](?:_?[0-7])*)/i, base: 8 },
    { re: /^(\d{1,3}(?:,\d{3})+(?:\.\d+)?(?:e[+-]?\d+)?)(?![\d,])/i, base: 10, grouped: true },
    { re: /^((?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:e[+-]?\d+)?)/i, base: 10 },
]

const operatorAliases = { "x": "*", "×": "*", "·": "*", "÷": "/", "−": "-", "**": "^" }

// Splits text into tokens: { type: "num", value, plain } | { type: "id", name } | { type: "op", op }.
// `plain` marks an ordinary decimal literal (no base prefix, exponent or separators). Returns null
// for anything it doesn't recognise.
function tokenize(text) {
    const tokens = []
    // Whether each open paren is a function call's, where "," separates arguments rather than
    // grouping thousands
    const parens = []
    let pos = 0
    while (pos < text.length) {
        const rest = text.slice(pos)
        const space = rest.match(/^\s+/)
        if (space) { pos += space[0].length; continue }

        let number = null
        for (const { re, base, grouped } of numberPatterns) {
            if (grouped && parens.at(-1)) continue
            const m = rest.match(re)
            if (!m) continue
            const digits = m[1].replace(/[_,]/g, "")
            const value = base === 10 ? parseFloat(digits) : parseInt(digits, base)
            number = { type: "num", value, plain: base === 10 && /^[\d.]+$/.test(m[1]), length: m[0].length }
            break
        }
        if (number) {
            tokens.push(number)
            pos += number.length
            continue
        }

        const two = rest.slice(0, 2)
        if (two === "**") { tokens.push({ type: "op", op: "^" }); pos += 2; continue }

        const ch = rest[0]
        if ("+-*/%^!(),".includes(ch) || ch in operatorAliases && ch !== "x") {
            const op = operatorAliases[ch] ?? ch
            if (op === "(") parens.push(tokens.at(-1)?.type === "id")
            if (op === ")") parens.pop()
            tokens.push({ type: "op", op })
            pos += 1
            continue
        }

        // Letters only, so "2x3" is 2 x 3, except where digits complete a known name ("log2")
        const ident = rest.match(/^([a-z]+)(\d*)|^[π√]/i)
        if (ident) {
            const full = ident[0].toLowerCase()
            const name = Object.hasOwn(functions, full) ? full : (ident[1] ?? full).toLowerCase()
            tokens.push(name === "x" ? { type: "op", op: "*" } : { type: "id", name })
            pos += name.length
            continue
        }

        return null
    }
    return tokens
}

function factorial(n) {
    if (!Number.isInteger(n) || n < 0 || n > 170) return NaN
    let result = 1
    for (let i = 2; i <= n; i++) result *= i
    return result
}

// Recursive-descent evaluation of a token list. Throws on any syntax error.
function evaluate(tokens) {
    let pos = 0
    const peek = () => tokens[pos]
    const isOp = (op) => peek()?.type === "op" && peek().op === op
    const expect = (op) => {
        if (!isOp(op)) throw new Error(`expected ${op}`)
        pos++
    }

    function parseExpr() {
        let v = parseTerm()
        for (;;) {
            if (isOp("+")) { pos++; v += parseTerm() }
            else if (isOp("-")) { pos++; v -= parseTerm() }
            else return v
        }
    }

    function parseTerm() {
        let v = parseUnary()
        for (;;) {
            if (isOp("*")) { pos++; v *= parseUnary() }
            else if (isOp("/")) { pos++; v /= parseUnary() }
            else if (isOp("%")) { pos++; v %= parseUnary() }
            else return v
        }
    }

    function parseUnary() {
        if (isOp("-")) { pos++; return -parseUnary() }
        if (isOp("+")) { pos++; return parseUnary() }
        return parsePower()
    }

    function parsePower() {
        const base = parsePostfix()
        if (isOp("^")) { pos++; return Math.pow(base, parseUnary()) }
        return base
    }

    function parsePostfix() {
        let v = parsePrimary()
        while (isOp("!")) { pos++; v = factorial(v) }
        return v
    }

    function parsePrimary() {
        const token = peek()
        if (!token) throw new Error("unexpected end")
        if (token.type === "num") { pos++; return token.value }
        if (isOp("(")) {
            pos++
            const v = parseExpr()
            expect(")")
            return v
        }
        if (token.type === "id") {
            pos++
            if (Object.hasOwn(constants, token.name)) return constants[token.name]
            if (!Object.hasOwn(functions, token.name)) throw new Error(`unknown name ${token.name}`)
            // √ binds like unary minus without parentheses: √2, √(2+2), √2^2 is √4
            if (token.name === "√" && !isOp("(")) return Math.sqrt(parseUnary())
            expect("(")
            const args = [parseExpr()]
            while (isOp(",")) { pos++; args.push(parseExpr()) }
            expect(")")
            if (args.length !== 1 && !variadic.has(token.name)) throw new Error(`${token.name} takes one argument`)
            return functions[token.name](...args)
        }
        throw new Error(`unexpected ${token.op}`)
    }

    const result = parseExpr()
    if (pos !== tokens.length) throw new Error("unexpected input")
    return result
}

// Whether the query is worth showing a result for (see the top of this file)
function isCalculation(tokens) {
    if (tokens.length === 1) return tokens[0].type === "num" && !tokens[0].plain
    return tokens.some((t) => t.type === "op" && t.op !== "(" && t.op !== ")" || t.type === "id" && Object.hasOwn(functions, t.name))
}

// Plain decimal, without floating-point noise like 0.30000000000000004. Integers are shown exactly.
function format(value) {
    if (Object.is(value, -0)) return "0"
    if (Number.isInteger(value)) return String(value)
    return String(Number(value.toPrecision(15)))
}

function calculate(text) {
    const expression = text.replace(/=\s*$/, "").trim()
    if (!expression) return null
    const tokens = tokenize(expression)
    if (!tokens || tokens.length === 0 || !isCalculation(tokens)) return null
    try {
        const result = evaluate(tokens)
        return Number.isFinite(result) ? { expression, result: format(result) } : null
    } catch {
        return null
    }
}

module.exports = {
    bare(text) {
        const calc = calculate(text)
        if (!calc) return []
        return [{ text: calc.result, subText: `${calc.expression} =`, value: calc.result }]
    },

    select(item) {
        hs.pasteboard.writeString(item.value)
    },
}

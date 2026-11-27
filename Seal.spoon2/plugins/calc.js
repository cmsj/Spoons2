// Seal plugin: calc — live arithmetic result (default rows, no keyword). Uses a small safe
// evaluator rather than eval() on user input. Selecting the result copies it.

function evaluateExpression(text) {
    if (!/^[\d\s+\-*/().]+$/.test(text) || !/\d/.test(text)) return null

    let pos = 0
    const peek = () => text[pos]
    const isDigit = (c) => c >= "0" && c <= "9"

    function parseNumber() {
        let start = pos
        while (pos < text.length && (isDigit(peek()) || peek() === ".")) pos++
        if (pos === start) return null
        return parseFloat(text.slice(start, pos))
    }

    function parseFactor() {
        while (peek() === " ") pos++
        if (peek() === "(") {
            pos++
            const v = parseExpr()
            while (peek() === " ") pos++
            if (peek() !== ")") throw new Error("expected )")
            pos++
            return v
        }
        if (peek() === "-") { pos++; return -parseFactor() }
        if (peek() === "+") { pos++; return parseFactor() }
        const n = parseNumber()
        if (n === null) throw new Error("expected number")
        return n
    }

    function parseTerm() {
        let v = parseFactor()
        for (;;) {
            while (peek() === " ") pos++
            if (peek() === "*") { pos++; v *= parseFactor() }
            else if (peek() === "/") { pos++; v /= parseFactor() }
            else break
        }
        return v
    }

    function parseExpr() {
        let v = parseTerm()
        for (;;) {
            while (peek() === " ") pos++
            if (peek() === "+") { pos++; v += parseTerm() }
            else if (peek() === "-") { pos++; v -= parseTerm() }
            else break
        }
        return v
    }

    try {
        const result = parseExpr()
        while (peek() === " ") pos++
        if (pos !== text.length) return null
        return result
    } catch {
        return null
    }
}

module.exports = {
    bare(text) {
        const result = evaluateExpression(text)
        if (result === null) return []
        return [{ text: String(result), subText: `${text} =`, value: String(result) }]
    },

    select(item) {
        hs.pasteboard.writeString(item.value)
    },
}

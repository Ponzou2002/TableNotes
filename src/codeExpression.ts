type ReadColumn = (columnId: string) => number | null
type Evaluate = (read: ReadColumn) => number | null

export function compileExpression(text: string): { evaluate: Evaluate; references: Set<string> } {
  if (text.length > 1000) throw new Error('Expression is too long.')
  const references = new Set<string>()
  const lexer = /\s*(?:\[([^\[\]]+)\]|(\d+(?:\.\d*)?|\.\d+)|([()+\-*/]))/y
  let offset = 0
  let token: RegExpExecArray | null
  function advance() {
    lexer.lastIndex = offset
    token = lexer.exec(text)
    if (token) offset = lexer.lastIndex
    else if (text.slice(offset).trim()) throw new Error('Use numbers, column references, parentheses, and + - * /.')
  }
  function primary(): Evaluate {
    if (token?.[1]) {
      const id = token[1]
      references.add(id)
      advance()
      return read => read(id)
    }
    if (token?.[2]) {
      const number = Number(token[2])
      if (!Number.isFinite(number)) throw new Error('Number is out of range.')
      advance()
      return () => number
    }
    const symbol = token?.[3]
    if (symbol === '+' || symbol === '-') {
      advance()
      const term = primary()
      return read => {
        const number = term(read)
        return number === null || symbol === '+' ? number : -number
      }
    }
    if (symbol === '(') {
      advance()
      const term = binary(0)
      if (token?.[3] !== ')') throw new Error('Expected a closing parenthesis.')
      advance()
      return term
    }
    throw new Error('Expected a number, column reference, or parenthesis.')
  }
  function binary(minimum: number): Evaluate {
    let left = primary()
    while (token?.[3]) {
      const operator = token[3]
      const priority = operator === '*' || operator === '/' ? 2 : operator === '+' || operator === '-' ? 1 : 0
      if (priority <= minimum) break
      advance()
      const right = binary(priority)
      const previous = left
      left = read => {
        const a = previous(read)
        const b = right(read)
        if (a === null || b === null) return null
        if (operator === '/' && b === 0) throw new Error('Division by zero.')
        const result = operator === '+' ? a + b : operator === '-' ? a - b : operator === '*' ? a * b : a / b
        if (!Number.isFinite(result)) throw new Error('Result is out of range.')
        return result
      }
    }
    return left
  }
  advance()
  const evaluate = binary(0)
  if (token!) throw new Error('Unexpected token after the expression.')
  return { evaluate, references }
}

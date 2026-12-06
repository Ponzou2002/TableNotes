import { ArrowLeft } from 'lucide-react'
import { ruleName } from './codeRules'
import type { Sheet } from './data'

export default function RulesTable({ sheet, back, setEnabled }: {
  sheet: Sheet; back(): void; setEnabled(id: string, enabled: boolean): void
}) {
  const rules = sheet.code?.blocks ?? []
  return <section className="dropdown-editor rules-table" aria-labelledby="rules-heading">
    <button type="button" className="tool" onClick={back}><ArrowLeft size={16} />Back to sheet</button>
    <h2 id="rules-heading">Rules</h2>
    <table className="dropdown-options" aria-label="Rules">
      <thead><tr><th scope="col">Rule name</th><th scope="col">Enabled</th></tr></thead>
      <tbody>{rules.map(rule => {
        const name = ruleName(rule, sheet.columns)
        return <tr key={rule.id}>
          <td><div><span>{name}</span></div></td>
          <td><input type="checkbox" aria-label={`Enable ${name}`} checked={rule.enabled !== false} onChange={event => setEnabled(rule.id, event.target.checked)} /></td>
        </tr>
      })}{rules.length === 0 && <tr><td colSpan={2}><div>No rules yet. Add a block in Code.</div></td></tr>}</tbody>
    </table>
  </section>
}

import { helpGroups } from '../shortcuts'
import { Dialog } from './Dialog'
import { MAC } from './keyboard'

/**
 * The Keyboard shortcuts dialog ('?' outside a text field): every shortcut in the registry (shortcuts.ts),
 * grouped by where it applies, Everywhere first with one entry per sidebar section (`sections`, in sidebar order).
 */
export function ShortcutsHelp({ sections, onClose, mac = MAC }: { sections: readonly string[]; onClose: () => void; mac?: boolean }) {
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} className="shortcuts-help">
      {/* Focusable so the list scrolls with the arrow keys when it is taller than the window. */}
      <div className="shortcuts-groups" tabIndex={0} role="region" aria-label="Shortcut list">
        {helpGroups(sections, mac).map((g) => (
          <section key={g.where} className="shortcuts-group" aria-label={g.where}>
            <h3>{g.where}</h3>
            <table className="shortcuts-table">
              <tbody>
                {g.items.map((s, k) => (
                  <tr key={k}>
                    <th scope="row">
                      <kbd className="kbd">{s.keys}</kbd>
                    </th>
                    <td>{s.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={onClose}>
          Close<kbd className="kbd">Esc</kbd>
        </button>
      </div>
    </Dialog>
  )
}

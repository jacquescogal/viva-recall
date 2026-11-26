import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Segmented, type SegmentedOption } from './Segmented'

type V = 'a' | 'b' | 'c'
const OPTIONS: SegmentedOption<V>[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta', disabled: true },
  { value: 'c', label: 'Gamma' }
]

function Harness({ disabled, onChange }: { disabled?: boolean; onChange?: (v: V) => void }) {
  const [value, setValue] = useState<V>('a')
  return (
    <>
      <button type="button">before</button>
      <Segmented
        name="harness"
        label="Letters"
        value={value}
        options={OPTIONS}
        disabled={disabled}
        onChange={(v) => {
          setValue(v)
          onChange?.(v)
        }}
      />
      <button type="button">after</button>
    </>
  )
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement

describe('Segmented', () => {
  it('renders a named radio group whose options share one input name and mark the checked segment', () => {
    render(<Harness />)
    expect(screen.getByRole('radiogroup', { name: 'Letters' })).toBeTruthy()
    const inputs = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(inputs.map((i) => i.name)).toEqual(['harness', 'harness', 'harness'])
    expect(radio('Alpha').checked).toBe(true)
    expect(radio('Alpha').closest('label')?.classList.contains('checked')).toBe(true)
    expect(radio('Gamma').closest('label')?.classList.contains('checked')).toBe(false)
  })

  it('is one tab stop, and arrow keys move the selection, skipping disabled options', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'before' }))
    await user.tab()
    expect(document.activeElement).toBe(radio('Alpha'))
    await user.keyboard('{ArrowRight}')
    expect(radio('Gamma').checked).toBe(true)
    expect(document.activeElement).toBe(radio('Gamma'))
    await user.keyboard('{ArrowUp}')
    expect(radio('Alpha').checked).toBe(true)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }))
  })

  it('keeps arrow keys from reaching screen-level shortcuts', async () => {
    const onKey = vi.fn()
    const user = userEvent.setup()
    render(
      <div onKeyDown={onKey}>
        <Harness />
      </div>
    )
    await user.click(radio('Alpha'))
    await user.keyboard('{ArrowRight}')
    expect(onKey).not.toHaveBeenCalled()
  })

  it('marks disabled options and ignores clicks on them', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)
    expect(radio('Beta').disabled).toBe(true)
    expect(radio('Beta').closest('label')?.classList.contains('disabled')).toBe(true)
    await user.click(screen.getByText('Beta'))
    expect(onChange).not.toHaveBeenCalled()
    expect(radio('Alpha').checked).toBe(true)
  })

  it('disables every option when the group is disabled', () => {
    render(<Harness disabled />)
    for (const r of screen.getAllByRole('radio') as HTMLInputElement[]) expect(r.disabled).toBe(true)
  })
})

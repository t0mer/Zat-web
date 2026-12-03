import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  /** Optional classes for the cell (e.g. font-mono for values). */
  className?: string
}

interface DataTableProps<T> {
  caption: string
  columns: readonly Column<T>[]
  rows: readonly T[]
  rowKey: (row: T) => string
}

/**
 * Table in a card. Below 640 px the rows become stacked cards so the page never scrolls
 * sideways. Both layouts are rendered; CSS picks one and the hidden one leaves the a11y tree.
 */
export function DataTable<T>({ caption, columns, rows, rowKey }: DataTableProps<T>) {
  return (
    <div className="border-border bg-card my-6 rounded-2xl border shadow-sm">
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-sm">
          <caption className="text-muted-foreground px-4 pt-4 text-left text-sm font-medium">
            {caption}
          </caption>
          <thead className="border-border text-muted-foreground border-b">
            <tr>
              {columns.map((column) => (
                <th key={column.header} scope="col" className="px-4 py-2 font-medium">
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-border border-b last:border-0">
                {columns.map((column) => (
                  <td key={column.header} className={cn('px-4 py-2 align-top', column.className)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-border flex flex-col divide-y sm:hidden">
        <li className="text-muted-foreground px-4 pt-4 text-sm font-medium">{caption}</li>
        {rows.map((row) => (
          <li key={rowKey(row)} className="flex flex-col gap-1 px-4 py-3 text-sm">
            {columns.map((column) => (
              <div key={column.header} className="flex flex-col">
                <span className="text-muted-foreground text-xs">{column.header}</span>
                <span className={cn('break-words', column.className)}>{column.cell(row)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}

import logo from '@/assets/logo.webp'
import { COMPANY, COMPANY_DEPARTMENT, isLandscape, pairInfo, type ExportDocument } from '@/lib/export/document'
import { cn } from '@/lib/utils'

/** Paper version of a list, in the same design as the monthly report (`.print-doc` in styles/index.css). */
export function PrintableList({ doc }: { doc: ExportDocument }) {
  const { columns, rows } = doc.table
  const sum = columns.reduce((total, column) => total + column.width, 0)
  return (
    <div className={cn('print-doc', isLandscape(doc) && 'pd-landscape')}>
      <header className="pd-letterhead">
        <div className="pd-brand">
          <img src={logo} alt="" />
          <div>
            <div className="pd-company">{COMPANY}</div>
            <div className="pd-dept">{COMPANY_DEPARTMENT}</div>
          </div>
        </div>
        <div className="pd-title">
          <h1>{doc.title}</h1>
          {doc.subtitle ? <div>{doc.subtitle}</div> : null}
        </div>
      </header>

      <table className="pd-info">
        <tbody>
          {pairInfo(doc.info).map(([label, value, label2, value2]) => (
            <tr key={label}>
              <th>{label}</th>
              <td>{value}</td>
              <th>{label2}</th>
              <td>{value2}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="pd-grid pd-list">
        <colgroup>
          {columns.map((column) => (
            <col key={column.header} style={{ width: `${(column.width / sum) * 100}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.header}>{column.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, i) => (
                <td key={i} className={columns[i].compact ? 'pd-compact' : undefined}>
                  <bdi>{cell}</bdi>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="pd-footnote">{doc.footnote}</footer>
    </div>
  )
}

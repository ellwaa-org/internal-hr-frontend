import logo from '@/assets/logo.webp'
import { COMPANY, COMPANY_DEPARTMENT } from '@/lib/export/document'

/** Shared Ellwaa letterhead for printed documents and browser PDF exports. */
export function DocumentBrand() {
  return (
    <div className="pd-brand" dir="rtl">
      <img src={logo} alt="شعار اللواء" width={40} height={40} />
      <div>
        <div className="pd-company">{COMPANY}</div>
        <div className="pd-dept">{COMPANY_DEPARTMENT}</div>
      </div>
    </div>
  )
}

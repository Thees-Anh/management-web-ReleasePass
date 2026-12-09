import { CopyField, HashText, ReadTable } from '@/components/ReadUI'
import type { Comparison } from '@/types/extended'
import { apkVersion, apkWarning } from './signing-labels'

export function SigningComparison({ comparison }: { comparison: Comparison }) {
  const { baseline, proposed, base_deployment_id: base, permissions_added: added, permissions_removed: removed } = comparison
  const fields = [
    { label: 'Phiên bản', current: baseline && apkVersion(baseline), next: apkVersion(proposed) },
    { label: 'Package', current: baseline?.package_name, next: proposed.package_name },
    { label: 'SHA-256 chứng chỉ Android', current: baseline?.certificate_sha256, next: proposed.certificate_sha256, hash: true },
    { label: 'SHA-256 APK', current: baseline?.sha256, next: proposed.sha256, hash: true },
  ]
  return <>
    <ReadTable label="So sánh APK" headings={['Thuộc tính', 'Bản đang cài', 'Bản đề nghị']}>
      {fields.map(({ label, current, next, hash }) => <tr key={label}>
        <th scope="row" className="text-left">{label}</th>
        <td>{hash && current ? <HashText hash={current} label={`${label} đang cài`} /> : current ?? '—'}</td>
        <td className={current !== next ? 'bg-warning-soft' : undefined}>
          {hash ? <HashText hash={next} label={`${label} đề nghị`} /> : next}
          {current !== next && <span className="block text-xs font-semibold">Thay đổi</span>}
        </td>
      </tr>)}
      <tr>
        <th scope="row" className="text-left">Quyền Android</th>
        <td className={removed.length ? 'bg-warning-soft' : undefined}><PermissionChanges values={removed} label="Bỏ" /></td>
        <td className={added.length ? 'bg-warning-soft' : undefined}><PermissionChanges values={added} label="Thêm" /></td>
      </tr>
      <tr>
        <th scope="row" className="text-left">Bản nền triển khai</th>
        <td colSpan={2} className={base ? 'break-all' : 'bg-warning-soft'}>
          {base ? <><code>{base}</code><CopyField value={base} label="mã bản nền" /></> : 'Chưa có bản nền'}
        </td>
      </tr>
    </ReadTable>
    {!!comparison.policy_warnings.length && <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
      {comparison.policy_warnings.map((warning) => <li key={warning}>{apkWarning(warning)}</li>)}
    </ul>}
  </>
}

function PermissionChanges({ values, label }: { values: string[]; label: string }) {
  return <><p className="font-semibold">{label} {values.length} quyền</p>
    {!!values.length && <ul>{values.map((value) => <li key={value} className="break-all text-xs">{value}</li>)}</ul>}
  </>
}

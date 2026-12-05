'use client';
import { CustomerDialog } from '../customer-dialog';
import { useAccessibleDialog } from '../ui/use-accessible-dialog';
import { customerMessage } from '@/lib/customer-message';

import type { RequiredReleaseDetail } from '@/lib/release-required-details';
export type { RequiredReleaseDetail } from '@/lib/release-required-details';
export function MissingReleaseDetailsDialog({ details, onClose, onFix }: { details: RequiredReleaseDetail[]; onClose(): void; onFix(detail: RequiredReleaseDetail): void }) {
  const dialog = useAccessibleDialog(details.length > 0, onClose);
  return <CustomerDialog open={details.length > 0} dialogRef={dialog} titleId="missing-release-details-title" title="Complete these details to continue" eyebrow="Release needs attention" description="Submission is paused because required information is missing or needs correction. Fix the items below, then review and try again." onClose={onClose} footer={<button type="button" className="btn-outline" onClick={onClose}>Back to my release</button>}>
    <ul className="grid gap-3">{details.map((detail, index) => <li key={`${detail.key}-${index}`} className="rounded-xl border p-4" style={{ borderColor: 'var(--border)' }}><p>{customerMessage(detail.message)}</p><button type="button" className="btn-primary mt-3" onClick={() => onFix(detail)}>Fix this detail</button></li>)}</ul>
  </CustomerDialog>;
}

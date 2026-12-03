import type { ReactNode } from 'react';
import s from './workspace-queue-state.module.css';

/** A quiet queue state for operational pages, without promotional artwork. */
export function WorkspaceQueueState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return <section className={s.state}><span className={s.icon} aria-hidden="true">{icon}</span><div><h2>{title}</h2><p>{description}</p>{action && <div className={s.action}>{action}</div>}</div></section>;
}

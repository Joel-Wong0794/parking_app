import { STATUS_LABEL, type Status } from '../../shared/domain/status';
import { StatusShape } from '../icons';
import styles from './Results.module.css';

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={styles.badge} data-status={status}>
      <StatusShape status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}

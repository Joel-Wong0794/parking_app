import type { LatLng } from '../../shared/domain/geo';
import { NAV_LABEL, navUrl, otherNavApp, rememberNavApp, useNavApp } from './nav-app';

type Props = {
  point: LatLng;
  /** 'main' opens the app used last; 'other' offers the one that is not the main button. */
  variant: 'main' | 'other';
};

export function NavigateLink({ point, variant }: Props) {
  const usedLast = useNavApp();
  const isMain = variant === 'main';
  const app = isMain ? usedLast : otherNavApp(usedLast);
  return (
    <a
      className={isMain ? 'btn btn-primary' : 'btn'}
      href={navUrl(app, point)}
      target="_blank"
      rel="noopener noreferrer"
      // Later, because remembering swaps this link's address, and the browser follows it after the click.
      onClick={() => setTimeout(() => rememberNavApp(app), 0)}
    >
      {isMain ? 'Navigate with' : 'Open in'} {NAV_LABEL[app]}
    </a>
  );
}

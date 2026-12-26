import type { Item } from '../sim/rewards';

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ITEM_ICON: Record<Item, string> = {
  stop: svg(
    '<path d="M8.5 3h7L21 8.5v7L15.5 21h-7L3 15.5v-7z" fill="#f0424a" stroke="none"/><path d="M8 12h8" stroke="#fff" stroke-width="2.6"/>',
  ),
  priority: svg(
    '<path d="M12 2.5 21.5 12 12 21.5 2.5 12z" fill="#ffffff" stroke="#1d2433" stroke-width="1.4"/><path d="M12 6.5 17.5 12 12 17.5 6.5 12z" fill="#ffb70f" stroke="none"/>',
  ),
  signal: svg(
    '<rect x="7.5" y="2" width="9" height="20" rx="4" fill="#1d2433" stroke="none"/><circle cx="12" cy="6.7" r="2" fill="#f0424a" stroke="none"/><circle cx="12" cy="12" r="2" fill="#ffb70f" stroke="none"/><circle cx="12" cy="17.3" r="2" fill="#1fcf84" stroke="none"/>',
  ),
  roundabout: svg(
    '<circle cx="12" cy="12" r="10" fill="#2f7bff" stroke="none"/><path d="M16.6 9.3A5.4 5.4 0 0 0 7 10M7.4 14.7a5.4 5.4 0 0 0 9.6-.7" stroke="#fff"/><path d="M6.6 7.2 7 10l2.8-.4M17.4 16.8 17 14l-2.8.4" stroke="#fff"/>',
  ),
  oneWay: svg(
    '<rect x="2" y="7" width="20" height="10" rx="2.5" fill="#2f7bff" stroke="none"/><path d="M6 12h11M13.8 9.2 17 12l-3.2 2.8" stroke="#fff"/>',
  ),
  road: svg(
    '<path d="M7.5 3 4 21h16L16.5 3z" fill="#5b657a" stroke="none"/><path d="M12 5.5v2.6M12 11v2.8M12 16.6v2.6" stroke="#fff"/>',
  ),
  widen: svg(
    '<rect x="6" y="2" width="12" height="20" rx="2" fill="#5b657a" stroke="none"/><path d="M12 4v3M12 10.5v3M12 17v3" stroke="#fff"/><path d="M4 9 1.5 12 4 15M20 9l2.5 3-2.5 3"/>',
  ),
  patrol: svg(
    '<path d="M9 6.5h6" stroke="#f0424a" stroke-width="3"/><path d="M12 6.5h3" stroke="#2f7bff" stroke-width="3"/><path d="M2 12.5 6 11l1.8-3h7.6l2.6 3 4 1v5H2z" fill="#ffffff" stroke="#1d2433" stroke-width="1.4"/><path d="M2.7 14h18.6" stroke="#2f7bff" stroke-width="2.4" stroke-linecap="butt"/><circle cx="7" cy="17.5" r="2.3" fill="#1d2433" stroke="none"/><circle cx="17" cy="17.5" r="2.3" fill="#1d2433" stroke="none"/>',
  ),
};

export const RIGHT_ICON = svg('<path d="M12 21V4M7.5 8.5 12 4l4.5 4.5M20 13h-4.5M4 13h4.5"/>');
export const PAUSE_ICON = svg('<path d="M8.5 5v14M15.5 5v14" stroke-width="3.4"/>');
export const PLAY_ICON = svg('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>');
export const FAST_ICON = svg(
  '<path d="M4 6.5v11l7.5-5.5zM12.5 6.5v11L20 12z" fill="currentColor"/>',
);
export const OVERVIEW_ICON = svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>');
export const TROPHY_ICON = svg(
  '<path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="#ffb70f" stroke="none"/><path d="M7 5.5H3.5a3.6 3.6 0 0 0 4 4.5M17 5.5h3.5a3.6 3.6 0 0 1-4 4.5M12 14v4M8 20h8"/>',
);
export const STAR_ICON = svg('<path d="m12 2.8 2.8 5.9 6.5.8-4.8 4.5 1.3 6.4L12 17.2l-5.8 3.2 1.3-6.4L2.7 9.5l6.5-.8z"/>');
export const CHECK_ICON = svg('<path d="m5 12.5 4.5 4.5L19 7.5" stroke-width="3"/>');
export const FLAG_ICON = svg('<path d="M6 21V4M6 5h12l-3 4 3 4H6" fill="currentColor"/>');
export const CLOSE_ICON = svg('<path d="m6 6 12 12M18 6 6 18"/>');
/** Zwei gegenüberliegende Arme einer Kreuzung in der schrägen Stadt */
export const AXIS_ICON = [svg('<path d="M4 17 20 7M14.5 6.5 20 7l-2.3 5M9.5 17.5 4 17l2.3-5"/>'), svg('<path d="M4 7 20 17M6.3 12 4 7l5.5-.5M17.700 12 20 17l-5.5.5"/>')] as const;

import type { Reason } from '../sim/game';
import type { Item } from '../sim/rewards';
import type { Level } from '../sim/types';

export const REASON_TEXT: Record<Reason, string> = {
  noStock: 'Davon hast du gerade keine mehr.',
  notJunction: 'Das geht nur an Kreuzungen.',
  badArms: 'Diese Auswahl passt nicht zur Kreuzung.',
  unreachable: 'So käme nicht mehr jedes Auto ans Ziel und zurück.',
  blocked: 'Hier kann keine Strasse hin.',
  occupied: 'Hier fährt gerade ein Auto.',
  notYours: 'Nur eigene Strassenstücke lassen sich entfernen.',
  alreadyWide: 'Diese Strasse ist schon breit.',
  tooTight: 'Hier ist zu wenig Platz zwischen den Kreuzungen.',
  noPatrol: 'Gerade ist keine Streife bereit.',
  alreadyThere: 'Hier ist schon eine Streife.',
  selfRegulated: 'Im Kreisel gibt es für eine Streife nichts zu regeln.',
  notNow: 'Das geht gerade nicht.',
};

/** Einzahl und Mehrzahl */
export const ITEM_NAME: Record<Item, [string, string]> = {
  stop: ['Stoppschild', 'Stoppschilder'],
  priority: ['Vorfahrt', 'Vorfahrten'],
  signal: ['Ampel', 'Ampeln'],
  roundabout: ['Kreisel', 'Kreisel'],
  oneWay: ['Einbahn', 'Einbahnen'],
  road: ['Strassenstück', 'Strassenstücke'],
  widen: ['Strassenausbau', 'Strassenausbauten'],
  patrol: ['Streife', 'Streifen'],
};

export const LEVEL_NAME: Record<Level, string> = { normal: 'Normal', rushhour: 'Rushhour' };

let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Kurzer Hinweis am Bildschirmrand, ein neuer ersetzt den alten. */
export function showToast(root: HTMLElement, text: string): void {
  let toast = root.querySelector<HTMLElement>('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    root.append(toast);
  }
  toast.textContent = text;
  toast.classList.add('visible');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}

export function hideToast(root: HTMLElement): void {
  root.querySelector('.toast')?.classList.remove('visible');
}

/** Prüft die Adresse der gemeinsamen Bestenliste für GitHub Pages, null ohne Angabe. */
export function boardAddress(value: string | undefined): string | null {
  const address = value?.trim();
  if (!address) return null;
  // Der Browser lädt auf einer https-Seite nichts über http, das Spiel fände die Liste dann nie.
  if (!/^https:\/\/[^\s?#]+\.php$/.test(address)) {
    throw new Error(`LEADERBOARD_URL muss mit https:// beginnen und auf leaderboard.php enden: ${address}`);
  }
  return address;
}

/** Lässt auf der Startseite den Datenschutz-Text stehen, der mit oder ohne gemeinsame Liste stimmt. */
export function choosePrivacy(html: string, shared: boolean): string {
  const parts = { on: 0, off: 0 };
  const chosen = html.replace(/<!-- board:(on|off) -->(.*?)<!-- \/board -->/gs, (_all, when: 'on' | 'off', text: string) => {
    parts[when]++;
    return shared === (when === 'on') ? text : '';
  });
  if (parts.on === 0 || parts.off === 0) throw new Error('Auf der Startseite fehlt der Text zum Datenschutz.');
  return chosen;
}

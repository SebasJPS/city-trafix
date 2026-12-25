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

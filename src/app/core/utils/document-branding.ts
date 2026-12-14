/** Cambia el favicon de la pestaña (crea el <link rel="icon"> si no existe). */
export function applyFavicon(url: string): void {
  const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']")
    ?? document.createElement('link');
  link.rel = 'icon';
  link.href = url;
  if (!link.isConnected) document.head.appendChild(link);
}

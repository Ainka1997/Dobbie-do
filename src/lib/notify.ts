export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

/** Ask for permission (must be called from a user action such as a click). */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export async function notify(title: string, body: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const options = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' };
  try {
    // Mobile browsers only allow notifications through the service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    new Notification(title, options);
  } catch {
    /* not available */
  }
}

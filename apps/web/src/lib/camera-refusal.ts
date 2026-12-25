/** Why the camera did not start (`getUserMedia`), in words. */
export function cameraRefusal(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Kein Zugriff auf die Kamera – erlaube es in den Einstellungen des Browsers.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.';
  if (name === 'NotReadableError')
    return 'Die Kamera wird gerade von einem anderen Programm benutzt.';
  return 'Die Kamera ließ sich nicht starten.';
}

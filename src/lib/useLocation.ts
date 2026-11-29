import { useCallback, useEffect, useRef, useState } from 'react';
import { validPoint } from './prayer';
import type { GeoPoint } from './prayer';

export type LocationFix = GeoPoint & { accuracy: number; timestamp: number };
// Coordinates live only in this mounted page. No request occurs on mount.
export function useLocation() {
  const [point, setPoint] = useState<LocationFix | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const forget = useCallback(() => {
    generation.current++; setPoint(null); setBusy(false); setError('');
  }, []);
  useEffect(() => {
    let alive = true; let permission: PermissionStatus | undefined;
    navigator.permissions?.query({ name: 'geolocation' }).then(status => {
      if (!alive) return;
      permission = status;
      status.onchange = () => { if (status.state !== 'granted') forget(); };
    }).catch(() => { /* Safari may not expose Permissions API; explicit request still works. */ });
    return () => { alive = false; generation.current++; if (permission) permission.onchange = null; };
  }, [forget]);
  const request = useCallback(() => {
    if (!window.isSecureContext || !navigator.geolocation) { setError('LOCATION_UNSUPPORTED'); return; }
    const attempt = ++generation.current;
    setBusy(true); setError(''); setPoint(null);
    navigator.geolocation.getCurrentPosition(position => {
      if (generation.current !== attempt) return;
      const fix = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy, timestamp: position.timestamp };
      if (validPoint(fix)) setPoint(fix); else setError('LOCATION_UNAVAILABLE');
      setBusy(false);
    }, failure => {
      if (generation.current !== attempt) return;
      setError(failure.code === 1 ? 'LOCATION_DENIED' : failure.code === 3 ? 'LOCATION_TIMEOUT' : 'LOCATION_UNAVAILABLE'); setBusy(false);
    }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 });
  }, []);
  return { point, busy, error, request, forget };
}

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'urban-agri-care:welcome:v1';
let cached: boolean | null = null;

/** Whether this device has seen the first-launch welcome. Kept outside LocalData so old saves stay valid. */
export function useWelcomeSeen() {
  const [seen, setSeen] = useState<boolean | null>(cached);
  useEffect(() => {
    if (cached !== null) return;
    let active = true;
    AsyncStorage.getItem(KEY).then((value) => { cached = value === '1'; if (active) setSeen(cached); }).catch(() => { cached = false; if (active) setSeen(false); });
    return () => { active = false; };
  }, []);
  return seen;
}

export async function markWelcomeSeen() {
  cached = true;
  try { await AsyncStorage.setItem(KEY, '1'); } catch { /* the welcome may show again; nothing else breaks */ }
}

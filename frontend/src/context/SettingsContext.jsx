import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api.js';

const DEFAULTS = { currency: 'SGD', shipping: { flat: 25, freeOver: 500 }, curatedLeadTime: '7–14 business days', paymentsEnabled: true };
const SettingsContext = createContext(DEFAULTS);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);
  useEffect(() => {
    api.settings().then(setSettings).catch(() => {});
  }, []);
  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);

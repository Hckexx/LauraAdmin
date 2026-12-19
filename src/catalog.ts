/** Every player server either platform knows about. Ids must match the apps' provider ids. */
export const PROVIDER_CATALOG: { id: string; name: string; note?: string }[] = [
  { id: 'iris', name: 'Iris (Vidly)' },
  { id: 'vidbolt', name: 'Helios (VidBolt)', note: 'Android app only' },
  { id: 'embedmaster', name: 'Apollo' },
  { id: 'cinesrc', name: 'Nyx' },
  { id: 'bingeapi', name: 'Selene (BingeAPI)' },
  { id: 'vidlink', name: 'Hermes' },
  { id: 'poseidon', name: 'Poseidon' },
  { id: 'zeus', name: 'Zeus' },
  { id: 'hades', name: 'Hades' },
  { id: 'erebus', name: 'VidCore (Erebus)', note: 'Android app only for now' },
];

export const config = {
  ownerEmail: (process.env.EXPO_PUBLIC_OWNER_EMAIL || '').trim().toLowerCase(),
} as const;

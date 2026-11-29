import { createContext, useContext } from 'react';
import type { AuthMeResponse } from './authApi';

export interface AuthContextValue {
  auth: AuthMeResponse | null;
  personalMcpToken: string | null;
  refreshAuth: () => Promise<AuthMeResponse>;
  logout: () => Promise<void>;
}

const DEFAULT_VALUE: AuthContextValue = {
  auth: null,
  personalMcpToken: null,
  refreshAuth: async () => ({
    authenticated: false,
    enforced: false,
    vonageConfigured: false,
    channels: ['sms', 'whatsapp'],
    oauth2Enabled: true,
    user: null,
    personalMcpToken: null,
  }),
  logout: async () => {},
};

export const AuthContext = createContext<AuthContextValue>(DEFAULT_VALUE);

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

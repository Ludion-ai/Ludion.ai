import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchMe, type AccountUser } from '../lib/account';

type Me = {
  /** ログインしている本人。読みこみの前と、ログインしていないときは null */
  user: AccountUser | null;
  /** GET /api/me の答えが来たか（ログインしていない、の答えも含む） */
  ready: boolean;
  /** 運営か */
  operator: boolean;
  /** 読めなかった（回線が切れた、など） */
  failed: boolean;
};

const UNKNOWN: Me = { user: null, ready: false, operator: false, failed: false };
const MeContext = createContext<Me>(UNKNOWN);

/**
 * 骨組みが読む、本人の情報。HTML は人によって変えないので、載った後に GET /api/me で読む。
 * 読むのは1回だけ。上の帯（ログインか、アカウントか）、ハブのあいさつ、「作る」の断りが使う。
 */
export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me>(UNKNOWN);
  useEffect(() => {
    let current = true;
    fetchMe()
      .then((body) => current && setMe({ user: body.user, ready: true, operator: body.user?.operator === true, failed: false }))
      .catch(() => current && setMe({ ...UNKNOWN, failed: true }));
    return () => {
      current = false;
    };
  }, []);
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export const useMe = (): Me => useContext(MeContext);

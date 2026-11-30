import { useEffect, useState } from "react";
import * as api from "./api";
import { runtimeTradeNames } from "./status";

// The trades a pro can pick: exactly the ones the admin has switched on for the country / city (Admin > Markets), as the server
// reports them. Names: i18n keys trade.<NAME>. The fixed list below is only used when the server cannot be reached.
const FALLBACK = ["PLUMBER", "ELECTRICIAN", "CARPENTER", "SOLAR_INSTALLER", "APPLIANCE_REPAIR"];
export const MAX_SIGNUP_TRADES = 3;

/** `keep` = trades the pro already has, listed even if since switched off so he can remove them. */
export function useTradeOptions(country?: string | null, city?: string | null, keep: string[] = []): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    api
      .getPublicTrades(country ?? undefined, city ?? undefined)
      .then(({ trades }) => {
        trades.filter((x) => x.trade.startsWith("CUSTOM_")).forEach((x) => (runtimeTradeNames[x.trade] = x.name));
        if (live) setList(trades.map((x) => x.trade));
      })
      .catch(() => live && setList(FALLBACK));
    return () => {
      live = false;
    };
  }, [country, city]);
  return [...list, ...keep.filter((t) => !list.includes(t))];
}

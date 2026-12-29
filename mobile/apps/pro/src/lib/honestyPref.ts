// "Hadees cards on payment screens" (Profile > settings): the user's own choice, kept on the phone. On by default; the cards
// still only appear when Servigic has switched them on and the booking is in Pakistan (decided by the server).
// Shared verbatim by apps/customer and apps/pro.
import { useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";

const KEY = "servigic.hideHadeesCards";
let hidden: boolean | null = null;
const listeners = new Set<(v: boolean) => void>();

async function load(): Promise<boolean> {
  if (hidden === null) hidden = (await SecureStore.getItemAsync(KEY).catch(() => null)) === "1";
  return hidden;
}

export async function setHadeesHidden(v: boolean) {
  hidden = v;
  await SecureStore.setItemAsync(KEY, v ? "1" : "0").catch(() => {});
  listeners.forEach((l) => l(v));
}

/** [hidden, setHidden] */
export function useHadeesHidden(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(hidden ?? false);
  useEffect(() => {
    let live = true;
    load().then((x) => live && setV(x));
    listeners.add(setV);
    return () => {
      live = false;
      listeners.delete(setV);
    };
  }, []);
  return [v, (x) => void setHadeesHidden(x)];
}

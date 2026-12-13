"use client";

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

type QueuePreferences = { status: string; search: string; page: string };
const QueueContext = createContext<[QueuePreferences, Dispatch<SetStateAction<QueuePreferences>>] | null>(null);

export function QueuePreferencesProvider({ children }: { children: ReactNode }) {
  const preferences = useState<QueuePreferences>({ status: "", search: "", page: "" });
  return <QueueContext.Provider value={preferences}>{children}</QueueContext.Provider>;
}

export function useQueuePreferences() {
  const preferences = useContext(QueueContext);
  if (!preferences) throw new Error("A fila de triagem requer as preferências do laboratório.");
  return preferences;
}

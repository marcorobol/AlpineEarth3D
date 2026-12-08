/** Pannelli in basso (Livelli, Attività, Offline): uno solo aperto alla volta. */
interface Member {
  setOpen(open: boolean): void;
}
const members = new Set<Member>();

/** Registra un pannello; la funzione restituita chiude tutti gli altri. */
export function joinPanelGroup(m: Member): () => void {
  members.add(m);
  return () => {
    for (const o of members) if (o !== m) o.setOpen(false);
  };
}

// Ordre des projets demandé au serveur (03/12/2026, « dans l'admin je n'ai que
// 2 projets » sur la commande ESDL de 6 articles).
//
// La liste est paginée (30 par page) mais la requête n'avait aucun tri : sur 34
// projets, Postgres renvoyait 30 lignes dans un ordre arbitraire, qui change dès
// qu'une ligne est modifiée — des projets d'une même commande partaient en
// page 2 et « disparaissaient ». Le front ne trie que la page reçue. Le serveur
// trie donc dans le même ordre que l'affichage, départagé de façon stable.

/** Champs que le serveur sait trier ; les autres (progression, client…) sont calculés par le front. */
const SERVER_FIELDS: Record<string, string> = {
  endDate: 'endDate',
  price: 'price',
  name: 'name',
  priority: 'priority',
  status: 'state',
  state: 'state',
  createdAt: 'createdAt',
};

/** Départage : les plus récents d'abord, puis un ordre total (pagination stable). */
export const STABLE_TIEBREAK = ['createdAt:desc', 'documentId:asc'];

/** `sort` GraphQL pour un tri d'affichage (« endDate », « asc »). */
export function serverProjectSort(field?: string | null, dir?: string | null): string[] {
  const serverField = field ? SERVER_FIELDS[field] : undefined;
  if (!serverField || serverField === 'createdAt') return [...STABLE_TIEBREAK];
  return [`${serverField}:${dir === 'desc' ? 'desc' : 'asc'}`, ...STABLE_TIEBREAK];
}

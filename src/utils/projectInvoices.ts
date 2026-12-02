// Factures affichées sur un projet (02/12/2026, commande ESDL FAC-0030).
//
// Une commande = une facture et un projet par article. La facture n'est
// rattachée directement (`project.invoices`) qu'à un seul projet — ou à aucun
// pour une commande de plusieurs articles. Chaque projet la retrouve donc aussi
// par son article (`apiGetProjectOrderInvoices`). `project.invoices` reste la
// seule liste écrite par le front (ajout / suppression de facture du projet).

type InvoiceLike = {
  documentId: string;
  createdAt?: string | Date | null;
  date?: string | Date | null;
  orderItems?: unknown[] | null;
};

/** Factures directes + factures de la commande, sans doublon, de la plus ancienne à la plus récente. */
export function mergeProjectInvoices<T extends InvoiceLike>(
  direct: T[] | null | undefined,
  fromOrder: T[] | null | undefined
): T[] {
  const byId = new Map<string, T>();
  for (const inv of [...(direct ?? []), ...(fromOrder ?? [])]) {
    if (inv?.documentId && !byId.has(inv.documentId)) byId.set(inv.documentId, inv);
  }
  const at = (inv: T) => String(inv.date ?? inv.createdAt ?? '');
  return [...byId.values()].sort((a, b) => at(a).localeCompare(at(b)));
}

/**
 * Nombre d'articles d'une facture de commande qui couvre plusieurs projets
 * (null sinon) : le montant de la facture n'est alors pas celui du projet.
 */
export function sharedOrderArticleCount(invoice: InvoiceLike | null | undefined): number | null {
  const n = Array.isArray(invoice?.orderItems) ? invoice!.orderItems!.length : 0;
  return n > 1 ? n : null;
}

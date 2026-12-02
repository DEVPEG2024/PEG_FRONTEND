// Liste des projets : les projets d'une même commande regroupés comme leur
// facture (demande du 03/12/2026, commande ESDL FAC-0030 de 6 articles).
//
// En production, chaque article reste un projet (BAT, fichiers, producteur,
// Master Print). Seul l'affichage regroupe : la commande est reconnue par sa
// facture, dont `orderItems` liste tous les articles (et leur projet).

import type { Project } from '@/@types/project';
import { selectionDetails } from '@/utils/invoiceLines';

export type OrderInvoiceForGroups = {
  documentId: string;
  name?: string | null;
  amount?: number | null;
  totalAmount?: number | null;
  paymentState?: string | null;
  paymentMethod?: string | null;
  state?: string | null;
  orderItems?: {
    documentId?: string;
    price?: number | null;
    sizeAndColorSelections?: unknown;
    product?: { name?: string | null } | null;
    project?: { documentId?: string } | null;
  }[] | null;
};

export type OrderArticle = { projectDocumentId: string; label: string; details: string; price: number };

export type ProjectListEntry =
  | { kind: 'project'; project: Project }
  | {
      kind: 'order';
      key: string;
      invoice: OrderInvoiceForGroups;
      projects: Project[];
      articles: OrderArticle[];
      /** Articles de toute la commande (certains peuvent être dans une autre section ou page) */
      articleCount: number;
      progress: number;
    };

/** Avancement d'un projet : checklist, sinon tâches (même règle que les cartes). */
export function projectProgress(project: Pick<Project, 'checklistItems' | 'tasks'>): number {
  const cl = project.checklistItems ?? [];
  if (cl.length > 0) return Math.round((cl.filter((i) => i.done).length / cl.length) * 100);
  const tasks = project.tasks ?? [];
  if (tasks.length > 0) return Math.round((tasks.filter((t) => t.state === 'fulfilled').length / tasks.length) * 100);
  return 0;
}

/** Facture de commande de chaque projet (une commande = au moins 2 articles). */
export function orderInvoiceByProject(invoices: OrderInvoiceForGroups[] | null | undefined): Map<string, OrderInvoiceForGroups> {
  const map = new Map<string, OrderInvoiceForGroups>();
  for (const inv of invoices ?? []) {
    if (!inv?.documentId || inv.state === 'canceled') continue;
    const items = inv.orderItems ?? [];
    if (items.length < 2) continue;
    for (const oi of items) {
      const pid = oi?.project?.documentId;
      if (pid && !map.has(pid)) map.set(pid, inv);
    }
  }
  return map;
}

/**
 * Regroupe, dans l'ordre reçu, les projets d'une même commande : le groupe prend
 * la place de son premier projet. Un projet seul de sa commande (les autres sont
 * dans une autre section ou page) reste une carte normale.
 */
export function groupProjectsByOrder(
  projects: Project[],
  invoiceByProject: Map<string, OrderInvoiceForGroups>
): ProjectListEntry[] {
  const members = new Map<string, Project[]>();
  for (const p of projects) {
    const inv = invoiceByProject.get(p.documentId);
    if (!inv) continue;
    members.set(inv.documentId, [...(members.get(inv.documentId) ?? []), p]);
  }
  const out: ProjectListEntry[] = [];
  const placed = new Set<string>();
  for (const p of projects) {
    const inv = invoiceByProject.get(p.documentId);
    const group = inv ? members.get(inv.documentId) ?? [] : [];
    if (!inv || group.length < 2) {
      out.push({ kind: 'project', project: p });
      continue;
    }
    if (placed.has(inv.documentId)) continue;
    placed.add(inv.documentId);
    const items = inv.orderItems ?? [];
    const articles: OrderArticle[] = group.map((gp) => {
      const oi = items.find((x) => x?.project?.documentId === gp.documentId);
      return {
        projectDocumentId: gp.documentId,
        label: oi?.product?.name || gp.name,
        details: selectionDetails(oi?.sizeAndColorSelections),
        price: Number(gp.price) || 0,
      };
    });
    const progress = Math.round(group.reduce((s, gp) => s + projectProgress(gp), 0) / group.length);
    out.push({ kind: 'order', key: inv.documentId, invoice: inv, projects: group, articles, articleCount: items.length, progress });
  }
  return out;
}

/** « Payée », « Virement déclaré », « Virement en attente », « À régler ». */
export function orderPaymentLabel(invoice: Pick<OrderInvoiceForGroups, 'paymentState' | 'paymentMethod'>): { label: string; paid: boolean } {
  switch (invoice.paymentState) {
    case 'fulfilled':
    case 'transfer_received':
      return { label: 'Payée', paid: true };
    case 'pending_transfer':
      return { label: 'Virement déclaré', paid: false };
    default:
      return { label: invoice.paymentMethod === 'transfer' ? 'Virement en attente' : 'À régler', paid: false };
  }
}

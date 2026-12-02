import type { Project } from '@/@types/project';
import {
  groupProjectsByOrder,
  orderInvoiceByProject,
  orderPaymentLabel,
  projectProgress,
  type OrderInvoiceForGroups,
} from '@/utils/projectOrderGroups';

const proj = (documentId: string, price: number, extra: Partial<Project> = {}) =>
  ({ documentId, name: `Commande ${documentId}`, price, tasks: [], checklistItems: [], ...extra }) as unknown as Project;

// Commande ESDL FAC-0030 (02/12/2026) : 6 articles, virement en attente.
const fac30: OrderInvoiceForGroups = {
  documentId: 'fac30', name: 'FAC-0030', paymentState: 'pending', paymentMethod: 'transfer', state: 'pending',
  orderItems: [
    { product: { name: 'Bonnet ESDL' }, sizeAndColorSelections: [{ size: { name: 'Taille unique', value: 'TU' }, color: { name: 'NOIR', value: 'NOIR' }, quantity: 2 }], project: { documentId: 'bonnet' } },
    { product: { name: 'Casquette ESDL' }, project: { documentId: 'casquette' } },
    { product: { name: 'PACK ESDL NOËL POUR ADULTES' }, project: { documentId: 'adulteL' } },
  ],
};

describe('projets regroupés par commande', () => {
  const invoices = orderInvoiceByProject([fac30]);

  it('le groupe prend la place de son premier projet, les autres cartes restent', () => {
    const entries = groupProjectsByOrder(
      [proj('autre', 100), proj('bonnet', 42.08), proj('seul', 10), proj('casquette', 62.5), proj('adulteL', 35)],
      invoices
    );
    expect(entries.map((e) => (e.kind === 'order' ? `commande:${e.invoice.name}` : e.project.documentId))).toEqual([
      'autre', 'commande:FAC-0030', 'seul',
    ]);
    const group = entries[1];
    if (group.kind !== 'order') throw new Error('groupe attendu');
    expect(group.articles.map((a) => [a.label, a.price])).toEqual([
      ['Bonnet ESDL', 42.08], ['Casquette ESDL', 62.5], ['PACK ESDL NOËL POUR ADULTES', 35],
    ]);
    expect(group.articles[0].details).toContain('× 2');
    expect(group.articleCount).toBe(3);
  });

  it('un seul projet de la commande dans la liste : carte normale', () => {
    const entries = groupProjectsByOrder([proj('bonnet', 42.08), proj('autre', 1)], invoices);
    expect(entries.every((e) => e.kind === 'project')).toBe(true);
  });

  it('facture d’un seul article ou annulée : pas de commande à regrouper', () => {
    const single: OrderInvoiceForGroups = { documentId: 'x', orderItems: [{ project: { documentId: 'a' } }] };
    const canceled: OrderInvoiceForGroups = { ...fac30, documentId: 'y', state: 'canceled' };
    expect(orderInvoiceByProject([single, canceled]).size).toBe(0);
  });

  it('avancement : checklist, sinon tâches', () => {
    expect(projectProgress({ checklistItems: [{ done: true }, { done: false }] as never, tasks: [] })).toBe(50);
    expect(projectProgress({ checklistItems: [], tasks: [{ state: 'fulfilled' }, { state: 'pending' }, { state: 'fulfilled' }, { state: 'pending' }] as never })).toBe(50);
    expect(projectProgress({ checklistItems: [], tasks: [] })).toBe(0);
  });

  it('état du paiement de la commande', () => {
    expect(orderPaymentLabel(fac30)).toEqual({ label: 'Virement en attente', paid: false });
    expect(orderPaymentLabel({ paymentState: 'pending_transfer' }).label).toBe('Virement déclaré');
    expect(orderPaymentLabel({ paymentState: 'transfer_received' })).toEqual({ label: 'Payée', paid: true });
    expect(orderPaymentLabel({ paymentState: 'pending', paymentMethod: 'card' }).label).toBe('À régler');
  });
});

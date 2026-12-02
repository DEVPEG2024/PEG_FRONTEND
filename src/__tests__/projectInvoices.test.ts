import { mergeProjectInvoices, sharedOrderArticleCount } from '@/utils/projectInvoices';

// Commande ESDL FAC-0030 (02/12/2026) : 6 projets, facture rattachée à 2 seulement.
const fac30 = { documentId: 'fac30', name: 'FAC-0030', date: '2026-12-02T14:16:51Z', orderItems: [1, 2, 3, 4, 5, 6] };
const acompte = { documentId: 'acompte', name: 'FAC-0031', date: '2026-12-03T09:00:00Z', orderItems: [] };

describe('factures affichées sur un projet', () => {
  it('projet sans lien direct : la facture de sa commande apparaît', () => {
    expect(mergeProjectInvoices([], [fac30]).map((i) => i.name)).toEqual(['FAC-0030']);
  });

  it('lien direct et commande : une seule fois, la plus ancienne d’abord', () => {
    expect(mergeProjectInvoices([acompte, fac30], [fac30]).map((i) => i.name)).toEqual(['FAC-0030', 'FAC-0031']);
  });

  it('listes absentes', () => {
    expect(mergeProjectInvoices(undefined, null)).toEqual([]);
  });

  it('facture partagée par plusieurs articles signalée, pas celle d’un seul', () => {
    expect(sharedOrderArticleCount(fac30)).toBe(6);
    expect(sharedOrderArticleCount({ documentId: 'x', orderItems: [1] })).toBeNull();
    expect(sharedOrderArticleCount(acompte)).toBeNull();
    expect(sharedOrderArticleCount(null)).toBeNull();
  });
});

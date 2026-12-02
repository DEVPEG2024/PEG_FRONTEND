import { serverProjectSort, STABLE_TIEBREAK } from '@/utils/projectListSort';

describe('tri serveur de la liste des projets', () => {
  it('par défaut : plus récents d’abord, ordre total', () => {
    expect(serverProjectSort('createdAt', 'desc')).toEqual(['createdAt:desc', 'documentId:asc']);
    expect(serverProjectSort(undefined, undefined)).toEqual(STABLE_TIEBREAK);
  });

  it('tri d’affichage repris par le serveur, départagé', () => {
    expect(serverProjectSort('endDate', 'asc')).toEqual(['endDate:asc', 'createdAt:desc', 'documentId:asc']);
    expect(serverProjectSort('price', 'desc')).toEqual(['price:desc', 'createdAt:desc', 'documentId:asc']);
    expect(serverProjectSort('status', 'asc')[0]).toBe('state:asc');
  });

  it('champs calculés par le front (progression, client) : ordre stable seul', () => {
    expect(serverProjectSort('progress', 'desc')).toEqual(STABLE_TIEBREAK);
    expect(serverProjectSort('client', 'asc')).toEqual(STABLE_TIEBREAK);
  });
});

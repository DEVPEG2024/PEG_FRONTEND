import { packTiersMismatch } from '@/utils/packPricing';

describe('mode « Packs » mal choisi (garde-fou de l’éditeur produit)', () => {
  it('PACK ESDL NOËL POUR ADULTES : 1 → 35 €, 50 → 30 € = prix à la pièce', () => {
    expect(packTiersMismatch([{ minQuantity: 1, price: 35 }, { minQuantity: 50, price: 30 }])).toBe(
      'le lot de 50 coûterait 30,00 € en tout, pas plus que le lot de 1 (35,00 €)'
    );
  });

  it("un seul « pack » d'une pièce est signalé", () => {
    expect(packTiersMismatch([{ minQuantity: 1, price: 35 }])).toMatch(/une seule pièce/);
  });

  it('vrais lots (cartes de visite) : rien à signaler, ordre de saisie indifférent', () => {
    expect(packTiersMismatch([{ minQuantity: 500, price: 60 }, { minQuantity: 100, price: 25 }, { minQuantity: 1000, price: 95 }])).toBeNull();
  });

  it('paliers vides ou incomplets ignorés', () => {
    expect(packTiersMismatch([])).toBeNull();
    expect(packTiersMismatch(null)).toBeNull();
    expect(packTiersMismatch([{ minQuantity: 100, price: null }])).toBeNull();
  });
});

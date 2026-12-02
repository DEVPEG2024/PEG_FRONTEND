// Mode de prix « Packs » : le client choisit UN lot fixe (ex. cartes de visite
// par 100, 500 ou 1 000) et ne saisit aucune quantité ; chaque prix est celui
// du lot ENTIER. Mal choisi pour un produit vendu à la pièce, il empêche le
// client de choisir sa quantité et ses tailles, et peut faire payer moins pour
// plus : « PACK ESDL NOËL POUR ADULTES » (02/12/2026) avait 1 → 35 € et
// 50 → 30 €, soit 50 packs pour 30 €. Le bon mode était « Prix dégressifs ».

type Tier = { minQuantity?: number | null; price?: number | null };

/**
 * Pourquoi ces paliers ressemblent à des prix à la pièce saisis en mode
 * « Packs » ; null s'ils ont l'allure de vrais lots. Signes : un lot d'une
 * seule pièce (rien à grouper), ou un lot plus grand qui ne coûte pas plus
 * cher qu'un plus petit.
 */
export function packTiersMismatch(tiers: Tier[] | null | undefined): string | null {
  const valid = (tiers ?? [])
    .map((t) => ({ qty: Number(t?.minQuantity), price: Number(t?.price) }))
    .filter((t) => Number.isFinite(t.qty) && t.qty > 0 && Number.isFinite(t.price) && t.price > 0)
    .sort((a, b) => a.qty - b.qty);
  if (!valid.length) return null;
  const fmt = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  for (let i = 1; i < valid.length; i++) {
    const [small, big] = [valid[i - 1], valid[i]];
    if (big.price <= small.price) {
      return `le lot de ${big.qty} coûterait ${fmt(big.price)} € en tout, pas plus que le lot de ${small.qty} (${fmt(small.price)} €)`;
    }
  }
  if (valid[0].qty <= 1) {
    return `un « pack » d'une seule pièce : le client ne pourrait en commander qu'une`;
  }
  return null;
}

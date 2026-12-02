import RichTextEditor from '@/components/app/RichTextEditor';
import Input from '@/components/ui/Input';
import {
  Controller,
  FieldErrors,
  UseFormWatch,
  UseFormSetValue,
} from 'react-hook-form';
import { Select, Switcher } from '@/components/ui';
import type { ProductFormModel } from './ProductForm';
import { withAttachedOutsideCategory } from './attachedOptions';
import { PriceTier } from '@/@types/product';
import { PegFile } from '@/@types/pegFile';
import { HiOutlineTrash, HiOutlinePlus, HiOutlineLockClosed, HiOutlineDocumentText, HiOutlineUpload, HiX } from 'react-icons/hi';
import { MdOutlineVerifiedUser } from 'react-icons/md';
import { useSelector } from 'react-redux';
import { RootState } from '@/store';
import { SUPER_ADMIN, ADMIN, PRODUCER } from '@/constants/roles.constant';
import { useState } from 'react';
import { apiAiFillProduct, apiGenerateProductImage } from '@/services/ChatbotServices';
import { sameName } from '@/utils/nameMatch';
import { BAT_ACCEPT, BAT_FORMATS_LABEL, isAcceptedBatFile } from '@/utils/batFiles';
import ProductBadgesEditor from './ProductBadgesEditor';
import type { ProductBadge } from '@/utils/productBadges';
import { packTiersMismatch } from '@/utils/packPricing';

type Options = {
  label: string;
  value: string;
};

type ProductFieldsProps = {
  errors: FieldErrors<ProductFormModel>;
  type: string;
  sizes: Options[];
  colors: Options[];
  /** Noms des tailles/couleurs déjà rencontrées, pour afficher celles hors catégorie */
  knownSizes?: Options[];
  knownColors?: Options[];
  customerCategories: Options[];
  categories: Options[];
  customers: Options[];
  forms: Options[];
  checklists: Options[];
  filterSizesListByProductCategory: (productCategoryDocumentId: string) => void;
  filterColorsListByProductCategory: (productCategoryDocumentId: string) => void;
  control: any;
  watch: UseFormWatch<ProductFormModel>;
  setValue: UseFormSetValue<ProductFormModel>;
  images: PegFile[];
  setImages: React.Dispatch<React.SetStateAction<PegFile[]>>;
  batFile: PegFile | null;
  setBatFile: (f: PegFile | null) => void;
  currentBatUrl?: string | null;
  /** BAT enregistré retiré (appliqué à l'enregistrement de la fiche) */
  batRemoved?: boolean;
  setBatRemoved?: (removed: boolean) => void;
  /** Affiche le toggle « Suggestion client » (champ suggested déployé côté Strapi) */
  showSuggested?: boolean;
  currentStep?: number;
  /** Badges du produit (« Nouveau », « Promo »…) ; éditeur masqué si absents (champ non déployé). */
  badges?: ProductBadge[] | null;
  setBadges?: (badges: ProductBadge[]) => void;
  badgeLibrary?: ProductBadge[];
};

const card: React.CSSProperties = {
  background: 'linear-gradient(160deg, #16263d 0%, #0f1c2e 100%)',
  border: '1.5px solid rgba(255,255,255,0.07)',
  borderRadius: '16px',
  padding: '20px 22px',
  marginBottom: '16px',
  fontFamily: 'Inter, sans-serif',
};

const sectionTitle: React.CSSProperties = {
  color: 'rgba(255,255,255,0.55)',
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  marginBottom: '14px',
};

const fieldLabel: React.CSSProperties = {
  display: 'block',
  color: 'rgba(255,255,255,0.6)',
  fontSize: '10px',
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  marginBottom: '7px',
};

const fieldError: React.CSSProperties = {
  color: '#f87171',
  fontSize: '11px',
  marginTop: '4px',
};

// Valeurs rattachées hors de la catégorie : l'admin sait qu'elles sont
// proposées au client et peut les retirer (croix de la pastille)
const OutsideCategoryNote = ({ kind, count }: { kind: 'taille' | 'couleur'; count: number }) => (
  <p style={{ margin: '6px 0 0', fontSize: '11.5px', lineHeight: 1.4, color: '#fbbf24' }}>
    {count > 1
      ? `${count} ${kind}s « hors catégorie » sont rattachées au produit et proposées au client. Retirez-les si elles ne doivent pas l'être.`
      : `1 ${kind} « hors catégorie » est rattachée au produit et proposée au client. Retirez-la si elle ne doit pas l'être.`}
  </p>
);

const ProductFields = (props: ProductFieldsProps) => {
  const {
    errors,
    type,
    sizes,
    colors,
    knownSizes = [],
    knownColors = [],
    customerCategories,
    categories,
    customers,
    forms,
    checklists,
    filterSizesListByProductCategory,
    filterColorsListByProductCategory,
    control,
    watch,
    setValue,
    images,
    setImages,
    batFile,
    setBatFile,
    currentBatUrl,
    batRemoved,
    setBatRemoved,
    showSuggested,
    currentStep,
    badges,
    setBadges,
    badgeLibrary,
  } = props;

  const step = currentStep ?? -1; // -1 = show all (backwards compat)
  const show = (s: number) => step === -1 || step === s;

  const requiresBat = watch('requiresBat');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const handleAiFill = async () => {
    const name = watch('name');
    if (!name?.trim()) { setAiError('Saisissez d\'abord un nom de produit.'); return; }
    setAiError('');
    setAiLoading(true);
    try {
      const sizeLabels      = sizes.map((s) => s.label);
      const colorLabels     = colors.map((c) => c.label);
      const categoryLabels  = categories.map((c) => c.label);
      const formLabels      = forms.map((f) => f.label);
      const checklistLabels = checklists.map((c) => c.label);

      // Run text fill and image generation in parallel
      const [fillResult, imgResult] = await Promise.allSettled([
        apiAiFillProduct(name.trim(), sizeLabels, colorLabels, categoryLabels, formLabels, checklistLabels),
        apiGenerateProductImage(name.trim()),
      ]);

      if (fillResult.status === 'rejected') {
        setAiError('Erreur lors de la génération IA. Réessayez.');
      } else {
        const res = fillResult.value;

        if (res.data.description) setValue('description', res.data.description);
        if (res.data.priceTiers?.length) setValue('priceTiers', res.data.priceTiers);

        // Catégorie produit (correspondance insensible aux accents)
        if (res.data.suggestedCategory) {
          const catOption = categories.find((c) => sameName(c.label, res.data.suggestedCategory));
          if (catOption) {
            setValue('productCategory', catOption.value);
            filterSizesListByProductCategory(catOption.value);
            filterColorsListByProductCategory(catOption.value);
          }
        }

        // Tailles
        if (res.data.suggestedSizes?.length) {
          const ids = res.data.suggestedSizes
            .map((label) => sizes.find((s) => s.label.toLowerCase() === label.toLowerCase())?.value)
            .filter((v): v is string => !!v);
          if (ids.length) setValue('sizes', ids);
        }

        // Couleurs — toujours inclure Blanc et Noir si disponibles, + suggestions IA
        const defaultColorNames = ['blanc', 'noir'];
        const aiColorNames = (res.data.suggestedColors || []).map((l: string) => l.toLowerCase());
        const allColorNames = [...new Set([...defaultColorNames, ...aiColorNames])];
        const colorIds = allColorNames
          .map((n) => colors.find((c) => c.label.toLowerCase() === n)?.value)
          .filter((v): v is string => !!v);
        if (colorIds.length) setValue('colors', colorIds);

        // Formulaire
        if (res.data.suggestedForm) {
          const formOption = forms.find((f) => f.label.toLowerCase() === res.data.suggestedForm.toLowerCase());
          if (formOption) setValue('form', formOption.value);
        }

        // Checklist
        if (res.data.suggestedChecklist) {
          const checklistOption = checklists.find((c) => c.label.toLowerCase() === res.data.suggestedChecklist.toLowerCase());
          if (checklistOption) setValue('checklist', checklistOption.value);
        }
      }

      // Image générée par IA
      if (imgResult.status === 'fulfilled' && imgResult.value.data.imageUrl) {
        try {
          const imgResp = await fetch(imgResult.value.data.imageUrl);
          const blob = await imgResp.blob();
          const safeName = name.trim().replace(/\s+/g, '-').toLowerCase();
          const file = new File([blob], `${safeName}-ai.jpg`, { type: blob.type || 'image/jpeg' });
          // Mise à jour fonctionnelle : la génération dure plusieurs secondes,
          // `images` peut avoir changé entre-temps (photo ajoutée ou retirée)
          setImages((prev) => [
            ...prev,
            { file, name: file.name } as unknown as PegFile,
          ]);
        } catch {
          // CORS ou réseau — image ignorée silencieusement
        }
      }
    } catch {
      setAiError('Erreur lors de la génération IA. Réessayez.');
    } finally {
      setAiLoading(false);
    }
  };

  const userAuthority: string[] = useSelector(
    (state: RootState) => (state.auth as any)?.user?.user?.authority ?? []
  );
  const canSeeProductRef =
    userAuthority.includes(SUPER_ADMIN) ||
    userAuthority.includes(ADMIN) ||
    userAuthority.includes(PRODUCER);

  const handleBatFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAcceptedBatFile(file.name)) {
      alert(`Format non accepté pour un BAT. Formats possibles : ${BAT_FORMATS_LABEL}.`);
      e.target.value = '';
      return;
    }
    setBatFile({ file, name: file.name } as unknown as PegFile);
  };

  return (
    <>
      {/* ── Header ── */}
      <div style={{ paddingTop: '28px', paddingBottom: '20px', fontFamily: 'Inter, sans-serif' }}>
        <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '11px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '4px' }}>
          Produits
        </p>
        <h2 style={{ color: '#fff', fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>
          {type === 'edit' ? 'Modifier le produit' : 'Nouveau produit'}
        </h2>
      </div>

      {/* ── Step 0 : Infos de base ── */}
      {show(0) && (
      <div style={card}>
        <p style={sectionTitle}>Informations générales</p>
        <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '16px', alignItems: 'start', marginBottom: '16px' }}>
          <div>
            <label style={fieldLabel}>Nom du produit</label>
            <Controller
              name="name"
              control={control}
              render={({ field }) => (
                <Input {...field} type="text" autoComplete="off" placeholder="Donnez un nom au produit" />
              )}
            />
            {errors.name && <p style={fieldError}>{errors.name.message}</p>}

            {/* AI fill button */}
            <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button type="button"
                onClick={handleAiFill}
                disabled={aiLoading}
                style={{
                  display: 'flex', alignItems: 'center', gap: '7px',
                  background: aiLoading ? 'rgba(168,85,247,0.1)' : 'linear-gradient(135deg, rgba(168,85,247,0.2), rgba(99,102,241,0.15))',
                  border: `1px solid ${aiLoading ? 'rgba(168,85,247,0.2)' : 'rgba(168,85,247,0.4)'}`,
                  borderRadius: '9px', padding: '8px 16px',
                  color: aiLoading ? 'rgba(192,132,252,0.5)' : '#c084fc',
                  fontSize: '12.5px', fontWeight: 600, cursor: aiLoading ? 'wait' : 'pointer',
                  fontFamily: 'Inter, sans-serif', transition: 'all 0.2s',
                }}
              >
                <span style={{ fontSize: '14px' }}>{aiLoading ? '⏳' : '✨'}</span>
                {aiLoading ? 'Génération en cours...' : 'Remplir le produit avec l\'IA'}
              </button>
              {aiError && <span style={{ color: '#f87171', fontSize: '11px' }}>{aiError}</span>}
            </div>
          </div>
          <div style={{ paddingTop: '2px' }}>
            <label style={fieldLabel}>Dans le catalogue</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
              <Controller
                name="inCatalogue"
                control={control}
                render={({ field }) => (
                  <Switcher checked={field.value} onChange={(val) => field.onChange(!val)} />
                )}
              />
              <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '12px' }}>
                {watch('inCatalogue') ? 'Visible' : 'Masqué'}
              </span>
            </div>
            {showSuggested && (
              <>
                <label style={{ ...fieldLabel, marginTop: '14px' }}>Suggestion client</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
                  <Controller
                    name="suggested"
                    control={control}
                    render={({ field }) => (
                      <Switcher checked={field.value} onChange={(val) => field.onChange(!val)} />
                    )}
                  />
                  <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '12px' }}>
                    {watch('suggested') ? 'Mis en avant' : 'Non suggéré'}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div>
          <label style={fieldLabel}>Description</label>
          <Controller
            name="description"
            control={control}
            render={({ field }) => (
              <RichTextEditor value={field.value} onChange={(val) => field.onChange(val)} />
            )}
          />
          {errors.description && <p style={fieldError}>{errors.description.message}</p>}
        </div>
      </div>
      )}

      {/* ── Step 0 (suite) : badges affichés côté client ── */}
      {show(0) && badges && setBadges && (
        <ProductBadgesEditor value={badges} onChange={setBadges} library={badgeLibrary} />
      )}

      {/* ── Step 1 : Paliers de prix ── */}
      {show(1) && (<><div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <p style={{ ...sectionTitle, marginBottom: 0 }}>Paliers de prix</p>
          <Controller
            name="pricingMode"
            control={control}
            render={({ field }) => {
              const mode = field.value || 'tiers';
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0', borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.12)' }}>
                  <button
                    type="button"
                    onClick={() => field.onChange('tiers')}
                    style={{
                      padding: '6px 14px',
                      fontSize: '11px',
                      fontWeight: 700,
                      fontFamily: 'Inter, sans-serif',
                      border: 'none',
                      cursor: 'pointer',
                      background: mode === 'tiers' ? 'rgba(47,111,237,0.2)' : 'rgba(255,255,255,0.04)',
                      color: mode === 'tiers' ? '#7eb3ff' : 'rgba(255,255,255,0.4)',
                      borderRight: '1px solid rgba(255,255,255,0.08)',
                      transition: 'all 0.15s',
                    }}
                  >
                    Prix dégressifs
                  </button>
                  <button
                    type="button"
                    onClick={() => field.onChange('packs')}
                    style={{
                      padding: '6px 14px',
                      fontSize: '11px',
                      fontWeight: 700,
                      fontFamily: 'Inter, sans-serif',
                      border: 'none',
                      cursor: 'pointer',
                      background: mode === 'packs' ? 'rgba(168,85,247,0.2)' : 'rgba(255,255,255,0.04)',
                      color: mode === 'packs' ? '#c084fc' : 'rgba(255,255,255,0.4)',
                      borderRight: '1px solid rgba(255,255,255,0.08)',
                      transition: 'all 0.15s',
                    }}
                  >
                    Packs
                  </button>
                  <button
                    type="button"
                    onClick={() => field.onChange('m2')}
                    style={{
                      padding: '6px 14px',
                      fontSize: '11px',
                      fontWeight: 700,
                      fontFamily: 'Inter, sans-serif',
                      border: 'none',
                      cursor: 'pointer',
                      background: mode === 'm2' ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.04)',
                      color: mode === 'm2' ? '#4ade80' : 'rgba(255,255,255,0.4)',
                      transition: 'all 0.15s',
                    }}
                  >
                    Prix au m²
                  </button>
                </div>
              );
            }}
          />
        </div>
        <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: '11px', marginTop: 0, marginBottom: '12px' }}>
          {watch('pricingMode') === 'm2'
            ? 'Le client saisit les dimensions (largeur × hauteur) et le prix est calculé au m²'
            : watch('pricingMode') === 'packs'
            ? 'Lots fixes (ex. cartes par 100, 500, 1 000) : le client choisit UN lot, sans saisir de quantité. Chaque prix est celui du lot entier.'
            : 'Le client choisit sa quantité (par taille) ; le prix à la pièce baisse selon la quantité commandée'}
        </p>
        {/* Garde-fou : prix à la pièce saisis en mode « Packs » (Pack adultes ESDL, 02/12/2026) */}
        {watch('pricingMode') === 'packs' && (() => {
          const mismatch = packTiersMismatch(watch('priceTiers'));
          if (!mismatch) return null;
          return (
            <div role="alert" style={{
              display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
              background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.35)',
              borderRadius: '10px', padding: '10px 12px', marginBottom: '12px',
            }}>
              <p style={{ margin: 0, color: '#fcd34d', fontSize: '12px', lineHeight: 1.5, flex: '1 1 260px' }}>
                <strong>Ces paliers ressemblent à des prix à la pièce</strong> : {mismatch}. En mode Packs, le client ne
                choisit ni sa quantité ni la répartition par taille. Pour un pack par personne (maillot, pack Noël…),
                choisissez « Prix dégressifs ».
              </p>
              <button
                type="button"
                onClick={() => setValue('pricingMode', 'tiers', { shouldDirty: true })}
                style={{
                  padding: '7px 12px', borderRadius: '8px', border: '1px solid rgba(47,111,237,0.45)',
                  background: 'rgba(47,111,237,0.18)', color: '#7eb3ff', fontSize: '12px', fontWeight: 700,
                  cursor: 'pointer', fontFamily: 'Inter, sans-serif', whiteSpace: 'nowrap',
                }}
              >
                Passer en prix dégressifs
              </button>
            </div>
          );
        })()}
        {/* m² pricing fields */}
        {watch('pricingMode') === 'm2' && (
          <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '12px' }}>
            <div>
              <label style={fieldLabel}>Prix par m² (€ HT)</label>
              <Controller
                name="pricePerM2"
                control={control}
                render={({ field }) => (
                  <Input type="number" value={field.value ?? ''} min={0} step={0.01} placeholder="Ex: 12.50"
                    onChange={(e) => field.onChange(e.target.value === '' ? undefined : parseFloat(e.target.value))} />
                )}
              />
            </div>
            <div>
              <label style={fieldLabel}>Surface minimum (m²)</label>
              <Controller
                name="minM2"
                control={control}
                render={({ field }) => (
                  <Input type="number" value={field.value ?? ''} min={0} step={0.1} placeholder="Ex: 0.5"
                    onChange={(e) => field.onChange(e.target.value === '' ? undefined : parseFloat(e.target.value))} />
                )}
              />
              <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: '10px', marginTop: '4px' }}>
                Si la surface calculée est inférieure, le minimum sera appliqué
              </p>
            </div>
          </div>
        )}

        {watch('pricingMode') !== 'm2' && errors.priceTiers && <p style={{ ...fieldError, marginBottom: '10px' }}>{errors.priceTiers.message}</p>}
        {watch('pricingMode') !== 'm2' && (<Controller
          name="priceTiers"
          control={control}
          render={({ field }) => {
            const priceTiers: PriceTier[] = field.value || [];
            return (
              <div>
                {priceTiers.length === 0 ? (
                  <div style={{ color: 'rgba(255,255,255,0.2)', fontSize: '13px', padding: '16px', textAlign: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px dashed rgba(255,255,255,0.08)' }}>
                    Aucun palier — cliquez sur "Ajouter un palier"
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {priceTiers.map((tier, index) => (
                      <div key={index} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '10px', alignItems: 'end', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', padding: '12px 14px', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <div>
                          <label style={fieldLabel}>Prix (€)</label>
                          <Input
                            type="number"
                            value={tier.price}
                            min={0}
                            step={0.01}
                            placeholder="Ex: 10.99"
                            onChange={(e) => {
                              const updated = [...priceTiers];
                              updated[index].price = parseFloat(e.target.value) || 0;
                              field.onChange(updated);
                            }}
                          />
                        </div>
                        <div>
                          <label style={fieldLabel}>Qté minimale</label>
                          <Input
                            type="number"
                            value={tier.minQuantity}
                            min={1}
                            placeholder="Ex: 1"
                            onChange={(e) => {
                              const updated = [...priceTiers];
                              updated[index].minQuantity = parseInt(e.target.value) || 0;
                              field.onChange(updated);
                            }}
                            onBlur={() => {
                              field.onChange([...priceTiers].sort((a, b) => a.minQuantity - b.minQuantity));
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => field.onChange(priceTiers.filter((_, i) => i !== index))}
                          style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', cursor: 'pointer', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <HiOutlineTrash size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const newTier: PriceTier = {
                      minQuantity: priceTiers.length > 0 ? Math.max(...priceTiers.map((t) => t.minQuantity)) + 1 : 1,
                      price: 0,
                    };
                    field.onChange([...priceTiers, newTier].sort((a, b) => a.minQuantity - b.minQuantity));
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '10px', background: 'rgba(47,111,237,0.08)', border: '1px solid rgba(47,111,237,0.2)', borderRadius: '9px', padding: '8px 14px', color: '#6b9eff', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}
                >
                  <HiOutlinePlus size={13} /> Ajouter un palier
                </button>
              </div>
            );
          }}
        />)}
      </div>

      {/* ── Prix catalogue (référence pour % économie) ── */}
      <div style={{ ...card, marginTop: 0 }}>
        <p style={sectionTitle}>Prix catalogue public (référence)</p>
        <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px', marginBottom: '12px', marginTop: 0 }}>
          Si ce produit existe dans le catalogue public à un prix plus élevé, indiquez-le ici. Le client verra le pourcentage économisé.
        </p>
        <div style={{ maxWidth: '280px' }}>
          <label style={fieldLabel}>Prix catalogue HT (€)</label>
          <Controller
            name="catalogPrice"
            control={control}
            render={({ field }) => (
              <Input
                type="number"
                value={field.value ?? ''}
                min={0}
                step={0.01}
                placeholder="Ex: 15.00"
                onChange={(e) => {
                  const val = e.target.value;
                  field.onChange(val === '' ? null : parseFloat(val));
                }}
              />
            )}
          />
        </div>
      </div>

      {/* ── Prix de revient (référence interne admin) ── */}
      <div style={{ ...card, marginTop: 0 }}>
        <p style={sectionTitle}>Prix de revient (référence interne)</p>
        <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: '11px', marginBottom: '12px', marginTop: 0 }}>
          Coût d'achat HT du produit. Visible par l'admin uniquement (jamais par le client). Sert au calcul des marges sur les produits et les commandes.
        </p>
        <Controller
          name="cost"
          control={control}
          render={({ field }) => {
            const cost = typeof field.value === 'number' ? field.value : null;
            const mode = watch('pricingMode') || 'tiers';
            const tiers = watch('priceTiers') || [];
            const sellRef = mode === 'm2' ? (watch('pricePerM2') || 0) : (tiers[0]?.price || 0);
            const margin = cost != null && sellRef > 0 ? sellRef - cost : null;
            const rate = cost != null && sellRef > 0 ? Math.round(((sellRef - cost) / sellRef) * 100) : null;
            return (
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ maxWidth: '280px', flex: '1 1 200px' }}>
                  <label style={fieldLabel}>Prix de revient HT (€)</label>
                  <Input
                    type="number"
                    value={field.value ?? ''}
                    min={0}
                    step={0.01}
                    placeholder="Ex: 6.50"
                    onChange={(e) => {
                      const val = e.target.value;
                      field.onChange(val === '' ? null : parseFloat(val));
                    }}
                  />
                </div>
                {margin != null && (
                  <div style={{
                    background: margin >= 0 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                    border: `1px solid ${margin >= 0 ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                    borderRadius: '10px', padding: '8px 14px',
                  }}>
                    <p style={{ margin: 0, fontSize: '10px', color: 'rgba(255,255,255,0.5)', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Marge unitaire (1er palier)
                    </p>
                    <p style={{ margin: '2px 0 0', fontSize: '15px', fontWeight: 800, color: margin >= 0 ? '#4ade80' : '#f87171' }}>
                      {margin.toFixed(2)} € {rate != null && <span style={{ fontSize: '12px', fontWeight: 600 }}>({rate}%)</span>}
                    </p>
                  </div>
                )}
              </div>
            );
          }}
        />
      </div>
      </>)}

      {/* ── Step 2 : Catégories & Options ── */}
      {show(2) && (<><div style={card}>
        <p style={sectionTitle}>Catégories & clients</p>
        <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' }}>
          <div>
            <label style={fieldLabel}>Catégorie client</label>
            <Controller
              name="customerCategories"
              control={control}
              render={({ field }) => (
                <Select
                  isMulti
                  value={customerCategories.filter((o) => field.value?.includes(o.value))}
                  placeholder="Catégories..."
                  options={customerCategories}
                  onChange={(sel) => field.onChange(sel.map((o) => o.value))}
                />
              )}
            />
          </div>
          <div>
            <label style={fieldLabel}>Catégorie produit</label>
            <Controller
              name="productCategory"
              control={control}
              render={({ field }) => (
                <Select
                  value={categories.find((o) => field.value === o.value) ?? null}
                  placeholder="Catégorie..."
                  options={categories}
                  onChange={(sel) => {
                    const value = sel?.value || '';
                    field.onChange(value);
                    filterSizesListByProductCategory(value);
                    filterColorsListByProductCategory(value);
                  }}
                />
              )}
            />
            {errors.productCategory && (
              <p style={fieldError}>{String(errors.productCategory.message)}</p>
            )}
          </div>
          <div>
            <label style={fieldLabel}>Client(s)</label>
            <Controller
              name="customers"
              control={control}
              render={({ field }) => (
                <Select
                  isMulti
                  value={customers.filter((o) => field.value?.includes(o.value))}
                  placeholder="Clients..."
                  options={customers}
                  onChange={(sel) => field.onChange(sel.map((o) => o.value))}
                />
              )}
            />
          </div>
        </div>
      </div>

      <div style={card}>
        <p style={sectionTitle}>Options produit</p>
        <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '14px' }}>
          <div>
            <label style={fieldLabel}>Tailles</label>
            <Controller
              name="sizes"
              control={control}
              render={({ field }) => {
                // Toute taille rattachée est affichée, même hors de la
                // catégorie : sinon invisible, mais enregistrée et proposée
                // au client (attachedOptions.ts)
                const { options, outside } = withAttachedOutsideCategory(
                  sizes,
                  knownSizes,
                  field.value,
                  'Taille'
                );
                return (
                  <>
                    <Select
                      isMulti
                      value={options.filter((o) => field.value?.includes(o.value))}
                      placeholder="Tailles..."
                      options={options}
                      onChange={(sel) => field.onChange(sel.map((o) => o.value))}
                    />
                    {outside.length > 0 && (
                      <OutsideCategoryNote kind="taille" count={outside.length} />
                    )}
                  </>
                );
              }}
            />
          </div>
          <div>
            <label style={fieldLabel}>Couleurs</label>
            <Controller
              name="colors"
              control={control}
              render={({ field }) => {
                const { options, outside } = withAttachedOutsideCategory(
                  colors,
                  knownColors,
                  field.value,
                  'Couleur'
                );
                return (
                  <>
                    <Select
                      isMulti
                      value={options.filter((o) => field.value?.includes(o.value))}
                      placeholder="Couleurs..."
                      options={options}
                      onChange={(sel) => field.onChange(sel.map((o) => o.value))}
                    />
                    {outside.length > 0 && (
                      <OutsideCategoryNote kind="couleur" count={outside.length} />
                    )}
                  </>
                );
              }}
            />
          </div>
          <div>
            <label style={fieldLabel}>Formulaire</label>
            <Controller
              name="form"
              control={control}
              render={({ field }) => (
                <Select
                  isClearable
                  value={forms.find((o) => field.value === o.value)}
                  placeholder="Formulaire..."
                  options={forms}
                  onChange={(sel) => field.onChange(sel?.value ?? null)}
                />
              )}
            />
          </div>
          <div>
            <label style={fieldLabel}>Checklist</label>
            <Controller
              name="checklist"
              control={control}
              render={({ field }) => (
                <Select
                  isClearable
                  value={checklists.find((o) => field.value === o.value) ?? null}
                  placeholder="Checklist..."
                  options={checklists}
                  onChange={(sel) => field.onChange(sel?.value ?? null)}
                />
              )}
            />
          </div>
        </div>
      </div>

      </>)}

      {/* ── Step 3 : BAT + Ref ── */}
      {show(3) && (<>
      <div style={{ ...card, border: requiresBat ? '1.5px solid rgba(168,85,247,0.3)' : '1.5px solid rgba(255,255,255,0.07)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: requiresBat ? '18px' : '0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: requiresBat ? 'rgba(168,85,247,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${requiresBat ? 'rgba(168,85,247,0.3)' : 'rgba(255,255,255,0.08)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}>
              <MdOutlineVerifiedUser size={18} style={{ color: requiresBat ? '#c084fc' : 'rgba(255,255,255,0.55)' }} />
            </div>
            <div>
              <p style={{ color: requiresBat ? '#c084fc' : 'rgba(255,255,255,0.6)', fontWeight: 700, fontSize: '13px', margin: 0, transition: 'color 0.2s' }}>
                BAT (Bon À Tirer)
              </p>
              <p style={{ color: 'rgba(255,255,255,0.25)', fontSize: '11px', margin: 0 }}>
                Le client doit valider le BAT avant de commander
              </p>
            </div>
          </div>
          <Controller
            name="requiresBat"
            control={control}
            render={({ field }) => (
              <Switcher
                checked={!!field.value}
                onChange={(val) => field.onChange(!val)}
              />
            )}
          />
        </div>

        {requiresBat && (
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '16px' }}>
            <label style={{ ...fieldLabel, color: 'rgba(168,85,247,0.7)' }}>Fichier BAT</label>

            {/* Current BAT — la croix annule un nouvel envoi, sinon retire le BAT
                enregistré (appliqué à l'enregistrement de la fiche) */}
            {(batFile || (currentBatUrl && !batRemoved)) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'rgba(168,85,247,0.06)', border: '1px solid rgba(168,85,247,0.2)', borderRadius: '10px', padding: '10px 14px', marginBottom: '10px' }}>
                <HiOutlineDocumentText size={18} style={{ color: '#c084fc', flexShrink: 0 }} />
                <span style={{ color: '#c084fc', fontSize: '13px', fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {batFile ? batFile.name : 'BAT actuel'}
                </span>
                {currentBatUrl && !batFile && (
                  <a href={currentBatUrl} target="_blank" rel="noreferrer" style={{ color: 'rgba(192,132,252,0.7)', fontSize: '11px', fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' }}>
                    Voir le BAT →
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => (batFile ? setBatFile(null) : setBatRemoved?.(true))}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.55)', display: 'flex', padding: '2px' }}
                  title={batFile ? 'Annuler ce fichier' : 'Supprimer le BAT'}
                  aria-label={batFile ? 'Annuler ce fichier' : 'Supprimer le BAT'}
                >
                  <HiX size={14} />
                </button>
              </div>
            )}
            {currentBatUrl && batRemoved && !batFile && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '10px', padding: '10px 14px', marginBottom: '10px' }}>
                <span style={{ color: '#f87171', fontSize: '12.5px', fontWeight: 600 }}>
                  BAT supprimé à l'enregistrement de la fiche
                </span>
                <button
                  type="button"
                  onClick={() => setBatRemoved?.(false)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.6)', fontSize: '12px', fontWeight: 600, padding: 0 }}
                >
                  Annuler
                </button>
              </div>
            )}

            {/* Upload zone */}
            <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px', background: 'rgba(168,85,247,0.04)', border: '1.5px dashed rgba(168,85,247,0.25)', borderRadius: '12px', padding: '20px', cursor: 'pointer' }}>
              <HiOutlineUpload size={22} style={{ color: 'rgba(192,132,252,0.5)' }} />
              <span style={{ color: 'rgba(192,132,252,0.7)', fontSize: '12px', fontWeight: 600, textAlign: 'center' }}>
                {batFile ? 'Remplacer le fichier' : 'Déposer ou cliquer pour choisir un fichier'}
              </span>
              <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '11px', textAlign: 'center' }}>{BAT_FORMATS_LABEL}</span>
              <input type="file" accept={BAT_ACCEPT} onChange={handleBatFileChange} style={{ display: 'none' }} />
            </label>
          </div>
        )}
      </div>

      {/* ── Section 6 : Référence interne (admin/producteur) ── */}
      {canSeeProductRef && (
        <div style={{ ...card, border: '1.5px solid rgba(251,191,36,0.2)', background: 'linear-gradient(160deg, #1e2a14 0%, #111a0c 100%)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <HiOutlineLockClosed style={{ color: '#fbbf24', flexShrink: 0 }} />
            <span style={{ color: '#fbbf24', fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              Référence produit — Admin &amp; Producteur uniquement
            </span>
          </div>
          <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label style={{ ...fieldLabel, color: 'rgba(251,191,36,0.5)' }}>Référence interne</label>
              <Controller
                name="productRef"
                control={control}
                render={({ field }) => (
                  <Input {...field} value={field.value ?? ''} type="text" autoComplete="off" placeholder="Ex: REF-2024-001" />
                )}
              />
            </div>
            <div>
              <label style={{ ...fieldLabel, color: 'rgba(251,191,36,0.5)' }}>Visible par le client</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px' }}>
                <Controller
                  name="refVisibleToCustomer"
                  control={control}
                  render={({ field }) => (
                    <Switcher checked={!!field.value} onChange={(val) => field.onChange(!val)} />
                  )}
                />
                <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: '12px' }}>
                  Afficher sur la fiche client
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
      </>)}
    </>
  );
};

export default ProductFields;

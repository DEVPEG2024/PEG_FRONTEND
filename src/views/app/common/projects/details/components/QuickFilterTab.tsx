import { labelList } from '../utils';
import { setSelectedTab, useAppDispatch, useAppSelector } from '../store';
import { RootState, useAppSelector as useRootAppSelector } from '@/store';
import { User } from '@/@types/user';
import { hasRole } from '@/utils/permissions';
import { ADMIN, CUSTOMER, SUPER_ADMIN, PRODUCER } from '@/constants/roles.constant';
import useResponsive from '@/utils/hooks/useResponsive';
import { getProjectBat, isBatAwaitingClient, showsBatTab, showsModificationsTab } from '@/utils/projectBat';

const QuickFilterTab = () => {
  const dispatch = useAppDispatch();

  const { selectedTab, project, comments, invoices } = useAppSelector(
    (state) => state.projectDetails.data
  );
  const { user }: { user: User } = useRootAppSelector(
    (state: RootState) => state.auth.user
  );

  // Téléphone : onglet actif à la couleur de l'app (comme les tableaux de bord)
  const { smaller } = useResponsive();
  const phone = smaller.md;

  const handleTabChange = (val: string) => {
    dispatch(setSelectedTab(val));
    // Téléphone : chaque onglet s'ouvre en haut de page — l'en-tête réduit
    // (hors Accueil) laisse alors son contenu visible sans défiler.
    if (phone) window.scrollTo({ top: 0 });
  };

  const isProducer = hasRole(user, [PRODUCER]);
  const isAssignedProducer = isProducer && project?.producer?.documentId && user?.producer?.documentId === project.producer.documentId;
  const tabs = labelList.filter((tab) => {
    if (tab === 'Devis') return hasRole(user, [SUPER_ADMIN, ADMIN, CUSTOMER]);
    if (tab === 'Factures') return hasRole(user, [SUPER_ADMIN, ADMIN, CUSTOMER]);
    if (tab === 'Dépenses') return hasRole(user, [SUPER_ADMIN, ADMIN]);
    if (tab === 'Ventes add.') return hasRole(user, [SUPER_ADMIN, ADMIN]);
    // Master Print (exécutant des projets) : admin seulement
    if (tab === 'Master Print') return hasRole(user, [SUPER_ADMIN, ADMIN]);
    // BAT : aussi sur un projet sans commande (devis, création admin) — règle dans utils/projectBat.ts
    if (tab === 'BAT') return showsBatTab(getProjectBat(project), hasRole(user, [SUPER_ADMIN, ADMIN]));
    // Modifications : seulement quand le client a refusé le BAT déposé
    if (tab === 'Modifications') return showsModificationsTab(getProjectBat(project));
    // Fichiers client : visible pour admin/customer toujours, pour producteur seulement s'il est assigné
    if (tab === 'Fichiers client') return !isProducer || isAssignedProducer;
    // SAV : visible pour admins et clients, ou pour tous quand le projet est en état SAV
    if (tab === 'SAV') return hasRole(user, [SUPER_ADMIN, ADMIN, CUSTOMER]) || project?.state === 'sav';
    return true;
  });

  const getTabCount = (tab: string): number | undefined => {
    switch (tab) {
      case 'Commentaires': return comments?.length;
      case 'Fichiers': return project?.images?.length;
      case 'Checklist': {
        const items = project?.checklistItems ?? [];
        return items.length > 0 ? items.length : undefined;
      }
      case 'BAT': return isBatAwaitingClient(getProjectBat(project)) ? 1 : undefined;
      // Pastille pour l'admin : une demande attend sa nouvelle version
      case 'Modifications': return hasRole(user, [SUPER_ADMIN, ADMIN]) ? 1 : undefined;
      case 'Devis': return project?.devis?.length;
      // Factures affichées (dont celle de la commande, retrouvée par l'article)
      case 'Factures': return invoices?.length;
      case 'SAV': {
        const savTickets = (project as any)?.savTickets ?? [];
        const openCount = savTickets.filter((t: any) => t.status === 'open').length;
        return openCount > 0 ? openCount : undefined;
      }
      default: return undefined;
    }
  };

  return (
    <div className="peg-scroll-x md:flex-wrap" style={{ display: 'flex', gap: '5px' }}>
      {tabs.map((tab, index) => {
        const isActive = selectedTab === tab;
        const count = getTabCount(tab);
        return (
          <button
            key={`${tab}-${index}`}
            className="peg-tap-target"
            onClick={() => handleTabChange(tab)}
            style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '8px 16px',
              borderRadius: '100px',
              border: isActive ? 'none' : '1px solid rgba(255,255,255,0.1)',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              letterSpacing: '0.01em',
              fontFamily: 'Inter, sans-serif',
              transition: 'all 0.15s ease',
              background: isActive
                ? phone ? 'var(--pdm-accent, #c6f432)' : 'linear-gradient(90deg, #2f6fed, #1f4bb6)'
                : 'rgba(255,255,255,0.05)',
              color: isActive ? (phone ? 'var(--pdm-on-accent, #10140a)' : '#fff') : phone ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.5)',
              boxShadow: isActive ? (phone ? '0 4px 14px rgba(var(--pdm-accent-rgb, 198, 244, 50), 0.25)' : '0 3px 12px rgba(47,111,237,0.4)') : 'none',
              ...(phone ? { flexShrink: 0, whiteSpace: 'nowrap' as const, fontWeight: isActive ? 700 : 600 } : null),
            }}
          >
            {tab}
            {count !== undefined && count > 0 && (
              <span style={{
                background: isActive ? (phone ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.25)') : 'rgba(255,255,255,0.08)',
                color: isActive ? (phone ? 'inherit' : '#fff') : 'rgba(255,255,255,0.6)',
                borderRadius: '100px',
                padding: '1px 7px',
                fontSize: '10px',
                fontWeight: 700,
                minWidth: '18px',
                textAlign: 'center',
              }}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default QuickFilterTab;

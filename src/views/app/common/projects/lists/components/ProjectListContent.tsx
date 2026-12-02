import classNames from 'classnames';
import ProjectItem from './ProjectItem';
import { Project } from '@/@types/project';
import { useEffect, useMemo, useState } from 'react';
import { RootState, useAppSelector } from '@/store';
import { hasRole } from '@/utils/permissions';
import { ADMIN, SUPER_ADMIN } from '@/constants/roles.constant';
import { pegBackendFetch } from '@/services/PegBackendClient';
import { apiGetOrderInvoicesForProjects } from '@/services/ProjectServices';
import { groupProjectsByOrder, orderInvoiceByProject, type OrderInvoiceForGroups } from '@/utils/projectOrderGroups';
import OrderGroupCard from './OrderGroupCard';

const statusSections = [
  { key: 'pending',   label: 'En cours',         color: '#6b9eff', bg: 'rgba(47,111,237,0.15)',  border: 'rgba(47,111,237,0.35)' },
  { key: 'pending_paid', label: 'En cours (payé)', color: '#2dd4bf', bg: 'rgba(45,212,191,0.15)', border: 'rgba(45,212,191,0.35)' },
  { key: 'waiting',   label: 'En attente',        color: '#fbbf24', bg: 'rgba(234,179,8,0.15)',   border: 'rgba(234,179,8,0.35)' },
  { key: 'sav',       label: 'SAV',               color: '#fb923c', bg: 'rgba(251,146,60,0.15)',  border: 'rgba(251,146,60,0.35)' },
  { key: 'unpaid',    label: 'Terminé impayé',    color: '#e879f9', bg: 'rgba(232,121,249,0.15)', border: 'rgba(232,121,249,0.35)' },
  { key: 'canceled',  label: 'Annulé',            color: '#f87171', bg: 'rgba(239,68,68,0.15)',   border: 'rgba(239,68,68,0.35)' },
  { key: 'fulfilled', label: 'Terminé',           color: '#4ade80', bg: 'rgba(34,197,94,0.15)',   border: 'rgba(34,197,94,0.35)' },
];

const ProjectListContent = ({
  projects,
  handleDeleteProject,
}: {
  projects: Project[];
  handleDeleteProject?: (project: Project) => void;
}) => {
  const { user } = useAppSelector((state: RootState) => state.auth.user);
  const isAdmin = hasRole(user, [SUPER_ADMIN, ADMIN]);
  const [viewsMap, setViewsMap] = useState<Record<string, string>>({});
  // Factures de commande des projets affichés : regroupement par commande
  const [orderInvoices, setOrderInvoices] = useState<OrderInvoiceForGroups[]>([]);
  const projectIdsKey = projects.map((p) => p.documentId).join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = projectIdsKey ? projectIdsKey.split(',') : [];
    apiGetOrderInvoicesForProjects(ids).then((invoices) => {
      if (!cancelled) setOrderInvoices(invoices);
    });
    return () => {
      cancelled = true;
    };
  }, [projectIdsKey]);
  const invoiceByProject = useMemo(() => orderInvoiceByProject(orderInvoices), [orderInvoices]);

  useEffect(() => {
    if (!isAdmin || projects.length === 0) return;
    const fetchViews = async () => {
      const map: Record<string, string> = {};
      await Promise.all(
        projects.map((p) =>
          pegBackendFetch(`/projects/view/${encodeURIComponent(p.documentId)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (data?.views?.length > 0) {
                map[p.documentId] = data.views[0].last_seen;
              }
            })
            .catch(() => {})
        )
      );
      setViewsMap(map);
    };
    fetchViews();
  }, [isAdmin, projects]);

  // Group projects by status, treating fulfilled with paidPrice < price as 'unpaid'
  const grouped = useMemo(() => {
    const map: Record<string, Project[]> = {};
    statusSections.forEach((s) => (map[s.key] = []));
    projects.forEach((p) => {
      const paid = Number(p.paidPrice) || 0;
      const total = Number(p.price) || 0;
      if (p.state === 'fulfilled' && total > 0 && paid < total) {
        map['unpaid'].push(p);
      } else if (map[p.state]) {
        map[p.state].push(p);
      } else {
        map['pending'].push(p);
      }
    });
    return map;
  }, [projects]);

  return (
    // Hauteur = contenu (pas de `h-full`) : à 100 % de la page, la liste réservait
    // toute la hauteur de l'écran en plus de ses cartes et rejetait la pagination
    // 500 à 700px sous le pied de page, dans un vide.
    <div className={classNames('mt-6 flex flex-col')} style={{ gap: '32px' }}>
      {statusSections.map((section) => {
        const sectionProjects = grouped[section.key];
        if (!sectionProjects || sectionProjects.length === 0) return null;
        return (
          <div key={section.key}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              marginBottom: '14px', paddingBottom: '10px',
              borderBottom: `1px solid ${section.border}`,
            }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: section.color }} />
              <span style={{ color: section.color, fontSize: '14px', fontWeight: 700, fontFamily: 'Inter, sans-serif' }}>
                {section.label}
              </span>
              <span style={{
                background: section.bg, border: `1px solid ${section.border}`,
                color: section.color, borderRadius: '100px', padding: '1px 8px',
                fontSize: '11px', fontWeight: 700,
              }}>
                {sectionProjects.length}
              </span>
            </div>
            {/* Le nombre de colonnes se déduit de la place RÉELLE, pas de la
                largeur de l'écran : `md:grid-cols-2 lg:grid-cols-3` ignorait la
                barre latérale de 290px et donnait, sur iPad, des colonnes de
                199px à une carte dont la photo seule fait 200px — le contenu
                était entièrement rogné. 440px = ce qu'une carte en rangée
                demande (photo 200 + écart 14 + marges 36 + contenu lisible).
                `min(100%, …)` : jamais plus large que le conteneur (téléphone).
                `auto-fill` et non `auto-fit` : une section à une seule carte
                garde une carte de largeur normale, pas une carte pleine page.
                Si une colonne finit malgré tout sous 440px (iPad en portrait :
                413px), la carte s'empile d'elle-même — voir `_cards.css`, qui
                utilise volontairement le MÊME seuil. */}
            <div
              className="grid gap-4"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 440px), 1fr))' }}
            >
              {groupProjectsByOrder(sectionProjects, invoiceByProject).map((entry) =>
                entry.kind === 'order' ? (
                  <OrderGroupCard
                    key={`order-${entry.key}`}
                    invoice={entry.invoice}
                    projects={entry.projects}
                    articles={entry.articles}
                    articleCount={entry.articleCount}
                    progress={entry.progress}
                    showCustomer={isAdmin}
                    handleDeleteProject={handleDeleteProject}
                    viewsMap={viewsMap}
                  />
                ) : (
                  <ProjectItem
                    key={entry.project.documentId}
                    project={entry.project}
                    handleDeleteProject={handleDeleteProject}
                    customerLastSeen={viewsMap[entry.project.documentId]}
                  />
                )
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ProjectListContent;

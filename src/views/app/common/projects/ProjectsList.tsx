import { Container, Loading } from '@/components/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pagination, Select } from '@/components/ui';
import { HiOutlineSearch, HiPlus, HiViewGrid, HiViewList, HiViewBoards, HiOutlineFolder, HiOutlineClock, HiOutlineCheckCircle, HiOutlineXCircle } from 'react-icons/hi';
import { MdAccessTime, MdHourglassEmpty } from 'react-icons/md';
import { toast } from 'react-toastify';

import ProjectListContent from './lists/components/ProjectListContent';
import reducer, {
  deleteProject,
  getProjects,
  updateProject,
  setNewProjectDialog,
  useAppDispatch,
  useAppSelector,
} from './store';
import { injectReducer } from '@/store';
import { User } from '@/@types/user';
import { hasRole } from '@/utils/permissions';
import { ADMIN, SUPER_ADMIN, CUSTOMER, PRODUCER } from '@/constants/roles.constant';
import { Project } from '@/@types/project';
import ModalNewProject from './modals/ModalNewProject';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { fmtPrice, fmtEur } from '@/utils/priceHelpers';
import {
  apiGetProjects,
  apiGetCustomerProjects,
  apiGetProducerProjects,
  GetProjectsResponse,
} from '@/services/ProjectServices';
import { unwrapData } from '@/utils/serviceHelper';
import CatalogueBanner from '@/views/app/common/categories/CatalogueBanner';
import useResponsive from '@/utils/hooks/useResponsive';
import { serverProjectSort } from '@/utils/projectListSort';

injectReducer('projects', reducer);

type PageSelection = {
  value: number;
  label: string;
};

const pageSelections: PageSelection[] = [
  { value: 6,  label: '6 / page' },
  { value: 12, label: '12 / page' },
  { value: 18, label: '18 / page' },
  { value: 24, label: '24 / page' },
  { value: 30, label: '30 / page' },
];

type SortOption = { value: string; label: string };
const sortOptions: SortOption[] = [
  // Par défaut : une nouvelle commande (un projet par article) apparaît en entier en tête
  { value: 'createdAt_desc', label: 'Plus récents' },
  { value: 'endDate_asc',    label: 'Échéance (proche)' },
  { value: 'endDate_desc',   label: 'Échéance (loin)' },
  { value: 'progress_desc',  label: 'Progression ↓' },
  { value: 'progress_asc',   label: 'Progression ↑' },
  { value: 'price_desc',     label: 'Prix ↓' },
  { value: 'price_asc',      label: 'Prix ↑' },
  { value: 'name_asc',       label: 'Nom A-Z' },
];

const statusTabs = [
  { key: 'all',       label: 'Tous',        color: 'rgba(255,255,255,0.6)',  bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.12)' },
  { key: 'pending',   label: 'En cours',    color: '#6b9eff',               bg: 'rgba(47,111,237,0.15)',  border: 'rgba(47,111,237,0.35)'  },
  { key: 'pending_paid', label: 'En cours (payé)', color: '#2dd4bf', bg: 'rgba(45,212,191,0.15)', border: 'rgba(45,212,191,0.35)' },
  { key: 'fulfilled', label: 'Terminé',     color: '#4ade80',               bg: 'rgba(34,197,94,0.15)',   border: 'rgba(34,197,94,0.35)'   },
  { key: 'waiting',   label: 'En attente',  color: '#fbbf24',               bg: 'rgba(234,179,8,0.15)',   border: 'rgba(234,179,8,0.35)'   },
  { key: 'canceled',  label: 'Annulé',      color: '#f87171',               bg: 'rgba(239,68,68,0.15)',   border: 'rgba(239,68,68,0.35)'   },
  { key: 'sav',       label: 'SAV',         color: '#fb923c',               bg: 'rgba(251,146,60,0.15)',  border: 'rgba(251,146,60,0.35)'  },
  { key: 'unpaid',    label: 'Terminé impayé', color: '#e879f9',            bg: 'rgba(232,121,249,0.15)', border: 'rgba(232,121,249,0.35)' },
];

const priorityStyles: Record<string, { label: string; color: string }> = {
  high:   { label: 'Urgent', color: '#f87171' },
  medium: { label: 'Moyen',  color: '#fbbf24' },
  low:    { label: 'Faible', color: '#4ade80' },
};

const statusLabelStyles: Record<string, { label: string; color: string }> = {
  pending:   { label: 'En cours',   color: '#6b9eff' },
  pending_paid: { label: 'En cours (payé)', color: '#2dd4bf' },
  fulfilled: { label: 'Terminé',    color: '#4ade80' },
  waiting:   { label: 'En attente', color: '#fbbf24' },
  canceled:  { label: 'Annulé',     color: '#f87171' },
  sav:       { label: 'SAV',        color: '#fb923c' },
  unpaid:    { label: 'Terminé impayé', color: '#e879f9' },
};

const statusOrder: Record<string, number> = { pending: 0, pending_paid: 1, waiting: 2, sav: 3, fulfilled: 4, canceled: 5, unpaid: 6 };
const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 };

function getProjectProgress(project: Project): number {
  const cl = project.checklistItems ?? [];
  if (cl.length > 0) return Math.round((cl.filter((i) => i.done).length / cl.length) * 100);
  const tasks = project.tasks ?? [];
  if (tasks.length > 0) return Math.round((tasks.filter((t) => t.state === 'fulfilled').length / tasks.length) * 100);
  return 0;
}

/* ═══════════════════════════════════════════════════════════ */
/*  KANBAN BOARD COMPONENT                                    */
/* ═══════════════════════════════════════════════════════════ */

const KANBAN_COL_ORDER_KEY = 'peg:kanbanColOrder'
type ColDef = typeof statusTabs[number]

function KanbanBoard({ projects, statusTabs, priorityStyles, isSuperAdmin, isAdmin, navigate, dispatch, user }: {
  projects: Project[]; statusTabs: ColDef[]; priorityStyles: Record<string, { label: string; color: string }>; isSuperAdmin: boolean; isAdmin: boolean; navigate: any; dispatch: any; user: User
}) {
  // Le glisser-déposer HTML5 n'existe pas au doigt : le tableau kanban reste inchangé à
  // partir de md, en dessous les colonnes sont empilées en liste et le statut se change
  // par menu déroulant (même action que le dépôt sur une colonne).
  const { smaller } = useResponsive()
  const isBoard = !smaller.md
  // Column order (D&D columns)
  const [colOrder, setColOrder] = useState<string[]>(() => {
    const defaults = statusTabs.filter(t => t.key !== 'all').map(t => t.key)
    try {
      const raw = localStorage.getItem(KANBAN_COL_ORDER_KEY)
      if (raw) {
        // Un ordre mémorisé avant l'ajout d'un statut (ex. « En cours (payé) ») ne le contient pas :
        // on garde l'ordre de l'utilisateur et on insère les colonnes manquantes à leur place par défaut.
        const stored = (JSON.parse(raw) as unknown[]).filter((k): k is string => typeof k === 'string' && defaults.includes(k))
        const merged = [...stored]
        defaults.forEach((k, i) => { if (!merged.includes(k)) merged.splice(Math.min(i, merged.length), 0, k) })
        return merged
      }
    } catch { /* localStorage indisponible ou corrompu → ordre par défaut */ }
    return defaults
  })
  const [dragProjectId, setDragProjectId] = useState<string | null>(null)
  const [dragOverCol, setDragOverCol] = useState<string | null>(null)
  const [dragColKey, setDragColKey] = useState<string | null>(null)
  const [dragOverColKey, setDragOverColKey] = useState<string | null>(null)

  const orderedCols = colOrder.map(key => statusTabs.find(t => t.key === key)).filter(Boolean) as ColDef[]

  // Card D&D
  const handleCardDragStart = (projectId: string) => (e: React.DragEvent) => {
    setDragProjectId(projectId); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('type', 'card')
    const el = document.createElement('div'); el.style.opacity = '0'; document.body.appendChild(el); e.dataTransfer.setDragImage(el, 0, 0); setTimeout(() => document.body.removeChild(el), 0)
  }
  const handleColDragOver = (colKey: string) => (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragOverCol !== colKey) setDragOverCol(colKey) }
  const moveProjectToState = async (projectId: string, newState: string) => {
    const project = projects.find(p => p.documentId === projectId)
    if (!project || project.state === newState) return
    // 'unpaid' (« Terminé impayé ») est un filtre calculé côté client, pas une
    // valeur de l'enum Strapi project.state : aucun projet ne peut y être déplacé.
    if (newState === 'unpaid') return
    // 'pending_paid' aligne paidPrice sur price et solde les ventes additionnelles
    // côté serveur : on ne l'applique jamais sur un simple relâchement de sélecteur.
    if (newState === 'pending_paid' &&
        !window.confirm(`Passer « ${project.name} » en « ${statusTabs.find(t => t.key === newState)?.label ?? newState} » ? Le projet et ses ventes additionnelles seront comptabilisés comme encaissés.`)) return
    try {
      await dispatch(updateProject({ documentId: projectId, state: newState } as any))
      toast.success(`Projet déplacé → ${statusTabs.find(t => t.key === newState)?.label ?? newState}`)
      dispatch(getProjects({ user, pagination: { page: 1, pageSize: 30 }, searchTerm: '' }))
    } catch { toast.error('Erreur lors du changement de statut') }
  }
  const handleColDrop = (newState: string) => async (e: React.DragEvent) => {
    e.preventDefault()
    // Column reorder
    if (dragColKey && !dragProjectId) {
      if (dragColKey !== newState) {
        const newOrder = [...colOrder]; const fromIdx = newOrder.indexOf(dragColKey); const toIdx = newOrder.indexOf(newState)
        if (fromIdx !== -1 && toIdx !== -1) { newOrder.splice(fromIdx, 1); newOrder.splice(toIdx, 0, dragColKey); setColOrder(newOrder); localStorage.setItem(KANBAN_COL_ORDER_KEY, JSON.stringify(newOrder)) }
      }
      setDragColKey(null); setDragOverColKey(null); return
    }
    // Card move
    if (!dragProjectId) return
    await moveProjectToState(dragProjectId, newState)
    setDragProjectId(null); setDragOverCol(null)
  }
  const handleDragEnd = () => { setDragProjectId(null); setDragOverCol(null); setDragColKey(null); setDragOverColKey(null) }

  // Column header D&D
  const handleColHeaderDragStart = (colKey: string) => (e: React.DragEvent) => {
    setDragColKey(colKey); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('type', 'column')
    const el = document.createElement('div'); el.style.opacity = '0'; document.body.appendChild(el); e.dataTransfer.setDragImage(el, 0, 0); setTimeout(() => document.body.removeChild(el), 0)
  }

  return (
    <div style={{ overflowX: 'auto', paddingBottom: '20px' }}>
      <div style={{ display: 'flex', flexDirection: isBoard ? 'row' : 'column', gap: '14px', minWidth: isBoard ? 'max-content' : 0 }}>
        {orderedCols.map((col) => {
          const colProjects = col.key === 'unpaid'
            ? projects.filter(p => p.state === 'fulfilled' && (p.paidPrice ?? 0) < (p.price ?? 0))
            : col.key === 'fulfilled'
              ? projects.filter(p => p.state === 'fulfilled' && (p.paidPrice ?? 0) >= (p.price ?? 0))
              : projects.filter(p => p.state === col.key)
          const isCardOver = dragOverCol === col.key && dragProjectId
          const isColDragging = dragColKey === col.key
          const isColOver = dragColKey && !dragProjectId && dragOverCol === col.key && dragColKey !== col.key
          return (
            <div
              key={col.key}
              style={{ width: isBoard ? '280px' : '100%', flexShrink: isBoard ? 0 : 1, opacity: isColDragging ? 0.4 : 1, transition: 'opacity 0.15s' }}
              onDragOver={handleColDragOver(col.key)}
              onDrop={handleColDrop(col.key)}
              onDragLeave={() => { setDragOverCol(null); setDragOverColKey(null) }}
            >
              {/* Column header — draggable only for admin */}
              <div
                draggable={isAdmin && isBoard}
                onDragStart={isAdmin && isBoard ? handleColHeaderDragStart(col.key) : undefined}
                onDragEnd={isAdmin && isBoard ? handleDragEnd : undefined}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '10px 14px', marginBottom: '10px',
                  background: col.bg, border: `1px solid ${isColOver ? '#fff' : isCardOver ? col.color : col.border}`,
                  borderRadius: '12px', cursor: isAdmin && isBoard ? 'grab' : 'default',
                  transition: 'border-color 0.15s, box-shadow 0.15s, transform 0.15s',
                  boxShadow: isCardOver ? `0 0 20px ${col.color}30` : isColOver ? '0 0 20px rgba(255,255,255,0.15)' : 'none',
                  transform: isColOver ? 'scale(1.03)' : 'none',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: col.color }} />
                  <span style={{ color: col.color, fontSize: '13px', fontWeight: 700 }}>{col.label}</span>
                </div>
                <span style={{ background: `${col.color}25`, color: col.color, borderRadius: '100px', padding: '1px 8px', fontSize: '11px', fontWeight: 700 }}>
                  {colProjects.length}
                </span>
              </div>

              {/* Drop zone */}
              <div style={{
                display: 'flex', flexDirection: 'column', gap: '8px',
                minHeight: '80px', padding: '4px', borderRadius: '12px',
                transition: 'background 0.15s',
                background: isCardOver ? `${col.color}08` : 'transparent',
                border: isCardOver ? `1.5px dashed ${col.color}40` : '1.5px dashed transparent',
              }}>
                {colProjects.length === 0 && (
                  <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.15)', fontSize: '12px', borderRadius: '12px' }}>
                    {isCardOver ? 'Déposer ici' : 'Aucun projet'}
                  </div>
                )}
                {colProjects.map((project) => {
                  const progress = getProjectProgress(project); const duration = dayjs(project.endDate).diff(dayjs(), 'day')
                  const pr = priorityStyles[project.priority]; const progressColor = progress > 70 ? '#22c55e' : progress < 40 ? '#ef4444' : '#f59e0b'
                  const isDragging = dragProjectId === project.documentId
                  return (
                    <div key={project.documentId} draggable={isAdmin && isBoard} onDragStart={isAdmin && isBoard ? handleCardDragStart(project.documentId) : undefined} onDragEnd={isAdmin && isBoard ? handleDragEnd : undefined} onClick={() => navigate(`/common/projects/details/${project.documentId}`)}
                      style={{ background: 'linear-gradient(160deg, #16263d 0%, #0f1c2e 100%)', border: '1.5px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '12px 14px', cursor: isAdmin && isBoard ? 'grab' : 'pointer', fontFamily: 'Inter, sans-serif', transition: 'all 0.15s', opacity: isDragging ? 0.4 : 1, transform: isDragging ? 'scale(0.95)' : 'none' }}
                      onMouseEnter={(e) => { if (!isDragging) { e.currentTarget.style.borderColor = `${col.color}40`; e.currentTarget.style.transform = 'translateY(-1px)' } }}
                      onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.07)'; e.currentTarget.style.transform = isDragging ? 'scale(0.95)' : 'none' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '6px', marginBottom: '8px' }}>
                        <span style={{ color: '#fff', fontSize: '13px', fontWeight: 700, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{project.name}</span>
                        {pr && <span style={{ color: pr.color, fontSize: '9px', fontWeight: 700, background: `${pr.color}20`, border: `1px solid ${pr.color}40`, borderRadius: '4px', padding: '1px 5px', whiteSpace: 'nowrap', flexShrink: 0 }}>{pr.label}</span>}
                      </div>
                      <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: '11px', marginBottom: '8px' }}>{project.customer?.name ?? '—'}{project.producer?.name && <span style={{ color: 'rgba(255,255,255,0.25)' }}> · {project.producer.name}</span>}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}><div style={{ flex: 1, height: '3px', background: 'rgba(255,255,255,0.06)', borderRadius: '100px', overflow: 'hidden' }}><div style={{ height: '100%', width: `${progress}%`, background: progressColor, borderRadius: '100px' }} /></div><span style={{ color: 'rgba(255,255,255,0.45)', fontSize: '10px', fontWeight: 600 }}>{progress}%</span></div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: duration < 0 ? '#f87171' : 'rgba(255,255,255,0.35)', fontSize: '10px', fontWeight: 600 }}><MdAccessTime size={10} />{dayjs(project.endDate).format('DD/MM')}{duration < 0 && <span style={{ color: '#f87171' }}> Dépassé</span>}</span>{isSuperAdmin && <span style={{ color: '#6b9eff', fontSize: '11px', fontWeight: 700 }}>{fmtEur(project.price ?? 0)}</span>}</div>
                      {!isBoard && isAdmin && (
                        <select
                          value={project.state}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => { e.stopPropagation(); moveProjectToState(project.documentId, e.target.value) }}
                          style={{ width: '100%', marginTop: '10px', minHeight: 'var(--peg-tap)', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', color: '#fff', padding: '8px 10px', fontFamily: 'Inter, sans-serif' }}
                        >
                          {orderedCols.filter((c) => c.key !== 'unpaid').map((c) => (
                            <option key={c.key} value={c.key} style={{ color: '#111' }}>{c.label}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const ProjectsList = () => {
  const { user }: { user: User } = useAppSelector((state) => state.auth.user);
  const isAdminOrSuperAdmin = hasRole(user, [SUPER_ADMIN, ADMIN]);
  const isSuperAdmin = hasRole(user, [SUPER_ADMIN]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSelections[4].value);
  const [searchTerm, setSearchTerm] = useState('');
  const [customersSelected, setCustomersSelected] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('createdAt_desc');
  const [viewMode, setViewMode] = useState<'cards' | 'table' | 'kanban'>('cards');
  const [tableSort, setTableSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: '', dir: 'asc' });
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { smaller } = useResponsive();

  const { total, projects, loading, newProjectDialog } = useAppSelector(
    (state) => state.projects.data
  );

  // Status counts — separate lightweight queries per status
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    const fetchCounts = async () => {
      const statuses = ['pending', 'pending_paid', 'fulfilled', 'waiting', 'canceled', 'unpaid'];
      const results: Record<string, number> = {};

      const fetchForStatus = async (s: string) => {
        try {
          let res: { projects_connection: GetProjectsResponse };
          if (hasRole(user, [SUPER_ADMIN, ADMIN])) {
            res = await unwrapData(apiGetProjects({ pagination: { page: 1, pageSize: 1 }, searchTerm: '', statusFilter: s }));
          } else if (hasRole(user, [CUSTOMER]) && user.customer?.documentId) {
            res = await unwrapData(apiGetCustomerProjects({ customerDocumentId: user.customer.documentId, pagination: { page: 1, pageSize: 1 }, searchTerm: '', statusFilter: s }));
          } else if (hasRole(user, [PRODUCER]) && user.producer?.documentId) {
            res = await unwrapData(apiGetProducerProjects({ producerDocumentId: user.producer.documentId, pagination: { page: 1, pageSize: 1 }, searchTerm: '', statusFilter: s }));
          } else {
            return;
          }
          results[s] = res.projects_connection.pageInfo.total;
        } catch { /* ignore */ }
      };

      await Promise.all(statuses.map(fetchForStatus));
      // Count "unpaid": fulfilled projects where paidPrice < price
      try {
        let res: { projects_connection: GetProjectsResponse };
        if (hasRole(user, [SUPER_ADMIN, ADMIN])) {
          res = await unwrapData(apiGetProjects({ pagination: { page: 1, pageSize: 1000 }, searchTerm: '', statusFilter: 'fulfilled' }));
        } else if (hasRole(user, [CUSTOMER]) && user.customer?.documentId) {
          res = await unwrapData(apiGetCustomerProjects({ customerDocumentId: user.customer.documentId, pagination: { page: 1, pageSize: 1000 }, searchTerm: '', statusFilter: 'fulfilled' }));
        } else if (hasRole(user, [PRODUCER]) && user.producer?.documentId) {
          res = await unwrapData(apiGetProducerProjects({ producerDocumentId: user.producer.documentId, pagination: { page: 1, pageSize: 1000 }, searchTerm: '', statusFilter: 'fulfilled' }));
        } else {
          res = { projects_connection: { nodes: [], pageInfo: { total: 0, page: 1, pageSize: 1000, pageCount: 0 } } };
        }
        const unpaidCount = (res.projects_connection.nodes || []).filter(
          (p: Project) => (p.paidPrice ?? 0) < (p.price ?? 0)
        ).length;
        results['unpaid'] = unpaidCount;
        // Subtract unpaid from fulfilled count
        results['fulfilled'] = (results['fulfilled'] ?? 0) - unpaidCount;
      } catch { /* ignore */ }
      results['all'] = (results['pending'] ?? 0) + (results['pending_paid'] ?? 0) + (results['fulfilled'] ?? 0) + (results['waiting'] ?? 0) + (results['canceled'] ?? 0) + (results['unpaid'] ?? 0);
      setStatusCounts(results);
    };
    fetchCounts();
  }, [projects]); // re-fetch when projects list changes

  const customerOptions = Array.from(
    projects
      .reduce((map, { customer }) => {
        if (customer && !map.has(customer.documentId)) {
          map.set(customer.documentId, { value: customer.documentId, label: customer.name });
        }
        return map;
      }, new Map<string, { value: string; label: string }>())
      .values()
  );

  // Tri serveur = tri affiché : sans lui, la page 1 recevait 30 projets au
  // hasard et des projets d'une même commande partaient en page 2.
  const tableSorted = viewMode === 'table' && tableSort.key !== '';
  const serverSortField = tableSorted ? tableSort.key : sortBy.split('_')[0];
  const serverSortDir = tableSorted ? tableSort.dir : sortBy.split('_')[1];

  useEffect(() => {
    dispatch(getProjects({
      user,
      pagination: { page: currentPage, pageSize: statusFilter === 'unpaid' ? 1000 : pageSize },
      searchTerm,
      statusFilter: statusFilter === 'all' ? undefined : statusFilter === 'unpaid' ? 'fulfilled' : statusFilter,
      sort: serverProjectSort(serverSortField, serverSortDir),
    }));
  }, [dispatch, user, currentPage, pageSize, searchTerm, statusFilter, serverSortField, serverSortDir]);

  const handleSearch = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const handleFilterByCustomers = (ids: string[]) => {
    setCustomersSelected(ids);
    setCurrentPage(1);
  };

  const handleDeleteProject = (project: Project) => {
    dispatch(deleteProject(project.documentId));
  };

  // Client-side filtering (customer) + sorting
  const filteredAndSortedProjects = useMemo(() => {
    let result = projects.filter(
      (p) => customersSelected.length === 0 || customersSelected.includes(p.customer?.documentId || '')
    );

    // Filter unpaid: fulfilled but paidPrice < price
    if (statusFilter === 'unpaid') {
      result = result.filter((p) => (p.paidPrice ?? 0) < (p.price ?? 0));
    }
    // Exclude unpaid from "Terminé" tab
    if (statusFilter === 'fulfilled') {
      result = result.filter((p) => (p.paidPrice ?? 0) >= (p.price ?? 0));
    }

    // Sort — use tableSort when in table mode, otherwise use dropdown sortBy
    const useTable = viewMode === 'table' && tableSort.key !== '';
    const field = useTable ? tableSort.key : sortBy.split('_')[0];
    const dir = useTable ? tableSort.dir : sortBy.split('_')[1];

    result = [...result].sort((a, b) => {
      let cmp = 0;
      switch (field) {
        case 'endDate':
          cmp = new Date(a.endDate).getTime() - new Date(b.endDate).getTime();
          break;
        case 'progress':
          cmp = getProjectProgress(a) - getProjectProgress(b);
          break;
        case 'price':
          cmp = (a.price ?? 0) - (b.price ?? 0);
          break;
        case 'name':
          cmp = (a.name ?? '').localeCompare(b.name ?? '');
          break;
        case 'client':
          cmp = (a.customer?.name ?? '').localeCompare(b.customer?.name ?? '');
          break;
        case 'status':
          cmp = (statusOrder[a.state] ?? 99) - (statusOrder[b.state] ?? 99);
          break;
        case 'priority':
          cmp = (priorityOrder[a.priority] ?? 99) - (priorityOrder[b.priority] ?? 99);
          break;
        case 'commission':
          cmp = (a.producerPrice ?? 0) - (b.producerPrice ?? 0);
          break;
        // 'createdAt' : ordre du serveur conservé (tri stable, utils/projectListSort)
      }
      return dir === 'desc' ? -cmp : cmp;
    });

    return result;
  }, [projects, customersSelected, sortBy, viewMode, tableSort, statusFilter]);

  return (
    <Container className="h-full" style={{ fontFamily: 'Inter, sans-serif' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        gap: 'var(--peg-gap-16)', paddingTop: 'var(--peg-pad-24)', paddingBottom: 'var(--peg-pad-24)', flexWrap: 'wrap',
      }}>
        <div>
          <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '11px', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '4px' }}>
            Gestion
          </p>
          <h2 style={{ color: '#fff', fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em', margin: 0 }}>
            Projets{' '}
            <span style={{ color: 'rgba(255,255,255,0.25)', fontSize: '16px', fontWeight: 500 }}>
              ({statusCounts['all'] ?? total})
            </span>
          </h2>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* View toggle */}
          <div style={{ display: 'flex', background: 'rgba(255,255,255,0.06)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.1)' }}>
            {([
              { mode: 'cards' as const, icon: <HiViewGrid size={16} />, radius: '10px 0 0 10px' },
              { mode: 'table' as const, icon: <HiViewList size={16} />, radius: '0' },
              { mode: 'kanban' as const, icon: <HiViewBoards size={16} />, radius: '0 10px 10px 0' },
            ]).map(({ mode, icon, radius }) => (
              <button key={mode} className={viewMode === mode ? 'peg-tap-target peg-view-toggle is-active' : 'peg-tap-target peg-view-toggle'} onClick={() => setViewMode(mode)} title={mode === 'kanban' ? 'Vue Kanban' : mode === 'table' ? 'Vue tableau' : 'Vue cartes'}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', border: 'none', cursor: 'pointer', borderRadius: radius, background: viewMode === mode ? 'rgba(47,111,237,0.25)' : 'transparent', color: viewMode === mode ? '#6b9eff' : 'rgba(255,255,255,0.35)' }}
              >{icon}</button>
            ))}
          </div>
          {isAdminOrSuperAdmin && (
            <button
              className="peg-tap-target"
              onClick={() => dispatch(setNewProjectDialog(true))}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                background: 'linear-gradient(90deg, #2f6fed, #1f4bb6)',
                border: 'none', borderRadius: '10px',
                padding: '10px 18px',
                color: '#fff', fontSize: '13px', fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(47,111,237,0.4)',
                fontFamily: 'Inter, sans-serif',
              }}
            >
              <HiPlus size={16} /> Nouveau projet
            </button>
          )}
        </div>
      </div>

      {/* Filtres */}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {/* Recherche */}
        <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
          <HiOutlineSearch size={15} style={{
            position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)',
            color: 'rgba(255,255,255,0.55)', pointerEvents: 'none',
          }} />
          <input
            type="text"
            enterKeyHint="search" placeholder="Rechercher un projet…"
            value={searchTerm}
            onChange={(e) => handleSearch(e.target.value)}
            style={{
              width: '100%',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.09)',
              borderRadius: '10px',
              padding: '10px 14px 10px 36px',
              color: '#fff',
              fontSize: '13px',
              fontFamily: 'Inter, sans-serif',
              outline: 'none',
              boxSizing: 'border-box',
            }}
            onFocus={(e) => { e.target.style.borderColor = 'rgba(47,111,237,0.5)'; }}
            onBlur={(e) => { e.target.style.borderColor = 'rgba(255,255,255,0.09)'; }}
          />
        </div>
        {/* Filtre client — pas pour un client : il n'y verrait que lui-même */}
        {!hasRole(user, [CUSTOMER]) && (
          <div style={{ flex: 1, minWidth: '180px' }}>
            <Select
              isMulti
              size="md"
              placeholder="Filtrer par client"
              isSearchable
              options={customerOptions}
              onChange={(selected) => handleFilterByCustomers(selected.map((c) => c.value))}
            />
          </div>
        )}
        {/* Sort */}
        <div style={{ minWidth: '180px' }}>
          <Select
            size="md"
            isSearchable={false}
            value={sortOptions.find((o) => o.value === sortBy)}
            options={sortOptions}
            onChange={(selected) => selected && setSortBy((selected as SortOption).value)}
          />
        </div>
      </div>

      {/* Status tabs with real counts */}
      <div className="peg-scroll-x" style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: smaller.md ? 'nowrap' : 'wrap' }}>
        {statusTabs.map((tab) => {
          const active = statusFilter === tab.key;
          const count = statusCounts[tab.key];
          return (
            <button
              key={tab.key}
              className="peg-tap-target"
              onClick={() => { setStatusFilter(tab.key); setCurrentPage(1); }}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                background: active ? tab.bg : 'transparent',
                border: `1.5px solid ${active ? tab.border : 'rgba(255,255,255,0.08)'}`,
                borderRadius: '100px',
                padding: '6px 14px',
                color: active ? tab.color : 'rgba(255,255,255,0.35)',
                fontSize: '12px', fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                fontFamily: 'Inter, sans-serif',
                transition: 'all 0.15s ease',
              }}
            >
              {tab.label}
              {count !== undefined && (
                <span style={{
                  background: active ? tab.border : 'rgba(255,255,255,0.08)',
                  color: active ? tab.color : 'rgba(255,255,255,0.55)',
                  borderRadius: '100px', padding: '1px 7px',
                  fontSize: '10px', fontWeight: 700,
                }}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Bannière */}
      <div style={{ paddingBottom: 'var(--peg-pad-24)' }}>
        <CatalogueBanner bannerName="Bannière projets" aspect="3.4 / 1" minHeight="220px" maxHeight="380px" />
      </div>

      {/* Aperçu — cartes de synthèse par statut (sous la bannière). Masquées sur
          téléphone : elles répètent les compteurs des onglets ci-dessus et
          repoussaient la liste des projets de ~800px. */}
      <div className="peg-hide-mobile" style={{ marginBottom: 'var(--peg-pad-24)' }}>
        <div style={{ display: 'flex', gap: 'var(--peg-gap-12)', flexWrap: 'wrap' }}>
          {([
            { key: 'all',       label: 'Total projets', sub: 'Tous statuts confondus', color: '#a78bfa', bg: 'rgba(167,139,250,0.15)', icon: <HiOutlineFolder size={20} /> },
            { key: 'pending',   label: 'En cours',      sub: 'Projets actifs',         color: '#6b9eff', bg: 'rgba(47,111,237,0.15)',  icon: <HiOutlineClock size={20} /> },
            { key: 'pending_paid', label: 'En cours (payé)', sub: 'Réglés, en production', color: '#2dd4bf', bg: 'rgba(45,212,191,0.15)', icon: <HiOutlineCheckCircle size={20} /> },
            { key: 'waiting',   label: 'En attente',    sub: 'En attente de retour',   color: '#fbbf24', bg: 'rgba(234,179,8,0.15)',   icon: <MdHourglassEmpty size={20} /> },
            { key: 'fulfilled', label: 'Terminés',      sub: 'Projets livrés',         color: '#4ade80', bg: 'rgba(34,197,94,0.15)',   icon: <HiOutlineCheckCircle size={20} /> },
            { key: 'canceled',  label: 'Annulés',       sub: 'Projets annulés',        color: '#f87171', bg: 'rgba(239,68,68,0.15)',   icon: <HiOutlineXCircle size={20} /> },
          ]).map((card) => (
            <div key={card.key} style={{
              flex: '1 1 180px', minWidth: '180px',
              display: 'flex', alignItems: 'center', gap: '14px',
              background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: '16px', padding: '18px 20px',
            }}>
              <div style={{
                width: '44px', height: '44px', borderRadius: '12px', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: card.bg, color: card.color,
              }}>
                {card.icon}
              </div>
              <div>
                <p style={{ margin: 0, color: 'rgba(255,255,255,0.55)', fontSize: '12.5px', fontWeight: 600 }}>{card.label}</p>
                <p style={{ margin: '2px 0', color: '#fff', fontSize: '26px', fontWeight: 800, lineHeight: 1.1 }}>{statusCounts[card.key] ?? 0}</p>
                <p style={{ margin: 0, color: 'rgba(255,255,255,0.35)', fontSize: '11.5px' }}>{card.sub}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <Loading loading={loading}>
        {viewMode === 'kanban' ? (
          /* ═══ KANBAN VIEW with D&D ═══ */
          <KanbanBoard
            projects={filteredAndSortedProjects}
            statusTabs={statusTabs}
            priorityStyles={priorityStyles}
            isSuperAdmin={isSuperAdmin}
            isAdmin={isAdminOrSuperAdmin}
            navigate={navigate}
            dispatch={dispatch}
            user={user}
          />
        ) : viewMode === 'cards' ? (
          <ProjectListContent
            projects={filteredAndSortedProjects}
            handleDeleteProject={handleDeleteProject}
          />
        ) : (
          /* Table view */
          <div style={{
            background: 'linear-gradient(160deg, #16263d 0%, #0f1c2e 100%)',
            borderRadius: '16px',
            border: '1px solid rgba(255,255,255,0.07)',
            overflow: 'hidden',
          }}>
            <div className="peg-table-wrap">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                  {([
                    { label: 'Projet', key: 'name', defaultDir: 'asc' as const },
                    { label: 'Client', key: 'client', defaultDir: 'asc' as const },
                    { label: 'Statut', key: 'status', defaultDir: 'asc' as const },
                    ...(isAdminOrSuperAdmin ? [{ label: 'Priorité', key: 'priority', defaultDir: 'asc' as const }] : []),
                    { label: 'Progression', key: 'progress', defaultDir: 'desc' as const },
                    { label: 'Échéance', key: 'endDate', defaultDir: 'asc' as const },
                    ...(isSuperAdmin ? [{ label: 'Prix', key: 'price', defaultDir: 'desc' as const }] : []),
                    ...(hasRole(user, [PRODUCER]) ? [{ label: 'Commission', key: 'commission', defaultDir: 'desc' as const }] : []),
                  ]).map((col) => {
                    const isActive = tableSort.key === col.key;
                    return (
                      <th
                        key={col.key}
                        onClick={() => setTableSort(prev =>
                          prev.key === col.key
                            ? { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                            : { key: col.key, dir: col.defaultDir }
                        )}
                        style={{
                          padding: '12px 14px', textAlign: 'left',
                          color: isActive ? '#6b9eff' : 'rgba(255,255,255,0.35)',
                          fontSize: '11px', fontWeight: 700,
                          letterSpacing: '0.05em', textTransform: 'uppercase',
                          cursor: 'pointer', userSelect: 'none',
                          transition: 'color 0.15s',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {col.label}
                          <span style={{ fontSize: '10px', opacity: isActive ? 1 : 0.3 }}>
                            {isActive ? (tableSort.dir === 'asc' ? '▲' : '▼') : '▲'}
                          </span>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedProjects.map((project) => {
                  const progress = getProjectProgress(project);
                  const duration = dayjs(project.endDate).diff(dayjs(), 'day');
                  const st = statusLabelStyles[project.state] ?? statusLabelStyles.pending;
                  const pr = priorityStyles[project.priority];
                  const progressColor = progress > 70 ? '#22c55e' : progress < 40 ? '#ef4444' : '#f59e0b';

                  return (
                    <tr
                      key={project.documentId}
                      onClick={() => navigate(`/common/projects/details/${project.documentId}`)}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        cursor: 'pointer',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.03)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Nom */}
                      <td style={{ padding: '12px 14px', color: '#fff', fontWeight: 600, maxWidth: '250px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {project.name}
                      </td>
                      {/* Client */}
                      <td style={{ padding: '12px 14px', color: 'rgba(255,255,255,0.6)' }}>
                        {project.customer?.name ?? '—'}
                      </td>
                      {/* Statut */}
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          background: `${st.color}20`, border: `1px solid ${st.color}50`,
                          borderRadius: '100px', padding: '3px 10px',
                          color: st.color, fontSize: '11px', fontWeight: 700,
                        }}>
                          {st.label}
                        </span>
                      </td>
                      {/* Priorité — admin only */}
                      {isAdminOrSuperAdmin && (
                        <td style={{ padding: '12px 14px' }}>
                          {pr ? (
                            <span style={{
                              color: pr.color, fontSize: '11px', fontWeight: 700,
                            }}>
                              {pr.label}
                            </span>
                          ) : '—'}
                        </td>
                      )}
                      {/* Progression */}
                      <td style={{ padding: '12px 14px', minWidth: '120px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ flex: 1, height: '4px', background: 'rgba(255,255,255,0.07)', borderRadius: '100px', overflow: 'hidden' }}>
                            <div style={{
                              height: '100%', width: `${progress}%`,
                              background: progressColor, borderRadius: '100px',
                              transition: 'width 0.3s',
                            }} />
                          </div>
                          <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: '11px', fontWeight: 600, minWidth: '30px', textAlign: 'right' }}>
                            {progress}%
                          </span>
                        </div>
                      </td>
                      {/* Échéance */}
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <MdAccessTime size={12} style={{ color: duration < 0 ? '#f87171' : 'rgba(255,255,255,0.35)', flexShrink: 0 }} />
                          <span style={{ color: duration < 0 ? '#f87171' : 'rgba(255,255,255,0.5)', fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {dayjs(project.endDate).format('DD/MM/YY')}
                            <span style={{ marginLeft: '6px', fontSize: '10px', opacity: 0.7 }}>
                              {duration > 0 ? `(${duration}j)` : duration === 0 ? '(Auj.)' : '(Dépassé)'}
                            </span>
                          </span>
                        </div>
                      </td>
                      {/* Prix (SuperAdmin) */}
                      {isSuperAdmin && (
                        <td style={{ padding: '12px 14px', color: '#6b9eff', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {fmtPrice(project.price ?? 0)}
                        </td>
                      )}
                      {/* Commission (Producer) */}
                      {hasRole(user, [PRODUCER]) && (
                        <td style={{ padding: '12px 14px', color: '#a78bfa', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {fmtPrice(project.producerPrice ?? 0)}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredAndSortedProjects.length === 0 && !loading && (
                  <tr>
                    <td colSpan={10} style={{ padding: '40px', textAlign: 'center', color: 'rgba(255,255,255,0.55)', fontSize: '14px' }}>
                      Aucun projet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </Loading>

      {/* Pagination */}
      <div style={{
        display: 'flex', justifyContent: 'flex-end', alignItems: 'center',
        gap: '12px', marginTop: '32px', paddingBottom: '32px', flexWrap: 'wrap',
      }}>
        <Pagination
          total={total}
          currentPage={currentPage}
          pageSize={pageSize}
          onChange={(page) => setCurrentPage(page)}
        />
        <div style={{ minWidth: '120px' }}>
          <Select
            size="sm"
            isSearchable={false}
            defaultValue={pageSelections[4]}
            options={pageSelections}
            onChange={(selected) => selected && setPageSize((selected as PageSelection).value)}
          />
        </div>
      </div>

      {newProjectDialog && <ModalNewProject />}
    </Container>
  );
};

export default ProjectsList;

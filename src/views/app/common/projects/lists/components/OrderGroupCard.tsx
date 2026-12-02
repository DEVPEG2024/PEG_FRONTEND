import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HiChevronDown, HiChevronRight, HiOutlineShoppingBag } from 'react-icons/hi';
import { Project } from '@/@types/project';
import ProjectItem from './ProjectItem';
import ProgressionBar from './ProgressionBar';
import usePriceView from '@/utils/hooks/usePriceView';
import { orderPaymentLabel, type OrderArticle, type OrderInvoiceForGroups } from '@/utils/projectOrderGroups';

/**
 * Projets d'une même commande regroupés comme leur facture (03/12/2026).
 * Replié : une ligne par article ; déplié : les fiches projet habituelles.
 */
const OrderGroupCard = ({
  invoice,
  projects,
  articles,
  articleCount,
  progress,
  showCustomer,
  handleDeleteProject,
  viewsMap,
}: {
  invoice: OrderInvoiceForGroups;
  projects: Project[];
  articles: OrderArticle[];
  articleCount: number;
  progress: number;
  showCustomer: boolean;
  handleDeleteProject?: (project: Project) => void;
  viewsMap: Record<string, string>;
}) => {
  const navigate = useNavigate();
  const pv = usePriceView();
  const [expanded, setExpanded] = useState(false);
  const payment = orderPaymentLabel(invoice);
  const total = articles.reduce((s, a) => s + a.price, 0);
  const customerName = projects[0]?.customer?.name;
  const elsewhere = articleCount - projects.length;

  return (
    <div
      style={{
        gridColumn: '1 / -1',
        background: 'linear-gradient(160deg, #16263d 0%, #0f1c2e 100%)',
        border: '1.5px solid rgba(107,158,255,0.22)',
        borderRadius: '16px',
        padding: '16px 18px',
        fontFamily: 'Inter, sans-serif',
      }}
    >
      {/* En-tête : la commande, comme sa facture */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <span style={{
            width: '34px', height: '34px', borderRadius: '10px', flexShrink: 0,
            background: 'rgba(107,158,255,0.12)', border: '1px solid rgba(107,158,255,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b9eff',
          }}>
            <HiOutlineShoppingBag size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, color: '#fff', fontSize: '15px', fontWeight: 800, letterSpacing: '-0.01em' }}>
              Commande {invoice.name || ''}
              {showCustomer && customerName ? <span style={{ color: 'rgba(255,255,255,0.55)', fontWeight: 600 }}> · {customerName}</span> : null}
            </p>
            <p style={{ margin: '2px 0 0', color: 'rgba(160,185,220,0.75)', fontSize: '12px' }}>
              {articleCount} articles
              {elsewhere > 0 && ` · ${projects.length} dans cette liste`}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ color: '#fff', fontSize: '15px', fontWeight: 800 }}>{pv.fmt(total)}</span>
          <span style={{
            borderRadius: '100px', padding: '3px 10px', fontSize: '11px', fontWeight: 700,
            background: payment.paid ? 'rgba(34,197,94,0.15)' : 'rgba(251,191,36,0.12)',
            border: `1px solid ${payment.paid ? 'rgba(34,197,94,0.4)' : 'rgba(251,191,36,0.4)'}`,
            color: payment.paid ? '#4ade80' : '#fbbf24',
          }}>
            {payment.label}
          </span>
        </div>
      </div>

      <div style={{ margin: '12px 0 10px' }}>
        <ProgressionBar progression={progress} />
      </div>

      {expanded ? (
        <div
          className="grid gap-4"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 440px), 1fr))', marginTop: '6px' }}
        >
          {projects.map((project) => (
            <ProjectItem
              key={project.documentId}
              project={project}
              handleDeleteProject={handleDeleteProject}
              customerLastSeen={viewsMap[project.documentId]}
            />
          ))}
        </div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
          {articles.map((a) => (
            <li key={a.projectDocumentId}>
              <button
                type="button"
                className="peg-tap-target"
                onClick={() => navigate(`/common/projects/details/${a.projectDocumentId}`)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '10px',
                  padding: '8px 10px', borderRadius: '10px', border: 'none', cursor: 'pointer',
                  background: 'rgba(255,255,255,0.03)', textAlign: 'left', fontFamily: 'inherit',
                }}
              >
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ color: 'rgba(255,255,255,0.9)', fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {a.label}
                  </span>
                  {a.details && (
                    <span style={{ color: 'rgba(160,185,220,0.6)', fontSize: '11.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {a.details}
                    </span>
                  )}
                </span>
                <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: '12.5px', fontWeight: 700, flexShrink: 0 }}>{pv.fmt(a.price)}</span>
                <HiChevronRight size={16} style={{ color: 'rgba(255,255,255,0.35)', flexShrink: 0 }} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        style={{
          marginTop: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px',
          background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer',
          color: '#6b9eff', fontSize: '12px', fontWeight: 700, fontFamily: 'inherit',
        }}
      >
        <HiChevronDown size={14} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
        {expanded ? 'Replier' : `Voir les ${projects.length} fiches projet`}
      </button>
    </div>
  );
};

export default OrderGroupCard;

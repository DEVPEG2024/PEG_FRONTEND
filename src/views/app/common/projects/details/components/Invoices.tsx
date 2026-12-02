import { lazy, Suspense, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import Container from '@/components/shared/Container';
import { HiBan, HiCheck, HiPencil, HiPrinter, HiUpload, HiDocumentText, HiTrash } from 'react-icons/hi';
import DetailsRight from './DetailsRight';
import { User } from '@/@types/user';
import { RootState, useAppDispatch } from '@/store';
import {
  addInvoice,
  deleteProjectInvoice,
  setEditProjectInvoiceDialog,
  setPrintProjectInvoiceDialog,
  setSelectedProjectInvoice,
  updateProjectInvoice,
  useAppSelector,
} from '../store';
import Empty from '@/components/shared/Empty';
import { GoTasklist } from 'react-icons/go';
import dayjs from 'dayjs';
import { Invoice } from '@/@types/invoice';
import { Customer } from '@/@types/customer';
import { hasRole } from '@/utils/permissions';
import { ADMIN, SUPER_ADMIN } from '@/constants/roles.constant';
import ModalInvoiceEditor, {
  InvoiceDraft,
  invoiceSaveError,
  toInvoiceCreate,
  toInvoiceUpdate,
} from '@/views/app/common/invoices/modals/ModalInvoiceEditor';
const ModalPrintInvoice = lazy(() => import('@/views/app/common/invoices/modals/ModalPrintInvoice'));
import { stateData } from '@/views/app/common/invoices/constants';
import { toast } from 'react-toastify';
import { apiUploadFile } from '@/services/FileServices';
import { TVA_RATE, fmtTTC, fmtHT } from '@/utils/priceHelpers';
import usePriceView from '@/utils/hooks/usePriceView';
import { CreateInvoiceRequest } from '@/services/InvoicesServices';
import { isNumberedInvoice } from '@/utils/invoiceHelpers';
import { draftLinesForProject } from '@/utils/invoiceLines';
import { apiGetProjectQuote } from '@/services/QuoteServices';
import { sharedOrderArticleCount } from '@/utils/projectInvoices';

const Invoices = () => {
  const { user }: { user: User } = useAppSelector(
    (state: RootState) => state.auth.user
  );
  const dispatch = useAppDispatch();
  const pv = usePriceView();
  const {
    invoices,
    editProjectInvoiceDialog: editInvoiceDialog,
    selectedProjectInvoice: selectedInvoice,
    printProjectInvoiceDialog: printInvoiceDialog,
    project,
    loading,
  } = useAppSelector((state) => state.projectDetails.data);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Brouillon de la facture du projet, vérifié dans l'éditeur AVANT émission.
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [preparing, setPreparing] = useState(false);
  const isAdmin = hasRole(user, [SUPER_ADMIN, ADMIN]);

  const handleCancelInvoice = (invoice: Invoice) => {
    dispatch(
      updateProjectInvoice({
        documentId: invoice.documentId,
        state: 'canceled',
      })
    );
  };

  const handleDeleteInvoice = (invoice: Invoice) => {
    if (!window.confirm(`Supprimer la facture "${invoice.name}" ?`)) return;
    dispatch(deleteProjectInvoice({ invoiceDocumentId: invoice.documentId, project }));
  };

  const handleUpdateInvoice = (invoice: Invoice) => {
    dispatch(setSelectedProjectInvoice(invoice));
    dispatch(setEditProjectInvoiceDialog(true));
  };

  const handlePrintInvoice = (invoice: Invoice) => {
    dispatch(setSelectedProjectInvoice(invoice));
    dispatch(setPrintProjectInvoiceDialog(true));
  };

  // Facturer le projet : brouillon pré-rempli (produit et tailles de la
  // commande, sinon titre et quantité du devis, sinon nom du projet), relu dans
  // l'éditeur. Le numéro FAC-XXXX n'est attribué qu'à l'émission.
  const generateInvoice = async (): Promise<void> => {
    if (!project.customer) {
      toast.error('Aucun client renseigné sur le projet');
      return;
    }
    setPreparing(true);
    try {
      const quote = project.orderItem
        ? null
        : await apiGetProjectQuote(project.documentId).catch(() => null);
      setDraft({
        customer: { documentId: project.customer.documentId, name: project.customer.name },
        project: { documentId: project.documentId, name: project.name },
        lines: draftLinesForProject(project, quote),
      });
    } finally {
      setPreparing(false);
    }
  };

  const emitInvoice = async (values: Parameters<typeof toInvoiceCreate>[0]): Promise<boolean> => {
    try {
      await dispatch(addInvoice({ invoice: toInvoiceCreate(values, project.documentId), project })).unwrap();
      toast.success('Facture émise');
      setDraft(null);
      return true;
    } catch (err) {
      toast.error(invoiceSaveError(err));
      return false;
    }
  };

  const saveInvoice = async (values: Parameters<typeof toInvoiceUpdate>[1]): Promise<boolean> => {
    if (!selectedInvoice) return false;
    try {
      await dispatch(updateProjectInvoice(toInvoiceUpdate(selectedInvoice.documentId, values))).unwrap();
      toast.success('Facture enregistrée');
      return true;
    } catch (err) {
      toast.error(invoiceSaveError(err));
      return false;
    }
  };

  const closeEditor = () => {
    dispatch(setEditProjectInvoiceDialog(false));
    dispatch(setSelectedProjectInvoice(null));
  };

  const handleUploadInvoice = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const pdfs = files.filter((f) => f.type === 'application/pdf');
    const skipped = files.length - pdfs.length;
    if (skipped > 0) {
      toast.error(`${skipped} fichier(s) ignoré(s) — PDF uniquement`);
    }
    if (pdfs.length === 0) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setUploading(true);
    let success = 0;
    let failed = 0;
    let currentProject = project;
    for (const file of pdfs) {
      try {
        const uploadedFile = await apiUploadFile(file);
        // Document externe : on conserve le nom du fichier, dont le numéro est
        // déjà imprimé sur le PDF. Il reste hors de la séquence FAC-XXXX (le
        // serveur refuse qu'un nom de fichier usurpe un numéro de la série).
        const invoice: CreateInvoiceRequest = {
          // apiCreateInvoice ne lit que customer.documentId ; le client peut être absent sur un upload manuel.
          customer: currentProject.customer as Customer,
          orderItems: [],
          amount: currentProject.price || 0,
          vatAmount: Math.round((currentProject.price || 0) * TVA_RATE * 100) / 100,
          totalAmount: Math.round((currentProject.price || 0) * (1 + TVA_RATE) * 100) / 100,
          name: file.name.replace(/\.pdf$/i, ''),
          date: dayjs().toDate(),
          dueDate: dayjs().add(30, 'day').toDate(),
          state: 'pending',
          paymentMethod: 'transfer',
          paymentAmount: 0,
          paymentReference: '',
          paymentState: 'pending',
          paymentDate: new Date(0),
          file: uploadedFile.id as any,
        };
        const result = await dispatch(addInvoice({ invoice, project: currentProject }));
        if (addInvoice.fulfilled.match(result)) {
          currentProject = result.payload;
          success++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }
    if (success > 0) toast.success(`${success} facture${success > 1 ? 's' : ''} téléversée${success > 1 ? 's' : ''}`);
    if (failed > 0) toast.error(`${failed} facture(s) en erreur`);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const iconBtn = (danger = false): React.CSSProperties => ({
    width: '30px', height: '30px', borderRadius: '8px', border: 'none', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    background: danger ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.06)',
    color: danger ? '#f87171' : 'rgba(255,255,255,0.55)',
    transition: 'background 0.15s',
  });

  return (
    <Container className="h-full">
      <div className="peg-stack-mobile" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 'var(--peg-gap-20)', paddingTop: '20px', paddingBottom: '20px', fontFamily: 'Inter, sans-serif' }}>
        <div style={{
          background: 'linear-gradient(160deg, #16263d 0%, #0f1c2e 100%)',
          borderRadius: '18px',
          padding: 'var(--peg-pad-24)',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.06)',
        }}>
          {hasRole(user, [SUPER_ADMIN, ADMIN]) && (
            <div style={{ marginBottom: '20px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <Button loading={preparing} onClick={generateInvoice}>
                Générer la facture du projet
              </Button>
              {!project?.orderItem && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf"
                    multiple
                    style={{ display: 'none' }}
                    onChange={handleUploadInvoice}
                  />
                  <Button
                    loading={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    variant="twoTone"
                    icon={<HiUpload />}
                  >
                    Téléverser une facture
                  </Button>
                </>
              )}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {invoices.length > 0 ? (
              invoices.map((invoice: Invoice, index: number) => {
                const isPaid = invoice.paymentState === 'fulfilled' || invoice.paymentState === 'transfer_received';
                const isCanceled = invoice.state === 'canceled';
                // Facture d'une commande de plusieurs articles : son total n'est pas celui du projet
                const sharedArticles = sharedOrderArticleCount(invoice);
                const stateLabel = stateData.find(({ value }) => value === invoice.state)?.label ?? 'Indéterminé';
                return (
                  <div
                    key={invoice.documentId}
                    className="peg-stack-mobile"
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
                      padding: '12px 16px', borderRadius: '12px',
                      background: isCanceled ? 'rgba(239,68,68,0.04)' : isPaid ? 'rgba(34,197,94,0.05)' : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${isCanceled ? 'rgba(239,68,68,0.15)' : isPaid ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.07)'}`,
                    }}
                  >
                    {/* Left info */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: 0 }}>
                      <div className="peg-scroll-x" style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <span style={{ color: 'rgba(255,255,255,0.25)', fontSize: '11px', flexShrink: 0 }}>#{index + 1}</span>
                        <span style={{ color: 'rgba(255,255,255,0.85)', fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {invoice.name}
                        </span>
                        <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: '11px', flexShrink: 0 }}>{stateLabel}</span>
                        <span style={{ color: 'rgba(255,255,255,0.25)', fontSize: '11px', flexShrink: 0 }}>{dayjs(invoice.date).format('DD/MM/YYYY')}</span>
                      </div>
                      {sharedArticles && (
                        <span style={{ color: 'rgba(160,185,220,0.75)', fontSize: '11.5px', lineHeight: 1.4 }}>
                          Facture de la commande · {sharedArticles} articles — ce projet : {pv.fmt(Number(project?.price) || 0)}
                        </span>
                      )}
                    </div>

                    {/* Right: amount + actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                        <span style={{
                          background: 'rgba(47,111,237,0.12)', border: '1px solid rgba(47,111,237,0.25)',
                          borderRadius: '100px', padding: '3px 10px',
                          color: '#6b9eff', fontSize: '12px', fontWeight: 700,
                        }}>
                          {fmtTTC(invoice.totalAmount)}
                        </span>
                        {!pv.ttc && (
                          <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: '10px' }}>
                            {fmtHT(invoice.amount)}
                          </span>
                        )}
                      </div>

                      {/* Paid indicator */}
                      <div style={{
                        width: '20px', height: '20px', borderRadius: '6px', flexShrink: 0,
                        background: isPaid ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.06)',
                        border: `1px solid ${isPaid ? 'rgba(34,197,94,0.5)' : 'rgba(255,255,255,0.12)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {isPaid && <HiCheck size={12} style={{ color: '#4ade80' }} />}
                      </div>

                      {invoice.file?.url && (
                        <a
                          href={invoice.file.url}
                          target="_blank"
                          rel="noreferrer"
                          className="peg-tap-target"
                          style={{ ...iconBtn(), color: '#6fa3f5', textDecoration: 'none' }}
                          title="Voir le PDF"
                        >
                          <HiDocumentText size={14} />
                        </a>
                      )}
                      <button className="peg-tap-target" style={iconBtn()} onClick={() => handlePrintInvoice(invoice)}>
                        <HiPrinter size={14} />
                      </button>
                      {hasRole(user, [SUPER_ADMIN, ADMIN]) && (
                        <button className="peg-tap-target" style={iconBtn()} onClick={() => handleUpdateInvoice(invoice)}>
                          <HiPencil size={14} />
                        </button>
                      )}
                      {hasRole(user, [SUPER_ADMIN, ADMIN]) && (
                        <button
                          className="peg-tap-target"
                          style={{ ...iconBtn(true), opacity: isCanceled ? 0.4 : 1, cursor: isCanceled ? 'not-allowed' : 'pointer' }}
                          onClick={() => !isCanceled && handleCancelInvoice(invoice)}
                          disabled={isCanceled}
                          title="Annuler"
                        >
                          <HiBan size={14} />
                        </button>
                      )}
                      {/* Une facture de la séquence ne se supprime pas : le trou
                          laissé dans la numérotation n'est pas justifiable.
                          Seule l'annulation ci-dessus est proposée. */}
                      {hasRole(user, [SUPER_ADMIN, ADMIN]) && !isNumberedInvoice(invoice.name) && (
                        <button
                          className="peg-tap-target"
                          style={iconBtn(true)}
                          onClick={() => handleDeleteInvoice(invoice)}
                          title="Supprimer"
                        >
                          <HiTrash size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0' }}>
                <Empty icon={<GoTasklist size={80} style={{ color: 'rgba(255,255,255,0.12)' }} />}>
                  <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '14px', marginTop: '12px' }}>Aucune facture trouvée</p>
                </Empty>
              </div>
            )}
          </div>
        </div>
        <DetailsRight />
      </div>
      {selectedInvoice && editInvoiceDialog && isAdmin && (
        <ModalInvoiceEditor
          mode="edit"
          invoice={selectedInvoice}
          saving={loading}
          onClose={closeEditor}
          onSubmit={saveInvoice}
        />
      )}
      {draft && isAdmin && (
        <ModalInvoiceEditor
          mode="create"
          draft={draft}
          saving={loading}
          onClose={() => setDraft(null)}
          onSubmit={emitInvoice}
        />
      )}
      {selectedInvoice && printInvoiceDialog && (
        <Suspense fallback={null}>
          <ModalPrintInvoice
            printInvoiceDialog={printInvoiceDialog}
            selectedInvoice={selectedInvoice}
            setPrintInvoiceDialog={setPrintProjectInvoiceDialog}
            setSelectedInvoice={setSelectedProjectInvoice}
            dispatch={dispatch}
          />
        </Suspense>
      )}
    </Container>
  );
};

export default Invoices;

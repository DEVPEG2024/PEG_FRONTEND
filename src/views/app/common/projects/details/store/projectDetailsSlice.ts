import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { Comment, Project, Task } from '@/@types/project';
import {
  apiGetProjectById,
  apiGetProjectBat,
  apiGetProjectFileReviews,
  apiGetProjectOrderInvoices,
  DeleteProjectResponse,
  apiDeleteProject,
  apiUpdateProject,
} from '@/services/ProjectServices';
import { Invoice } from '@/@types/invoice';
import { unwrapData } from '@/utils/serviceHelper';
import { mergeProjectInvoices } from '@/utils/projectInvoices';
import {
  apiCreateTask,
  apiDeleteTask,
  apiUpdateTask,
  CreateTaskRequest,
  DeleteTaskResponse,
} from '@/services/TaskService';
import {
  apiCreateInvoice,
  apiUpdateInvoice,
  apiDeleteInvoice,
  CreateInvoiceRequest,
  DeleteInvoiceResponse,
} from '@/services/InvoicesServices';
import {
  apiCreateComment,
  apiDeleteComment,
  CreateCommentRequest,
  DeleteCommentResponse,
} from '@/services/CommentServices';
import { triggerNotification } from '@/services/NotificationService';
import { PegFile } from '@/@types/pegFile';

export const SLICE_NAME = 'projectDetails';

export type ProjectDetailsState = {
  // Reste typé Project : les composants l'attendent peuplé après getProjectById.
  // L'initialState non chargé est posé via un cast localisé (voir initialState).
  project: Project;
  tasks: Task[];
  /** Factures affichées : directes + facture de la commande (utils/projectInvoices) */
  invoices: Invoice[];
  /** Factures de la commande du projet, retrouvées par son article */
  orderInvoices: Invoice[];
  comments: Comment[];
  selectedTask: Task | null;
  selectedProjectInvoice: Invoice | null;
  editCurrentProjectDialog: boolean;
  editProjectInvoiceDialog: boolean;
  printProjectInvoiceDialog: boolean;
  newDialogTask: boolean;
  editDialogTask: boolean;
  selectedTab: string;
  editDescription: boolean;
  loading: boolean;
  checklistPercent: number | null;
};

// TODO: Voir pour crypter les données envoyées depuis backend et decrypter côté front
export const getProjectById = createAsyncThunk(
  SLICE_NAME + '/getProjectById',
  async (documentId: string): Promise<{ project: Project; orderInvoices: Invoice[] }> => {
    // BAT du projet lu à part : sans ces champs côté Strapi, il reste absent
    // et le projet se charge comme avant (utils/projectBat.ts).
    const [{ project }, bat, fileReviews, orderInvoices] = await Promise.all([
      unwrapData(apiGetProjectById(documentId)),
      apiGetProjectBat(documentId),
      apiGetProjectFileReviews(documentId),
      apiGetProjectOrderInvoices(documentId),
    ]);
    if (!project) return { project, orderInvoices };
    return {
      project: {
        ...project,
        ...(bat ? (bat as Partial<Project>) : {}),
        ...(fileReviews !== undefined ? { fileReviews } : {}),
      },
      orderInvoices,
    };
  }
);

export const deleteCurrentProject = createAsyncThunk(
  SLICE_NAME + '/deleteCurrentProject',
  async (documentId: string): Promise<DeleteProjectResponse> => {
    const { deleteProject }: { deleteProject: DeleteProjectResponse } =
      await unwrapData(apiDeleteProject(documentId));
    //TODO: à remettre et voir pour autrer part la suppression de fichiers
    //apiDeleteFiles(data.project.images.map(({ fileNameBack }) => fileNameBack));
    return deleteProject;
  }
);

export const updateCurrentProject = createAsyncThunk(
  SLICE_NAME + '/updateCurrentProject',
  async (data: Partial<Project>): Promise<Project> => {
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject(data)
    );
    return updateProject;
  }
);

export type CreateTask = {
  task: CreateTaskRequest;
  project: Project;
};

export const createTask = createAsyncThunk(
  SLICE_NAME + '/createTask',
  async (data: CreateTask, { getState }): Promise<Project> => {
    const { createTask }: { createTask: Task } = await unwrapData(
      apiCreateTask(data.task)
    );
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject({
        documentId: data.project.documentId,
        tasks: [...data.project.tasks, createTask],
      })
    );

    const state = getState() as any;
    const user = state.auth?.user?.user;
    const senderId = user?.documentId || user?.id || user?._id;
    const projectTitle = data.project.title || 'Projet';

    if (senderId) {
      triggerNotification({
        eventType: 'new_task',
        senderId,
        customerRecipient: data.project.customer?.documentId,
        notifyAdmins: true,
        title: 'Nouvelle tâche',
        message: `Tâche "${data.task.title}" ajoutée au projet "${projectTitle}"`,
        link: `/common/projects/details/${data.project.documentId}`,
        metadata: { projectId: data.project.documentId, projectTitle, taskTitle: data.task.title },
      });
    }

    return updateProject;
  }
);

export const deleteTask = createAsyncThunk(
  SLICE_NAME + '/deleteTask',
  async (documentId: string): Promise<DeleteTaskResponse> => {
    const { deleteTask }: { deleteTask: DeleteTaskResponse } = await unwrapData(
      apiDeleteTask(documentId)
    );
    return deleteTask;
  }
);

export const updateTask = createAsyncThunk(
  SLICE_NAME + '/updateTask',
  async (data: Partial<Task>): Promise<Task> => {
    const { updateTask }: { updateTask: Task } = await unwrapData(
      apiUpdateTask(data)
    );
    return updateTask;
  }
);

export const updateProjectInvoice = createAsyncThunk(
  SLICE_NAME + '/updateProjectInvoice',
  async (data: Partial<Invoice>): Promise<Invoice> => {
    const { updateInvoice }: { updateInvoice: Invoice } = await unwrapData(
      apiUpdateInvoice(data)
    );
    return updateInvoice;
  }
);

export type CreateComment = {
  comment: CreateCommentRequest;
  project: Project;
};

export const createComment = createAsyncThunk(
  SLICE_NAME + '/createComment',
  async (data: CreateComment, { getState }): Promise<Comment> => {
    const { createComment }: { createComment: Comment } = await unwrapData(
      apiCreateComment(data.comment)
    );
    await apiUpdateProject({
      documentId: data.project.documentId,
      comments: [...data.project.comments, createComment],
    });

    const state = getState() as any;
    const user = state.auth?.user?.user;
    const senderId = user?.documentId || user?.id || user?._id;
    const senderName = user?.companyName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || '';
    const projectTitle = data.project.title || 'Projet';

    if (senderId) {
      triggerNotification({
        eventType: 'new_comment',
        senderId,
        customerRecipient: data.project.customer?.documentId,
        notifyAdmins: true,
        title: 'Nouveau message',
        message: `${senderName} a commenté le projet "${projectTitle}"`,
        link: `/common/projects/details/${data.project.documentId}`,
        metadata: { projectId: data.project.documentId, projectTitle },
      });
    }

    return createComment;
  }
);

export const deleteComment = createAsyncThunk(
  SLICE_NAME + '/deleteComment',
  async (documentId: string): Promise<DeleteCommentResponse> => {
    const { deleteComment }: { deleteComment: DeleteCommentResponse } =
      await unwrapData(apiDeleteComment(documentId));
    return deleteComment;
  }
);

export type AddInvoice = {
  invoice: CreateInvoiceRequest;
  project: Project;
};

export const addInvoice = createAsyncThunk(
  SLICE_NAME + '/addInvoice',
  async (data: AddInvoice, { getState }): Promise<Project> => {
    const { createInvoice }: { createInvoice: Invoice } = await unwrapData(
      apiCreateInvoice(data.invoice)
    );
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject({
        documentId: data.project.documentId,
        invoices: [...data.project.invoices, createInvoice],
      })
    );

    const state = getState() as any;
    const user = state.auth?.user?.user;
    const senderId = user?.documentId || user?.id || user?._id;
    const projectTitle = data.project.title || 'Projet';

    if (senderId) {
      triggerNotification({
        eventType: 'new_invoice',
        senderId,
        customerRecipient: data.project.customer?.documentId,
        notifyAdmins: true,
        title: 'Nouvelle facture',
        message: `Facture ajoutée au projet "${projectTitle}"`,
        link: `/common/projects/details/${data.project.documentId}`,
        metadata: { projectId: data.project.documentId, projectTitle },
      });
    }

    return updateProject;
  }
);

export type DeleteInvoice = {
  invoiceDocumentId: string;
  project: Project;
};

export const deleteProjectInvoice = createAsyncThunk(
  SLICE_NAME + '/deleteProjectInvoice',
  async (data: DeleteInvoice): Promise<{ deleteInvoice: DeleteInvoiceResponse; project: Project }> => {
    const { deleteInvoice }: { deleteInvoice: DeleteInvoiceResponse } =
      await unwrapData(apiDeleteInvoice(data.invoiceDocumentId));
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject({
        documentId: data.project.documentId,
        invoices: data.project.invoices.filter(
          (inv) => inv.documentId !== data.invoiceDocumentId
        ),
      })
    );
    return { deleteInvoice, project: updateProject };
  }
);

export type AddDevis = {
  file: PegFile;
  project: Project;
};

export const addDevis = createAsyncThunk(
  SLICE_NAME + '/addDevis',
  async (data: AddDevis): Promise<Project> => {
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject({
        documentId: data.project.documentId,
        devis: [...(data.project.devis || []), data.file],
      })
    );
    return updateProject;
  }
);

export type DeleteDevis = {
  fileDocumentId: string;
  project: Project;
};

export const deleteDevis = createAsyncThunk(
  SLICE_NAME + '/deleteDevis',
  async (data: DeleteDevis): Promise<Project> => {
    const { updateProject }: { updateProject: Project } = await unwrapData(
      apiUpdateProject({
        documentId: data.project.documentId,
        devis: (data.project.devis || []).filter(
          (d) => d.documentId !== data.fileDocumentId
        ),
      })
    );
    return updateProject;
  }
);

const initialState: ProjectDetailsState = {
  invoices: [],
  orderInvoices: [],
  tasks: [],
  comments: [],
  // Aucun projet chargé au démarrage ; peuplé par getProjectById. Cast localisé pour conserver le type Project côté consommateurs.
  project: undefined as unknown as Project,
  editCurrentProjectDialog: false,
  selectedProjectInvoice: null,
  editProjectInvoiceDialog: false,
  newDialogTask: false,
  editDialogTask: false,
  printProjectInvoiceDialog: false,
  selectedTask: null,
  loading: false,
  selectedTab: 'Accueil',
  editDescription: false,
  checklistPercent: null,
};

// Le BAT du projet est lu par une requête à part (getProjectById) : les
// réponses de mutation ne le renvoient pas — on garde celui déjà chargé, sinon
// l'onglet BAT disparaissait au premier changement de statut.
// Idem pour les réponses du client aux fichiers (`fileReviews`, lu à part).
const keepProjectBat = (next: any, prev: any) =>
  next && prev && next.documentId === prev.documentId
    ? { batFile: prev.batFile, batStatus: prev.batStatus, batComment: prev.batComment, fileReviews: prev.fileReviews, ...next }
    : next;

const projectListSlice = createSlice({
  name: `${SLICE_NAME}/state`,
  initialState,
  reducers: {
    setLoading: (state, action) => {
      state.loading = action.payload;
    },
    setProject: (state, action) => {
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
    },
    setEditDescription: (state, action) => {
      state.editDescription = action.payload;
    },
    setChecklistPercent: (state, action) => {
      state.checklistPercent = action.payload;
    },
    setEditCurrentProjectDialog: (state, action) => {
      state.editCurrentProjectDialog = action.payload;
    },

    setSelectedTab: (state, action) => {
      state.selectedTab = action.payload;
    },
    setNewDialogTask: (state, action) => {
      state.newDialogTask = action.payload;
    },
    setEditDialogTask: (state, action) => {
      state.editDialogTask = action.payload;
    },
    setSelectedTask: (state, action) => {
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.selectedTask = action.payload as any;
    },
    setEditTaskSelected: (state, action) => {
      if (state.project) {
        // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
        state.project.tasks = (
          state.project.tasks as unknown as Task[]
        ).map((task: Task) =>
          task.documentId === action.payload.documentId ? action.payload : task
        ) as any;
        // Mise à jour de selectedTask
        state.selectedTask = action.payload as any;
      }
    },
    setEditProjectInvoiceDialog: (state, action) => {
      state.editProjectInvoiceDialog = action.payload;
    },
    setPrintProjectInvoiceDialog: (state, action) => {
      state.printProjectInvoiceDialog = action.payload;
    },
    setSelectedProjectInvoice: (state, action) => {
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.selectedProjectInvoice = action.payload as any;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(getProjectById.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(getProjectById.fulfilled, (state, action) => {
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = action.payload.project as any;
      state.tasks = action.payload.project.tasks as any;
      state.orderInvoices = action.payload.orderInvoices as any;
      state.invoices = mergeProjectInvoices(action.payload.project.invoices, action.payload.orderInvoices) as any;
      state.comments = action.payload.project.comments as any;
      state.loading = false;
    });
    builder.addCase(getProjectById.rejected, (state) => {
      state.loading = false;
    });
    // UPDATE PROJECT
    builder.addCase(updateCurrentProject.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(updateCurrentProject.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
      state.editDescription = false;
    });
    builder.addCase(updateCurrentProject.rejected, (state) => {
      state.loading = false;
    });
    // CREATE TASK
    builder.addCase(createTask.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(createTask.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
      state.tasks = action.payload.tasks as any;
      state.newDialogTask = false;
    });
    builder.addCase(createTask.rejected, (state) => {
      state.loading = false;
    });
    // UPDATE TASK
    builder.addCase(updateTask.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(updateTask.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.tasks = (state.tasks as unknown as Task[]).map((task) =>
        task.documentId === action.payload.documentId ? action.payload : task
      ) as any;
      state.project!.tasks = state.tasks as any;
      state.editDialogTask = false;
    });
    builder.addCase(updateTask.rejected, (state) => {
      state.loading = false;
    });
    // DELETE TASK
    builder.addCase(deleteTask.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(deleteTask.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.tasks = (state.tasks as unknown as Task[]).filter(
        (task) => task.documentId !== action.payload.documentId
      ) as any;
      state.project!.tasks = state.tasks as any;
    });
    // CREATE COMMENT
    builder.addCase(createComment.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(createComment.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.comments.push(action.payload as any);
      state.project!.comments = state.comments as any;
    });
    // DELETE COMMENT
    builder.addCase(deleteComment.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(deleteComment.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.comments = (state.comments as unknown as Comment[]).filter(
        (comment) => comment.documentId !== action.payload.documentId
      ) as any;
      state.project!.comments = state.comments as any;
    });
    builder.addCase(deleteComment.rejected, (state) => {
      state.loading = false;
    });
    // ADD INVOICE
    builder.addCase(addInvoice.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(addInvoice.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
      state.invoices = mergeProjectInvoices(action.payload.invoices, state.orderInvoices as unknown as Invoice[]) as any;
    });
    builder.addCase(addInvoice.rejected, (state) => {
      state.loading = false;
    });
    // DELETE INVOICE
    builder.addCase(deleteProjectInvoice.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(deleteProjectInvoice.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload.project, state.project);
      // Facture supprimée : retirée aussi de celles de la commande
      const deletedId = action.meta.arg.invoiceDocumentId;
      state.orderInvoices = (state.orderInvoices as unknown as Invoice[]).filter((inv) => inv.documentId !== deletedId) as any;
      state.invoices = mergeProjectInvoices(action.payload.project.invoices, state.orderInvoices as unknown as Invoice[]) as any;
    });
    builder.addCase(deleteProjectInvoice.rejected, (state) => {
      state.loading = false;
    });
    // UPDATE INVOICE
    builder.addCase(updateProjectInvoice.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(updateProjectInvoice.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.invoices = (state.invoices as unknown as Invoice[]).map((invoice) =>
        invoice.documentId === action.payload.documentId
          ? action.payload
          : invoice
      ) as any;
      state.orderInvoices = (state.orderInvoices as unknown as Invoice[]).map((invoice) =>
        invoice.documentId === action.payload.documentId ? action.payload : invoice
      ) as any;
      state.editProjectInvoiceDialog = false;
      state.selectedProjectInvoice = null;
    });
    builder.addCase(updateProjectInvoice.rejected, (state) => {
      state.loading = false;
    });
    // ADD DEVIS
    builder.addCase(addDevis.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(addDevis.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
    });
    builder.addCase(addDevis.rejected, (state) => {
      state.loading = false;
    });
    // DELETE DEVIS
    builder.addCase(deleteDevis.pending, (state) => {
      state.loading = true;
    });
    builder.addCase(deleteDevis.fulfilled, (state, action) => {
      state.loading = false;
      // TS2589 (limite compilateur Immer/WritableDraft) — runtime correct
      state.project = keepProjectBat(action.payload, state.project);
    });
    builder.addCase(deleteDevis.rejected, (state) => {
      state.loading = false;
    });
  },
});

export const {
  setProject,
  setLoading,
  setEditCurrentProjectDialog,
  setSelectedTab,
  setNewDialogTask,
  setEditDialogTask,
  setEditTaskSelected,
  setSelectedTask,
  setEditProjectInvoiceDialog,
  setPrintProjectInvoiceDialog,
  setSelectedProjectInvoice,
  setEditDescription,
  setChecklistPercent,
} = projectListSlice.actions;

export default projectListSlice.reducer;

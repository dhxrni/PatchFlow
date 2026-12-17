import React, { useState, useEffect } from 'react';
import { X, Clock, MessageSquare, CalendarDays, CheckCircle2, Trash2, RotateCcw, Users, Paperclip, FileText, File, Eye, Download, UploadCloud, RefreshCw, Loader2 } from 'lucide-react';
import type { Task, TaskUser } from '../../api/tasks';
import { useAuthStore } from '../../store/authStore';
import api from '../../api/client';
import { updateTaskDetails, deleteTaskAttachment } from '../../api/tasks';
import { updateUserModules } from '../../api/users';
import { FilePreviewModal } from '../FilePreviewModal';
import SearchableUserSelector from '../SearchableUserSelector';

function getUserDisplayName(user?: TaskUser | null): string {
  if (!user) return 'Unknown';
  if (user.firstName) {
    return user.lastName ? `${user.firstName} ${user.lastName}` : user.firstName;
  }
  const u = user as any;
  return u.name || u.username || 'Unknown';
}

function getUserInitial(user?: TaskUser | null): string {
  if (!user) return '?';
  if (user.firstName && user.firstName.length > 0) return user.firstName[0].toUpperCase();
  const u = user as any;
  if (u.name && u.name.length > 0) return u.name[0].toUpperCase();
  if (u.username && u.username.length > 0) return u.username[0].toUpperCase();
  return '?';
}

function formatTimelineDate(dateStr: string | Date): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  const day = d.getDate();
  const month = d.toLocaleString('en-US', { month: 'short' });
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${day} ${month} ${year} • ${hours}:${minutes} ${ampm}`;
}

const getFileUrl = (url: string): string => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const envApi = import.meta.env.VITE_API_URL;
  if (envApi) {
    const base = envApi.endsWith('/api') ? envApi.slice(0, -4) : envApi.replace(/\/api\/?$/, '');
    return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
  }
  if (import.meta.env.DEV) {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    return `http://${hostname}:5001${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return url;
};

const getClientDeadline = (description: string) => {
  const match = description?.match(/\[CLIENT_DEADLINE:\s*([^\]]+)\]/);
  return match ? match[1] : null;
};

const getDescriptionType = (description: string) => {
  const match = description?.match(/\[TYPE:\s*([^\]]+)\]/);
  return match ? match[1] : null;
};

/** Strip all bracket tags (CHANGE_ID/TYPE/CLIENT_PHONE/CLIENT_DEADLINE) and unwrap
 *  [DESC: ...] down to its plain text, leaving just the human-readable description. */
const getDescriptionText = (description: string) => {
  if (!description) return '';
  return description
    .replace(/\[CHANGE_ID:\s*[^\]]+\]/g, '')
    .replace(/\[TYPE:\s*[^\]]+\]/g, '')
    .replace(/\[DESC:\s*([^\]]+)\]/, '$1')
    .replace(/\[CLIENT_PHONE:\s*[^\]]+\]/g, '')
    .replace(/\[CLIENT_DEADLINE:\s*[^\]]+\]/g, '')
    .trim();
};

interface PatchDetailsModalProps {
  task: Task;
  onClose: () => void;
  onStatusChange: (taskId: string, newStatus: string, reason?: string) => Promise<void>;
  onCommentAdded: (taskId: string, content: string, files?: string[]) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
  onRestore: (taskId: string) => Promise<void>;
  onUpdated?: (updatedTask: Task) => void;
}

const STATUSES = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PENDING_APPROVAL', label: 'Pending Approval' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_DEVELOPMENT', label: 'In Development' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'MANAGER_REVIEW', label: 'Manager Review' },
  { value: 'DEPLOYMENT', label: 'Deployment' },
  { value: 'FINAL_TESTING_OF_PATCH', label: 'Final Testing of Patch' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PENDING_CLIENT_ACK', label: 'Pending Client Acknowledgement' },
  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
  // Legacy / exception statuses
  { value: 'RETURNED_TO_DEVELOPER', label: 'Returned to Developer' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'DELAYED', label: 'Delayed' },
  { value: 'ON_HOLD', label: 'On Hold' },
  { value: 'CANCELLED', label: 'Cancelled' }
];

const NEXT_STATUSES: Record<string, string[]> = {
  DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
  PENDING_APPROVAL: ['ASSIGNED', 'REJECTED'],
  ASSIGNED: ['IN_DEVELOPMENT'],
  IN_DEVELOPMENT: ['TESTING'],
  TESTING: ['IN_DEVELOPMENT', 'MANAGER_REVIEW', 'ON_HOLD'],
  MANAGER_REVIEW: ['IN_DEVELOPMENT', 'DEPLOYMENT', 'REJECTED', 'ON_HOLD'],
  DEPLOYMENT: ['IN_DEVELOPMENT', 'FINAL_TESTING_OF_PATCH', 'ON_HOLD'],
  FINAL_TESTING_OF_PATCH: ['MANAGER_REVIEW', 'COMPLETED'],
  // Legacy statuses kept for backward compatibility
  RETURNED_TO_DEVELOPER: ['IN_DEVELOPMENT'],
  DELAYED: ['IN_DEVELOPMENT'],
  ON_HOLD: ['IN_DEVELOPMENT', 'ASSIGNED', 'TESTING', 'MANAGER_REVIEW', 'DEPLOYMENT'],
  COMPLETED: ['ACKNOWLEDGED', 'PENDING_CLIENT_ACK'],
  PENDING_CLIENT_ACK: ['ACKNOWLEDGED'],
  ACKNOWLEDGED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function PatchDetailsModal({ task, onClose, onStatusChange, onCommentAdded, onDelete, onRestore, onUpdated }: PatchDetailsModalProps) {
  const [updating, setUpdating] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentFiles, setCommentFiles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [commentError, setCommentError] = useState('');
  const currentUser = useAuthStore((state) => state.user);

  // User assignments editing states (for Manager / Admin)
  const [usersList, setUsersList] = useState<TaskUser[]>([]);
  const [selectedManagerIds, setSelectedManagerIds] = useState<string[]>([]);
  const [selectedDevIds, setSelectedDevIds] = useState<string[]>([]);
  const [selectedTesterIds, setSelectedTesterIds] = useState<string[]>([]);
  const [selectedVerIds, setSelectedVerIds] = useState<string[]>([]);
  const [selectedDeployerIds, setSelectedDeployerIds] = useState<string[]>([]);
  const [editDeployerId, setEditDeployerId] = useState('');
  const [editRollbackPlan, setEditRollbackPlan] = useState('');
  const [editDeploymentTarget, setEditDeploymentTarget] = useState('');
  const [isEditingAssignments, setIsEditingAssignments] = useState(false);
  const [editDateStarted, setEditDateStarted] = useState('');
  const [editPlannedEndDate, setEditPlannedEndDate] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [activeTab, setActiveTab] = useState<'timeline' | 'audit'>('timeline');

  // Inline deadline editing states (Bug 2 fix)
  const [isEditingDeadline, setIsEditingDeadline] = useState(false);
  const [inlineDeadline, setInlineDeadline] = useState('');
  const [savingDeadline, setSavingDeadline] = useState(false);

  // Whether the assignment panel was auto-opened (Bug 3 fix)
  const [autoOpenedAssignment, setAutoOpenedAssignment] = useState(false);

  // Client & request ID states
  const [editClientId, setEditClientId] = useState('');
  const [editClientRequestId, setEditClientRequestId] = useState('0');

  // Client draft editing states
  const [isEditingClientFields, setIsEditingClientFields] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editModuleId, setEditModuleId] = useState('');
  const [editManagerId, setEditManagerId] = useState('');
  const [editClientDeadline, setEditClientDeadline] = useState('');
  const [modulesList, setModulesList] = useState<any[]>([]);

  // Attachment preview & multi-file staging states
  const [previewFile, setPreviewFile] = useState<{
    fileName: string;
    fileUrl: string;
    fileType?: string;
    size?: number;
    createdAt?: string;
    uploaderName?: string;
  } | null>(null);
  const [stagedAttachments, setStagedAttachments] = useState<File[]>([]);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!window.confirm('Are you sure you want to delete this attachment? This action cannot be undone.')) return;
    setDeletingAttachmentId(attachmentId);
    setError('');
    try {
      const updatedTask = await deleteTaskAttachment(task.id, attachmentId);
      if (onUpdated) onUpdated(updatedTask);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to delete attachment.');
    } finally {
      setDeletingAttachmentId(null);
    }
  };

  const handleConfirmUploadStagedFiles = async () => {
    if (stagedAttachments.length === 0) return;
    setUpdating(true);
    setError('');
    try {
      let currentTaskRes: any = null;
      for (const file of stagedAttachments) {
        const formData = new FormData();
        formData.append('file', file);
        const res = await api.post(`/tasks/${task.id}/attachments`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        currentTaskRes = res.data;
      }
      setStagedAttachments([]);
      if (onUpdated && currentTaskRes) {
        onUpdated(currentTaskRes);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to upload attachments.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDownloadAttachment = async (fileUrl: string, fileName: string) => {
    try {
      const response = await fetch(fileUrl);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(fileUrl, '_blank');
    }
  };

  const isDeleted = task.lifecycleStatus === 100;
  const canManageLifecycle = currentUser?.role === 'SUPER_ADMIN';

  // currentUser.id may be undefined for sessions created before the login fix.
  // Fall back to currentUser.userId (the raw field the backend sends) for robustness.
  const currentUserId = currentUser?.id || (currentUser as any)?.userId;

  const isTaskManager =
    task.managers?.some((m: any) => (m.id || m.userId) === currentUserId) ||
    task.managerId === currentUserId ||
    task.manager?.id === currentUserId ||
    task.manager?.userId === currentUserId;

  const canAssignResources =
    currentUser?.role === 'SUPER_ADMIN' ||
    (currentUser?.role === 'MANAGER' && isTaskManager);

  const isTaskDeveloper = task.developers?.some((d: any) => (d.id || d.userId) === currentUserId);
  const isTaskTester = task.testers?.some((t: any) => (t.id || t.userId) === currentUserId);
  const isTaskDeployer = task.deployers?.some((d: any) => (d.id || d.userId) === currentUserId) || currentUserId === task.deployerId;
  const isVerifier = task.verifiers?.some((v: any) => (v.id || v.userId) === currentUserId);

  const isStageOwner =
    currentUser?.role === 'SUPER_ADMIN' ||
    (currentUser?.role === 'CLIENT' && task.status === 'DRAFT') ||
    (currentUser?.role === 'MANAGER' && isTaskManager && ['PENDING_APPROVAL', 'MANAGER_REVIEW', 'ON_HOLD'].includes(task.status)) ||
    (currentUser?.role === 'DEVELOPER' && isTaskDeveloper && ['ASSIGNED', 'IN_DEVELOPMENT', 'RETURNED_TO_DEVELOPER', 'DELAYED', 'ON_HOLD'].includes(task.status)) ||
    (currentUser?.role === 'TESTER' && isTaskTester && ['TESTING', 'FINAL_TESTING_OF_PATCH'].includes(task.status)) ||
    (currentUser?.role === 'DEPLOYER' && isTaskDeployer && task.status === 'DEPLOYMENT') ||
    (currentUser?.role === 'VERIFIER' && isVerifier && task.status === 'FINAL_TESTING_OF_PATCH');

  const canEditResources = (canAssignResources || isStageOwner) && !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(task.status);
  let nextStatuses = NEXT_STATUSES[task.status] || [];

  // When the patch is awaiting manager approval, ASSIGNED must NOT be reachable
  // via the normal dropdown — the manager must go through the Approve & Assign card
  // (which enforces deadline + resource selection before promoting the status).
  if (task.status === 'PENDING_APPROVAL' && canAssignResources) {
    nextStatuses = nextStatuses.filter(s => s !== 'ASSIGNED');
  }

  if (currentUser?.role === 'SUPER_ADMIN') {
    // Admins see all transitions
  } else if (currentUser?.role === 'CLIENT') {
    nextStatuses = task.status === 'DRAFT' ? ['PENDING_APPROVAL', 'CANCELLED'] : [];
  } else if (currentUser?.role === 'MANAGER') {
    nextStatuses = isTaskManager ? nextStatuses.filter(status =>
      (task.status === 'PENDING_APPROVAL' && ['ASSIGNED', 'REJECTED'].includes(status)) ||
      (task.status === 'MANAGER_REVIEW' && ['DEPLOYMENT', 'IN_DEVELOPMENT', 'REJECTED', 'ON_HOLD'].includes(status)) ||
      (task.status === 'ON_HOLD' && ['IN_DEVELOPMENT', 'ASSIGNED', 'TESTING', 'MANAGER_REVIEW', 'DEPLOYMENT'].includes(status))
    ) : [];
  } else if (currentUser?.role === 'DEVELOPER') {
    nextStatuses = isTaskDeveloper ? nextStatuses.filter(status =>
      (task.status === 'ASSIGNED' && status === 'IN_DEVELOPMENT') ||
      (task.status === 'IN_DEVELOPMENT' && status === 'TESTING') ||
      (['RETURNED_TO_DEVELOPER', 'DELAYED'].includes(task.status) && status === 'IN_DEVELOPMENT') ||
      (task.status === 'ON_HOLD' && status === 'IN_DEVELOPMENT')
    ) : [];
  } else if (currentUser?.role === 'TESTER') {
    nextStatuses = isTaskTester ? nextStatuses.filter(status =>
      (task.status === 'TESTING' && ['IN_DEVELOPMENT', 'MANAGER_REVIEW', 'ON_HOLD'].includes(status)) ||
      (task.status === 'FINAL_TESTING_OF_PATCH' && ['MANAGER_REVIEW', 'COMPLETED'].includes(status))
    ) : [];
  } else if (currentUser?.role === 'DEPLOYER') {
    nextStatuses = isTaskDeployer ? nextStatuses.filter(status =>
      (task.status === 'DEPLOYMENT' && ['IN_DEVELOPMENT', 'FINAL_TESTING_OF_PATCH', 'ON_HOLD'].includes(status))
    ) : [];
  } else if (currentUser?.role === 'VERIFIER') {
    nextStatuses = isVerifier ? nextStatuses.filter(status =>
      (task.status === 'FINAL_TESTING_OF_PATCH' && ['MANAGER_REVIEW', 'COMPLETED'].includes(status))
    ) : [];
  } else {
    nextStatuses = [];
  }

  // Sync initial assignments
  useEffect(() => {
    if (task.managers) {
      setSelectedManagerIds(task.managers.map((m: any) => m.id || m.userId));
    } else if (task.manager) {
      const managerId = task.manager.id || task.manager.userId || '';
      setSelectedManagerIds([managerId]);
    } else {
      setSelectedManagerIds([]);
    }
    if (task.developers) {
      setSelectedDevIds(task.developers.map((d: any) => d.id || d.userId));
    }
    if (task.testers) {
      setSelectedTesterIds(task.testers.map((t: any) => t.id || t.userId));
    }
    if (task.verifiers) {
      setSelectedVerIds(task.verifiers.map((v: any) => v.id || v.userId));
    }
    if (task.deployers) {
      setSelectedDeployerIds(task.deployers.map((d: any) => d.id || d.userId));
    }
    setEditDeployerId(task.deployerId || '');
    setEditRollbackPlan(task.rollbackPlan || '');
    setEditDeploymentTarget(task.deploymentTarget || '');
    if (task.dateStarted) {
      setEditDateStarted(task.dateStarted.split('T')[0]);
    } else {
      setEditDateStarted('');
    }
    if (task.plannedEndDate) {
      setEditPlannedEndDate(task.plannedEndDate.split('T')[0]);
    } else {
      // Pre-fill with client's requested deadline so the manager doesn't
      // have to retype it if they accept it unchanged ("no edit required" case).
      const clientDl = getClientDeadline(task.description);
      setEditPlannedEndDate(clientDl || '');
    }
    setEditStatus(task.status);

    // Sync client & request ID
    setEditClientId(task.clientId || '');
    setEditClientRequestId(task.clientRequestId !== undefined ? String(task.clientRequestId) : '0');

    // Sync client draft editing fields
    setEditTitle(task.title || '');
    setEditDescription(task.description || '');
    setEditModuleId(task.moduleId || task.module?.id || '');
    setEditManagerId(task.managerId || '');
    setEditClientDeadline(getClientDeadline(task.description) || '');
  }, [task]);

  // Bug 3 fix: Auto-open assignment panel when manager/admin opens an ASSIGNED
  // patch that has no developers or verifiers assigned yet
  useEffect(() => {
    if (
      canAssignResources &&
      task.status === 'ASSIGNED' &&
      (!task.developers || task.developers.length === 0) &&
      (!task.testers || task.testers.length === 0) &&
      (!task.verifiers || task.verifiers.length === 0) &&
      (!task.deployers || task.deployers.length === 0)
    ) {
      setIsEditingAssignments(true);
      setAutoOpenedAssignment(true);
    }
  }, [task.id]); // only trigger once when the modal opens for this task

  // Load active users list & modules list
  useEffect(() => {
    const shouldLoad = canAssignResources || (currentUser?.role === 'CLIENT' && task.status === 'DRAFT');
    if (shouldLoad) {
      Promise.all([
        api.get('/users?includeModules=true'),
        api.get('/modules')
      ])
        .then(([usersRes, modulesRes]) => {
          setUsersList(usersRes.data || []);
          setModulesList((modulesRes.data || []).map((m: any) => ({
            id: m.id || m.moduleId,
            name: m.name || m.moduleName,
          })));
        })
        .catch((err) => console.error('Failed to load users/modules list', err));
    }
  }, [canAssignResources, currentUser, task.status]);

  const handleStatusUpdate = async (newStatus: string) => {
    if (!newStatus) return;

    let reason = '';
    if (newStatus === 'PENDING_APPROVAL') {
      reason = 'Submitted for manager review';
    } else if (newStatus === 'ASSIGNED') {
      reason = 'Approved and assigned resources';
    } else if (newStatus === 'PENDING_CLIENT_ACK') {
      reason = 'Forwarded to client for acknowledgement';
    } else {
      const promptVal = window.prompt(`Please enter a reason for moving this patch to ${newStatus}:`);
      if (promptVal === null) return; // User canceled
      reason = promptVal;
    }

    setUpdating(true);
    setError('');
    try {
      await onStatusChange(task.id, newStatus, reason);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to update workflow.');
    } finally {
      setUpdating(false);
    }
  };



  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setUpdating(true);
    setCommentError('');
    try {
      await onCommentAdded(task.id, commentText.trim(), commentFiles);
      setCommentText('');
      setCommentFiles([]);
    } catch (err: any) {
      setCommentError(err?.response?.data?.error || 'Failed to add comment.');
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteRestore = async () => {
    setUpdating(true);
    setError('');
    try {
      if (isDeleted) {
        await onRestore(task.id);
      } else {
        await onDelete(task.id);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to update patch lifecycle.');
    } finally {
      setUpdating(false);
    }
  };

  const saveAssignments = async () => {
    let reason = '';
    if (editStatus && editStatus !== task.status) {
      const promptedReason = window.prompt(`Please enter a reason for moving this patch to ${editStatus}:`);
      if (promptedReason === null) return; // Cancel
      reason = promptedReason;
    }

    setUpdating(true);
    setError('');
    try {
      // Auto-map selected users to the module if they do not belong to it
      const allSelectedIds = [...selectedManagerIds, ...selectedDevIds, ...selectedTesterIds, ...selectedVerIds, ...selectedDeployerIds];
      const usersToMap = usersList.filter(
        (u) => allSelectedIds.includes(u.id || u.userId || '') &&
          task.moduleId &&
          !(u.modules || []).some((m: any) => m.id === task.moduleId || m.moduleId === task.moduleId)
      );

      if (usersToMap.length > 0 && task.moduleId) {
        await Promise.all(
          usersToMap.map(async (user) => {
            const currentModuleIds = (user.modules || []).map((m: any) => m.id || m.moduleId).filter(Boolean) as string[];
            if (!currentModuleIds.includes(task.moduleId!)) {
              await updateUserModules(user.id || user.userId || '', [...currentModuleIds, task.moduleId!]);
            }
          })
        );
      }

      const updated = await updateTaskDetails(task.id, {
        managerIds: selectedManagerIds,
        developerIds: selectedDevIds,
        testerIds: selectedTesterIds,
        verifierIds: selectedVerIds,
        deployerIds: selectedDeployerIds,
        deployerId: editDeployerId || undefined,
        rollbackPlan: editRollbackPlan || undefined,
        deploymentTarget: editDeploymentTarget || undefined,
        status: editStatus,
        dateStarted: editDateStarted || undefined,
        plannedEndDate: editPlannedEndDate || undefined,
        clientId: editClientId ? editClientId : undefined,
        clientRequestId: editClientId ? (parseInt(editClientRequestId) || 0) : 0,
        reason: reason || undefined,
      });

      // Merge updated properties back
      if (updated.managers) {
        setSelectedManagerIds(updated.managers.map((m: any) => m.id || m.userId));
      }
      if (updated.developers) {
        setSelectedDevIds(updated.developers.map((d: any) => d.id || d.userId));
      }
      if (updated.testers) {
        setSelectedTesterIds(updated.testers.map((t: any) => t.id || t.userId));
      }
      if (updated.verifiers) {
        setSelectedVerIds(updated.verifiers.map((v: any) => v.id || v.userId));
      }
      if (updated.deployers) {
        setSelectedDeployerIds(updated.deployers.map((d: any) => d.id || d.userId));
      }
      if (updated.dateStarted) {
        setEditDateStarted(updated.dateStarted.split('T')[0]);
      } else {
        setEditDateStarted('');
      }
      if (updated.plannedEndDate) {
        setEditPlannedEndDate(updated.plannedEndDate.split('T')[0]);
      } else {
        setEditPlannedEndDate('');
      }
      setEditDeployerId(updated.deployerId || '');
      setEditRollbackPlan(updated.rollbackPlan || '');
      setEditDeploymentTarget(updated.deploymentTarget || '');
      setEditStatus(updated.status);
      setIsEditingAssignments(false);

      if (onUpdated) {
        onUpdated(updated);
      }
      if (updated.status !== task.status) {
        onClose();
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save resource assignments.');
    } finally {
      setUpdating(false);
    }
  };

  // ── Approve & Assign handler ────────────────────────────────────────────────
  // Runs when manager submits the dedicated Approve & Assign card.
  // Saves developers, verifiers and approved deadline in one call, then
  // moves the patch to ASSIGNED — no separate dropdown click required.
  const handleApproveAndAssign = async () => {
    if (!editPlannedEndDate) {
      setError('Please select an Approved Deadline.');
      return;
    }
    setUpdating(true);
    setError('');
    try {
      // Auto-map users to the module if they are not already members
      const allSelectedIds = [...selectedManagerIds, ...selectedDevIds, ...selectedTesterIds, ...selectedVerIds, ...selectedDeployerIds];
      const usersToMap = usersList.filter(
        (u) =>
          allSelectedIds.includes(u.id || u.userId || '') &&
          task.moduleId &&
          !(u.modules || []).some(
            (m: any) => m.id === task.moduleId || m.moduleId === task.moduleId
          )
      );
      if (usersToMap.length > 0 && task.moduleId) {
        await Promise.all(
          usersToMap.map(async (user) => {
            const currentModuleIds = (user.modules || [])
              .map((m: any) => m.id || m.moduleId)
              .filter(Boolean) as string[];
            if (!currentModuleIds.includes(task.moduleId!)) {
              await updateUserModules(user.id || user.userId || '', [
                ...currentModuleIds,
                task.moduleId!,
              ]);
            }
          })
        );
      }

      const updated = await updateTaskDetails(task.id, {
        managerIds: selectedManagerIds,
        developerIds: selectedDevIds,
        testerIds: selectedTesterIds,
        verifierIds: selectedVerIds,
        deployerIds: selectedDeployerIds,
        status: 'ASSIGNED',
        plannedEndDate: editPlannedEndDate,
        reason: 'Approved and assigned resources',
      });

      // Sync local state
      if (updated.managers)
        setSelectedManagerIds(updated.managers.map((m: any) => m.id || m.userId));
      if (updated.developers)
        setSelectedDevIds(updated.developers.map((d: any) => d.id || d.userId));
      if (updated.testers)
        setSelectedTesterIds(updated.testers.map((t: any) => t.id || t.userId));
      if (updated.verifiers)
        setSelectedVerIds(updated.verifiers.map((v: any) => v.id || v.userId));
      if (updated.deployers)
        setSelectedDeployerIds(updated.deployers.map((d: any) => d.id || d.userId));
      if (updated.plannedEndDate)
        setEditPlannedEndDate(updated.plannedEndDate.split('T')[0]);
      setEditStatus(updated.status);

      if (onUpdated) {
        onUpdated(updated);
      }
      if (updated.status !== task.status) {
        onClose();
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to approve and assign resources.');
    } finally {
      setUpdating(false);
    }
  };

  const saveClientFields = async () => {
    if (!editTitle.trim()) {
      setError('Title is required.');
      return;
    }
    if (!editDescription.trim()) {
      setError('Description is required.');
      return;
    }
    if (!editModuleId) {
      setError('Module is required.');
      return;
    }
    if (!editManagerId) {
      setError('Manager assignment is required.');
      return;
    }

    setUpdating(true);
    setError('');
    try {
      // Update the CLIENT_DEADLINE tag within the description
      let updatedDescription = editDescription.trim();
      // Remove any existing CLIENT_DEADLINE tag
      updatedDescription = updatedDescription.replace(/\n?\[CLIENT_DEADLINE:\s*[^\]]+\]/g, '');
      // Append the new deadline if set
      if (editClientDeadline.trim()) {
        updatedDescription += `\n[CLIENT_DEADLINE: ${editClientDeadline.trim()}]`;
      }
      await updateTaskDetails(task.id, {
        title: editTitle.trim(),
        description: updatedDescription,
        moduleId: editModuleId,
        managerIds: editManagerId ? [editManagerId] : [],
        clientRequestId: parseInt(editClientRequestId) || 0,
      });
      setIsEditingClientFields(false);
      window.location.reload();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save patch details.');
    } finally {
      setUpdating(false);
    }
  };

  const renderUserSelector = (
    label: string,
    allUsersOfRole: TaskUser[],
    selectedIds: string[],
    setSelectedIds: (ids: string[]) => void
  ) => (
    <SearchableUserSelector
      label={label}
      users={allUsersOfRole}
      selectedIds={selectedIds}
      onChange={setSelectedIds}
      emptyLabel="No users found. Loading..."
      placeholder={`Search ${label.replace('*', '').trim().toLowerCase()}...`}
    />
  );

  // CLIENT VIEW (LIMITED, READ-ONLY, STUNNING)
  if (currentUser?.role === 'CLIENT') {
    const assignedResources: string[] = [];
    if (task.manager) assignedResources.push(`${getUserDisplayName(task.manager)} (Manager)`);
    if (task.developers && task.developers.length > 0) {
      task.developers.forEach(d => assignedResources.push(`${getUserDisplayName(d)} (Developer)`));
    }
    if (task.testers && task.testers.length > 0) {
      task.testers.forEach(t => assignedResources.push(`${getUserDisplayName(t)} (Tester)`));
    }
    if (task.verifiers && task.verifiers.length > 0) {
      task.verifiers.forEach(v => assignedResources.push(`${getUserDisplayName(v)} (Verifier)`));
    }
    if (task.deployers && task.deployers.length > 0) {
      task.deployers.forEach(d => assignedResources.push(`${getUserDisplayName(d)} (Deployer)`));
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

        <div className="relative bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl w-[95vw] md:max-w-2xl lg:max-w-4xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 text-white">
          <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-800 bg-gray-800/30 shrink-0">
            <div>
              <div className="flex items-center gap-3 mb-2">
                {isEditingClientFields ? (
                  <select
                    value={editModuleId}
                    onChange={(e) => setEditModuleId(e.target.value)}
                    className="text-xs font-semibold bg-gray-850 border border-gray-700 rounded-md px-2 py-1 text-white focus:outline-none focus:border-primary-500"
                  >
                    <option value="">Select Module</option>
                    {modulesList.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-bold uppercase tracking-wider text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-md border border-primary-500/20">
                    {task.module?.name || 'No Module'}
                  </span>
                )}
                <span className="text-xs font-medium uppercase tracking-wider text-gray-400 bg-gray-800 px-2.5 py-1 rounded-md border border-gray-700">
                  {STATUSES.find(s => s.value === task.status)?.label || task.status}
                </span>
              </div>
              {isEditingClientFields ? (
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="text-xl font-bold bg-gray-850 border border-gray-700 rounded-lg px-3 py-1.5 text-white w-full outline-none focus:border-primary-500 mt-2"
                  placeholder="Patch Title"
                />
              ) : (
                <h2 className="text-2xl font-bold text-white">{task.title}</h2>
              )}
            </div>
            <button onClick={onClose} className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
              <X size={20} />
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-6 flex-1 overflow-y-auto custom-scrollbar">
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-xs px-4 py-3 rounded-xl">
                {error}
              </div>
            )}

            <div className="space-y-2 text-sm text-gray-400">
              <span className="font-semibold uppercase tracking-wider text-gray-500 text-xs">Description</span>
              {isEditingClientFields ? (
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full h-32 bg-gray-850 border border-gray-700 rounded-xl p-3 text-sm text-white outline-none focus:border-primary-500"
                  placeholder="Describe your request..."
                />
              ) : (
                <div className="bg-gray-800/40 p-4 rounded-xl border border-gray-700/50 text-gray-300 space-y-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-500 font-semibold uppercase tracking-wider">Type</span>
                    <span className="text-gray-200 font-medium">{getDescriptionType(task.description) || 'N/A'}</span>
                  </div>
                  <div className="whitespace-pre-wrap max-h-40 overflow-y-auto custom-scrollbar pr-2">
                    {getDescriptionText(task.description) || <span className="text-gray-600 italic">No description.</span>}
                  </div>
                  {getClientDeadline(task.description) && (
                    <div className="flex justify-between items-center text-xs border-t border-gray-700/30 pt-2">
                      <span className="text-gray-500 font-semibold uppercase tracking-wider">Deadline</span>
                      <span className="text-primary-300 font-medium font-mono">{new Date(getClientDeadline(task.description)!).toLocaleDateString()}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-gray-800/30 p-5 rounded-xl border border-gray-700/30 text-sm">
              <div className="space-y-3">

                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Date Given:</span>
                  <span className="text-gray-300 font-medium">{task.dateGiven ? new Date(task.dateGiven).toLocaleDateString() : 'N/A'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Date Started:</span>
                  <span className="text-gray-300 font-medium">{task.dateStarted ? new Date(task.dateStarted).toLocaleDateString() : 'Not started'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Date Ended:</span>
                  <span className="text-gray-300 font-medium">{task.dateEnded ? new Date(task.dateEnded).toLocaleDateString() : 'In progress'}</span>
                </div>
                {getClientDeadline(task.description) && (
                  <div className="flex justify-between items-center border-t border-gray-700/30 pt-2 mt-2">
                    <span className="text-gray-500 font-semibold text-primary-400">Requested Deadline:</span>
                    <span className="text-primary-300 font-medium font-mono">{new Date(getClientDeadline(task.description)!).toLocaleDateString()}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-gray-500 font-semibold text-primary-400">Approved Deadline:</span>
                  {task.plannedEndDate ? (
                    <span className="text-emerald-400 font-medium font-mono">{new Date(task.plannedEndDate).toLocaleDateString()}</span>
                  ) : (
                    <span className="text-amber-400 font-medium italic">Pending Manager Approval</span>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {isEditingClientFields ? (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <span className="text-gray-500 font-semibold block mb-1">Requested Deadline:</span>
                      <input
                        type="date"
                        value={editClientDeadline}
                        onChange={(e) => setEditClientDeadline(e.target.value)}
                        className="w-full bg-gray-850 border border-gray-700 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-primary-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <span className="text-gray-500 font-semibold block mb-1">Manager Assignment:</span>
                      <select
                        value={editManagerId}
                        onChange={(e) => setEditManagerId(e.target.value)}
                        className="w-full bg-gray-850 border border-gray-700 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-primary-500"
                      >
                        <option value="">Select Manager</option>
                        {usersList.filter(u => u.role === 'MANAGER' || u.role === 'ADMIN').map((m) => (
                          <option key={m.id || m.userId} value={m.id || m.userId}>
                            {getUserDisplayName(m)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="text-gray-500 font-semibold mb-1">Assigned Resources:</div>
                    {assignedResources.length > 0 ? (
                      <ul className="list-disc pl-4 text-gray-300 space-y-1">
                        {assignedResources.map((res, i) => (
                          <li key={i}>{res}</li>
                        ))}
                      </ul>
                    ) : (
                      <div className="text-gray-600 italic">No resources assigned.</div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Client Attachments Section */}
            <div className="space-y-2 text-sm text-gray-400">
              <div className="flex justify-between items-center">
                <span className="font-semibold uppercase tracking-wider text-gray-500 text-xs">Attachments ({task.attachments?.length || 0})</span>
              </div>
              {task.attachments && task.attachments.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-800/40 p-4 rounded-xl border border-gray-700/50">
                  {task.attachments.map((attachment: any) => {
                    const fileUrl = getFileUrl(attachment.fileUrl);
                    const formattedSize = attachment.size
                      ? (attachment.size > 1024 * 1024
                        ? `${(attachment.size / (1024 * 1024)).toFixed(1)} MB`
                        : `${(attachment.size / 1024).toFixed(0)} KB`)
                      : 'N/A';
                    const uploaderName = attachment.uploader?.name || attachment.uploader?.username || 'Unknown';
                    const formattedDate = attachment.createdAt
                      ? new Date(attachment.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })
                      : '';
                    const canDelete =
                      attachment.uploaderId === currentUserId ||
                      attachment.uploader?.id === currentUserId ||
                      attachment.uploader?.userId === currentUserId ||
                      currentUser?.role === 'SUPER_ADMIN';

                    return (
                      <div
                        key={attachment.id}
                        className="bg-gray-900/70 border border-gray-700/60 rounded-xl p-3 flex flex-col justify-between gap-2 text-xs text-gray-300 transition-all font-mono"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText size={16} className="text-primary-400 shrink-0" />
                            <span className="truncate font-semibold text-gray-200" title={attachment.fileName}>
                              {attachment.fileName}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-gray-400 font-sans border-t border-gray-800 pt-2 mt-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span>{formattedSize}</span>
                            {formattedDate && (
                              <>
                                <span>•</span>
                                <span>{formattedDate}</span>
                              </>
                            )}
                            <span>•</span>
                            <span className="truncate text-gray-300" title={uploaderName}>By {uploaderName}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewFile({
                                fileName: attachment.fileName,
                                fileUrl,
                                fileType: attachment.fileType,
                                size: attachment.size,
                                createdAt: attachment.createdAt,
                                uploaderName,
                              })}
                              className="p-1 text-gray-400 hover:text-primary-300 hover:bg-gray-800 rounded-lg transition-colors"
                              title="View File"
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadAttachment(fileUrl, attachment.fileName)}
                              className="p-1 text-gray-400 hover:text-green-300 hover:bg-gray-800 rounded-lg transition-colors"
                              title="Download File"
                            >
                              <Download size={14} />
                            </button>
                            {canDelete && !isDeleted && (
                              <button
                                type="button"
                                disabled={deletingAttachmentId === attachment.id}
                                onClick={() => handleDeleteAttachment(attachment.id)}
                                className="p-1 text-gray-500 hover:text-red-400 hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50"
                                title="Delete Attachment"
                              >
                                {deletingAttachmentId === attachment.id ? (
                                  <Loader2 size={14} className="animate-spin text-red-400" />
                                ) : (
                                  <Trash2 size={14} />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-gray-600 italic bg-gray-850 p-4 rounded-xl border border-gray-800 text-center">
                  No files attached.
                </div>
              )}
            </div>

            {task.status === 'DRAFT' && (
              <div className="flex justify-end gap-3 border-t border-gray-800 pt-4">
                {isEditingClientFields ? (
                  <>
                    <button
                      onClick={() => setIsEditingClientFields(false)}
                      disabled={updating}
                      className="rounded-2xl border border-gray-700 px-5 py-3 text-sm text-gray-300 hover:bg-gray-800 transition-colors disabled:opacity-60"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveClientFields}
                      disabled={updating}
                      className="inline-flex items-center justify-center rounded-2xl bg-primary-500 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-400 transition-colors disabled:opacity-60"
                    >
                      {updating ? 'Saving...' : 'Save Changes'}
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={onClose} className="rounded-2xl border border-gray-700 px-5 py-3 text-sm text-gray-300 hover:bg-gray-800 transition-colors">
                      Close
                    </button>
                    <button
                      onClick={() => setIsEditingClientFields(true)}
                      className="rounded-2xl border border-gray-700 px-5 py-3 text-sm text-gray-300 hover:bg-gray-800 transition-colors"
                    >
                      Edit Details
                    </button>
                    <button
                      onClick={() => handleStatusUpdate('PENDING_APPROVAL')}
                      disabled={updating}
                      className="inline-flex items-center justify-center rounded-2xl bg-primary-500 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-400 transition-colors disabled:opacity-60"
                    >
                      {updating ? 'Submitting...' : 'Submit for Manager Review'}
                    </button>
                  </>
                )}
              </div>
            )}

            {task.status === 'PENDING_CLIENT_ACK' && (
              <div className="flex justify-end gap-3 border-t border-gray-800 pt-4">
                <button onClick={onClose} className="rounded-2xl border border-gray-700 px-5 py-3 text-sm text-gray-300 hover:bg-gray-800 transition-colors">
                  Close
                </button>
                <button
                  onClick={() => handleStatusUpdate('ACKNOWLEDGED')}
                  disabled={updating}
                  className="inline-flex items-center justify-center rounded-2xl bg-primary-500 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-400 transition-colors disabled:opacity-60"
                >
                  {updating ? 'Acknowledging...' : 'Acknowledge Completion'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ADMINISTRATIVE AND TEAM MEMBER VIEW
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl w-[95vw] md:max-w-3xl lg:max-w-5xl max-h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="flex items-start justify-between p-4 sm:p-6 border-b border-gray-800 bg-gray-800/30 shrink-0">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-primary-400 bg-primary-500/10 px-2.5 py-1 rounded-md border border-primary-500/20">
                {task.module?.name || 'No Module'}
              </span>
              <span className="text-xs font-medium uppercase tracking-wider text-gray-400 bg-gray-800 px-2.5 py-1 rounded-md border border-gray-700">
                {STATUSES.find(s => s.value === task.status)?.label || task.status}
              </span>
              {isDeleted && (
                <span className="text-xs font-medium uppercase tracking-wider text-red-300 bg-red-500/10 px-2.5 py-1 rounded-md border border-red-500/30">
                  Soft Deleted
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold text-white">{task.title}</h2>
            {/* Show Change ID */}
            {(() => {
              const idMatch = task.description?.match(/\[CHANGE_ID:\s*([^\]]+)\]/);
              const displayId = (task.id && /^\d{12}$/.test(task.id)) ? task.id : (idMatch ? idMatch[1] : task.id);
              if (!displayId) return null;
              return (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-primary-300 font-mono">
                  <span className="text-gray-500">#</span>{displayId}
                </div>
              );
            })()}
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Visual Stepper */}
        {(() => {
          const STAGE_STEPS = [
            'DRAFT',
            'PENDING_APPROVAL',
            'ASSIGNED',
            'IN_DEVELOPMENT',
            'TESTING',
            'MANAGER_REVIEW',
            'DEPLOYMENT',
            'FINAL_TESTING_OF_PATCH',
            'COMPLETED',
            'PENDING_CLIENT_ACK',
            'ACKNOWLEDGED'
          ];
          const lastStepIdx = STAGE_STEPS.length - 1;

          const getActiveIndex = (status: string) => {
            if (status === 'RETURNED_TO_DEVELOPER' || status === 'DELAYED') return STAGE_STEPS.indexOf('IN_DEVELOPMENT');
            if (status === 'REJECTED' || status === 'CANCELLED') return STAGE_STEPS.indexOf('COMPLETED');
            if (status === 'ON_HOLD') {
              const lastValid = [...(task.statusHistory || [])]
                .reverse()
                .find(h => h.newStatus && STAGE_STEPS.includes(h.newStatus) && h.newStatus !== 'ON_HOLD');
              return lastValid ? STAGE_STEPS.indexOf(lastValid.newStatus) : STAGE_STEPS.indexOf('IN_DEVELOPMENT');
            }
            return STAGE_STEPS.indexOf(status);
          };

          const activeIdx = getActiveIndex(task.status);

          const getStageOwner = (idx: number) => {
            if (idx < 0 || idx >= STAGE_STEPS.length) return 'N/A';
            const stage = STAGE_STEPS[idx];
            switch (stage) {
              case 'DRAFT':
                return task.client ? getUserDisplayName(task.client) : (task.author ? getUserDisplayName(task.author) : 'Client / Author');
              case 'PENDING_APPROVAL':
                return task.managers && task.managers.length > 0 ? task.managers.map(getUserDisplayName).join(', ') : 'Managers';
              case 'ASSIGNED':
                return task.developers && task.developers.length > 0 ? task.developers.map(getUserDisplayName).join(', ') : 'Developers';
              case 'IN_DEVELOPMENT':
                return task.developers && task.developers.length > 0 ? task.developers.map(getUserDisplayName).join(', ') : 'Developers';
              case 'TESTING':
                return task.testers && task.testers.length > 0 ? task.testers.map(getUserDisplayName).join(', ') : 'Testers';
              case 'MANAGER_REVIEW':
                return task.managers && task.managers.length > 0 ? task.managers.map(getUserDisplayName).join(', ') : 'Managers';
              case 'DEPLOYMENT':
                return task.deployers && task.deployers.length > 0 ? task.deployers.map(getUserDisplayName).join(', ') : (task.deployer ? getUserDisplayName(task.deployer) : 'Deployers');
              case 'FINAL_TESTING_OF_PATCH':
                return task.verifiers && task.verifiers.length > 0 ? task.verifiers.map(getUserDisplayName).join(', ') : 'Verifiers';
              case 'COMPLETED':
                return task.managers && task.managers.length > 0 ? task.managers.map(getUserDisplayName).join(', ') : 'Managers';
              case 'PENDING_CLIENT_ACK':
                return task.client ? getUserDisplayName(task.client) : 'Client';
              case 'ACKNOWLEDGED':
                return 'Closed';
              default:
                return 'N/A';
            }
          };

          return (
            <div className="bg-gray-950/60 border-b border-gray-800 p-4 shrink-0 space-y-3">
              <div className="flex items-center justify-between overflow-x-auto gap-4 py-2 scrollbar-none">
                {STAGE_STEPS.map((step, idx) => {
                  const isActive = idx === activeIdx;
                  const isCompleted = idx < activeIdx || (idx === lastStepIdx && activeIdx === lastStepIdx);
                  const isDelayed = isActive && (task.status === 'DELAYED' || (task.plannedEndDate && new Date(task.plannedEndDate).getTime() < Date.now()));
                  const isBlocked = isActive && task.status === 'ON_HOLD';

                  let circleColor = 'border-gray-700 text-gray-500 bg-gray-900';
                  let textColor = 'text-gray-500';
                  if (isCompleted) {
                    circleColor = 'border-emerald-500 text-emerald-400 bg-emerald-950/40';
                    textColor = 'text-gray-300';
                  } else if (isActive) {
                    if (isDelayed) {
                      circleColor = 'border-orange-500 text-orange-400 bg-orange-950/40 animate-pulse';
                      textColor = 'text-orange-400 font-bold';
                    } else if (isBlocked) {
                      circleColor = 'border-yellow-500 text-yellow-400 bg-yellow-950/40 animate-pulse';
                      textColor = 'text-yellow-400 font-bold';
                    } else {
                      circleColor = 'border-primary-500 text-primary-400 bg-primary-950/40 shadow shadow-primary-500/20';
                      textColor = 'text-white font-bold';
                    }
                  }

                  return (
                    <div key={idx} className="flex items-center flex-1 last:flex-initial min-w-[90px] group">
                      <div className="flex flex-col items-center gap-1.5 relative">
                        <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-semibold ${circleColor} transition-all`}>
                          {idx + 1}
                        </div>
                        <span className={`text-[10px] uppercase tracking-wider text-center truncate max-w-[100px] ${textColor}`}>
                          {step.replace(/_/g, ' ')}
                        </span>
                      </div>
                      {idx < lastStepIdx && (
                        <div className={`flex-1 h-0.5 mx-2 rounded ${isCompleted ? 'bg-emerald-600' : 'bg-gray-800'}`} />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Ownership Sub-panel */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-gray-900/40 border border-gray-800 rounded-xl px-4 py-2 text-gray-400 w-full">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 tracking-wider">Current Owner:</span>
                  <span className="font-semibold text-gray-200">{activeIdx >= 0 ? getStageOwner(activeIdx) : 'N/A'}</span>
                </div>
                <div className="flex items-center gap-2 border-l border-gray-800/60 pl-3">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 tracking-wider">Previous:</span>
                  <span className="text-gray-300 font-medium">
                    {activeIdx > 0 ? getStageOwner(activeIdx - 1) : 'N/A'}
                  </span>
                </div>
                <div className="flex items-center gap-2 border-l border-gray-800/60 pl-3">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 tracking-wider">Next:</span>
                  <span className="text-gray-400 font-medium">
                    {activeIdx < STAGE_STEPS.length - 1 ? getStageOwner(activeIdx + 1) : 'Closed'}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 custom-scrollbar">

          {/* Main Content Area */}
          <div className="lg:col-span-2 space-y-8">
            <section>
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Description</h3>
              <div className="bg-gray-800/50 rounded-xl border border-gray-700/50 border-l-4 border-l-primary-500 min-h-[100px] overflow-hidden">
                <div className="flex justify-between items-center px-5 py-3 bg-gray-900/40 border-b border-gray-700/40">
                  <span className="text-[11px] text-gray-500 font-semibold uppercase tracking-wider">Type</span>
                  <span className="text-xs text-primary-300 font-semibold bg-primary-500/10 px-2.5 py-1 rounded-md border border-primary-500/20">{getDescriptionType(task.description) || 'N/A'}</span>
                </div>
                <div className="text-gray-300 text-sm leading-relaxed whitespace-pre-wrap px-5 py-4 max-h-40 overflow-y-auto custom-scrollbar pr-3">
                  {getDescriptionText(task.description) || <span className="text-gray-600 italic">No description provided.</span>}
                </div>
                {getClientDeadline(task.description) && (
                  <div className="flex justify-between items-center text-xs px-5 py-3 border-t border-gray-700/40 bg-gray-900/20">
                    <span className="text-gray-500 font-semibold uppercase tracking-wider">Deadline</span>
                    <span className="text-primary-300 font-medium font-mono">{new Date(getClientDeadline(task.description)!).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
            </section>

            {/* Dates Section */}
            <section>
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">Dates</h3>
              <div className="bg-gray-800/50 rounded-xl p-5 border border-gray-700/50 text-white">
                <div className="space-y-3">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500 flex items-center gap-1"><CalendarDays size={14} /> Given</span>
                    <span className="text-gray-300">{task.dateGiven ? new Date(task.dateGiven).toLocaleDateString() : new Date(task.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500 flex items-center gap-1"><Clock size={14} /> Started</span>
                    <span className="text-gray-300">{task.dateStarted ? new Date(task.dateStarted).toLocaleDateString() : 'Not started'}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500 flex items-center gap-1"><CheckCircle2 size={14} /> Ended</span>
                    <span className="text-gray-300">{task.dateEnded ? new Date(task.dateEnded).toLocaleDateString() : 'In progress'}</span>
                  </div>
                  {getClientDeadline(task.description) && (
                    <div className="flex justify-between items-center text-sm border-t border-gray-700/30 pt-2 mt-2">
                      <span className="text-gray-500 flex items-center gap-1 font-semibold"><Clock size={14} /> Requested Deadline</span>
                      <span className="text-primary-300 font-medium font-mono">{new Date(getClientDeadline(task.description)!).toLocaleDateString()}</span>
                    </div>
                  )}
                  {/* Bug 2 fix: Inline editable Approved Deadline */}
                  <div className="border-t border-gray-700/30 pt-2 mt-2">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-500 flex items-center gap-1 font-semibold"><CheckCircle2 size={14} /> Approved Deadline</span>
                      {!isEditingDeadline ? (
                        <div className="flex items-center gap-2">
                          {task.plannedEndDate ? (
                            <span className="text-emerald-400 font-medium font-mono">{new Date(task.plannedEndDate).toLocaleDateString()}</span>
                          ) : (
                            <span className="text-amber-400 font-medium italic">Pending Approval</span>
                          )}
                          {canAssignResources && !isDeleted && !['COMPLETED', 'REJECTED', 'CANCELLED'].includes(task.status) && (
                            <button
                              onClick={() => {
                                setInlineDeadline(task.plannedEndDate ? task.plannedEndDate.split('T')[0] : '');
                                setIsEditingDeadline(true);
                              }}
                              className="text-[10px] font-semibold text-primary-400 hover:text-primary-300 transition-colors bg-primary-500/10 hover:bg-primary-500/20 border border-primary-500/20 px-2 py-0.5 rounded-md"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="date"
                            value={inlineDeadline}
                            onChange={(e) => setInlineDeadline(e.target.value)}
                            className="bg-gray-900 border border-gray-700 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors w-[130px]"
                          />
                          <button
                            onClick={async () => {
                              if (!inlineDeadline) {
                                setError('Please select a deadline date.');
                                return;
                              }
                              setSavingDeadline(true);
                              setError('');
                              try {
                                const updated = await updateTaskDetails(task.id, {
                                  plannedEndDate: inlineDeadline,
                                });
                                setIsEditingDeadline(false);
                                if (onUpdated) onUpdated(updated);
                              } catch (err: any) {
                                setError(err?.response?.data?.error || 'Failed to update deadline.');
                              } finally {
                                setSavingDeadline(false);
                              }
                            }}
                            disabled={savingDeadline}
                            className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 px-2 py-0.5 rounded-md disabled:opacity-50"
                          >
                            {savingDeadline ? '...' : 'Save'}
                          </button>
                          <button
                            onClick={() => setIsEditingDeadline(false)}
                            className="text-[10px] font-semibold text-gray-400 hover:text-gray-300 transition-colors"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Additional Comments Area */}
            <section className="space-y-4">
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-2 text-white">
                <MessageSquare size={16} className="text-primary-400" /> Additional Comments
              </h3>

              {/* Additional Comment Form */}
              <div className="bg-gray-800/50 p-5 rounded-xl border border-gray-700/50 space-y-3">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">Additional Comment</span>
                <form onSubmit={handleCommentSubmit} className="space-y-3">
                  <textarea
                    rows={3}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    disabled={isDeleted || updating}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-primary-500 transition-colors resize-none"
                  />

                  {/* Attachment input row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-900/50 p-3 rounded-lg border border-gray-700/50">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-primary-400 hover:text-primary-300 transition-colors select-none">
                      <Paperclip size={14} className="shrink-0" />
                      <span>Attach File (uploads instantly)</span>
                      <input
                        type="file"
                        className="hidden"
                        disabled={isDeleted || updating}
                        onChange={async (e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            const file = e.target.files[0];
                            setUpdating(true);
                            setCommentError('');
                            try {
                              const formData = new FormData();
                              formData.append('file', file);
                              const taskRes = await api.post(`/tasks/${task.id}/attachments`, formData, {
                                headers: {
                                  'Content-Type': 'multipart/form-data',
                                },
                              });
                              const attachments = taskRes.data.attachments || [];
                              const latestAttachment = attachments[attachments.length - 1];
                              if (latestAttachment) {
                                setCommentFiles([...commentFiles, latestAttachment.fileUrl]);
                              }
                              if (onUpdated) {
                                onUpdated(taskRes.data);
                              }
                            } catch (err: any) {
                              setCommentError(err?.response?.data?.error || 'Failed to upload attachment.');
                            } finally {
                              setUpdating(false);
                            }
                          }
                        }}
                      />
                    </label>
                    <span className="text-[10px] text-gray-500">PDF, patches, zip, images supported</span>
                  </div>

                  {/* Draft files list */}
                  {commentFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {commentFiles.map((fileUrl, idx) => {
                        const fileName = fileUrl.substring(fileUrl.lastIndexOf('/') + 1).split('_')[0] + fileUrl.substring(fileUrl.lastIndexOf('.'));
                        return (
                          <span key={idx} className="inline-flex items-center gap-1.5 bg-gray-800/80 hover:bg-gray-800 text-gray-300 text-xs px-2.5 py-1 rounded-full border border-gray-700/60 transition-all shadow-sm">
                            <File size={12} className="text-primary-400" />
                            <span className="font-mono">{fileName}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setCommentFiles(commentFiles.filter((f) => f !== fileUrl));
                              }}
                              className="text-gray-500 hover:text-red-400 transition-colors p-0.5 rounded-full hover:bg-gray-700/50"
                            >
                              <X size={12} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isDeleted || updating || !commentText.trim()}
                      className="bg-primary-600 hover:bg-primary-500 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5 shadow-lg shadow-primary-600/15 hover:shadow-primary-600/25"
                    >
                      Post
                    </button>
                  </div>
                  {commentError && (
                    <p className="text-xs text-red-400 mt-2 font-medium">{commentError}</p>
                  )}
                </form>
              </div>

              {/* Previous Comments Section */}
              <div className="bg-gray-800/50 p-5 rounded-xl border border-gray-700/50 space-y-3">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block mb-1">Previous Comments</span>
                <div className="space-y-4 max-h-60 overflow-y-auto custom-scrollbar pr-2">
                  {task.comments && task.comments.length > 0 ? (
                    [...task.comments]
                      .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                      .map((comment: any) => (
                        <div key={comment.id} className="flex gap-3">
                          <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center text-xs font-bold text-white shrink-0 shadow-sm border border-gray-600/30">
                            {getUserInitial(comment.user)}
                          </div>
                          <div className="bg-gray-900/60 border border-gray-700/70 rounded-lg p-3.5 flex-1 shadow-sm">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 mb-1.5 border-b border-gray-700/30 pb-1.5">
                              <span className="text-sm font-semibold text-gray-200">
                                {comment.authorName || getUserDisplayName(comment.user)}
                              </span>
                              <div className="flex items-center gap-1.5 text-xs text-gray-400">
                                <span className="px-2 py-0.5 rounded bg-gray-700/60 font-semibold text-[10px] tracking-wider uppercase text-primary-300">
                                  {comment.authorRole || comment.user?.role || 'User'}
                                </span>
                                <span className="text-gray-600">•</span>
                                <span className="text-gray-500 font-mono">
                                  {new Date(comment.createdAt).toLocaleString()}
                                </span>
                              </div>
                            </div>
                            <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-wrap">{comment.content}</p>

                            {/* Comment attachments list */}
                            {comment.files && Array.isArray(comment.files) && comment.files.length > 0 && (
                              <div className="mt-3 pt-2.5 border-t border-gray-700/40 flex flex-wrap gap-2">
                                {comment.files.map((file: any, idx: number) => {
                                  const isUrl = typeof file === 'string' && file.startsWith('/uploads/');
                                  const fileUrl = isUrl ? getFileUrl(file) : '#';
                                  const fileName = isUrl
                                    ? file.substring(file.lastIndexOf('/') + 1).split('_')[0] + file.substring(file.lastIndexOf('.'))
                                    : (typeof file === 'string' ? file : (file.name || 'attachment'));
                                  return (
                                    <a
                                      key={idx}
                                      href={fileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-2 bg-gray-900/60 hover:bg-gray-900/95 border border-gray-700/50 rounded-lg px-3 py-1.5 text-xs text-gray-300 transition-all select-none shadow-sm hover:shadow group max-w-xs shrink-0 font-mono"
                                    >
                                      <FileText size={13} className="text-primary-400 group-hover:scale-105 transition-transform" />
                                      <span className="truncate" title={fileName}>{fileName}</span>
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                  ) : (
                    <div className="text-sm text-gray-500 italic text-center py-6 border border-dashed border-gray-700/60 rounded-xl">
                      No comments yet. Be the first to comment!
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Workflow Timeline Section */}
            <section className="space-y-4">
              <div className="flex items-center gap-4 border-b border-gray-800 pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('timeline')}
                  className={`text-sm font-semibold uppercase tracking-wider flex items-center gap-2 pb-1 transition-colors border-b-2 ${activeTab === 'timeline'
                    ? 'text-primary-400 border-primary-500'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                    }`}
                >
                  <Clock size={16} /> Workflow Timeline
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`text-sm font-semibold uppercase tracking-wider flex items-center gap-2 pb-1 transition-colors border-b-2 ${activeTab === 'audit'
                    ? 'text-primary-400 border-primary-500'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                    }`}
                >
                  <Users size={16} /> Audit Trail
                </button>
              </div>

              {activeTab === 'timeline' ? (
                <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar pr-2">
                  {(() => {
                    const sortedStatusHistory = [...(task.statusHistory || [])].sort((a: any, b: any) => {
                      const timeA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
                      const timeB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
                      return timeB - timeA;
                    });

                    if (sortedStatusHistory.length === 0) {
                      return (
                        <div className="text-xs text-gray-500 italic text-center py-6 border border-dashed border-gray-700/60 rounded-xl">
                          No timeline available.
                        </div>
                      );
                    }

                    return sortedStatusHistory.map((history: any, i: number) => {
                      const prevLabel = STATUSES.find(s => s.value === history.previousStatus)?.label || history.previousStatus || "Draft";
                      const newLabel = STATUSES.find(s => s.value === history.newStatus)?.label || history.newStatus;
                      const actorName = history.actor ? getUserDisplayName(history.actor) : (history.changedByName || history.changedByUsername || 'System / Author');
                      const actorRole = history.actor?.role ? history.actor.role : (history.changedByRole || 'SYSTEM');

                      return (
                        <div key={history.id || i} className="bg-gray-900/60 border border-gray-700/60 rounded-xl p-4 space-y-3">
                          {/* User Name & Role Badge */}
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-white">{actorName}</span>
                              <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-primary-500/20 text-primary-300 border border-primary-500/30">
                                {actorRole}
                              </span>
                            </div>
                          </div>

                          {/* Timestamp */}
                          <div className="text-xs text-gray-400 font-mono">
                            {formatTimelineDate(history.createdAt)}
                          </div>

                          {/* Previous Status → New Status */}
                          <div className="flex items-center gap-2 text-xs font-bold text-white pt-1">
                            <span className="bg-gray-800 px-2.5 py-1 rounded text-gray-300 border border-gray-700">
                              {prevLabel}
                            </span>
                            <span className="text-primary-400 font-bold">→</span>
                            <span className="bg-primary-500/20 text-primary-300 px-2.5 py-1 rounded border border-primary-500/30">
                              {newLabel}
                            </span>
                          </div>

                          {/* Reason */}
                          {history.reason && (
                            <div className="pt-2 border-t border-gray-800/80 space-y-1">
                              <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider block">
                                Reason
                              </span>
                              <p className="text-xs text-gray-300 whitespace-pre-wrap leading-relaxed">
                                {history.reason}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar pr-2">
                  {(() => {
                    const sortedAuditLogs = [...(task.auditLogs || [])].sort((a: any, b: any) => {
                      const timeA = a?.changedAt || a?.createdAt ? new Date(a.changedAt || a.createdAt).getTime() : 0;
                      const timeB = b?.changedAt || b?.createdAt ? new Date(b.changedAt || b.createdAt).getTime() : 0;
                      return timeB - timeA;
                    });

                    if (sortedAuditLogs.length === 0) {
                      return (
                        <div className="text-xs text-gray-500 italic text-center py-6 border border-dashed border-gray-700/60 rounded-xl">
                          No audit trail available.
                        </div>
                      );
                    }

                    return sortedAuditLogs.map((log: any, i: number) => {
                      const actorName = log.actor ? getUserDisplayName(log.actor) : 'System / Author';
                      const actorRole = log.actor?.role ? log.actor.role : 'System';

                      return (
                        <div key={log.id || i} className="bg-gray-900/60 border border-gray-700/60 rounded-xl p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-500 font-medium">
                            <span className="text-gray-400 font-semibold truncate max-w-[200px]" title={task.title}>Field: {log.fieldChanged}</span>
                            <span className="font-mono text-gray-400">{formatTimelineDate(log.changedAt || log.createdAt)}</span>
                          </div>

                          <div className="text-gray-200 font-medium space-y-1">
                            {log.oldValue && (
                              <div className="text-xs text-gray-400">
                                <span className="text-gray-500">Old Value:</span> <span className="bg-gray-900 px-1 py-0.5 rounded border border-gray-800 font-mono text-[11px]">{log.oldValue}</span>
                              </div>
                            )}
                            {log.newValue && (
                              <div className="text-xs text-gray-200">
                                <span className="text-gray-500">New Value:</span> <span className="bg-primary-500/10 text-primary-300 px-1 py-0.5 rounded border border-primary-500/20 font-mono text-[11px]">{log.newValue}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-xs text-gray-300">
                            <span className="font-medium text-gray-200">{actorName}</span>
                            <span className="text-[10px] text-yellow-500 font-bold bg-yellow-500/10 border border-yellow-500/20 px-1.5 py-0.2 rounded uppercase tracking-wider">{actorRole}</span>
                          </div>

                          {log.reason && (
                            <p className="text-xs text-gray-400 italic bg-gray-900/60 px-3 py-2 rounded-lg border border-gray-800/60 mt-1">
                              "{log.reason}"
                            </p>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </section>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">

            {/* Quick Actions (Update Workflow Status) */}
            {nextStatuses.length > 0 && (
              <div className="bg-gray-800/50 rounded-xl p-5 border border-gray-700/50">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2 text-white">
                  <CheckCircle2 size={16} /> Move to Next Stage
                </h3>
                <div className="flex flex-col gap-2">
                  <select
                    value=""
                    onChange={(e) => handleStatusUpdate(e.target.value)}
                    disabled={updating || isDeleted}
                    className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-primary-500 transition-colors disabled:opacity-50"
                  >
                    <option value="">Select next stage...</option>
                    {STATUSES.filter((status) => nextStatuses.includes(status.value)).map(s => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  {updating && <p className="text-xs text-primary-400 text-center mt-1 animate-pulse">Updating...</p>}
                  {error && <p className="text-xs text-danger-300 mt-2">{error}</p>}
                </div>
              </div>
            )}

            {/* ── Acknowledge card (COMPLETED only, assigned manager) ── */}
            {task.status === 'COMPLETED' && currentUser?.role === 'MANAGER' && isTaskManager && !isDeleted && (
              <div className="bg-gray-800/50 rounded-xl p-5 border border-gray-700/50 space-y-2">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-2 text-white">
                  <CheckCircle2 size={16} /> Acknowledge Completion
                </h3>
                <button
                  onClick={() => handleStatusUpdate('ACKNOWLEDGED')}
                  disabled={updating}
                  className="w-full inline-flex items-center justify-center rounded-lg bg-primary-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-primary-400 transition-colors disabled:opacity-50"
                >
                  {updating ? 'Acknowledging...' : 'Acknowledge & Close'}
                </button>
                {task.clientId && (
                  <button
                    onClick={() => handleStatusUpdate('PENDING_CLIENT_ACK')}
                    disabled={updating}
                    className="w-full inline-flex items-center justify-center rounded-lg border border-gray-600 px-3 py-2.5 text-sm font-semibold text-gray-200 hover:bg-gray-700/50 transition-colors disabled:opacity-50"
                  >
                    {updating ? 'Sending...' : 'Send to Client for Acknowledgement'}
                  </button>
                )}
              </div>
            )}

            {/* ── Approve & Assign card (PENDING_APPROVAL only, managers/admins) ── */}
            {task.status === 'PENDING_APPROVAL' && canAssignResources && !isDeleted && (
              <div className="bg-gradient-to-br from-gray-800/90 to-gray-900/70 rounded-xl p-5 border border-primary-500/30 shadow-lg shadow-primary-500/5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2 text-white mb-1">
                    <CheckCircle2 size={16} className="text-primary-400" /> Approve &amp; Assign
                  </h3>
                  <p className="text-[11px] text-gray-400 leading-relaxed">
                    Set the approved deadline and assign developers &amp; verifiers, then click <span className="text-primary-300 font-semibold">Approve</span> to move the patch to the next stage.
                  </p>
                </div>

                <div className="space-y-3.5">
                  {/* Approved Deadline */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                      Approved Deadline
                      {getClientDeadline(task.description) && (
                        <span className="ml-2 text-[10px] text-primary-400 normal-case font-normal">
                          (Client requested: {new Date(getClientDeadline(task.description)!).toLocaleDateString()})
                        </span>
                      )}
                    </label>
                    <input
                      type="date"
                      value={editPlannedEndDate}
                      onChange={(e) => setEditPlannedEndDate(e.target.value)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors"
                    />
                  </div>

                  {/* Developers */}
                  {renderUserSelector(
                    'Developers',
                    usersList.filter((u) => u.role === 'DEVELOPER'),
                    selectedDevIds,
                    setSelectedDevIds
                  )}

                  {/* Testers */}
                  {renderUserSelector(
                    'Testers',
                    usersList.filter((u) => u.role === 'TESTER'),
                    selectedTesterIds,
                    setSelectedTesterIds
                  )}

                  {/* Deployers */}
                  {renderUserSelector(
                    'Deployers',
                    usersList.filter((u) => u.role === 'DEPLOYER'),
                    selectedDeployerIds,
                    setSelectedDeployerIds
                  )}

                  {/* Verifiers */}
                  {renderUserSelector(
                    'Verifiers',
                    usersList.filter((u) => u.role === 'VERIFIER'),
                    selectedVerIds,
                    setSelectedVerIds
                  )}

                  {/* Submit */}
                  <button
                    onClick={handleApproveAndAssign}
                    disabled={updating || !editPlannedEndDate}
                    className="w-full bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-500 hover:to-primary-400 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-lg text-xs transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 size={13} />
                    {updating ? 'Approving…' : 'Approve & Assign Resources'}
                  </button>

                  {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
                </div>
              </div>
            )}

            {/* Bug 3: Auto-assignment alert banner */}
            {autoOpenedAssignment && isEditingAssignments && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3 animate-in slide-in-from-top duration-300">
                <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0 mt-0.5">
                  <Users size={16} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-amber-300">Resource Assignment Required</p>
                  <p className="text-xs text-amber-400/80 mt-1">This patch has been approved but needs developers and verifiers assigned before work can begin.</p>
                </div>
              </div>
            )}

            {/* Dynamic Assignments Panel (Multi-Developer & Multi-Verifier) */}
            <div className={`bg-gray-800/50 rounded-xl p-5 border ${autoOpenedAssignment && isEditingAssignments ? 'border-amber-500/40 ring-1 ring-amber-500/20' : 'border-gray-700/50'}`}>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-2 text-white">
                  <Users size={16} /> Resources
                </h3>
                {canEditResources && !isDeleted && (
                  <button
                    onClick={() => {
                      if (isEditingAssignments) {
                        saveAssignments();
                        setAutoOpenedAssignment(false);
                      } else {
                        setIsEditingAssignments(true);
                      }
                    }}
                    className="text-xs font-semibold text-primary-400 hover:text-primary-300 transition-colors"
                  >
                    {isEditingAssignments ? 'Save' : 'Edit'}
                  </button>
                )}
                {/* Always-visible Add Resource button for admins/managers not in edit mode */}
                {canAssignResources && !isDeleted && !isEditingAssignments && ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(task.status) && (
                  <span className="text-xs text-gray-600 italic">Locked</span>
                )}
              </div>

              {isEditingAssignments ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-gray-400">Workflow Status</span>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors"
                    >
                      {STATUSES.filter(s => s.value === task.status || nextStatuses.includes(s.value)).map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-gray-400">Date Started</span>
                    <input
                      type="date"
                      value={editDateStarted}
                      onChange={(e) => setEditDateStarted(e.target.value)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-gray-400">Approved Deadline</span>
                    <input
                      type="date"
                      value={editPlannedEndDate}
                      onChange={(e) => setEditPlannedEndDate(e.target.value)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors"
                    />
                  </div>

                  {canAssignResources && renderUserSelector(
                    'Managers *',
                    usersList.filter(u => u.role === 'MANAGER' || u.role === 'SUPER_ADMIN'),
                    selectedManagerIds,
                    setSelectedManagerIds
                  )}

                  {canAssignResources && renderUserSelector(
                    'Developers',
                    usersList.filter(u => u.role === 'DEVELOPER'),
                    selectedDevIds,
                    setSelectedDevIds
                  )}

                  {canAssignResources && renderUserSelector(
                    'Testers',
                    usersList.filter(u => u.role === 'TESTER'),
                    selectedTesterIds,
                    setSelectedTesterIds
                  )}

                  {canAssignResources && renderUserSelector(
                    'Verifiers',
                    usersList.filter(u => u.role === 'VERIFIER'),
                    selectedVerIds,
                    setSelectedVerIds
                  )}

                  {canAssignResources && renderUserSelector(
                    'Deployers',
                    usersList.filter(u => u.role === 'DEPLOYER'),
                    selectedDeployerIds,
                    setSelectedDeployerIds
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-gray-400">Deployment Target</span>
                    <input
                      type="text"
                      value={editDeploymentTarget}
                      onChange={(e) => setEditDeploymentTarget(e.target.value)}
                      placeholder="e.g. Production Server, UAT Environment"
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors"
                    />
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-gray-400">Rollback Plan</span>
                    <textarea
                      value={editRollbackPlan}
                      onChange={(e) => setEditRollbackPlan(e.target.value)}
                      placeholder="Describe how to revert if the deployment fails"
                      rows={3}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-primary-500 transition-colors resize-none"
                    />
                  </div>

                  {canAssignResources && (
                    <SearchableUserSelector
                      label="Client Assignment (Optional)"
                      users={usersList.filter(u => u.role === 'CLIENT')}
                      selectedIds={editClientId ? [editClientId] : []}
                      onChange={(ids) => {
                        const val = ids[0] || '';
                        setEditClientId(val);
                        if (!val) {
                          setEditClientRequestId('0');
                        }
                      }}
                      singleSelect
                      emptyLabel="No Client (Internal Request)"
                      placeholder="Search client..."
                    />
                  )}


                </div>
              ) : (
                <div className="space-y-3.5 text-sm text-gray-300">
                  <div className="flex justify-between items-start">
                    <span className="text-gray-500">Client:</span>
                    <span className="font-medium text-gray-200">{task.client ? getUserDisplayName(task.client) : 'Internal Request'}</span>
                  </div>
                  {getClientDeadline(task.description) && (
                    <div className="flex justify-between items-start border-t border-gray-700/30 pt-2.5">
                      <span className="text-gray-500 font-semibold text-primary-400">Requested Deadline:</span>
                      <span className="text-primary-300 font-medium font-mono text-xs">{new Date(getClientDeadline(task.description)!).toLocaleDateString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-start">
                    <span className="text-gray-500 font-semibold text-primary-400">Approved Deadline:</span>
                    {task.plannedEndDate ? (
                      <span className="text-emerald-400 font-medium font-mono text-xs">{new Date(task.plannedEndDate).toLocaleDateString()}</span>
                    ) : (
                      <span className="text-amber-400 font-medium italic text-xs">Pending Manager Approval</span>
                    )}
                  </div>

                  <div className="border-t border-gray-700/30 pt-2.5">
                    <span className="text-gray-500 block mb-1">Managers:</span>
                    {task.managers && task.managers.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        {task.managers.map((m, i) => (
                          <li key={i}>{getUserDisplayName(m)}</li>
                        ))}
                      </ul>
                    ) : task.manager ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        <li>{getUserDisplayName(task.manager)}</li>
                      </ul>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-1">Developers:</span>
                    {task.developers && task.developers.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        {task.developers.map((d, i) => (
                          <li key={i}>{getUserDisplayName(d)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-1">Testers:</span>
                    {task.testers && task.testers.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        {task.testers.map((t, i) => (
                          <li key={i}>{getUserDisplayName(t)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-1">Verifiers:</span>
                    {task.verifiers && task.verifiers.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        {task.verifiers.map((v, i) => (
                          <li key={i}>{getUserDisplayName(v)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-1">Deployers:</span>
                    {task.deployers && task.deployers.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                        {task.deployers.map((d, i) => (
                          <li key={i}>{getUserDisplayName(d)}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500 block mb-1">Deployer:</span>
                    {task.deployer ? (
                      <span className="font-medium text-gray-200">{getUserDisplayName(task.deployer)}</span>
                    ) : (
                      <span className="text-xs text-gray-600 italic">None assigned</span>
                    )}
                  </div>
                  {task.deploymentTarget && (
                    <div>
                      <span className="text-gray-500 block mb-1">Deployment Target:</span>
                      <span className="font-medium text-gray-200 text-xs">{task.deploymentTarget}</span>
                    </div>
                  )}
                  {task.rollbackPlan && (
                    <div>
                      <span className="text-gray-500 block mb-1">Rollback Plan:</span>
                      <p className="font-medium text-gray-200 text-xs whitespace-pre-wrap">{task.rollbackPlan}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {canManageLifecycle && (
              <div className="bg-gray-800/50 rounded-xl p-5 border border-gray-700/50">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4 text-white">Lifecycle</h3>
                <button
                  type="button"
                  onClick={handleDeleteRestore}
                  disabled={updating}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition disabled:opacity-50 ${isDeleted
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-red-600/90 hover:bg-red-500 text-white'
                    }`}
                >
                  {isDeleted ? <RotateCcw size={16} /> : <Trash2 size={16} />}
                  {isDeleted ? 'Restore Patch' : 'Soft Delete Patch'}
                </button>
              </div>
            )}

            {/* Attachments Section */}
            <div className="bg-gray-800/50 rounded-xl p-5 border border-gray-700/50 text-white space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                  <Paperclip size={16} /> Attachments ({task.attachments?.length || 0})
                </h3>
                {/* Upload & Staging Button */}
                {!isDeleted && (
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-primary-400 hover:text-primary-300 transition-colors cursor-pointer select-none bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-xl border border-gray-700">
                    <Paperclip size={13} />
                    <span>Choose Files...</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      disabled={updating}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          const files = Array.from(e.target.files);
                          setStagedAttachments((prev) => [...prev, ...files]);
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              {/* Multi-File Staging Area */}
              {stagedAttachments.length > 0 && (
                <div className="bg-primary-950/40 border border-primary-800/60 rounded-xl p-3 space-y-2.5 animate-fadeIn">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-primary-300 flex items-center gap-1.5">
                      <UploadCloud size={14} /> {stagedAttachments.length} file(s) staged for upload
                    </span>
                    <button
                      type="button"
                      onClick={() => setStagedAttachments([])}
                      className="text-[10px] text-gray-400 hover:text-red-400 transition-colors"
                    >
                      Cancel All
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                    {stagedAttachments.map((f, idx) => {
                      const fSize = f.size > 1024 * 1024
                        ? `${(f.size / (1024 * 1024)).toFixed(1)} MB`
                        : `${(f.size / 1024).toFixed(0)} KB`;
                      return (
                        <div key={idx} className="flex items-center justify-between text-xs bg-gray-900/80 px-2.5 py-1.5 rounded-lg border border-gray-800">
                          <span className="truncate font-mono text-gray-200" title={f.name}>{f.name}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] text-gray-400 font-mono">{fSize}</span>
                            <button
                              type="button"
                              onClick={() => setStagedAttachments((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-gray-500 hover:text-red-400"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-primary-900/60 pt-2">
                    <label className="text-xs text-gray-400 hover:text-gray-200 cursor-pointer px-2 py-1">
                      + Add More
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            setStagedAttachments((prev) => [...prev, ...Array.from(e.target.files!)]);
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={handleConfirmUploadStagedFiles}
                      className="inline-flex items-center gap-1.5 bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold px-3 py-1.5 rounded-xl shadow transition-colors disabled:opacity-50"
                    >
                      {updating ? <Loader2 size={13} className="animate-spin" /> : <UploadCloud size={13} />}
                      <span>Confirm Upload</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Uploaded Attachments List */}
              {task.attachments && task.attachments.length > 0 ? (
                <div className="space-y-2.5 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                  {task.attachments.map((attachment: any) => {
                    const fileUrl = getFileUrl(attachment.fileUrl);
                    const formattedSize = attachment.size
                      ? (attachment.size > 1024 * 1024
                        ? `${(attachment.size / (1024 * 1024)).toFixed(1)} MB`
                        : `${(attachment.size / 1024).toFixed(0)} KB`)
                      : 'N/A';
                    const uploaderName = attachment.uploader?.name || attachment.uploader?.username || 'Unknown';
                    const formattedDate = attachment.createdAt
                      ? new Date(attachment.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })
                      : '';
                    const canDelete =
                      attachment.uploaderId === currentUserId ||
                      attachment.uploader?.id === currentUserId ||
                      attachment.uploader?.userId === currentUserId ||
                      currentUser?.role === 'SUPER_ADMIN';

                    return (
                      <div key={attachment.id} className="bg-gray-900/70 hover:bg-gray-900/90 border border-gray-700/60 rounded-xl p-3 flex flex-col gap-2 transition-all">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText size={16} className="text-primary-400 shrink-0" />
                            <span className="text-xs font-semibold text-gray-200 truncate font-mono" title={attachment.fileName}>
                              {attachment.fileName}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-gray-400 border-t border-gray-800/80 pt-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span>{formattedSize}</span>
                            <span>•</span>
                            <span className="truncate" title={uploaderName}>By {uploaderName}</span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* View / Preview */}
                            <button
                              type="button"
                              onClick={() => setPreviewFile({
                                fileName: attachment.fileName,
                                fileUrl,
                                fileType: attachment.fileType,
                                size: attachment.size,
                                createdAt: attachment.createdAt,
                                uploaderName,
                              })}
                              className="p-1 text-gray-400 hover:text-primary-300 hover:bg-gray-800 rounded-lg transition-colors"
                              title="View File"
                            >
                              <Eye size={14} />
                            </button>

                            {/* Download */}
                            <button
                              type="button"
                              onClick={() => handleDownloadAttachment(fileUrl, attachment.fileName)}
                              className="p-1 text-gray-400 hover:text-green-300 hover:bg-gray-800 rounded-lg transition-colors"
                              title="Download File"
                            >
                              <Download size={14} />
                            </button>

                            {/* Re-upload / Replace */}
                            {!isDeleted && canDelete && (
                              <label
                                className="p-1 text-gray-400 hover:text-amber-300 hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
                                title="Re-upload / Replace File"
                              >
                                <RefreshCw size={13} />
                                <input
                                  type="file"
                                  className="hidden"
                                  onChange={async (e) => {
                                    if (e.target.files && e.target.files.length > 0) {
                                      const file = e.target.files[0];
                                      setUpdating(true);
                                      try {
                                        // Delete existing attachment first
                                        await deleteTaskAttachment(task.id, attachment.id);
                                        // Upload new replacement file
                                        const formData = new FormData();
                                        formData.append('file', file);
                                        const res = await api.post(`/tasks/${task.id}/attachments`, formData, {
                                          headers: { 'Content-Type': 'multipart/form-data' },
                                        });
                                        if (onUpdated) onUpdated(res.data);
                                      } catch (err: any) {
                                        setError(err?.response?.data?.error || 'Failed to replace attachment.');
                                      } finally {
                                        setUpdating(false);
                                      }
                                    }
                                  }}
                                />
                              </label>
                            )}

                            {/* Delete Attachment */}
                            {canDelete && !isDeleted && (
                              <button
                                type="button"
                                disabled={deletingAttachmentId === attachment.id}
                                onClick={() => handleDeleteAttachment(attachment.id)}
                                className="p-1 text-gray-500 hover:text-red-400 hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50"
                                title="Delete Attachment"
                              >
                                {deletingAttachmentId === attachment.id ? (
                                  <Loader2 size={14} className="animate-spin text-red-400" />
                                ) : (
                                  <Trash2 size={14} />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                        {formattedDate && (
                          <span className="text-[9px] text-gray-500 italic">Uploaded {formattedDate}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-gray-500 italic text-center py-4 border border-dashed border-gray-700 rounded-xl">
                  No files attached yet.
                </div>
              )}
            </div>

          </div>
        </div>
      </div>

      {/* File Preview Modal */}
      <FilePreviewModal
        isOpen={!!previewFile}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
      />
    </div>
  );
}


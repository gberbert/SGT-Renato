import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, Box, Text, Card, Flex, Button, Table, Badge, Dialog, TextField, Select, IconButton, TextArea } from '@radix-ui/themes';
import {
  subscribeToTicketTypes,
  saveTicketType,
  deleteTicketType,
  subscribeToWorkflows,
  saveWorkflow,
  deleteWorkflow,
  subscribeToUsers,
  updateUserRole,
  updateUser,
  createUser,
  deleteUser,
  subscribeToSystems,
  saveSystem,
  deleteSystem,
  subscribeToComponents,
  saveComponent,
  deleteComponent,
  subscribeToCustomFields,
  saveCustomField,
  deleteCustomField,
  subscribeToAutomations,
  saveAutomation,
  deleteAutomation,
  subscribeToAISettings,
  saveAISettings,
  subscribeToSquadRoles,
  saveSquadRole,
  deleteSquadRole,
  subscribeToGruposAtendimento,
  saveGrupoAtendimento,
  deleteGrupoAtendimento,
  subscribeToEquipes,
  saveEquipe,
  deleteEquipe,
  subscribeToClassificacaoSistemas,
  saveClassificacaoSistema,
  deleteClassificacaoSistema,
  subscribeToTiposAtendimento,
  saveTipoAtendimento,
  deleteTipoAtendimento,
  subscribeToArcRrc,
  saveArcRrc,
  deleteArcRrc,
  subscribeToTicketClassificacoes,
  saveTicketClassificacao,
  deleteTicketClassificacao,
  subscribeToWorkflowStatuses,
  saveWorkflowStatus,
  deleteWorkflowStatus,
} from '../services/settingsService';
import { Loader2, Trash2, Settings2, Database, Edit2, Zap, Shield, Key, Search, ShieldCheck, Download } from 'lucide-react';
import { Users, LayoutGrid, CheckSquare, Layers, Plus, Briefcase, Bot, Brain } from 'lucide-react';
import WorkflowStagesModal from './WorkflowStagesModal';
import ImportDataExcel from './ImportDataExcel';
import PermissionsManager from './PermissionsManager';
import SquadRolesManagerModal from './SquadRolesManagerModal';
import OperacaoConfig from './operacao/OperacaoConfig';
import OperacaoCarga from './operacao/OperacaoCarga';
import OperacaoMultiCombobox from './operacao/OperacaoMultiCombobox';
import AuditDashboard from './AuditDashboard';
import FinanceiroSettings from './FinanceiroSettings';
import { db, auth, createAuthUser } from '../firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { writeBatch, doc, collection, getDocs, query, orderBy, updateDoc, getCountFromServer, where, limit } from 'firebase/firestore';
import { subscribeToProjects, updateProjectMembers } from '../services/projectService';
import { subscribeToProjectSquads } from '../services/squadService';

const Settings = ({ userRole = 'admin' }) => {
  const [searchParams] = useSearchParams();
  const [ticketTypes, setTicketTypes] = useState([]);
  const [loadingTypes, setLoadingTypes] = useState(true);
  
  const [workflows, setWorkflows] = useState([]);
  const [loadingWorkflows, setLoadingWorkflows] = useState(true);

  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [userSearchTerm, setUserSearchTerm] = useState('');

  const [permissionProfiles, setPermissionProfiles] = useState([]);
  const [loadingPermissionProfiles, setLoadingPermissionProfiles] = useState(true);

  const [systems, setSystems] = useState([]);
  const [loadingSystems, setLoadingSystems] = useState(true);
  const [squads, setSquads] = useState([]);
  const [systemNameFilter, setSystemNameFilter] = useState('');
  const [systemSquadFilter, setSystemSquadFilter] = useState(new Set());
  const [systemNaturezaFilter, setSystemNaturezaFilter] = useState('');
  const [systemContratoFilter, setSystemContratoFilter] = useState(new Set());
  const [systemEquipeFilter, setSystemEquipeFilter] = useState(new Set());
  const [systemClassifFilter, setSystemClassifFilter] = useState(new Set());
  const [systemTipoAtendFilter, setSystemTipoAtendFilter] = useState(new Set());
  const [systemArcRrcFilter, setSystemArcRrcFilter] = useState(new Set());

  const [gruposAtendimento, setGruposAtendimento] = useState([]);
  const [loadingGrupos, setLoadingGrupos] = useState(true);
  const [grupoNameFilter, setGrupoNameFilter] = useState('');

  // ── Workflow Statuses ─────────────────────────────────────────────────────
  const [workflowStatuses, setWorkflowStatuses] = useState([]);
  const [loadingWorkflowStatuses, setLoadingWorkflowStatuses] = useState(true);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [statusData, setStatusData] = useState({ id: '', nome: '', responsavel: '', escopos: [], nivel: '' });
  const [savingStatus, setSavingStatus] = useState(false);
  const [workflowSubTab, setWorkflowSubTab] = useState('workflows');

  // ── Ticket Classificações ─────────────────────────────────────────────────
  const [ticketClassificacoes, setTicketClassificacoes] = useState([]);
  const [loadingClassificacoes, setLoadingClassificacoes] = useState(true);
  const [isClassifModalOpen, setIsClassifModalOpen] = useState(false);
  const [classifData, setClassifData] = useState({ id: '', escopoRelacionado: '', tipo: '', classificacao: '', responsavel: '', nivel: '' });
  const [savingClassif, setSavingClassif] = useState(false);
  const [classifEscopoFilter, setClassifEscopoFilter] = useState('');
  const [classifTipoFilter, setClassifTipoFilter] = useState('');

  // ── Parâmetros de Sistemas ────────────────────────────────────────────────
  const [systemsSubTab, setSystemsSubTab] = useState('sistemas');
  const [systemGrupoSuporteFilter, setSystemGrupoSuporteFilter] = useState('');
  const [systemsSortField, setSystemsSortField] = useState('name');
  const [systemsSortDir, setSystemsSortDir] = useState('asc');
  const [grupoTicketCounts, setGrupoTicketCounts] = useState(new Map());
  const [loadingGrupoTickets, setLoadingGrupoTickets] = useState(false);
  const [loadingStepMsg, setLoadingStepMsg] = useState('');
  const [loadingProgress, setLoadingProgress] = useState({ current: 0, total: 0, step: '' });
  const [gruposViewFilter, setGruposViewFilter] = useState('');
  const [gruposViewSquadFilter, setGruposViewSquadFilter] = useState(new Set());
  const [gruposViewSortField, setGruposViewSortField] = useState('nome');
  const [gruposViewSortDir, setGruposViewSortDir] = useState('asc');
  const [gruposContratoFilter, setGruposContratoFilter] = useState(new Set());
  const [gruposExpandedContratos, setGruposExpandedContratos] = useState(() => new Set());

  const [equipes, setEquipes] = useState([]);
  const [loadingEquipes, setLoadingEquipes] = useState(true);

  const [classificacaoSistemas, setClassificacaoSistemas] = useState([]);
  const [loadingClassificacao, setLoadingClassificacao] = useState(true);

  const [tiposAtendimento, setTiposAtendimento] = useState([]);
  const [loadingTiposAtendimento, setLoadingTiposAtendimento] = useState(true);

  const [arcRrcList, setArcRrcList] = useState([]);
  const [loadingArcRrc, setLoadingArcRrc] = useState(true);

  // Generic modal for all 4 param collections
  const [isParamModalOpen, setIsParamModalOpen] = useState(false);
  const [paramModalConfig, setParamModalConfig] = useState({ title: '', collection: '', data: { id: '', nome: '' } });
  const [savingParam, setSavingParam] = useState(false);

  const [components, setComponents] = useState([]);
  const [loadingComponents, setLoadingComponents] = useState(true);

  const [customFields, setCustomFields] = useState([]);
  const [loadingCustomFields, setLoadingCustomFields] = useState(true);

  const [automations, setAutomations] = useState([]);
  const [loadingAutomations, setLoadingAutomations] = useState(true);

  const [projects, setProjects] = useState([]);
  const [selectedRbacProject, setSelectedRbacProject] = useState('');
  const [rbacMembers, setRbacMembers] = useState({});
  const [savingRbac, setSavingRbac] = useState(false);

  // Config Board Selector (Demandas vs Atividades)
  const [configBoard, setConfigBoard] = useState('demandas');

  // Active Tab State (Responsive Menu)
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'users');

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab) setActiveTab(tab);
  }, [searchParams]);

  // New/Edit Type Modal State
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [typeData, setTypeData] = useState({ name: '', color: 'blue', icon: 'Bug' });
  const [savingType, setSavingType] = useState(false);

  // New Workflow Modal State
  const [isNewWorkflowModalOpen, setIsNewWorkflowModalOpen] = useState(false);
  const [newWorkflowData, setNewWorkflowData] = useState({ name: '', columnsStr: '' });
  const [savingWorkflow, setSavingWorkflow] = useState(false);
  
  const [selectedWorkflowForStages, setSelectedWorkflowForStages] = useState(null);

  // System Modal State
  const [isSystemModalOpen, setIsSystemModalOpen] = useState(false);
  const [systemData, setSystemData] = useState({ name: '' });
  const [projectContratos, setProjectContratos] = useState([]);
  const [savingSystem, setSavingSystem] = useState(false);

  // Grupo Atendimento Modal State
  const [isGrupoModalOpen, setIsGrupoModalOpen] = useState(false);
  const [grupoData, setGrupoData] = useState({ id: '', nome: '', squadId: '' });
  const [savingGrupo, setSavingGrupo] = useState(false);

  // Component Modal State
  const [isComponentModalOpen, setIsComponentModalOpen] = useState(false);
  const [componentData, setComponentData] = useState({ name: '' });
  const [savingComponent, setSavingComponent] = useState(false);

  // User Edit Modal State
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUserData, setEditingUserData] = useState({ id: '', shortName: '', displayName: '', email: '', role: 'user' });
  const [savingUser, setSavingUser] = useState(false);

  // Custom Field Modal State
  const [isCustomFieldModalOpen, setIsCustomFieldModalOpen] = useState(false);
  const [customFieldData, setCustomFieldData] = useState({ name: '', type: 'text', options: '', ticketTypeId: 'all' });
  const [savingCustomField, setSavingCustomField] = useState(false);

  // Automation Modal State
  const [isAutomationModalOpen, setIsAutomationModalOpen] = useState(false);
  const [automationData, setAutomationData] = useState({ name: '', trigger: 'on_create', action: 'send_webhook', target: '' });
  const [savingAutomation, setSavingAutomation] = useState(false);

  // AI Settings State
  const [aiSettings, setAiSettings] = useState({ geminiApiKey: '', efInitialPrompt: '' });
  const [loadingAi, setLoadingAi] = useState(true);
  const [savingAi, setSavingAi] = useState(false);

  // Jira Operacao Inner Tab State
  const [jiraOperacaoTab, setJiraOperacaoTab] = useState('config');

  // Squad Roles Modal State
  const [isSquadRolesModalOpen, setIsSquadRolesModalOpen] = useState(false);
  
  const [squadRoles, setSquadRoles] = useState([]);
  const [loadingSquadRoles, setLoadingSquadRoles] = useState(true);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRoleData, setEditingRoleData] = useState({ id: '', name: '', description: '' });
  const [savingRole, setSavingRole] = useState(false);

  useEffect(() => {
    const unsubscribeTypes = subscribeToTicketTypes((data) => {
      setTicketTypes(data);
      setLoadingTypes(false);
    });
    const unsubscribeWorkflows = subscribeToWorkflows((data) => {
      setWorkflows(data);
      setLoadingWorkflows(false);
    });
    const unsubscribeUsers = subscribeToUsers((data) => {
      setUsers(data);
      setLoadingUsers(false);
    });
    const unsubscribeSystems = subscribeToSystems((data) => {
      setSystems(data);
      setLoadingSystems(false);
    });
    const unsubscribeGrupos = subscribeToGruposAtendimento((data) => {
      setGruposAtendimento(data);
      setLoadingGrupos(false);
    });
    const unsubscribeEquipes = subscribeToEquipes((data) => {
      setEquipes(data);
      setLoadingEquipes(false);
    });
    const unsubscribeClassificacao = subscribeToClassificacaoSistemas((data) => {
      setClassificacaoSistemas(data);
      setLoadingClassificacao(false);
    });
    const unsubscribeTiposAtendimento = subscribeToTiposAtendimento((data) => {
      setTiposAtendimento(data);
      setLoadingTiposAtendimento(false);
    });
    const unsubscribeArcRrc = subscribeToArcRrc((data) => {
      setArcRrcList(data);
      setLoadingArcRrc(false);
    });
    const unsubscribeClassificacoes = subscribeToTicketClassificacoes((data) => {
      setTicketClassificacoes(data);
      setLoadingClassificacoes(false);
    });
    const unsubscribeSquads = subscribeToProjectSquads('all', (data) => {
      setSquads(data);
    });
    const unsubscribeComponents = subscribeToComponents((data) => {
      setComponents(data);
      setLoadingComponents(false);
    });
    const unsubscribeCustomFields = subscribeToCustomFields((data) => {
      setCustomFields(data);
      setLoadingCustomFields(false);
    });
    const unsubscribeAutomations = subscribeToAutomations((data) => {
      setAutomations(data);
      setLoadingAutomations(false);
    });
    const unsubscribeProjects = subscribeToProjects((data) => {
      setProjects(data);
    });
    const unsubscribeAI = subscribeToAISettings((data) => {
      if (data) setAiSettings(data);
      setLoadingAi(false);
    });
    
    const unsubscribeSquadRoles = subscribeToSquadRoles((data) => {
      setSquadRoles(data);
      setLoadingSquadRoles(false);
    });
    const unsubscribeWorkflowStatuses = subscribeToWorkflowStatuses((data) => {
      setWorkflowStatuses(data);
      setLoadingWorkflowStatuses(false);
    });

    async function loadPermissionProfilesOnce() {
      setLoadingPermissionProfiles(true);
      try {
        // permissionProfiles é uma coleção independente do SECOPS
        const { collection, getDocs } = await import('firebase/firestore');
        const snap = await getDocs(collection(db, 'permissionProfiles'));
        const arr = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          arr.push({
            profileId: d.id,
            displayName: data.displayName || d.id,
          });
        });
        setPermissionProfiles(arr);
      } catch (e) {
        console.error('Erro ao listar permissionProfiles:', e);
        setPermissionProfiles([]);
      } finally {
        setLoadingPermissionProfiles(false);
      }
    }
    loadPermissionProfilesOnce();
    return () => {
      unsubscribeTypes();
      unsubscribeWorkflows();
      unsubscribeUsers();
      unsubscribeSystems();
      unsubscribeGrupos();
      unsubscribeEquipes();
      unsubscribeClassificacao();
      unsubscribeTiposAtendimento();
      unsubscribeArcRrc();
      unsubscribeClassificacoes();
      unsubscribeSquads();
      unsubscribeComponents();
      unsubscribeCustomFields();
      unsubscribeAutomations();
      unsubscribeProjects();
      unsubscribeAI();
      unsubscribeSquadRoles();
      unsubscribeWorkflowStatuses();
    };
  }, []);

  const openNewTypeModal = () => {
    setTypeData({ name: '', color: 'blue', icon: 'Bug' });
    setIsTypeModalOpen(true);
  };

  const openEditTypeModal = (type) => {
    setTypeData(type);
    setIsTypeModalOpen(true);
  };

  const handleSaveType = async (e) => {
    e.preventDefault();
    if (!typeData.name.trim()) return;
    setSavingType(true);
    try {
      await saveTicketType({ ...typeData, board: configBoard });
      setIsTypeModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar tipo.");
    } finally {
      setSavingType(false);
    }
  };

  const handleDeleteType = async (id) => {
    if (confirm("Deseja realmente excluir este tipo de ticket?")) {
      await deleteTicketType(id);
    }
  };

  const handleSaveWorkflow = async (e) => {
    e.preventDefault();
    if (!newWorkflowData.name.trim() || !newWorkflowData.columnsStr.trim()) return;
    setSavingWorkflow(true);
    try {
      const colsArray = newWorkflowData.columnsStr.split(',').map(c => {
        const title = c.trim();
        const id = `col-${title.toLowerCase().replace(/\s+/g, '-')}`;
        return { id, title, statusId: id };
      });
      await saveWorkflow({ name: newWorkflowData.name, columns: colsArray, board: configBoard });
      setNewWorkflowData({ name: '', columnsStr: '' });
      setIsNewWorkflowModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar coluna.");
    } finally {
      setSavingWorkflow(false);
    }
  };

  const handleDeleteWorkflow = async (id) => {
    if (confirm("Deseja realmente excluir esta coluna do Kanban?")) {
      await deleteWorkflow(id);
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      await updateUserRole(userId, newRole);
    } catch (e) {
      alert("Erro ao atualizar o papel do usuário.");
    }
  };

  // ── Status do usuário (Ativo / Bloqueado) ────────────────────────────────
  const [unlockModal, setUnlockModal] = useState(null); // { userId, userName }
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const UNLOCK_PASSWORD = 'Fin@SGT2026';

  const handleStatusChange = async (userId, newStatus) => {
    if (newStatus === 'Ativo') {
      // Desbloquear exige senha
      const user = users.find(u => u.id === userId);
      setUnlockPassword('');
      setUnlockError('');
      setUnlockModal({ userId, userName: user?.displayName || user?.email || userId });
      return;
    }
    // Bloquear — aplica diretamente
    try {
      await updateDoc(doc(db, 'users', userId), { status: 'Bloqueado' });
    } catch (e) {
      alert('Erro ao bloquear usuário.');
    }
  };

  const handleConfirmUnlock = async () => {
    if (unlockPassword !== UNLOCK_PASSWORD) {
      setUnlockError('Senha incorreta. Tente novamente.');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', unlockModal.userId), { status: 'Ativo' });
      setUnlockModal(null);
    } catch (e) {
      alert('Erro ao desbloquear usuário.');
    }
  };

  const openNewRoleModal = () => {
    setEditingRoleData({ id: '', name: '', description: '' });
    setIsRoleModalOpen(true);
  };

  const openEditRoleModal = (role) => {
    setEditingRoleData({ id: role.id, name: role.name || '', description: role.description || '' });
    setIsRoleModalOpen(true);
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!editingRoleData.name.trim()) return;
    setSavingRole(true);
    try {
      await saveSquadRole({
        id: editingRoleData.id || undefined,
        name: editingRoleData.name,
        description: editingRoleData.description,
      });
      setIsRoleModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar papel.");
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (roleId) => {
    if (confirm("Deseja realmente excluir este papel?")) {
      await deleteSquadRole(roleId);
    }
  };

  const openNewUserModal = () => {
    // se houver profiles na sessão/coleção, pega o primeiro como default
    const fallbackRole =
      permissionProfiles && permissionProfiles.length > 0
        ? permissionProfiles[0].profileId
        : 'user';

    setEditingUserData({
      id: '',
      shortName: '',
      displayName: '',
      email: '',
      role: fallbackRole,
    });
    setIsUserModalOpen(true);
  };

  const openEditUserModal = (user) => {
    setEditingUserData({ id: user.id, shortName: user.shortName || '', displayName: user.displayName || '', email: user.email || '', role: user.role || 'user' });
    setIsUserModalOpen(true);
  };

  const handleDeleteUser = async (userId) => {
    if (confirm("Deseja realmente excluir este usuário? (Isso não apaga do Firebase Auth)")) {
      await deleteUser(userId);
    }
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUserData.id) {
        await updateUser(editingUserData.id, { 
          shortName: editingUserData.shortName,
          displayName: editingUserData.displayName,
          email: editingUserData.email,
          role: editingUserData.role
        });
      } else {
        // Criar no Auth primeiro (sem enviar email)
        const tempPassword = Math.random().toString(36).slice(-8) + "Aa1@";
        const newUid = await createAuthUser(editingUserData.email, tempPassword, false);

        await createUser({
          id: newUid,
          shortName: editingUserData.shortName,
          displayName: editingUserData.displayName,
          email: editingUserData.email,
          role: editingUserData.role,
          tempPassword: tempPassword
        });
      }
      setIsUserModalOpen(false);
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar usuário. Verifique o console.");
    } finally {
      setSavingUser(false);
    }
  };

  const handlePasswordReset = async (email) => {
    if (!email) return;
    if (confirm(`Deseja enviar um e-mail de redefinição de senha para ${email}?`)) {
      try {
        await sendPasswordResetEmail(auth, email);
        alert(`E-mail de redefinição enviado com sucesso para ${email}!`);
      } catch (error) {
        alert("Erro ao enviar e-mail: " + error.message);
      }
    }
  };

  // ── Parâmetros de Sistemas handlers ──────────────────────────────────────
  const openNewParamModal = (title, collectionKey) => {
    setParamModalConfig({ title, collection: collectionKey, data: { id: '', nome: '', descricao: '', preco: 0, totalSistemas: 0 } });
    setIsParamModalOpen(true);
  };

  const openEditParamModal = (title, collectionKey, item) => {
    const totalSistemas = collectionKey === 'arcRrc'
      ? systems.filter(s => s.arcRrcId === item.id).length
      : 0;
    setParamModalConfig({ title, collection: collectionKey, data: { id: item.id, nome: item.nome || '', descricao: item.descricao || '', preco: item.preco || 0, totalSistemas } });
    setIsParamModalOpen(true);
  };

  const handleSaveParam = async (e) => {
    e.preventDefault();
    if (!paramModalConfig.data.nome.trim()) return;
    setSavingParam(true);
    try {
      const { collection: col, data } = paramModalConfig;
      if (col === 'equipes') await saveEquipe(data);
      else if (col === 'classificacaoSistemas') await saveClassificacaoSistema(data);
      else if (col === 'tipoAtendimento') await saveTipoAtendimento(data);
      else if (col === 'arcRrc') await saveArcRrc(data);
      setIsParamModalOpen(false);
    } catch (err) {
      alert('Erro ao salvar. Verifique o console.');
    } finally {
      setSavingParam(false);
    }
  };

  const handleDeleteParam = async (collectionKey, id) => {
    if (!confirm('Deseja realmente excluir este item?')) return;
    try {
      if (collectionKey === 'equipes') await deleteEquipe(id);
      else if (collectionKey === 'classificacaoSistemas') await deleteClassificacaoSistema(id);
      else if (collectionKey === 'tipoAtendimento') await deleteTipoAtendimento(id);
      else if (collectionKey === 'arcRrc') await deleteArcRrc(id);
    } catch (err) {
      alert('Erro ao excluir. Verifique o console.');
    }
  };

  const openNewGrupoModal = () => {
    setGrupoData({ id: '', nome: '', squadId: '' });
    setIsGrupoModalOpen(true);
  };

  const openEditGrupoModal = (grupo) => {
    setGrupoData({ id: grupo.id, nome: grupo.nome || '', squadId: grupo.squadId || '' });
    setIsGrupoModalOpen(true);
  };

  const handleSaveGrupo = async (e) => {
    e.preventDefault();
    if (!grupoData.nome.trim()) return;
    setSavingGrupo(true);
    try {
      await saveGrupoAtendimento(grupoData);
      setIsGrupoModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar grupo de atendimento.");
    } finally {
      setSavingGrupo(false);
    }
  };

  const handleDeleteGrupo = async (id) => {
    if (confirm("Deseja realmente excluir este grupo de atendimento?")) {
      await deleteGrupoAtendimento(id);
    }
  };

  const openNewSystemModal = () => {
    setSystemData({
      name: '', projectId: '', grupoSuporte: '', squadId: '', contratoId: '', contratoNome: '',
      equipeId: '', equipeNome: '', classificacaoId: '', classificacaoNome: '',
      tipoAtendimentoId: '', tipoAtendimentoNome: '', arcRrcId: '', arcRrcNome: '',
      status: 'Ativo', tecnologias: [], bancoDados: [],
    });
    setProjectContratos([]);
    setIsSystemModalOpen(true);
  };

  const openEditSystemModal = (sys) => {
    setSystemData({
      grupoSuporte: '', squadId: '', contratoId: '', contratoNome: '',
      equipeId: '', equipeNome: '', classificacaoId: '', classificacaoNome: '',
      tipoAtendimentoId: '', tipoAtendimentoNome: '', arcRrcId: '', arcRrcNome: '',
      status: 'Ativo', tecnologias: [], bancoDados: [],
      ...sys,
    });
    setIsSystemModalOpen(true);
  };

  useEffect(() => {
    if (!systemData.projectId || !isSystemModalOpen) { setProjectContratos([]); return; }
    getDocs(query(collection(db, 'projects', systemData.projectId, 'contratos'), orderBy('createdAt', 'asc')))
      .then(snap => setProjectContratos(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => setProjectContratos([]));
  }, [systemData.projectId, isSystemModalOpen]);

  const handleSaveSystem = async (e) => {
    e.preventDefault();
    if (!systemData.name.trim()) return;
    if (!systemData.projectId) {
      alert("Por favor, selecione um Projeto para associar.");
      return;
    }
    setSavingSystem(true);
    try {
      if (systemData.id) {
        await saveSystem(systemData);
      } else {
        const names = systemData.name.split('\n').map(n => n.trim()).filter(n => n);
        for (const name of names) {
          await saveSystem({
            ...systemData,
            name,
            projectId: systemData.projectId,
            grupoSuporte: systemData.grupoSuporte || '',
            squadId: systemData.squadId || '',
            contratoId: systemData.contratoId || '',
            contratoNome: systemData.contratoNome || '',
            equipeId: systemData.equipeId || '',
            equipeNome: systemData.equipeNome || '',
            classificacaoId: systemData.classificacaoId || '',
            classificacaoNome: systemData.classificacaoNome || '',
            tipoAtendimentoId: systemData.tipoAtendimentoId || '',
            tipoAtendimentoNome: systemData.tipoAtendimentoNome || '',
            arcRrcId: systemData.arcRrcId || '',
            arcRrcNome: systemData.arcRrcNome || '',
          });
        }
      }
      setIsSystemModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar sistema.");
    } finally {
      setSavingSystem(false);
    }
  };

  const handleDeleteSystem = async (id) => {
    if (confirm("Deseja realmente excluir este sistema?")) await deleteSystem(id);
  };

  const handleExportSystems = () => {
    const filtered = systems.filter(sys => {
      const matchName = systemNameFilter
        ? (sys.name || '').toLowerCase().includes(systemNameFilter.toLowerCase())
        : true;
      const matchSquad = systemSquadFilter.size === 0 ? true :
        (systemSquadFilter.has('__none__') && !sys.squadId) ||
        (sys.squadId && systemSquadFilter.has(sys.squadId));
      const matchNatureza = systemNaturezaFilter
        ? (sys.naturezaIniciativa || sys.naturezaOperacao || '') === systemNaturezaFilter
        : true;
      const matchContrato = systemContratoFilter.size === 0 ? true :
        (systemContratoFilter.has('__none__') && !sys.contratoNome) ||
        (sys.contratoNome && systemContratoFilter.has(sys.contratoNome));
      return matchName && matchSquad && matchNatureza && matchContrato;
    });

    if (filtered.length === 0) {
      alert('Nenhum sistema para exportar.');
      return;
    }

    import('xlsx').then(({ utils: XLSXUtils, writeFile }) => {
      // Coleta TODOS os campos presentes nos sistemas, não apenas os padrão
      const allFieldsSet = new Set();
      filtered.forEach(sys => {
        Object.keys(sys).forEach(key => {
          allFieldsSet.add(key);
        });
      });

      // Define ordem dos campos principais (mapeamento de campos internos para exibição)
      const fieldOrder = {
        'id': 'ID',
        'name': 'Nome',
        'projectId': 'ID do Projeto',
        'grupoSuporte': 'Grupo de Suporte',
        'squadId': 'ID da Squad',
        'naturezaIniciativa': 'Natureza da Iniciativa',
        'naturezaOperacao': 'Natureza da Operação',
        'createdAt': 'Data de Criação',
        'updatedAt': 'Data de Atualização',
      };

      // Campos principais que vão aparecer primeiro
      const mainFieldsKeys = ['id', 'name', 'projectId', 'grupoSuporte', 'squadId', 'naturezaIniciativa', 'naturezaOperacao', 'createdAt', 'updatedAt'];
      
      // Campos adicionais (excluindo os principais)
      const additionalFieldsKeys = Array.from(allFieldsSet)
        .filter(key => !mainFieldsKeys.includes(key))
        .sort();

      const data = filtered.map(sys => {
        const proj = projects.find(p => p.id === sys.projectId);
        const squad = squads.find(s => s.id === sys.squadId);
        
        // Formata datas
        const createdAtDate = sys.createdAt 
          ? (typeof sys.createdAt.toDate === 'function' 
              ? new Date(sys.createdAt.toDate()).toLocaleString('pt-BR')
              : new Date(sys.createdAt).toLocaleString('pt-BR'))
          : '';
        const updatedAtDate = sys.updatedAt 
          ? (typeof sys.updatedAt.toDate === 'function'
              ? new Date(sys.updatedAt.toDate()).toLocaleString('pt-BR')
              : new Date(sys.updatedAt).toLocaleString('pt-BR'))
          : '';
        
        const row = {};

        // Preenche campos principais
        mainFieldsKeys.forEach(key => {
          if (allFieldsSet.has(key)) {
            const displayKey = fieldOrder[key] || key;
            if (key === 'id') row[displayKey] = sys.id || '';
            else if (key === 'name') row[displayKey] = sys.name || '';
            else if (key === 'projectId') row[displayKey] = sys.projectId || '';
            else if (key === 'grupoSuporte') row[displayKey] = sys.grupoSuporte || '';
            else if (key === 'squadId') row[displayKey] = sys.squadId || '';
            else if (key === 'naturezaIniciativa') row[displayKey] = sys.naturezaIniciativa || '';
            else if (key === 'naturezaOperacao') row[displayKey] = sys.naturezaOperacao || '';
            else if (key === 'createdAt') row[displayKey] = createdAtDate;
            else if (key === 'updatedAt') row[displayKey] = updatedAtDate;
          }
        });

        // Adiciona resolução de nomes para Projeto e Squad (colunas informativas)
        row['Projeto'] = proj ? proj.name : '';
        row['Squad'] = squad ? squad.name : '';

        // Preenche campos adicionais dinamicamente
        additionalFieldsKeys.forEach(field => {
          const value = sys[field];
          if (value === undefined || value === null) {
            row[field] = '';
          } else if (value instanceof Object && typeof value.toDate === 'function') {
            row[field] = new Date(value.toDate()).toLocaleString('pt-BR');
          } else if (Array.isArray(value)) {
            row[field] = JSON.stringify(value);
          } else if (typeof value === 'object') {
            row[field] = JSON.stringify(value);
          } else {
            row[field] = String(value);
          }
        });

        return row;
      });

      // Monta lista de headers na ordem correta
      const finalHeaders = [];
      mainFieldsKeys.forEach(key => {
        if (allFieldsSet.has(key)) {
          finalHeaders.push(fieldOrder[key] || key);
        }
      });
      // Adiciona colunas informativas (Projeto e Squad)
      finalHeaders.push('Projeto', 'Squad');
      // Adiciona campos adicionais ao final
      additionalFieldsKeys.forEach(field => {
        finalHeaders.push(field);
      });

      const ws = XLSXUtils.json_to_sheet(data, { header: finalHeaders });

      // Define largura das colunas automaticamente
      ws['!cols'] = finalHeaders.map(h => {
        if (h === 'Nome' || h === 'name') return { wch: 45 };
        if (h === 'Projeto' || h === 'ID do Projeto') return { wch: 35 };
        if (h === 'Grupo de Suporte' || h === 'grupoSuporte') return { wch: 28 };
        if (h === 'Squad' || h === 'ID da Squad') return { wch: 25 };
        if (h.includes('Data') || h.includes('data')) return { wch: 25 };
        if (h.includes('ID') || h.includes('id')) return { wch: 26 };
        return { wch: 20 };
      });

      const wb = XLSXUtils.book_new();
      XLSXUtils.book_append_sheet(wb, ws, 'Sistemas');

      const filename = `sistemas_export_${new Date().toISOString().slice(0, 10)}.xlsx`;
      writeFile(wb, filename);
      
      // Feedback ao usuário
      alert(`Exportação realizada com sucesso!\n${filtered.length} sistema(s) exportado(s) com ${finalHeaders.length} coluna(s).`);
    }).catch(err => {
      console.error('Erro ao exportar XLSX:', err);
      alert('Erro ao exportar arquivo. Verifique o console.');
    });
  };

  const openNewComponentModal = () => {
    setComponentData({ name: '' });
    setIsComponentModalOpen(true);
  };

  const openEditComponentModal = (comp) => {
    setComponentData(comp);
    setIsComponentModalOpen(true);
  };

  const handleSaveComponent = async (e) => {
    e.preventDefault();
    if (!componentData.name.trim()) return;
    setSavingComponent(true);
    try {
      await saveComponent(componentData);
      setIsComponentModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar componente.");
    } finally {
      setSavingComponent(false);
    }
  };

  const handleDeleteComponent = async (id) => {
    if (confirm("Deseja realmente excluir este componente?")) await deleteComponent(id);
  };

  const openNewCustomFieldModal = () => {
    setCustomFieldData({ name: '', type: 'text', options: '', ticketTypeId: 'all' });
    setIsCustomFieldModalOpen(true);
  };

  const openEditCustomFieldModal = (field) => {
    setCustomFieldData(field);
    setIsCustomFieldModalOpen(true);
  };

  const handleSaveCustomField = async (e) => {
    e.preventDefault();
    if (!customFieldData.name.trim()) return;
    setSavingCustomField(true);
    try {
      await saveCustomField(customFieldData);
      setIsCustomFieldModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar campo customizado.");
    } finally {
      setSavingCustomField(false);
    }
  };

  const handleDeleteCustomField = async (id) => {
    if (confirm("Deseja realmente excluir este campo customizado?")) await deleteCustomField(id);
  };

  const openNewAutomationModal = () => {
    setAutomationData({ name: '', trigger: 'on_create', action: 'send_webhook', target: '' });
    setIsAutomationModalOpen(true);
  };

  const handleSaveAutomation = async (e) => {
    e.preventDefault();
    setSavingAutomation(true);
    try {
      await saveAutomation(automationData);
      setIsAutomationModalOpen(false);
    } catch (err) {
      alert("Erro ao salvar automação.");
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleDeleteAutomation = async (id) => {
    if (confirm("Deseja realmente excluir esta automação?")) await deleteAutomation(id);
  };

  const handleProjectSelectForRbac = (projectId) => {
    setSelectedRbacProject(projectId);
    const proj = projects.find(p => p.id === projectId);
    if (proj && proj.members) {
      setRbacMembers(proj.members);
    } else {
      setRbacMembers({});
    }
  };

  const handleSaveRbac = async () => {
    if (!selectedRbacProject) return;
    setSavingRbac(true);
    try {
      await updateProjectMembers(selectedRbacProject, rbacMembers);
      alert("Acessos salvos com sucesso!");
    } catch (err) {
      alert("Erro ao salvar acessos.");
    } finally {
      setSavingRbac(false);
    }
  };

  const handleInjectHolidays = async () => {
    try {
      if(!confirm("Atenção! Isso vai gravar 5570 municípios no Firebase. Deseja continuar?")) return;
      alert("Iniciando injeção... Por favor, não feche a janela até o aviso de Sucesso.");
      
      const response = await fetch('/feriados_brasil_completo.json');
      const data = await response.json();
      
      let batch = writeBatch(db);
      let count = 0;
      let total = 0;

      for (const city of data) {
        const ref = doc(db, 'municipios', city.ibge_id.toString());
        batch.set(ref, city);
        count++;
        total++;

        if (count >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          count = 0;
          console.log(`Lote gravado: ${total}/${data.length}`);
        }
      }
      
      if (count > 0) {
        await batch.commit();
      }

      alert(`Sucesso! ${total} municípios injetados no banco de dados.`);
    } catch (e) {
      console.error(e);
      alert("Erro ao injetar feriados: " + e.message);
    }
  };
  const handleSaveAI = async () => {
    setSavingAi(true);
    try {
      await saveAISettings(aiSettings);
      alert("Configurações de IA salvas com sucesso!");
    } catch (err) {
      alert("Erro ao salvar configurações de IA.");
    } finally {
      setSavingAi(false);
    }
  };

  return (
    <div className="view-content" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div className="welcome-banner" style={{ marginBottom: 0 }}>
        <Flex justify="between" align="center" wrap="wrap" gap="4">
          <Box>
            <Text as="h1" size="6" weight="bold">Configurações do Sistema</Text>
            <Text as="p" size="3" color="gray">Área administrativa para parametrização do SGT.</Text>
          </Box>
          <Box>
            <Flex gap="2" style={{ background: 'var(--gray-3)', padding: '4px', borderRadius: 'var(--border-radius)' }}>
              <Button 
                variant={configBoard === 'demandas' ? 'solid' : 'ghost'} 
                onClick={() => setConfigBoard('demandas')}
                style={{ cursor: 'pointer' }}
              >
                Quadro: Demandas
              </Button>
              <Button 
                variant={configBoard === 'atividades' ? 'solid' : 'ghost'} 
                onClick={() => setConfigBoard('atividades')}
                style={{ cursor: 'pointer' }}
              >
                Quadro de desenvolvimento
              </Button>
            </Flex>
          </Box>
        </Flex>
      </div>

      <Card size="4" style={{ flexGrow: 1 }}>
        <Tabs.Root value={activeTab} onValueChange={setActiveTab}>
          
          {/* Desktop Classic Tabs */}
              <Box className="hide-on-mobile">
            <Tabs.List style={{ flexWrap: 'wrap' }}>
              <Tabs.Trigger value="users">Usuários</Tabs.Trigger>
              <Tabs.Trigger value="systems">Sistemas</Tabs.Trigger>
              <Tabs.Trigger value="gruposAtendimento">Grupos de Atendimento</Tabs.Trigger>
              <Tabs.Trigger value="components">Componentes (Tags)</Tabs.Trigger>
              <Tabs.Trigger value="squadRoles"><Briefcase size={14} style={{ display: 'inline', marginRight: 4 }}/> Papéis de Squad</Tabs.Trigger>
              <Tabs.Trigger value="ticketTypes">Tipos de Ticket</Tabs.Trigger>
              <Tabs.Trigger value="customFields">Campos Custom</Tabs.Trigger>
              <Tabs.Trigger value="workflows">Workflows</Tabs.Trigger>
              <Tabs.Trigger value="automations">Automações</Tabs.Trigger>
              <Tabs.Trigger value="ai"><Zap size={14} style={{ display: 'inline', marginRight: 4 }}/> IA (Gemini)</Tabs.Trigger>
              <Tabs.Trigger value="rbac"><Shield size={14} style={{ display: 'inline', marginRight: 4 }}/> RBAC</Tabs.Trigger>
              <Tabs.Trigger value="secopsPermissions"><Key size={14} style={{ display: 'inline', marginRight: 4 }}/> Permissões</Tabs.Trigger>
              <Tabs.Trigger value="jiraOperacao"><Database size={14} style={{ display: 'inline', marginRight: 4 }}/> Jira Operação</Tabs.Trigger>
              <Tabs.Trigger value="auditoria"><ShieldCheck size={14} style={{ display: 'inline', marginRight: 4 }}/> Auditoria</Tabs.Trigger>
              <Tabs.Trigger value="financeiro"><span style={{ display: 'inline', marginRight: 4 }}>💰</span> Financeiro</Tabs.Trigger>
              <Tabs.Trigger value="classificacoes">🏷️ Classificações</Tabs.Trigger>
            </Tabs.List>
          </Box>

          {/* Mobile Modern Dropdown Menu */}
          <Box className="show-on-mobile-block" mb="4">
            <Text as="div" size="2" weight="bold" mb="2">Selecione a Configuração</Text>
            <Select.Root value={activeTab} onValueChange={setActiveTab}>
              <Select.Trigger style={{ width: '100%', height: '40px' }} />
              <Select.Content>
                <Select.Item value="users">Usuários</Select.Item>
                <Select.Item value="systems">Sistemas</Select.Item>
                <Select.Item value="gruposAtendimento">Grupos de Atendimento</Select.Item>
                <Select.Item value="components">Componentes (Tags)</Select.Item>
                <Select.Item value="squadRoles">Papéis de Squad</Select.Item>
                <Select.Item value="ticketTypes">Tipos de Ticket</Select.Item>
                <Select.Item value="customFields">Campos Custom</Select.Item>
                <Select.Item value="workflows">Workflows</Select.Item>
                <Select.Item value="automations">Automações</Select.Item>
                <Select.Item value="ai">IA (Gemini)</Select.Item>
                <Select.Item value="rbac">RBAC (Acessos)</Select.Item>
                <Select.Item value="secopsPermissions">SECOPS - Permissões</Select.Item>
                <Select.Item value="jiraOperacao">Jira Operação</Select.Item>
                <Select.Item value="auditoria">Auditoria</Select.Item>
                <Select.Item value="financeiro">💰 Financeiro</Select.Item>
                <Select.Item value="classificacoes">🏷️ Classificações</Select.Item>
              </Select.Content>
            </Select.Root>
          </Box>

          <Box pt="4">
            {/* USERS TAB */}
            <Tabs.Content value="users">
              <Flex justify="between" align="center" mb="4">
                <Box>
                  <Text as="h2" size="4" weight="bold">Gestão de Usuários</Text>
                  <Text color="gray" as="p">Gerencie os usuários, papéis e os nomes exibidos.</Text>
                </Box>
                <Button size="3" onClick={() => setIsUserModalOpen(true)}>
                  <Plus size={18} />
                  Novo Usuário
                </Button>
              </Flex>

              <Flex mb="4" align="center" gap="3">
                <TextField.Root
                  placeholder="Pesquisar usuários (nome, e-mail, nome resumido)..."
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  style={{ flexGrow: 1 }}
                >
                  <TextField.Slot>
                    <Search size={16} />
                  </TextField.Slot>
                </TextField.Root>
              </Flex>

              <ImportDataExcel />
              {loadingUsers ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome / E-mail</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Nome Resumido</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Senha Provisória</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Data de Ingresso</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Status</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações / Papel (Role)</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {users
                      .filter(u => {
                        const term = userSearchTerm.toLowerCase();
                        return (
                          (u.displayName || '').toLowerCase().includes(term) ||
                          (u.email || '').toLowerCase().includes(term) ||
                          (u.shortName || '').toLowerCase().includes(term)
                        );
                      })
                      .map(u => (
                      <Table.Row key={u.id} align="center">
                        <Table.Cell>
                          <Flex direction="column">
                            <Text weight="bold">{u.displayName || 'Sem Nome'}</Text>
                            <Text size="1" color="gray">{u.email}</Text>
                          </Flex>
                        </Table.Cell>
                        <Table.Cell>{u.shortName || '-'}</Table.Cell>
                        <Table.Cell>
                          {u.tempPassword ? <Text color="ruby" weight="bold">{u.tempPassword}</Text> : <Text color="gray">-</Text>}
                        </Table.Cell>
                        <Table.Cell>
                          {u.createdAt ? new Date(u.createdAt.toDate()).toLocaleDateString() : 'N/A'}
                        </Table.Cell>
                        <Table.Cell>
                          <Select.Root
                            value={u.status || 'Ativo'}
                            onValueChange={(val) => handleStatusChange(u.id, val)}
                          >
                            <Select.Trigger />
                            <Select.Content>
                              <Select.Item value="Ativo">
                                <Flex align="center" gap="1">
                                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />
                                  Ativo
                                </Flex>
                              </Select.Item>
                              <Select.Item value="Bloqueado">
                                <Flex align="center" gap="1">
                                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
                                  Bloqueado
                                </Flex>
                              </Select.Item>
                            </Select.Content>
                          </Select.Root>
                        </Table.Cell>
                        <Table.Cell justify="end">
                          <Flex align="center" gap="2" justify="end">
                            <IconButton size="1" color="indigo" variant="soft" onClick={() => handlePasswordReset(u.email)} title="Enviar Reset de Senha">
                              <Key size={14} />
                            </IconButton>
                            <IconButton size="1" variant="soft" onClick={() => openEditUserModal(u)} title="Editar Usuário">
                              <Edit2 size={14} />
                            </IconButton>
                            <IconButton size="1" color="red" variant="soft" onClick={() => handleDeleteUser(u.id)}>
                              <Trash2 size={14} />
                            </IconButton>
                            <Select.Root
                              value={u.role}
                              onValueChange={(val) => handleRoleChange(u.id, val)}
                              disabled={loadingPermissionProfiles}
                            >
                              <Select.Trigger />
                              <Select.Content>
                                {permissionProfiles.length === 0 ? (
                                  <Select.Item value={u.role || 'user'}>{u.role || 'user'}</Select.Item>
                                ) : (
                                  permissionProfiles.map((p) => (
                                    <Select.Item key={p.profileId} value={p.profileId}>
                                      {p.displayName}
                                    </Select.Item>
                                  ))
                                )}
                              </Select.Content>
                            </Select.Root>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* SYSTEMS TAB */}
            <Tabs.Content value="systems">

              {/* Sub-navigation bar — estilo similar ao anexo */}
              <Flex gap="2" wrap="wrap" mb="5" style={{ borderBottom: '1px solid var(--gray-4)', paddingBottom: '12px' }}>
                {[
                  { key: 'sistemas', label: '🖥️ Gerenciar Sistemas' },
                  { key: 'grupos', label: '📊 Grupos & Tickets' },
                  { key: 'equipes', label: '👥 Equipe' },
                  { key: 'classificacao', label: '🏷️ Classificação Sistemas' },
                  { key: 'tipoAtendimento', label: '📋 Tipo Atendimento' },
                  { key: 'arcRrc', label: '⚡ ARC/RRC' },
                ].map(({ key, label }) => {
                  const isActive = systemsSubTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSystemsSubTab(key)}
                      style={{
                        padding: '7px 18px',
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 700,
                        letterSpacing: '0.03em',
                        cursor: 'pointer',
                        border: isActive ? '2px solid var(--accent-9)' : '1.5px solid var(--gray-6)',
                        background: isActive ? 'var(--accent-2)' : 'var(--gray-2)',
                        color: isActive ? 'var(--accent-11)' : 'var(--gray-11)',
                        transition: 'all 0.15s',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </Flex>

              {/* ── Gerenciar Sistemas ── */}
              {systemsSubTab === 'sistemas' && (<>
              <Flex justify="between" align="center" mb="4">
                <Text as="h2" size="4" weight="bold">Sistemas</Text>
                <Flex gap="2">
                  <Button size="2" variant="soft" color="gray" onClick={handleExportSystems} disabled={loadingSystems}>
                    <Download size={14} /> Exportar XLSX
                  </Button>
                  <Button size="2" onClick={openNewSystemModal}>Novo Sistema</Button>
                </Flex>
              </Flex>

              {/* ── Barra de filtros horizontal (multi-seleção) ── */}
              {(() => {
                const contratoValues = Array.from(new Set(systems.map(s => s.contratoNome || '').filter(v => v))).sort();
                const hasBlanks = systems.some(s => !s.contratoNome);
                const squadOptions = [
                  { id: '__none__', nome: '— Sem Squad' },
                  ...squads.map(s => ({ id: s.id, nome: s.name })),
                ];
                const contratoOptions = [
                  ...(hasBlanks ? [{ id: '__none__', nome: '— Sem Contrato' }] : []),
                  ...contratoValues.map(c => ({ id: c, nome: c })),
                ];
                const equipeOptions = equipes.map(e => ({ id: e.id, nome: e.nome }));
                const classifOptions = classificacaoSistemas.map(c => ({ id: c.id, nome: c.nome }));
                const tipoAtendOptions = tiposAtendimento.map(t => ({ id: t.id, nome: t.nome }));
                const arcRrcOptions = arcRrcList.map(a => ({ id: a.id, nome: a.nome }));
                const anyActive = systemNameFilter || systemGrupoSuporteFilter || systemSquadFilter.size > 0 || systemContratoFilter.size > 0 || systemEquipeFilter.size > 0 || systemClassifFilter.size > 0 || systemTipoAtendFilter.size > 0 || systemArcRrcFilter.size > 0;
                return (
                  <Flex gap="2" wrap="wrap" mb="4" align="center">
                    {/* Nome */}
                    <TextField.Root
                      placeholder="Filtrar por nome..."
                      value={systemNameFilter}
                      onChange={(e) => setSystemNameFilter(e.target.value)}
                      style={{ width: 190 }}
                    >
                      <TextField.Slot><Search size={13} /></TextField.Slot>
                    </TextField.Root>

                    {/* Grupo Suporte */}
                    <TextField.Root
                      placeholder="Grupo suporte..."
                      value={systemGrupoSuporteFilter}
                      onChange={(e) => setSystemGrupoSuporteFilter(e.target.value)}
                      style={{ width: 170 }}
                    >
                      <TextField.Slot><Search size={13} /></TextField.Slot>
                    </TextField.Root>

                    {/* Squad */}
                    <OperacaoMultiCombobox
                      label="Squad"
                      options={squadOptions}
                      selected={systemSquadFilter}
                      onChange={setSystemSquadFilter}
                      formatOption={(o) => o.nome}
                    />

                    {/* Contrato */}
                    {contratoOptions.length > 0 && (
                      <OperacaoMultiCombobox
                        label="Contrato"
                        options={contratoOptions}
                        selected={systemContratoFilter}
                        onChange={setSystemContratoFilter}
                        formatOption={(o) => o.nome}
                      />
                    )}

                    {/* Equipe */}
                    {equipeOptions.length > 0 && (
                      <OperacaoMultiCombobox
                        label="Equipe"
                        options={equipeOptions}
                        selected={systemEquipeFilter}
                        onChange={setSystemEquipeFilter}
                        formatOption={(o) => o.nome}
                      />
                    )}

                    {/* Classificação */}
                    {classifOptions.length > 0 && (
                      <OperacaoMultiCombobox
                        label="Classificação"
                        options={classifOptions}
                        selected={systemClassifFilter}
                        onChange={setSystemClassifFilter}
                        formatOption={(o) => o.nome}
                      />
                    )}

                    {/* Tipo Atendimento */}
                    {tipoAtendOptions.length > 0 && (
                      <OperacaoMultiCombobox
                        label="Tipo Atend."
                        options={tipoAtendOptions}
                        selected={systemTipoAtendFilter}
                        onChange={setSystemTipoAtendFilter}
                        formatOption={(o) => o.nome}
                      />
                    )}

                    {/* ARC/RRC */}
                    {arcRrcOptions.length > 0 && (
                      <OperacaoMultiCombobox
                        label="ARC/RRC"
                        options={arcRrcOptions}
                        selected={systemArcRrcFilter}
                        onChange={setSystemArcRrcFilter}
                        formatOption={(o) => o.nome}
                      />
                    )}

                    {/* Limpar filtros */}
                    {anyActive && (
                      <Button size="1" variant="ghost" color="gray" onClick={() => {
                        setSystemNameFilter('');
                        setSystemGrupoSuporteFilter('');
                        setSystemSquadFilter(new Set());
                        setSystemContratoFilter(new Set());
                        setSystemEquipeFilter(new Set());
                        setSystemClassifFilter(new Set());
                        setSystemTipoAtendFilter(new Set());
                        setSystemArcRrcFilter(new Set());
                      }}>✕ Limpar filtros</Button>
                    )}
                  </Flex>
                );
              })()}

              {loadingSystems ? <Loader2 className="spinner-icon" /> : (<>
                    {(() => {
                      // grupoSuporte duplicate detection
                      const grupoCount = {};
                      systems.forEach(s => { if (s.grupoSuporte) grupoCount[s.grupoSuporte] = (grupoCount[s.grupoSuporte] || 0) + 1; });

                      const filtered = systems.filter(sys => {
                        const matchName = systemNameFilter
                          ? (sys.name || '').toLowerCase().includes(systemNameFilter.toLowerCase())
                          : true;
                        const matchGrupo = systemGrupoSuporteFilter
                          ? (sys.grupoSuporte || '').toLowerCase().includes(systemGrupoSuporteFilter.toLowerCase())
                          : true;
                        const matchSquad = systemSquadFilter.size === 0 ? true :
                          (systemSquadFilter.has('__none__') && !sys.squadId) ||
                          (sys.squadId && systemSquadFilter.has(sys.squadId));
                        const matchNatureza = systemNaturezaFilter
                          ? (sys.naturezaIniciativa || sys.naturezaOperacao || '') === systemNaturezaFilter
                          : true;
                        const matchContrato = systemContratoFilter.size === 0 ? true :
                          (systemContratoFilter.has('__none__') && !sys.contratoNome) ||
                          (sys.contratoNome && systemContratoFilter.has(sys.contratoNome));
                        const matchEquipe = systemEquipeFilter.size === 0 ? true :
                          (sys.equipeId && systemEquipeFilter.has(sys.equipeId));
                        const matchClassif = systemClassifFilter.size === 0 ? true :
                          (sys.classificacaoId && systemClassifFilter.has(sys.classificacaoId));
                        const matchTipoAtend = systemTipoAtendFilter.size === 0 ? true :
                          (sys.tipoAtendimentoId && systemTipoAtendFilter.has(sys.tipoAtendimentoId));
                        const matchArcRrc = systemArcRrcFilter.size === 0 ? true :
                          (sys.arcRrcId && systemArcRrcFilter.has(sys.arcRrcId));
                        return matchName && matchGrupo && matchSquad && matchNatureza && matchContrato && matchEquipe && matchClassif && matchTipoAtend && matchArcRrc;
                      });
                    return (
                      <>
                        <Text size="1" color="gray" mb="2" style={{ display: 'block' }}>
                          {filtered.length} sistema(s) exibido(s){systems.length !== filtered.length ? ` de ${systems.length}` : ''}
                        </Text>
                        <Table.Root size="1" variant="surface" style={{ tableLayout: 'fixed', width: '100%', fontSize: 12 }}>
                          <Table.Header>
                            <Table.Row style={{ background: 'var(--gray-3)' }}>
                              <Table.ColumnHeaderCell style={{ width: 56, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>AÇÕES</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>NOME</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 80, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>STATUS</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 150, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>GRUPO SUPORTE</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 100, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>SQUAD</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 115, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>CONTRATO</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 110, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>EQUIPE</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 120, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>CLASSIF.</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 110, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>TIPO AT.</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 100, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>ARC/RRC</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 130, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>TECNOL.</Table.ColumnHeaderCell>
                              <Table.ColumnHeaderCell style={{ width: 110, padding: '5px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>BANCO</Table.ColumnHeaderCell>
                            </Table.Row>
                          </Table.Header>
                          <Table.Body>
                            {filtered.map(sys => {
                              const squad = squads.find(s => s.id === sys.squadId);
                              const cp = { padding: '4px 6px' };
                              return (
                                <Table.Row key={sys.id} align="center" style={{ fontSize: 11 }}>
                                  <Table.Cell style={cp}>
                                    <Flex gap="1">
                                      <IconButton size="1" variant="ghost" onClick={() => openEditSystemModal(sys)} title="Editar"><Edit2 size={12} /></IconButton>
                                      <IconButton size="1" variant="ghost" color="red" onClick={() => handleDeleteSystem(sys.id)} title="Excluir"><Trash2 size={12} /></IconButton>
                                    </Flex>
                                  </Table.Cell>
                                  <Table.Cell style={cp}><Text weight="bold" size="1">{sys.name}</Text></Table.Cell>
                                  <Table.Cell style={cp}>
                                    {(!sys.status || sys.status === 'Ativo')
                                      ? <Badge color="green" variant="soft" style={{ fontSize: 9 }}>Ativo</Badge>
                                      : <Badge color="red" variant="soft" style={{ fontSize: 9 }}>Inativo</Badge>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.grupoSuporte
                                      ? <Text size="1" style={{ color: grupoCount[sys.grupoSuporte] > 1 ? 'var(--amber-11)' : 'var(--gray-11)', fontSize: 11 }} title={grupoCount[sys.grupoSuporte] > 1 ? `Duplicado: ${grupoCount[sys.grupoSuporte]} sistemas` : undefined}>{sys.grupoSuporte}{grupoCount[sys.grupoSuporte] > 1 ? ' ✦' : ''}</Text>
                                      : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {squad ? <Badge color="indigo" variant="soft" style={{ fontSize: 9 }}>{squad.name}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.contratoNome ? <Badge color="violet" variant="soft" style={{ fontSize: 9 }}>{sys.contratoNome}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.equipeNome ? <Badge color="cyan" variant="soft" style={{ fontSize: 9 }}>{sys.equipeNome}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.classificacaoNome ? <Badge color="orange" variant="soft" style={{ fontSize: 9 }}>{sys.classificacaoNome}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.tipoAtendimentoNome ? <Badge color="green" variant="soft" style={{ fontSize: 9 }}>{sys.tipoAtendimentoNome}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {sys.arcRrcNome ? <Badge color="amber" variant="soft" style={{ fontSize: 9 }}>{sys.arcRrcNome}</Badge> : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {(sys.tecnologias || []).length > 0
                                      ? <Flex gap="1" wrap="wrap">{(sys.tecnologias || []).map(t => <Badge key={t} color="blue" variant="soft" style={{ fontSize: 9 }}>{t}</Badge>)}</Flex>
                                      : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                  <Table.Cell style={cp}>
                                    {(sys.bancoDados || []).length > 0
                                      ? <Flex gap="1" wrap="wrap">{(sys.bancoDados || []).map(b => <Badge key={b} color="teal" variant="soft" style={{ fontSize: 9 }}>{b}</Badge>)}</Flex>
                                      : <Text color="gray" size="1">—</Text>}
                                  </Table.Cell>
                                </Table.Row>
                              );
                            })}
                            {filtered.length === 0 && (
                              <Table.Row>
                                <Table.Cell colSpan={12}>
                                  <Text color="gray" size="2">Nenhum sistema encontrado com os filtros aplicados.</Text>
                                </Table.Cell>
                              </Table.Row>
                            )}
                          </Table.Body>
                        </Table.Root>
                      </>
                    );
                  })()}
              </>)}
              </>)}

              {/* ── Grupos & Tickets ── */}
              {systemsSubTab === 'grupos' && (() => {
                const ESCOPOS_COLS = ['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO'];
                const ESCOPO_COLORS_MAP = { 'PROBLEMAS': '#f87171', 'DEMANDA FAST': '#fb923c', 'DEMANDA': '#60a5fa', 'INCIDENTE': '#4ade80', 'SOLICITACAO': '#22d3ee', 'CATALOGO': '#a78bfa' };

                // Build grupos from systems grupoSuporte + squads per grupo
                const grupoMap = {};
                systems.forEach(sys => {
                  const g = sys.grupoSuporte || '';
                  if (!g) return;
                  if (!grupoMap[g]) grupoMap[g] = { nome: g, totalSistemas: 0, squadIds: new Set() };
                  grupoMap[g].totalSistemas += 1;
                  if (sys.squadId) grupoMap[g].squadIds.add(sys.squadId);
                });

                // Filter
                const filteredGrupoRows = Object.values(grupoMap).filter(row => {
                  const matchNome = !gruposViewFilter || row.nome.toLowerCase().includes(gruposViewFilter.toLowerCase());
                  const matchSquad = gruposViewSquadFilter.size === 0 || [...(row.squadIds || [])].some(sid => gruposViewSquadFilter.has(sid));
                  return matchNome && matchSquad;
                });

                // Sort helpers
                const getSortVal = (row, field) => {
                  if (field === 'nome') return row.nome.toLowerCase();
                  if (field === 'totalSistemas') return row.totalSistemas;
                  if (field === 'total') { const d = grupoTicketCounts.get(row.nome); return d?.total || 0; }
                  const d = grupoTicketCounts.get(row.nome);
                  return d?.escopos?.[field] || 0;
                };
                const sortedGrupoRows = [...filteredGrupoRows].sort((a, b) => {
                  const va = getSortVal(a, gruposViewSortField);
                  const vb = getSortVal(b, gruposViewSortField);
                  const cmp = typeof va === 'string' ? va.localeCompare(vb) : (va - vb);
                  return gruposViewSortDir === 'asc' ? cmp : -cmp;
                });

                const toggleSort = (field) => {
                  if (gruposViewSortField === field) setGruposViewSortDir(d => d === 'asc' ? 'desc' : 'asc');
                  else { setGruposViewSortField(field); setGruposViewSortDir('desc'); }
                };
                const SortHdr = ({ field, children, style }) => {
                  const active = gruposViewSortField === field;
                  return (
                    <Table.ColumnHeaderCell style={{ cursor: 'pointer', userSelect: 'none', ...style }} onClick={() => toggleSort(field)}>
                      <Flex align="center" gap="1" wrap="nowrap">
                        {children}
                        <span style={{ fontSize: 9, opacity: active ? 1 : 0.35 }}>{active ? (gruposViewSortDir === 'asc' ? '▲' : '▼') : '⇅'}</span>
                      </Flex>
                    </Table.ColumnHeaderCell>
                  );
                };

                // Map<grupoNome, {total, escopos: {[key]: count}}>
                const loaded = grupoTicketCounts instanceof Map && grupoTicketCounts.size > 0;

                const handleLoadTickets = async () => {
                  setLoadingGrupoTickets(true);
                  setLoadingProgress({ current: 0, total: 0, step: '' });
                  const catalogRows = Object.values(grupoMap);
                  try {
                    const result = new Map();
                    // Step 1: count per grupo from systems catalog
                    setLoadingStepMsg(`Passo 1/3 — Contando tickets dos ${catalogRows.length} grupos cadastrados...`);
                    setLoadingProgress({ current: 0, total: catalogRows.length, step: '1' });
                    let done1 = 0;
                    await Promise.all(catalogRows.map(async (row) => {
                      const g = row.nome;
                      const totalSnap = await getCountFromServer(query(collection(db, 'tickets_global'), where('grupoSolucionador', '==', g)));
                      const total = totalSnap.data().count;
                      const escopoCounts = {};
                      await Promise.all(ESCOPOS_COLS.map(async (esc) => {
                        try { escopoCounts[esc] = (await getCountFromServer(query(collection(db, 'tickets_global'), where('grupoSolucionador', '==', g), where('escopo', '==', esc)))).data().count; }
                        catch { escopoCounts[esc] = 0; }
                      }));
                      result.set(g, { total, escopos: escopoCounts, isOrphan: false });
                      done1 += 1;
                      setLoadingProgress({ current: done1, total: catalogRows.length, step: '1' });
                    }));
                    // Persist Step 1 results immediately so user sees them
                    setGrupoTicketCounts(new Map(result));

                    // Step 2: discover groups in tickets_global NOT in catalog (limited scan)
                    setLoadingStepMsg('Passo 2/3 — Buscando grupos não cadastrados em sistemas (amostra de 3000 tickets)...');
                    setLoadingProgress({ current: 0, total: 3000, step: '2' });
                    const systemGrupoNames = new Set(Object.keys(grupoMap));
                    const orphanNames = new Set();
                    const ticketSnap = await getDocs(query(collection(db, 'tickets_global'), limit(3000)));
                    setLoadingProgress({ current: ticketSnap.size, total: 3000, step: '2' });
                    ticketSnap.docs.forEach(d => {
                      const g = d.data().grupoSolucionador || '';
                      if (g && !systemGrupoNames.has(g)) orphanNames.add(g);
                    });

                    // Step 3: count per orphan grupo
                    if (orphanNames.size > 0) {
                      setLoadingStepMsg(`Passo 3/3 — Contando tickets de ${orphanNames.size} grupo(s) não cadastrado(s)...`);
                      setLoadingProgress({ current: 0, total: orphanNames.size, step: '3' });
                      let done3 = 0;
                      await Promise.all([...orphanNames].map(async (g) => {
                        const totalSnap = await getCountFromServer(query(collection(db, 'tickets_global'), where('grupoSolucionador', '==', g)));
                        const total = totalSnap.data().count;
                        const escopoCounts = {};
                        await Promise.all(ESCOPOS_COLS.map(async (esc) => {
                          try { escopoCounts[esc] = (await getCountFromServer(query(collection(db, 'tickets_global'), where('grupoSolucionador', '==', g), where('escopo', '==', esc)))).data().count; }
                          catch { escopoCounts[esc] = 0; }
                        }));
                        result.set(g, { total, escopos: escopoCounts, isOrphan: true });
                        done3 += 1;
                        setLoadingProgress({ current: done3, total: orphanNames.size, step: '3' });
                      }));
                    } else {
                      setLoadingStepMsg('Passo 3/3 — Nenhum grupo órfão encontrado na amostra.');
                    }
                    setGrupoTicketCounts(new Map(result));
                    setLoadingStepMsg(`Concluído! ${catalogRows.length} grupos cadastrados + ${orphanNames.size} não cadastrados`);
                  } catch (e) {
                    console.error('Erro ao carregar tickets:', e);
                    setLoadingStepMsg(`Erro: ${e.message || 'verifique o console'}`);
                    alert('Erro ao carregar contagens de tickets: ' + (e.message || 'verifique o console'));
                  } finally {
                    setLoadingGrupoTickets(false);
                  }
                };

                // Totals over all grupos (not just filtered)
                const totalSistemasAll = Object.values(grupoMap).reduce((s, r) => s + r.totalSistemas, 0);
                const totalTicketsAll = loaded ? [...grupoTicketCounts.values()].reduce((s, v) => s + (v.total || 0), 0) : 0;
                const totalEscoposAll = {};
                if (loaded) ESCOPOS_COLS.forEach(esc => { totalEscoposAll[esc] = [...grupoTicketCounts.values()].reduce((s, v) => s + (v.escopos?.[esc] || 0), 0); });

                // Build combined rows: catalog + orphan (from tickets but not in systems)
                const orphanRows = loaded
                  ? [...grupoTicketCounts.entries()]
                      .filter(([g, v]) => v.isOrphan)
                      .map(([g, v]) => ({ nome: g, totalSistemas: 0, squadIds: new Set(), isOrphan: true }))
                  : [];
                const allRows = [
                  ...filteredGrupoRows.map(r => ({ ...r, isOrphan: false })),
                  ...orphanRows.filter(r => !gruposViewFilter || r.nome.toLowerCase().includes(gruposViewFilter.toLowerCase())),
                ];
                // Sort combined
                const sortedGrupoRowsAll = [...allRows].sort((a, b) => {
                  const va = getSortVal(a, gruposViewSortField);
                  const vb = getSortVal(b, gruposViewSortField);
                  const cmp = typeof va === 'string' ? va.localeCompare(vb) : (va - vb);
                  return gruposViewSortDir === 'asc' ? cmp : -cmp;
                });

                // Export to XLSX
                const handleExportGrupos = () => {
                  import('xlsx').then(({ utils: U, writeFile: W }) => {
                    const headers = ['Grupo de Suporte', 'Squads', 'Total Sistemas', 'Total Tickets', ...ESCOPOS_COLS];
                    const rows = sortedGrupoRows.map(row => {
                      const d = loaded ? grupoTicketCounts.get(row.nome) : null;
                      const rowSquads = [...(row.squadIds || [])].map(sid => squads.find(s => s.id === sid)?.name).filter(Boolean).join(', ');
                      return [row.nome, rowSquads, row.totalSistemas, d?.total || 0, ...ESCOPOS_COLS.map(esc => d?.escopos?.[esc] || 0)];
                    });
                    // Totals row
                    rows.push(['TOTAL', '', totalSistemasAll, totalTicketsAll, ...ESCOPOS_COLS.map(esc => totalEscoposAll[esc] || 0)]);
                    const ws = U.aoa_to_sheet([headers, ...rows]);
                    ws['!cols'] = headers.map(h => ({ wch: h.length < 10 ? 14 : 24 }));
                    const wb = U.book_new();
                    U.book_append_sheet(wb, ws, 'Grupos & Tickets');
                    W(wb, `grupos_tickets_${new Date().toISOString().slice(0, 10)}.xlsx`);
                  });
                };

                // Build grupo → contrato map from systems
                const grupoToContratoMap = {};
                systems.forEach(sys => {
                  if (sys.grupoSuporte && sys.contratoNome) {
                    grupoToContratoMap[sys.grupoSuporte.trim()] = sys.contratoNome.trim();
                  }
                });

                // Enrich rows with contratoNome
                const enrichedRowsAll = sortedGrupoRowsAll.map(r => ({
                  ...r,
                  contratoNome: grupoToContratoMap[r.nome] || '',
                }));

                // Collect unique contratos for filter
                const allContratos = [...new Set(enrichedRowsAll.map(r => r.contratoNome || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

                // Apply contrato filter
                const contratoFilteredRows = gruposContratoFilter.size === 0
                  ? enrichedRowsAll
                  : enrichedRowsAll.filter(r => gruposContratoFilter.has(r.contratoNome || ''));

                // Group by contrato
                const contratoGroups = new Map();
                for (const row of contratoFilteredRows) {
                  const c = row.contratoNome || '(Sem contrato)';
                  if (!contratoGroups.has(c)) contratoGroups.set(c, []);
                  contratoGroups.get(c).push(row);
                }
                const sortedContratoKeys = [...contratoGroups.keys()].sort((a, b) => {
                  if (a === '(Sem contrato)') return 1;
                  if (b === '(Sem contrato)') return -1;
                  return a.localeCompare(b, 'pt-BR');
                });

                const toggleContrato = (c) => {
                  setGruposExpandedContratos(prev => {
                    const next = new Set(prev);
                    if (next.has(c)) next.delete(c); else next.add(c);
                    return next;
                  });
                };

                const squadOptions = squads.map(s => ({ id: s.id, nome: s.name || s.nome || s.id }));
                const anyFilter = gruposViewFilter || gruposViewSquadFilter.size > 0 || gruposContratoFilter.size > 0;

                // Compact cell style
                const CC = { padding: '5px 8px', fontSize: 12 };

                return (
                  <>
                    {/* Header bar */}
                    <Flex justify="between" align="center" mb="2">
                      <Box>
                        <Text as="h2" size="4" weight="bold">📊 Grupos & Tickets</Text>
                        <Text color="gray" as="p" size="2">Grupos de suporte agrupados por contrato — sistemas, squads e tickets por escopo.</Text>
                      </Box>
                      <Flex gap="2">
                        <Button size="2" variant="soft" color="gray" onClick={handleExportGrupos} disabled={!loaded || loadingGrupoTickets}>
                          <Download size={14} /> Exportar XLSX
                        </Button>
                        <Button size="2" variant="soft" color={loadingGrupoTickets ? 'gray' : 'indigo'} onClick={handleLoadTickets} disabled={loadingGrupoTickets}>
                          {loadingGrupoTickets ? <Loader2 size={14} className="spinner-icon" /> : '🔄'} {loaded ? 'Recarregar' : 'Carregar Tickets'}
                        </Button>
                      </Flex>
                    </Flex>

                    {/* Progress bar */}
                    {(loadingGrupoTickets || loadingStepMsg) && (
                      <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, background: 'var(--gray-2)', border: '1px solid var(--gray-4)' }}>
                        <Flex align="center" gap="2" mb="1">
                          {loadingGrupoTickets && <Loader2 size={12} className="spinner-icon" />}
                          <Text size="1" weight="bold" style={{ color: loadingStepMsg.startsWith('Erro') ? 'var(--red-11)' : loadingStepMsg.startsWith('Concluído') ? 'var(--green-11)' : 'var(--accent-11)' }}>
                            {loadingStepMsg}
                          </Text>
                        </Flex>
                        {loadingProgress.total > 0 && loadingGrupoTickets && (
                          <div style={{ background: 'var(--gray-4)', borderRadius: 999, height: 6, overflow: 'hidden' }}>
                            <div style={{ height: '100%', borderRadius: 999, background: loadingProgress.step === '1' ? 'var(--indigo-9)' : loadingProgress.step === '2' ? 'var(--amber-9)' : 'var(--orange-9)', width: `${Math.min(100, Math.round((loadingProgress.current / loadingProgress.total) * 100))}%`, transition: 'width 0.3s ease' }} />
                          </div>
                        )}
                        {loadingProgress.total > 0 && loadingGrupoTickets && (
                          <Text size="1" color="gray" style={{ display: 'block', marginTop: 2 }}>
                            {loadingProgress.current} / {loadingProgress.total}{loadingProgress.step === '2' ? ' docs lidos' : ' grupos'}
                          </Text>
                        )}
                      </div>
                    )}

                    {/* Filter bar: grupo text + squad + contrato pills */}
                    <Flex gap="2" wrap="wrap" mb="3" align="center">
                      <TextField.Root placeholder="Filtrar grupo..." value={gruposViewFilter} onChange={e => setGruposViewFilter(e.target.value)} style={{ width: 190 }}>
                        <TextField.Slot><Search size={13} /></TextField.Slot>
                      </TextField.Root>
                      <OperacaoMultiCombobox label="Squad" options={squadOptions} selected={gruposViewSquadFilter} onChange={setGruposViewSquadFilter} formatOption={o => o.nome} />
                      {/* Contrato filter pills */}
                      {allContratos.length > 0 && (
                        <Flex gap="1" align="center" wrap="wrap">
                          <Text size="1" color="gray" style={{ flexShrink: 0 }}>Contrato:</Text>
                          {allContratos.slice(0, 8).map(c => {
                            const active = gruposContratoFilter.has(c);
                            return (
                              <button key={c} type="button" onClick={() => { const n = new Set(gruposContratoFilter); active ? n.delete(c) : n.add(c); setGruposContratoFilter(n); }}
                                style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, cursor: 'pointer', border: active ? '1px solid var(--indigo-8)' : '1px solid var(--gray-5)', background: active ? 'var(--indigo-3)' : 'var(--gray-2)', color: active ? 'var(--indigo-11)' : 'var(--gray-10)', whiteSpace: 'nowrap', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}
                                title={c}
                              >{c}</button>
                            );
                          })}
                          {allContratos.length > 8 && <Text size="1" color="gray">+{allContratos.length - 8}</Text>}
                        </Flex>
                      )}
                      {anyFilter && <Button size="1" variant="ghost" color="gray" onClick={() => { setGruposViewFilter(''); setGruposViewSquadFilter(new Set()); setGruposContratoFilter(new Set()); }}>✕ Limpar</Button>}
                      <Text size="1" color="gray">{contratoFilteredRows.length} grupo(s){loaded && ` · ${contratoFilteredRows.reduce((s, r) => s + (grupoTicketCounts.get(r.nome)?.total || 0), 0)} tickets`}</Text>
                    </Flex>

                    {/* Totals summary bar */}
                    {loaded && (
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12, padding: '8px 12px', background: 'var(--gray-2)', borderRadius: 8, border: '1px solid var(--gray-4)', alignItems: 'center' }}>
                        <Text size="1" weight="bold" color="gray" style={{ flexShrink: 0 }}>TOTAIS:</Text>
                        <span style={{ fontSize: 11 }}>Sistemas: <strong style={{ color: 'var(--indigo-11)' }}>{totalSistemasAll}</strong></span>
                        <span style={{ fontSize: 11 }}>Tickets: <strong style={{ color: 'var(--green-11)' }}>{totalTicketsAll}</strong></span>
                        {ESCOPOS_COLS.map(esc => totalEscoposAll[esc] > 0 && (
                          <span key={esc} style={{ fontSize: 11 }}>{esc}: <strong style={{ color: ESCOPO_COLORS_MAP[esc] }}>{totalEscoposAll[esc]}</strong></span>
                        ))}
                      </div>
                    )}

                    {/* Grouped table */}
                    <div style={{ overflowX: 'auto' }}>
                      {/* Table header */}
                      <div style={{ display: 'grid', gridTemplateColumns: `minmax(160px,2fr) 120px 70px 80px ${ESCOPOS_COLS.map(() => '80px').join(' ')}`, gap: 0, background: 'var(--gray-3)', borderRadius: '6px 6px 0 0', border: '1px solid var(--gray-4)', borderBottom: 'none', padding: '0' }}>
                        {[
                          { field: 'nome', label: 'GRUPO DE SUPORTE', total: null },
                          { field: null, label: 'SQUAD(S)', total: null },
                          { field: 'totalSistemas', label: 'SIST.', total: loaded ? totalSistemasAll : null, totalColor: 'var(--indigo-11)' },
                          { field: 'total', label: 'TICKETS', total: loaded ? totalTicketsAll : null, totalColor: 'var(--green-11)' },
                          ...ESCOPOS_COLS.map(esc => ({ field: esc, label: esc.length > 8 ? esc.slice(0, 8) : esc, total: loaded && totalEscoposAll[esc] > 0 ? totalEscoposAll[esc] : null, totalColor: ESCOPO_COLORS_MAP[esc] })),
                        ].map(({ field, label, total, totalColor }, i) => (
                          <div key={i}
                            onClick={() => field && toggleSort(field)}
                            style={{ padding: '6px 8px', cursor: field ? 'pointer' : 'default', userSelect: 'none', borderRight: i < ESCOPOS_COLS.length + 3 ? '1px solid var(--gray-4)' : 'none' }}
                          >
                            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--gray-10)', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: 2 }}>
                              {label}
                              {field && <span style={{ fontSize: 8, opacity: gruposViewSortField === field ? 1 : 0.3 }}>{gruposViewSortField === field ? (gruposViewSortDir === 'asc' ? '▲' : '▼') : '⇅'}</span>}
                            </div>
                            {total != null && (
                              <div style={{ fontSize: 13, fontWeight: 800, color: totalColor || 'var(--gray-12)', lineHeight: 1.2 }}>{total}</div>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Grouped rows */}
                      {sortedContratoKeys.length === 0 ? (
                        <div style={{ padding: '20px', textAlign: 'center', color: 'var(--gray-9)', fontSize: 13, border: '1px solid var(--gray-4)', borderRadius: '0 0 6px 6px' }}>
                          Nenhum grupo encontrado com os filtros aplicados.
                        </div>
                      ) : sortedContratoKeys.map((contratoKey, ci) => {
                        const contratoRows = contratoGroups.get(contratoKey) || [];
                        const isExpanded = gruposExpandedContratos.has(contratoKey);
                        const contratoTickets = loaded ? contratoRows.reduce((s, r) => s + (grupoTicketCounts.get(r.nome)?.total || 0), 0) : 0;
                        const contratoSistemas = contratoRows.reduce((s, r) => s + r.totalSistemas, 0);
                        const isLastContrato = ci === sortedContratoKeys.length - 1;

                        return (
                          <div key={contratoKey}>
                            {/* Contrato section header */}
                            <div
                              onClick={() => toggleContrato(contratoKey)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: 8,
                                padding: '7px 12px',
                                background: 'var(--gray-2)',
                                border: '1px solid var(--gray-4)',
                                borderTop: ci === 0 ? '1px solid var(--gray-4)' : 'none',
                                cursor: 'pointer', userSelect: 'none',
                              }}
                            >
                              <span style={{ fontSize: 11, color: 'var(--gray-9)', display: 'flex' }}>
                                {isExpanded ? '▼' : '▶'}
                              </span>
                              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-11)' }}>
                                📋 {contratoKey}
                              </span>
                              <span style={{ fontSize: 11, color: 'var(--gray-9)', background: 'var(--gray-4)', borderRadius: 10, padding: '1px 7px' }}>
                                {contratoRows.length} grupos
                              </span>
                              {contratoSistemas > 0 && <span style={{ fontSize: 11, color: 'var(--indigo-11)' }}>· {contratoSistemas} sist.</span>}
                              {loaded && contratoTickets > 0 && <span style={{ fontSize: 11, color: 'var(--green-11)' }}>· {contratoTickets} tickets</span>}
                            </div>

                            {/* Rows */}
                            {isExpanded && contratoRows.map((row, rowIdx) => {
                              const data = loaded ? grupoTicketCounts.get(row.nome) : null;
                              const rowSquads = [...(row.squadIds || [])].map(sid => squads.find(s => s.id === sid)?.name).filter(Boolean);
                              const isOrphan = row.isOrphan === true;
                              const isLast = rowIdx === contratoRows.length - 1 && isLastContrato;

                              return (
                                <div key={row.nome}
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: `minmax(160px,2fr) 120px 70px 80px ${ESCOPOS_COLS.map(() => '80px').join(' ')}`,
                                    gap: 0,
                                    background: isOrphan ? 'var(--orange-1)' : rowIdx % 2 === 0 ? 'var(--color-surface)' : 'var(--gray-1)',
                                    borderLeft: isOrphan ? '3px solid var(--orange-7)' : 'none',
                                    border: `1px solid var(--gray-4)`,
                                    borderTop: 'none',
                                    borderRadius: isLast ? '0 0 6px 6px' : 0,
                                  }}
                                >
                                  {/* Grupo name */}
                                  <div style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', gap: 4, borderRight: '1px solid var(--gray-3)' }}>
                                    <Text size="1" weight="bold">{row.nome}</Text>
                                    {isOrphan && <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 4px', borderRadius: 4, background: 'var(--orange-4)', color: 'var(--orange-11)', border: '1px solid var(--orange-6)', whiteSpace: 'nowrap' }}>⚠ n.cad.</span>}
                                  </div>
                                  {/* Squads */}
                                  <div style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, borderRight: '1px solid var(--gray-3)' }}>
                                    {rowSquads.length > 0
                                      ? rowSquads.map(sn => <Badge key={sn} color="indigo" variant="soft" style={{ fontSize: 9 }}>{sn}</Badge>)
                                      : <Text size="1" color="gray">—</Text>}
                                  </div>
                                  {/* Sistemas */}
                                  <div style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', borderRight: '1px solid var(--gray-3)' }}>
                                    {row.totalSistemas > 0 ? <Text size="1" weight="bold" style={{ color: 'var(--indigo-11)' }}>{row.totalSistemas}</Text> : <Text size="1" color="gray">—</Text>}
                                  </div>
                                  {/* Total tickets */}
                                  <div style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', borderRight: '1px solid var(--gray-3)' }}>
                                    {data != null ? (data.total > 0 ? <Text size="1" weight="bold" style={{ color: 'var(--green-11)' }}>{data.total}</Text> : <Text size="1" color="gray">0</Text>) : <Text size="1" color="gray">—</Text>}
                                  </div>
                                  {/* Escopos */}
                                  {ESCOPOS_COLS.map(esc => {
                                    const c = data?.escopos?.[esc] || 0;
                                    return (
                                      <div key={esc} style={{ padding: '5px 8px', display: 'flex', alignItems: 'center', borderRight: '1px solid var(--gray-3)' }}>
                                        {data != null ? (c > 0 ? <Text size="1" weight="bold" style={{ color: ESCOPO_COLORS_MAP[esc] }}>{c}</Text> : <Text size="1" color="gray">—</Text>) : <Text size="1" color="gray">—</Text>}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}

              {/* ── Parâmetros: helper component ── */}
              {(['equipes', 'classificacao', 'tipoAtendimento', 'arcRrc'].includes(systemsSubTab)) && (() => {
                const cfgMap = {
                  equipes: {
                    title: 'Equipe',
                    colKey: 'equipes',
                    items: equipes,
                    loading: loadingEquipes,
                    description: 'Cadastre as equipes que podem ser vinculadas aos sistemas.',
                    icon: '👥',
                  },
                  classificacao: {
                    title: 'Classificação Sistemas',
                    colKey: 'classificacaoSistemas',
                    items: classificacaoSistemas,
                    loading: loadingClassificacao,
                    description: 'Defina as classificações disponíveis para categorizar os sistemas.',
                    icon: '🏷️',
                  },
                  tipoAtendimento: {
                    title: 'Tipo Atendimento',
                    colKey: 'tipoAtendimento',
                    items: tiposAtendimento,
                    loading: loadingTiposAtendimento,
                    description: 'Configure os tipos de atendimento vinculáveis aos sistemas.',
                    icon: '📋',
                  },
                  arcRrc: {
                    title: 'ARC/RRC',
                    colKey: 'arcRrc',
                    items: arcRrcList,
                    loading: loadingArcRrc,
                    description: 'Cadastre os valores ARC/RRC para associação com sistemas.',
                    icon: '⚡',
                  },
                };
                const cfg = cfgMap[systemsSubTab];
                return (
                  <>
                    <Flex justify="between" align="center" mb="4">
                      <Box>
                        <Text as="h2" size="4" weight="bold">{cfg.icon} {cfg.title}</Text>
                        <Text color="gray" as="p" size="2">{cfg.description}</Text>
                      </Box>
                      <Button size="2" onClick={() => openNewParamModal(cfg.title, cfg.colKey)}>
                        <Plus size={16} /> Novo {cfg.title}
                      </Button>
                    </Flex>

                    {cfg.loading ? (
                      <Flex justify="center" p="6"><Loader2 className="spinner-icon" /></Flex>
                    ) : (
                      <Table.Root size="1" variant="surface" style={{ fontSize: 12 }}>
                        <Table.Header>
                          <Table.Row style={{ background: 'var(--gray-3)' }}>
                            <Table.ColumnHeaderCell style={{ padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>NOME</Table.ColumnHeaderCell>
                            {['equipes', 'classificacao', 'tipoAtendimento'].includes(systemsSubTab) && (
                              <Table.ColumnHeaderCell style={{ padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>DESCRIÇÃO</Table.ColumnHeaderCell>
                            )}
                            {systemsSubTab === 'arcRrc' && (
                              <>
                                <Table.ColumnHeaderCell style={{ width: 100, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>PREÇO</Table.ColumnHeaderCell>
                                <Table.ColumnHeaderCell style={{ width: 70, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>SIST.</Table.ColumnHeaderCell>
                                <Table.ColumnHeaderCell style={{ width: 110, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>VL. MENSAL</Table.ColumnHeaderCell>
                                <Table.ColumnHeaderCell style={{ width: 110, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>VL. ANUAL</Table.ColumnHeaderCell>
                                <Table.ColumnHeaderCell style={{ width: 120, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>VL. 3 ANOS</Table.ColumnHeaderCell>
                              </>
                            )}
                            <Table.ColumnHeaderCell align="right" style={{ width: 110, padding: '5px 8px', fontSize: 10, fontWeight: 700, letterSpacing: '0.05em' }}>AÇÕES</Table.ColumnHeaderCell>
                          </Table.Row>
                        </Table.Header>
                        <Table.Body>
                          {cfg.items.map((item, idx) => {
                            const cp = { padding: '4px 8px' };
                            return (
                              <Table.Row key={item.id} align="center" style={{ background: idx % 2 === 0 ? undefined : 'var(--gray-1)' }}>
                                <Table.Cell style={cp}><Text weight="bold" size="1">{item.nome}</Text></Table.Cell>
                                {['equipes', 'classificacao', 'tipoAtendimento'].includes(systemsSubTab) && (
                                  <Table.Cell style={cp}><Text size="1" color="gray">{item.descricao || '—'}</Text></Table.Cell>
                                )}
                                {systemsSubTab === 'arcRrc' && (() => {
                                  const preco = Number(item.preco) || 0;
                                  const totalSistemas = systems.filter(s => s.arcRrcId === item.id).length;
                                  const valorMensal = preco * totalSistemas;
                                  const valorAnual = valorMensal * 12;
                                  const valorTotal = valorAnual * 3;
                                  const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                                  return (
                                    <>
                                      <Table.Cell style={cp}><Text size="1">{fmt(preco)}</Text></Table.Cell>
                                      <Table.Cell style={cp}><Badge color="indigo" variant="soft" style={{ fontSize: 9 }}>{totalSistemas}</Badge></Table.Cell>
                                      <Table.Cell style={cp}><Text size="1">{fmt(valorMensal)}</Text></Table.Cell>
                                      <Table.Cell style={cp}><Text size="1">{fmt(valorAnual)}</Text></Table.Cell>
                                      <Table.Cell style={cp}><Text size="1" weight="bold" style={{ color: 'var(--indigo-11)' }}>{fmt(valorTotal)}</Text></Table.Cell>
                                    </>
                                  );
                                })()}
                                <Table.Cell justify="end" style={cp}>
                                  <Flex gap="1" justify="end">
                                    <IconButton size="1" variant="ghost" onClick={() => openEditParamModal(cfg.title, cfg.colKey, item)} title="Editar">
                                      <Edit2 size={12} />
                                    </IconButton>
                                    <IconButton size="1" variant="ghost" color="red" onClick={() => handleDeleteParam(cfg.colKey, item.id)} title="Excluir">
                                      <Trash2 size={12} />
                                    </IconButton>
                                  </Flex>
                                </Table.Cell>
                              </Table.Row>
                            );
                          })}
                          {cfg.items.length === 0 && (
                            <Table.Row>
                              <Table.Cell colSpan={systemsSubTab === 'arcRrc' ? 7 : 3}>
                                <Text color="gray" size="2">Nenhum item cadastrado. Clique em "Novo {cfg.title}" para adicionar.</Text>
                              </Table.Cell>
                            </Table.Row>
                          )}
                        </Table.Body>
                      </Table.Root>
                    )}
                  </>
                );
              })()}

            </Tabs.Content>

            {/* GRUPOS DE ATENDIMENTO TAB */}
            <Tabs.Content value="gruposAtendimento">
              <Flex justify="between" align="center" mb="4">
                <Box>
                  <Text as="h2" size="4" weight="bold">Grupos de Atendimento</Text>
                  <Text color="gray" as="p">Gerencie os grupos solucionadores sincronizados do Jira ou criados manualmente.</Text>
                </Box>
                <Button size="2" onClick={openNewGrupoModal}>Novo Grupo</Button>
              </Flex>

              <Flex mb="3" align="center" gap="3">
                <TextField.Root
                  placeholder="Filtrar por nome do grupo..."
                  value={grupoNameFilter}
                  onChange={(e) => setGrupoNameFilter(e.target.value)}
                  style={{ flexGrow: 1, maxWidth: 360 }}
                >
                  <TextField.Slot>
                    <Search size={14} />
                  </TextField.Slot>
                </TextField.Root>
                {grupoNameFilter && (
                  <Button size="1" variant="ghost" color="gray" onClick={() => setGrupoNameFilter('')}>
                    Limpar
                  </Button>
                )}
              </Flex>

              {loadingGrupos ? <Loader2 className="spinner-icon" /> : (() => {
                const filtered = gruposAtendimento.filter(g =>
                  !grupoNameFilter || (g.nome || '').toLowerCase().includes(grupoNameFilter.toLowerCase())
                );
                return (
                  <>
                    <Text size="1" color="gray" mb="2" style={{ display: 'block' }}>
                      {filtered.length} grupo(s) exibido(s){gruposAtendimento.length !== filtered.length ? ` de ${gruposAtendimento.length}` : ''}
                    </Text>
                    <Table.Root variant="surface">
                      <Table.Header>
                        <Table.Row>
                          <Table.ColumnHeaderCell>Nome</Table.ColumnHeaderCell>
                          <Table.ColumnHeaderCell>Squad</Table.ColumnHeaderCell>
                          <Table.ColumnHeaderCell>Origem</Table.ColumnHeaderCell>
                          <Table.ColumnHeaderCell>Atualizado em</Table.ColumnHeaderCell>
                          <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                        </Table.Row>
                      </Table.Header>
                      <Table.Body>
                        {filtered.map(grupo => {
                          const squadGrupo = squads.find(s => s.id === grupo.squadId);
                          return (
                          <Table.Row key={grupo.id} align="center">
                            <Table.Cell><Text weight="bold">{grupo.nome || grupo.id}</Text></Table.Cell>
                            <Table.Cell>
                              {squadGrupo ? (
                                <Badge color="indigo">{squadGrupo.name}</Badge>
                              ) : (
                                <Text color="gray" size="1">-</Text>
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              <Badge color={grupo.origem === 'jira_sync' ? 'blue' : 'green'}>
                                {grupo.origem === 'jira_sync' ? 'Jira Sync' : grupo.origem || 'manual'}
                              </Badge>
                            </Table.Cell>
                            <Table.Cell>
                              <Text size="1" color="gray">
                                {grupo.updatedAt
                                  ? (typeof grupo.updatedAt.toDate === 'function'
                                    ? new Date(grupo.updatedAt.toDate()).toLocaleDateString('pt-BR')
                                    : new Date(grupo.updatedAt).toLocaleDateString('pt-BR'))
                                  : '-'}
                              </Text>
                            </Table.Cell>
                            <Table.Cell justify="end">
                              <Flex gap="2" justify="end">
                                <Button size="1" variant="soft" onClick={() => openEditGrupoModal(grupo)}>
                                  <Edit2 size={14} /> Editar
                                </Button>
                                <Button size="1" color="red" variant="soft" onClick={() => handleDeleteGrupo(grupo.id)}>
                                  <Trash2 size={14} /> Excluir
                                </Button>
                              </Flex>
                            </Table.Cell>
                          </Table.Row>
                          );
                        })}
                        {filtered.length === 0 && (
                          <Table.Row>
                            <Table.Cell colSpan={5}>
                              <Text color="gray" size="2">Nenhum grupo encontrado.</Text>
                            </Table.Cell>
                          </Table.Row>
                        )}
                      </Table.Body>
                    </Table.Root>
                  </>
                );
              })()}
            </Tabs.Content>

            {/* COMPONENTS TAB */}
            <Tabs.Content value="components">
              <Flex justify="between" align="center" mb="4">
                <Text as="h2" size="4" weight="bold">Componentes (Tags)</Text>
                <Button size="2" onClick={openNewComponentModal}>Novo Componente</Button>
              </Flex>
              {loadingComponents ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {components.map(comp => (
                      <Table.Row key={comp.id} align="center">
                        <Table.Cell><Text weight="bold">{comp.name}</Text></Table.Cell>
                        <Table.Cell justify="end">
                          <Flex gap="2" justify="end">
                            <Button size="1" variant="soft" onClick={() => openEditComponentModal(comp)}>
                              <Edit2 size={14} /> Editar
                            </Button>
                            <Button size="1" color="red" variant="soft" onClick={() => handleDeleteComponent(comp.id)}>
                              <Trash2 size={14} /> Excluir
                            </Button>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* SQUAD ROLES TAB */}
            <Tabs.Content value="squadRoles">
              <Flex justify="between" align="center" mb="4">
                <Box>
                  <Text as="h2" size="4" weight="bold">Papéis de Squad</Text>
                  <Text color="gray" as="p">Configure os papéis que os membros podem assumir nas squads.</Text>
                </Box>
                <Button size="2" onClick={openNewRoleModal}>
                  <Plus size={18} />
                  Novo Papel
                </Button>
              </Flex>
              
              {loadingSquadRoles ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome do Papel</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Descrição</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {squadRoles.map(role => (
                      <Table.Row key={role.id} align="center">
                        <Table.Cell><Text weight="bold">{role.name}</Text></Table.Cell>
                        <Table.Cell><Text color="gray">{role.description || '-'}</Text></Table.Cell>
                        <Table.Cell justify="end">
                          <Flex gap="2" justify="end">
                            <Button size="1" variant="soft" onClick={() => openEditRoleModal(role)}>
                              <Edit2 size={14} /> Editar
                            </Button>
                            <Button size="1" color="red" variant="soft" onClick={() => handleDeleteRole(role.id)}>
                              <Trash2 size={14} /> Excluir
                            </Button>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                    {squadRoles.length === 0 && (
                      <Table.Row>
                        <Table.Cell colSpan={3}>
                          <Text color="gray" size="2" style={{ textAlign: 'center' }}>Nenhum papel cadastrado. Clique em "Novo Papel" para criar.</Text>
                        </Table.Cell>
                      </Table.Row>
                    )}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* TICKET TYPES TAB */}
            <Tabs.Content value="ticketTypes">
              <Flex justify="between" align="center" mb="4">
                <Text as="h2" size="4" weight="bold">Tipos de Ticket</Text>
                <Button size="2" onClick={openNewTypeModal}>Novo Tipo</Button>
              </Flex>
              
              {loadingTypes ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Cor</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {ticketTypes
                      .filter(t => (t.board || 'demandas') === configBoard)
                      .map(type => (
                      <Table.Row key={type.id} align="center">
                        <Table.Cell><Text weight="bold">{type.name}</Text></Table.Cell>
                        <Table.Cell><Badge color={type.color}>{type.color}</Badge></Table.Cell>
                        <Table.Cell justify="end">
                          <Flex gap="2" justify="end">
                            <Button size="1" variant="soft" onClick={() => openEditTypeModal(type)}>
                              <Edit2 size={14} /> Editar
                            </Button>
                            <Button size="1" color="red" variant="soft" onClick={() => handleDeleteType(type.id)}>
                              <Trash2 size={14} /> Excluir
                            </Button>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* CUSTOM FIELDS TAB */}
            <Tabs.Content value="customFields">
              <Flex justify="between" align="center" mb="4">
                <Text as="h2" size="4" weight="bold">Campos Customizados</Text>
                <Button size="2" onClick={openNewCustomFieldModal}>Novo Campo</Button>
              </Flex>
              
              {loadingCustomFields ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Tipo</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Vínculo (Tipo de Ticket)</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {customFields.map(field => {
                      const typeName = field.ticketTypeId === 'all' 
                        ? 'Todos' 
                        : ticketTypes.find(t => t.id === field.ticketTypeId)?.name || 'Desconhecido';
                      
                      return (
                        <Table.Row key={field.id} align="center">
                          <Table.Cell><Text weight="bold">{field.name}</Text></Table.Cell>
                          <Table.Cell><Badge color="gray">{field.type}</Badge></Table.Cell>
                          <Table.Cell><Badge color={field.ticketTypeId === 'all' ? 'green' : 'blue'}>{typeName}</Badge></Table.Cell>
                          <Table.Cell justify="end">
                            <Flex gap="2" justify="end">
                              <Button size="1" variant="soft" onClick={() => openEditCustomFieldModal(field)}>
                                <Edit2 size={14} /> Editar
                              </Button>
                              <Button size="1" color="red" variant="soft" onClick={() => handleDeleteCustomField(field.id)}>
                                <Trash2 size={14} /> Excluir
                              </Button>
                            </Flex>
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* WORKFLOWS TAB */}
            <Tabs.Content value="workflows">
              {/* Sub-navigation: Workflows / Status */}
              <Flex gap="2" wrap="wrap" mb="5" style={{ borderBottom: '1px solid var(--gray-4)', paddingBottom: '12px' }}>
                {[
                  { key: 'workflows', label: '🔀 Workflows de Projetos' },
                  { key: 'status', label: '🏷️ Status' },
                ].map(({ key, label }) => {
                  const isActive = workflowSubTab === key;
                  return (
                    <button key={key} type="button" onClick={() => setWorkflowSubTab(key)} style={{ padding: '7px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: isActive ? '2px solid var(--accent-9)' : '1.5px solid var(--gray-6)', background: isActive ? 'var(--accent-2)' : 'var(--gray-2)', color: isActive ? 'var(--accent-11)' : 'var(--gray-11)', transition: 'all 0.15s' }}>
                      {label}
                    </button>
                  );
                })}
              </Flex>

              {/* ── Workflows sub-tab ── */}
              {workflowSubTab === 'workflows' && (<>
              <Flex justify="between" align="center" mb="4">
                <Text as="h2" size="4" weight="bold">Workflows de Projetos</Text>
                <Dialog.Root open={isNewWorkflowModalOpen} onOpenChange={setIsNewWorkflowModalOpen}>
                  <Dialog.Trigger>
                    <Button size="2">Novo Workflow</Button>
                  </Dialog.Trigger>
                  <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
                    <Dialog.Title>Criar Novo Workflow</Dialog.Title>
                    <form onSubmit={handleSaveWorkflow}>
                      <Flex direction="column" gap="3">
                        <label>
                          <Text as="div" size="2" mb="1" weight="bold">Nome do Workflow</Text>
                          <TextField.Root 
                            value={newWorkflowData.name} 
                            onChange={(e) => setNewWorkflowData({...newWorkflowData, name: e.target.value})} 
                            required 
                          />
                        </label>
                        <label>
                          <Text as="div" size="2" mb="1" weight="bold">Colunas (separadas por vírgula)</Text>
                          <TextField.Root 
                            value={newWorkflowData.columnsStr} 
                            onChange={(e) => setNewWorkflowData({...newWorkflowData, columnsStr: e.target.value})} 
                            required
                          />
                        </label>
                      </Flex>
                      <Flex gap="3" mt="4" justify="end">
                        <Dialog.Close>
                          <Button variant="soft" color="gray" type="button">Cancelar</Button>
                        </Dialog.Close>
                        <Button type="submit" disabled={savingWorkflow}>
                          {savingWorkflow ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
                        </Button>
                      </Flex>
                    </form>
                  </Dialog.Content>
                </Dialog.Root>
              </Flex>
              
              {loadingWorkflows ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome do Workflow</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Colunas</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {workflows
                      .filter(w => (w.board || 'demandas') === configBoard)
                      .map(flow => (
                      <Table.Row key={flow.id} align="center">
                        <Table.Cell><Text weight="bold">{flow.name}</Text></Table.Cell>
                        <Table.Cell>
                          <Flex gap="1" wrap="wrap">
                            {flow.columns && flow.columns.map(c => (
                              <Badge key={c.id} color="blue">{c.title}</Badge>
                            ))}
                          </Flex>
                        </Table.Cell>
                        <Table.Cell justify="end">
                          <Flex gap="2" justify="end">
                            <Button size="1" color="indigo" variant="soft" onClick={() => setSelectedWorkflowForStages(flow)}>
                              <Settings2 size={14} /> Editar Etapas
                            </Button>
                            <Button size="1" color="red" variant="soft" onClick={() => handleDeleteWorkflow(flow.id)}>
                              <Trash2 size={14} /> Excluir
                            </Button>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                  </Table.Root>
              )}
              </>)}

              {/* ── Status sub-tab ── */}
              {workflowSubTab === 'status' && (() => {
                // Collect unique client names from projects
                const clientNames = [...new Set(projects.map(p => p.cliente).filter(Boolean))].sort();
                const responsavelOptions = ['NTT Data', ...clientNames];
                const ESCOPOS_LIST = ['PROBLEMAS', 'DEMANDA FAST', 'DEMANDA', 'INCIDENTE', 'SOLICITACAO', 'CATALOGO'];
                const ESCOPO_COLORS = { 'PROBLEMAS': '#f87171', 'DEMANDA FAST': '#fb923c', 'DEMANDA': '#60a5fa', 'INCIDENTE': '#4ade80', 'SOLICITACAO': '#22d3ee', 'CATALOGO': '#a78bfa' };

                const toggleEscopo = (esc) => {
                  setStatusData(d => {
                    const arr = Array.isArray(d.escopos) ? d.escopos : [];
                    return { ...d, escopos: arr.includes(esc) ? arr.filter(e => e !== esc) : [...arr, esc] };
                  });
                };

                const handleSaveStatus = async (e) => {
                  e.preventDefault();
                  if (!statusData.nome.trim() || !statusData.responsavel) return;
                  setSavingStatus(true);
                  try {
                    await saveWorkflowStatus(statusData);
                    setIsStatusModalOpen(false);
                  } catch { alert('Erro ao salvar status.'); }
                  finally { setSavingStatus(false); }
                };

                return (
                  <>
                    <Flex justify="between" align="center" mb="4">
                      <Box>
                        <Text as="h2" size="4" weight="bold">🏷️ Status</Text>
                        <Text color="gray" as="p" size="2">Cadastre os status disponíveis para os workflows com o responsável de cada fila.</Text>
                      </Box>
                      <Button size="2" onClick={() => { setStatusData({ id: '', nome: '', responsavel: '', escopos: [], nivel: '' }); setIsStatusModalOpen(true); }}>
                        <Plus size={16} /> Novo Status
                      </Button>
                    </Flex>

                    {loadingWorkflowStatuses ? (
                      <Flex justify="center" p="6"><Loader2 className="spinner-icon" /></Flex>
                    ) : (
                      <Table.Root variant="surface">
                        <Table.Header>
                          <Table.Row>
                            <Table.ColumnHeaderCell>NOME DO STATUS</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell style={{ width: 140 }}>RESPONSÁVEL</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell style={{ width: 115 }}>NÍVEL</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell>ESCOPOS</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell align="right" style={{ width: 110 }}>AÇÕES</Table.ColumnHeaderCell>
                          </Table.Row>
                        </Table.Header>
                        <Table.Body>
                          {workflowStatuses.map(item => {
                            const isNTT = item.responsavel === 'NTT Data';
                            return (
                              <Table.Row key={item.id} align="center">
                                <Table.Cell><Text weight="bold">{item.nome}</Text></Table.Cell>
                                <Table.Cell>
                                  <Badge color={isNTT ? 'blue' : 'orange'} variant="soft">
                                    {item.responsavel || '—'}
                                  </Badge>
                                </Table.Cell>
                                <Table.Cell>
                                  {item.nivel ? (
                                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: item.nivel === 'Em Andamento' ? 'rgba(59,130,246,0.15)' : item.nivel === 'Concluído' ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)', color: item.nivel === 'Em Andamento' ? '#3b82f6' : item.nivel === 'Concluído' ? '#22c55e' : '#9ca3af', border: `1px solid ${item.nivel === 'Em Andamento' ? 'rgba(59,130,246,0.4)' : item.nivel === 'Concluído' ? 'rgba(34,197,94,0.4)' : 'rgba(156,163,175,0.4)'}`, whiteSpace: 'nowrap' }}>{item.nivel}</span>
                                  ) : <Text size="1" color="gray">—</Text>}
                                </Table.Cell>
                                <Table.Cell>
                                  <Flex gap="1" wrap="wrap">
                                    {(item.escopos || []).length > 0
                                      ? (item.escopos || []).map(esc => (
                                          <span key={esc} style={{ fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 10, background: (ESCOPO_COLORS[esc] || '#888') + '22', color: ESCOPO_COLORS[esc] || '#888', border: `1px solid ${(ESCOPO_COLORS[esc] || '#888')}55`, whiteSpace: 'nowrap' }}>{esc}</span>
                                        ))
                                      : <Text size="1" color="gray">Todos</Text>
                                    }
                                  </Flex>
                                </Table.Cell>
                                <Table.Cell justify="end">
                                  <Flex gap="1" justify="end">
                                    <IconButton size="1" variant="ghost" onClick={() => { setStatusData({ id: item.id, nome: item.nome || '', responsavel: item.responsavel || '', escopos: item.escopos || [], nivel: item.nivel || '' }); setIsStatusModalOpen(true); }} title="Editar">
                                      <Edit2 size={14} />
                                    </IconButton>
                                    <IconButton size="1" variant="ghost" color="red" onClick={async () => { if (confirm('Deseja realmente excluir este status?')) { try { await deleteWorkflowStatus(item.id); } catch { alert('Erro ao excluir.'); } } }} title="Excluir">
                                      <Trash2 size={14} />
                                    </IconButton>
                                  </Flex>
                                </Table.Cell>
                              </Table.Row>
                            );
                          })}
                          {workflowStatuses.length === 0 && (
                            <Table.Row>
                              <Table.Cell colSpan={3}>
                                <Text color="gray" size="2">Nenhum status cadastrado. Clique em "Novo Status" para adicionar.</Text>
                              </Table.Cell>
                            </Table.Row>
                          )}
                        </Table.Body>
                      </Table.Root>
                    )}

                    {/* Status Modal */}
                    <Dialog.Root open={isStatusModalOpen} onOpenChange={setIsStatusModalOpen}>
                      <Dialog.Content maxWidth="420px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
                        <Dialog.Title>{statusData.id ? 'Editar Status' : 'Novo Status'}</Dialog.Title>
                        <form onSubmit={handleSaveStatus}>
                          <Flex direction="column" gap="3">
                            <label>
                              <Text as="div" size="2" mb="1" weight="bold">Nome do Status <span style={{ color: 'red' }}>*</span></Text>
                              <TextField.Root
                                required
                                autoFocus
                                value={statusData.nome}
                                onChange={(e) => setStatusData(d => ({ ...d, nome: e.target.value }))}
                                placeholder="Ex: Em Execução, Aguardando Aprovação..."
                              />
                            </label>
                            <label>
                              <Text as="div" size="2" mb="1" weight="bold">Responsável <span style={{ color: 'red' }}>*</span></Text>
                              <Select.Root value={statusData.responsavel} onValueChange={(val) => setStatusData(d => ({ ...d, responsavel: val }))}>
                                <Select.Trigger placeholder="Selecione o responsável..." style={{ width: '100%' }} />
                                <Select.Content>
                                  {responsavelOptions.map(opt => (
                                    <Select.Item key={opt} value={opt}>{opt}</Select.Item>
                                  ))}
                                </Select.Content>
                              </Select.Root>
                              <Text size="1" color="gray" mt="1">NTT Data = fila interna · Cliente = aguardando ação do cliente</Text>
                            </label>
                            <div>
                              <Text as="div" size="2" mb="1" weight="bold">Nível</Text>
                              <Flex gap="2" wrap="wrap">
                                {[
                                  { value: 'Pendente', color: '#9ca3af', border: 'rgba(156,163,175,0.5)' },
                                  { value: 'Em Andamento', color: '#3b82f6', border: 'rgba(59,130,246,0.5)' },
                                  { value: 'Concluído', color: '#22c55e', border: 'rgba(34,197,94,0.5)' },
                                ].map(({ value, color, border }) => {
                                  const sel = statusData.nivel === value;
                                  return (
                                    <button key={value} type="button" onClick={() => setStatusData(d => ({ ...d, nivel: sel ? '' : value }))} style={{ padding: '3px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: sel ? `1.5px solid ${border}` : '1.5px solid var(--gray-6)', background: sel ? color + '22' : 'var(--gray-2)', color: sel ? color : 'var(--gray-11)', transition: 'all 0.15s' }}>
                                      {value}
                                    </button>
                                  );
                                })}
                              </Flex>
                            </div>
                            <div>
                              <Text as="div" size="2" mb="2" weight="bold">Escopos <Text size="1" color="gray">(vazio = todos)</Text></Text>
                              <Flex gap="2" wrap="wrap">
                                {ESCOPOS_LIST.map(esc => {
                                  const sel = (statusData.escopos || []).includes(esc);
                                  const color = ESCOPO_COLORS[esc] || '#888';
                                  return (
                                    <button key={esc} type="button" onClick={() => toggleEscopo(esc)} style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: sel ? `1.5px solid ${color}` : '1.5px solid var(--gray-6)', background: sel ? color + '22' : 'var(--gray-2)', color: sel ? color : 'var(--gray-11)', transition: 'all 0.15s' }}>
                                      {esc}
                                    </button>
                                  );
                                })}
                              </Flex>
                            </div>
                          </Flex>
                          <Flex gap="3" mt="4" justify="end">
                            <Dialog.Close>
                              <Button variant="soft" color="gray" type="button">Cancelar</Button>
                            </Dialog.Close>
                            <Button type="submit" disabled={savingStatus || !statusData.nome.trim() || !statusData.responsavel}>
                              {savingStatus ? <Loader2 size={14} className="spinner-icon" /> : 'Salvar'}
                            </Button>
                          </Flex>
                        </form>
                      </Dialog.Content>
                    </Dialog.Root>
                  </>
                );
              })()}
            </Tabs.Content>

            {/* AUTOMATIONS TAB */}
            <Tabs.Content value="automations">
              <Flex justify="between" align="center" mb="4">
                <Box>
                  <Text as="h2" size="4" weight="bold">Automações e Webhooks</Text>
                  <Text color="gray" size="2">Configure regras de negócio automatizadas.</Text>
                </Box>
                <Button size="2" onClick={openNewAutomationModal}>Nova Automação</Button>
              </Flex>
              
              {loadingAutomations ? <Loader2 className="spinner-icon" /> : (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Nome</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Gatilho</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>Ação</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Ações</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {automations.map(auto => (
                      <Table.Row key={auto.id} align="center">
                        <Table.Cell><Text weight="bold">{auto.name}</Text></Table.Cell>
                        <Table.Cell><Badge color="indigo">{auto.trigger}</Badge></Table.Cell>
                        <Table.Cell><Badge color="orange">{auto.action}</Badge> <Text size="1" color="gray">{auto.target}</Text></Table.Cell>
                        <Table.Cell justify="end">
                          <Flex gap="2" justify="end">
                            <Button size="1" color="red" variant="soft" onClick={() => handleDeleteAutomation(auto.id)}>
                              <Trash2 size={14} /> Excluir
                            </Button>
                          </Flex>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Root>
              )}
            </Tabs.Content>

            {/* AI TAB */}
            <Tabs.Content value="ai">
              <Flex justify="between" align="center" mb="4">
                <Box>
                  <Text as="h2" size="4" weight="bold">Inteligência Artificial (Gemini)</Text>
                  <Text color="gray" size="2">Configure a API Key e os Prompts Padrão para geração de Especificações Funcionais.</Text>
                </Box>
                <Button onClick={handleSaveAI} disabled={savingAi}>
                  {savingAi ? <Loader2 size={16} className="spinner-icon"/> : "Salvar Integração"}
                </Button>
              </Flex>

              {loadingAi ? (
                <Flex justify="center" p="6"><Loader2 className="spinner-icon" size={24} color="var(--primary)"/></Flex>
              ) : (
                <Flex direction="column" gap="4" style={{ maxWidth: '800px' }}>
                  <label>
                    <Text as="div" size="2" mb="1" weight="bold">Google Gemini API Key</Text>
                    <TextField.Root 
                      type="password"
                      placeholder="AIzaSy..."
                      value={aiSettings.geminiApiKey || ''}
                      onChange={(e) => setAiSettings({...aiSettings, geminiApiKey: e.target.value})}
                    >
                      <TextField.Slot><Key size={14} /></TextField.Slot>
                    </TextField.Root>
                    <Text size="1" color="gray">Sua chave é salva no banco de dados e enviada ao navegador do usuário no momento de gerar a especificação.</Text>
                  </label>

                  <label>
                    <Text as="div" size="2" mb="1" weight="bold">Prompt Inicial Padrão (Especificação Funcional)</Text>
                    <textarea 
                      style={{ width: '100%', minHeight: '200px', padding: '8px', borderRadius: '4px', border: '1px solid var(--gray-6)' }}
                      placeholder="Instruções para a IA..."
                      value={aiSettings.efInitialPrompt || ''}
                      onChange={(e) => setAiSettings({...aiSettings, efInitialPrompt: e.target.value})}
                    />
                    <Text size="1" color="gray">Este prompt orientará a IA na geração do documento. Peça para a IA incluir um Sumário com links em markdown (ex: [Tópico](#topico)) e separar a página de sumário.</Text>
                  </label>

                  <label>
                    <Text as="div" size="2" mb="1" weight="bold">Prompt Inicial Padrão (Especificação Técnica)</Text>
                    <textarea 
                      style={{ width: '100%', minHeight: '200px', padding: '8px', borderRadius: '4px', border: '1px solid var(--gray-6)' }}
                      placeholder="Instruções para a IA para Especificação Técnica..."
                      value={aiSettings.etInitialPrompt || ''}
                      onChange={(e) => setAiSettings({...aiSettings, etInitialPrompt: e.target.value})}
                    />
                    <Text size="1" color="gray">Este prompt orientará a IA na geração do documento técnico. Peça para a IA incluir um Sumário com links em markdown (ex: [Tópico](#topico)) e separar a página de sumário.</Text>
                  </label>

                </Flex>
              )}
            </Tabs.Content>

            {/* RBAC TAB */}
            <Tabs.Content value="rbac">
              <Text as="h2" size="4" weight="bold" mb="2">Controle de Acesso por Projeto (RBAC)</Text>
              <Text color="gray" size="2" mb="4" as="p">Defina quem pode acessar, editar ou administrar os tickets de cada projeto.</Text>
              
              <Flex gap="4" align="end" mb="4">
                <label style={{ flexGrow: 1, maxWidth: '400px' }}>
                  <Text as="div" size="2" mb="1" weight="bold">Selecione o Projeto</Text>
                  <Select.Root value={selectedRbacProject} onValueChange={handleProjectSelectForRbac}>
                    <Select.Trigger style={{ width: '100%' }} placeholder="Escolha um projeto..." />
                    <Select.Content>
                      {projects.map(p => (
                        <Select.Item key={p.id} value={p.id}>{p.name}</Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </label>
                <Button disabled={!selectedRbacProject || savingRbac} onClick={handleSaveRbac}>
                  {savingRbac ? <Loader2 size={16} className="spinner-icon" /> : 'Salvar Acessos'}
                </Button>
              </Flex>

              {selectedRbacProject ? (
                <Table.Root variant="surface">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeaderCell>Usuário</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell>E-mail</Table.ColumnHeaderCell>
                      <Table.ColumnHeaderCell align="right">Papel no Projeto</Table.ColumnHeaderCell>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {users.map(u => {
                      const currentRole = rbacMembers[u.id] || 'none';
                      return (
                        <Table.Row key={u.id} align="center">
                          <Table.Cell><Text weight="bold">{u.displayName}</Text></Table.Cell>
                          <Table.Cell><Text color="gray">{u.email}</Text></Table.Cell>
                          <Table.Cell justify="end">
                            <Select.Root 
                              value={currentRole} 
                              onValueChange={(val) => setRbacMembers(prev => ({ ...prev, [u.id]: val }))}
                            >
                              <Select.Trigger />
                              <Select.Content>
                                <Select.Item value="none">Sem Acesso</Select.Item>
                                <Select.Item value="viewer">Visualizador</Select.Item>
                                <Select.Item value="developer">Desenvolvedor (Edita)</Select.Item>
                                <Select.Item value="admin">Administrador (Tudo)</Select.Item>
                              </Select.Content>
                            </Select.Root>
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Root>
              ) : (
                <Card size="2" style={{ textAlign: 'center', padding: '40px' }}>
                  <Shield size={32} color="var(--gray-8)" style={{ margin: '0 auto 16px' }} />
                  <Text color="gray">Selecione um projeto acima para gerenciar os acessos.</Text>
                </Card>
              )}
            </Tabs.Content>

            {/* SECOPS PERMISSIONS TAB */}
            <Tabs.Content value="secopsPermissions">
              <PermissionsManager initialProfileId="admin" userRole={userRole} />
            </Tabs.Content>

            <Tabs.Content value="jiraOperacao">
              <Tabs.Root value={jiraOperacaoTab} onValueChange={setJiraOperacaoTab}>
                <Tabs.List>
                  <Tabs.Trigger value="config">Configuração</Tabs.Trigger>
                  <Tabs.Trigger value="carga">Carga Jira</Tabs.Trigger>
                </Tabs.List>
                <Box pt="4">
                  <Tabs.Content value="config">
                    <OperacaoConfig userRole={userRole} embedded={true} />
                  </Tabs.Content>
                  <Tabs.Content value="carga">
                    <OperacaoCarga userRole={userRole} embedded={true} />
                  </Tabs.Content>
                </Box>
              </Tabs.Root>
            </Tabs.Content>

            <Tabs.Content value="auditoria">
              <AuditDashboard userRole={userRole} />
            </Tabs.Content>

            <Tabs.Content value="financeiro">
              <FinanceiroSettings />
            </Tabs.Content>

            {/* CLASSIFICAÇÕES TAB */}
            <Tabs.Content value="classificacoes">
              {(() => {
                const ESCOPOS = ['DEMANDA', 'DEMANDA FAST', 'PROBLEMA', 'INCIDENTE', 'SOLICITACOES'];
                const TIPOS = ['IMPEDIMENTO', 'FUNCIONAL'];

                const filtered = ticketClassificacoes.filter(c => {
                  const matchEscopo = classifEscopoFilter ? c.escopoRelacionado === classifEscopoFilter : true;
                  const matchTipo = classifTipoFilter ? c.tipo === classifTipoFilter : true;
                  return matchEscopo && matchTipo;
                });

                const escopoColor = { 'DEMANDA': 'indigo', 'DEMANDA FAST': 'cyan', 'PROBLEMA': 'orange', 'INCIDENTE': 'red', 'SOLICITACOES': 'green' };
                const tipoColor = { 'IMPEDIMENTO': 'amber', 'FUNCIONAL': 'teal' };

                return (
                  <>
                    <Flex justify="between" align="center" mb="4">
                      <Box>
                        <Text as="h2" size="4" weight="bold">🏷️ Classificações de Tickets</Text>
                        <Text color="gray" as="p" size="2">Cadastre classificações para os escopos dos tickets (Impedimento, Funcional, etc).</Text>
                      </Box>
                      <Button size="2" onClick={() => { setClassifData({ id: '', escopoRelacionado: '', tipo: '', classificacao: '', responsavel: '', nivel: '' }); setIsClassifModalOpen(true); }}>
                        <Plus size={16} /> Nova Classificação
                      </Button>
                    </Flex>

                    {/* Filtros */}
                    <Flex gap="4" mb="4" wrap="wrap" align="center">
                      <Box>
                        <Text size="1" weight="bold" color="gray" style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Escopo</Text>
                        <Flex gap="2" wrap="wrap">
                          {ESCOPOS.map(e => (
                            <button key={e} type="button" onClick={() => setClassifEscopoFilter(classifEscopoFilter === e ? '' : e)} style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: classifEscopoFilter === e ? `1.5px solid var(--${escopoColor[e] || 'gray'}-9)` : '1.5px solid var(--gray-6)', background: classifEscopoFilter === e ? `var(--${escopoColor[e] || 'gray'}-3)` : 'var(--gray-2)', color: classifEscopoFilter === e ? `var(--${escopoColor[e] || 'gray'}-11)` : 'var(--gray-11)', transition: 'all 0.15s' }}>{e}</button>
                          ))}
                        </Flex>
                      </Box>
                      <Box>
                        <Text size="1" weight="bold" color="gray" style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Tipo</Text>
                        <Flex gap="2" wrap="wrap">
                          {TIPOS.map(t => (
                            <button key={t} type="button" onClick={() => setClassifTipoFilter(classifTipoFilter === t ? '' : t)} style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: classifTipoFilter === t ? `1.5px solid var(--${tipoColor[t] || 'gray'}-9)` : '1.5px solid var(--gray-6)', background: classifTipoFilter === t ? `var(--${tipoColor[t] || 'gray'}-3)` : 'var(--gray-2)', color: classifTipoFilter === t ? `var(--${tipoColor[t] || 'gray'}-11)` : 'var(--gray-11)', transition: 'all 0.15s' }}>{t}</button>
                          ))}
                        </Flex>
                      </Box>
                      {(classifEscopoFilter || classifTipoFilter) && (
                        <Button size="1" variant="ghost" color="gray" onClick={() => { setClassifEscopoFilter(''); setClassifTipoFilter(''); }}>✕ Limpar filtros</Button>
                      )}
                    </Flex>

                    <Text size="1" color="gray" mb="2" style={{ display: 'block' }}>
                      {filtered.length} classificaç{filtered.length !== 1 ? 'ões' : 'ão'} exibida{filtered.length !== 1 ? 's' : ''}{ticketClassificacoes.length !== filtered.length ? ` de ${ticketClassificacoes.length}` : ''}
                    </Text>

                    {loadingClassificacoes ? (
                      <Flex justify="center" p="6"><Loader2 className="spinner-icon" /></Flex>
                    ) : (
                      <Table.Root variant="surface">
                        <Table.Header>
                          <Table.Row>
                            <Table.ColumnHeaderCell style={{ width: 150 }}>ESCOPO RELACIONADO</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell style={{ width: 115 }}>TIPO</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell>CLASSIFICAÇÃO</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell style={{ width: 130 }}>RESPONSÁVEL</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell style={{ width: 115 }}>NÍVEL</Table.ColumnHeaderCell>
                            <Table.ColumnHeaderCell align="right" style={{ width: 90 }}>AÇÕES</Table.ColumnHeaderCell>
                          </Table.Row>
                        </Table.Header>
                        <Table.Body>
                          {filtered.map(item => (
                            <Table.Row key={item.id} align="center">
                              <Table.Cell>
                                <Badge color={escopoColor[item.escopoRelacionado] || 'gray'} variant="soft">
                                  {item.escopoRelacionado || '—'}
                                </Badge>
                              </Table.Cell>
                              <Table.Cell>
                                <Badge color={tipoColor[item.tipo] || 'gray'} variant="soft">
                                  {item.tipo || '—'}
                                </Badge>
                              </Table.Cell>
                              <Table.Cell>
                                <Text weight="bold" size="2">{item.classificacao || '—'}</Text>
                              </Table.Cell>
                              <Table.Cell>
                                {item.responsavel ? (
                                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: item.responsavel === 'NTT Data' ? 'rgba(59,130,246,0.15)' : 'rgba(249,115,22,0.15)', color: item.responsavel === 'NTT Data' ? '#3b82f6' : '#f97316', border: `1px solid ${item.responsavel === 'NTT Data' ? 'rgba(59,130,246,0.4)' : 'rgba(249,115,22,0.4)'}`, whiteSpace: 'nowrap' }}>{item.responsavel}</span>
                                ) : <Text size="1" color="gray">—</Text>}
                              </Table.Cell>
                              <Table.Cell>
                                {item.nivel ? (
                                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: item.nivel === 'Em Andamento' ? 'rgba(59,130,246,0.15)' : item.nivel === 'Concluído' ? 'rgba(34,197,94,0.15)' : 'rgba(156,163,175,0.15)', color: item.nivel === 'Em Andamento' ? '#3b82f6' : item.nivel === 'Concluído' ? '#22c55e' : '#9ca3af', border: `1px solid ${item.nivel === 'Em Andamento' ? 'rgba(59,130,246,0.4)' : item.nivel === 'Concluído' ? 'rgba(34,197,94,0.4)' : 'rgba(156,163,175,0.4)'}`, whiteSpace: 'nowrap' }}>{item.nivel}</span>
                                ) : <Text size="1" color="gray">—</Text>}
                              </Table.Cell>
                              <Table.Cell justify="end">
                                <Flex gap="1" justify="end">
                                  <IconButton size="1" variant="ghost" onClick={() => { setClassifData({ id: item.id, escopoRelacionado: item.escopoRelacionado || '', tipo: item.tipo || '', classificacao: item.classificacao || '', responsavel: item.responsavel || '', nivel: item.nivel || '' }); setIsClassifModalOpen(true); }} title="Editar">
                                    <Edit2 size={14} />
                                  </IconButton>
                                  <IconButton size="1" variant="ghost" color="red" onClick={async () => { if (confirm('Deseja realmente excluir esta classificação?')) { try { await deleteTicketClassificacao(item.id); } catch { alert('Erro ao excluir.'); } } }} title="Excluir">
                                    <Trash2 size={14} />
                                  </IconButton>
                                </Flex>
                              </Table.Cell>
                            </Table.Row>
                          ))}
                          {filtered.length === 0 && (
                            <Table.Row>
                              <Table.Cell colSpan={6}>
                                <Text color="gray" size="2">Nenhuma classificação encontrada. Clique em "Nova Classificação" para adicionar.</Text>
                              </Table.Cell>
                            </Table.Row>
                          )}
                        </Table.Body>
                      </Table.Root>
                    )}
                  </>
                );
              })()}
            </Tabs.Content>

          </Box>
        </Tabs.Root>
      </Card>
      
      {/* MODALS */}
      {/* Edit User Modal */}
      <Dialog.Root open={isUserModalOpen} onOpenChange={setIsUserModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>Editar Usuário</Dialog.Title>
          <form onSubmit={handleSaveUser}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome Completo</Text>
                <TextField.Root 
                  required
                  value={editingUserData.displayName} 
                  onChange={(e) => setEditingUserData({...editingUserData, displayName: e.target.value})} 
                  placeholder="Ex: João Silva" 
                />
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">E-mail</Text>
                <TextField.Root 
                  required
                  type="email"
                  value={editingUserData.email} 
                  onChange={(e) => setEditingUserData({...editingUserData, email: e.target.value})} 
                  placeholder="Ex: joao@empresa.com" 
                />
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome Resumido (Opcional)</Text>
                <TextField.Root 
                  value={editingUserData.shortName} 
                  onChange={(e) => setEditingUserData({...editingUserData, shortName: e.target.value})} 
                  placeholder="Ex: João S." 
                />
              </label>
              {!editingUserData.id && (
                <label>
                  <Text as="div" size="2" mb="1" weight="bold">Perfil</Text>
                  <Select.Root
                    value={editingUserData.role}
                    onValueChange={(val) => setEditingUserData({ ...editingUserData, role: val })}
                    disabled={loadingPermissionProfiles}
                  >
                    <Select.Trigger style={{ width: '100%' }} />
                    <Select.Content>
                      {permissionProfiles.length === 0 ? (
                        <>
                          <Select.Item value="user">Membro (User)</Select.Item>
                          <Select.Item value="squad_leader">Líder de Squad</Select.Item>
                          <Select.Item value="admin">Administrador</Select.Item>
                        </>
                      ) : (
                        permissionProfiles.map((p) => (
                          <Select.Item key={p.profileId} value={p.profileId}>
                            {p.displayName}
                          </Select.Item>
                        ))
                      )}
                    </Select.Content>
                  </Select.Root>
                </label>
              )}
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingUser}>
                {savingUser ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Edit/New Type Modal */}
      <Dialog.Root open={isTypeModalOpen} onOpenChange={setIsTypeModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{typeData.id ? 'Editar Tipo' : 'Criar Novo Tipo'}</Dialog.Title>
          <form onSubmit={handleSaveType}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome</Text>
                <TextField.Root 
                  value={typeData.name} 
                  onChange={(e) => setTypeData({...typeData, name: e.target.value})} 
                  required 
                />
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Cor</Text>
                <Select.Root value={typeData.color} onValueChange={(val) => setTypeData({...typeData, color: val})}>
                  <Select.Trigger />
                  <Select.Content>
                    <Select.Item value="red">Vermelho</Select.Item>
                    <Select.Item value="blue">Azul</Select.Item>
                    <Select.Item value="green">Verde</Select.Item>
                    <Select.Item value="orange">Laranja</Select.Item>
                    <Select.Item value="purple">Roxo</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingType}>
                {savingType ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Edit/New Grupo Atendimento Modal */}
      <Dialog.Root open={isGrupoModalOpen} onOpenChange={setIsGrupoModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{grupoData.id ? 'Editar Grupo de Atendimento' : 'Novo Grupo de Atendimento'}</Dialog.Title>
          <form onSubmit={handleSaveGrupo}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome do Grupo <span style={{ color: 'red' }}>*</span></Text>
                <TextField.Root
                  value={grupoData.nome}
                  onChange={(e) => setGrupoData({ ...grupoData, nome: e.target.value })}
                  placeholder="Ex: TI_WEB_Agência_Virtual"
                  required
                />
                <Text size="1" color="gray">Use o nome exato do grupo solucionador conforme cadastrado no Jira.</Text>
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Squad</Text>
                <Select.Root
                  value={grupoData.squadId || ''}
                  onValueChange={(val) => setGrupoData({ ...grupoData, squadId: val })}
                >
                  <Select.Trigger placeholder="Selecione uma squad..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhuma</Select.Item>
                    {squads.map(s => (
                      <Select.Item key={s.id} value={s.id}>{s.name}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingGrupo}>
                {savingGrupo ? <Loader2 size={14} className="spinner-icon" /> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Edit/New System Modal */}
      <Dialog.Root open={isSystemModalOpen} onOpenChange={setIsSystemModalOpen}>
        <Dialog.Content maxWidth="760px" style={{ width: '90vw' }} onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{systemData.id ? 'Editar Sistema' : 'Criar Novo Sistema'}</Dialog.Title>
          <form onSubmit={handleSaveSystem}>
            {/* ── 2-column grid ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 20px' }}>

              {/* Projeto — col 1 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Projeto <span style={{ color: 'red' }}>*</span></Text>
                <Select.Root value={systemData.projectId || ''} onValueChange={(val) => setSystemData({...systemData, projectId: val})}>
                  <Select.Trigger placeholder="Selecione um projeto" style={{ width: '100%' }} />
                  <Select.Content>
                    {projects.map(p => <Select.Item key={p.id} value={p.id}>{p.name}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Nome — col 2 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome <span style={{ color: 'red' }}>*</span></Text>
                {systemData.id ? (
                  <TextField.Root value={systemData.name} onChange={(e) => setSystemData({...systemData, name: e.target.value})} placeholder="Ex: Totem" required />
                ) : (
                  <TextArea value={systemData.name} onChange={(e) => setSystemData({...systemData, name: e.target.value})} placeholder="Cole a lista de sistemas, um por linha..." rows={3} required />
                )}
              </label>

              {/* Grupo de Suporte — col 1 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Grupo de Suporte</Text>
                <TextField.Root value={systemData.grupoSuporte || ''} onChange={(e) => setSystemData({...systemData, grupoSuporte: e.target.value})} placeholder="Ex: TI Corporativo, AMS Web" />
              </label>

              {/* Squad — col 2 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Squad</Text>
                <Select.Root value={systemData.squadId || ''} onValueChange={(val) => setSystemData({...systemData, squadId: val})}>
                  <Select.Trigger placeholder="Selecione um squad" style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhum</Select.Item>
                    {(systemData.projectId ? squads.filter(s => !s.projectId || s.projectId === systemData.projectId) : squads).map(s => (
                      <Select.Item key={s.id} value={s.id}>{s.name}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Contrato — col 1 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Contrato</Text>
                <Select.Root value={systemData.contratoId || ''} onValueChange={(val) => { const c = projectContratos.find(x => x.id === val); setSystemData({...systemData, contratoId: val, contratoNome: c ? (c.nome || c.name || c.numero || val) : ''}); }}>
                  <Select.Trigger placeholder={systemData.projectId ? (projectContratos.length ? "Selecione um contrato" : "Nenhum contrato no projeto") : "Selecione um projeto primeiro"} style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhum</Select.Item>
                    {projectContratos.map(c => <Select.Item key={c.id} value={c.id}>{c.nome || c.name || c.numero || c.id}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Equipe — col 2 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Equipe</Text>
                <Select.Root value={systemData.equipeId || ''} onValueChange={(val) => { const eq = equipes.find(e => e.id === val); setSystemData({ ...systemData, equipeId: val, equipeNome: eq?.nome || '' }); }}>
                  <Select.Trigger placeholder="Selecione a equipe..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhuma</Select.Item>
                    {equipes.map(e => <Select.Item key={e.id} value={e.id}>{e.nome}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Classificação Sistemas — col 1 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Classificação Sistemas</Text>
                <Select.Root value={systemData.classificacaoId || ''} onValueChange={(val) => { const cl = classificacaoSistemas.find(c => c.id === val); setSystemData({ ...systemData, classificacaoId: val, classificacaoNome: cl?.nome || '' }); }}>
                  <Select.Trigger placeholder="Selecione a classificação..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhuma</Select.Item>
                    {classificacaoSistemas.map(c => <Select.Item key={c.id} value={c.id}>{c.nome}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Tipo Atendimento — col 2 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Tipo Atendimento</Text>
                <Select.Root value={systemData.tipoAtendimentoId || ''} onValueChange={(val) => { const ta = tiposAtendimento.find(t => t.id === val); setSystemData({ ...systemData, tipoAtendimentoId: val, tipoAtendimentoNome: ta?.nome || '' }); }}>
                  <Select.Trigger placeholder="Selecione o tipo de atendimento..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhum</Select.Item>
                    {tiposAtendimento.map(t => <Select.Item key={t.id} value={t.id}>{t.nome}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* ARC/RRC — col 1 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">ARC/RRC</Text>
                <Select.Root value={systemData.arcRrcId || ''} onValueChange={(val) => { const ar = arcRrcList.find(a => a.id === val); setSystemData({ ...systemData, arcRrcId: val, arcRrcNome: ar?.nome || '' }); }}>
                  <Select.Trigger placeholder="Selecione o ARC/RRC..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="">Nenhum</Select.Item>
                    {arcRrcList.map(a => <Select.Item key={a.id} value={a.id}>{a.nome}</Select.Item>)}
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Status — col 2 */}
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Status</Text>
                <Select.Root value={systemData.status || 'Ativo'} onValueChange={(val) => setSystemData({ ...systemData, status: val })}>
                  <Select.Trigger style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="Ativo">
                      <Flex align="center" gap="1"><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', display: 'inline-block' }} />Ativo</Flex>
                    </Select.Item>
                    <Select.Item value="Inativo">
                      <Flex align="center" gap="1"><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />Inativo</Flex>
                    </Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              {/* Tecnologias — full width */}
              <Box style={{ gridColumn: '1 / -1' }}>
                <Text as="div" size="2" mb="2" weight="bold">Tecnologias</Text>
                <Flex gap="1" wrap="wrap">
                  {['.NET', 'Visual Basic 6', 'Visual Basic .NET', 'Java', 'Python', 'Mobile', 'Acquia', 'SharePoint'].map(opt => {
                    const selected = (systemData.tecnologias || []).includes(opt);
                    return (
                      <button key={opt} type="button" onClick={() => { const current = systemData.tecnologias || []; setSystemData({ ...systemData, tecnologias: selected ? current.filter(x => x !== opt) : [...current, opt] }); }} style={{ padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: selected ? '1.5px solid var(--accent-9)' : '1.5px solid var(--gray-6)', background: selected ? 'var(--accent-3)' : 'var(--gray-2)', color: selected ? 'var(--accent-11)' : 'var(--gray-11)', transition: 'all 0.15s' }}>{opt}</button>
                    );
                  })}
                </Flex>
              </Box>

              {/* Banco de Dados — full width */}
              <Box style={{ gridColumn: '1 / -1' }}>
                <Text as="div" size="2" mb="2" weight="bold">Banco de Dados</Text>
                <Flex gap="1" wrap="wrap">
                  {['Oracle', 'Postgresql', 'SQL Server'].map(opt => {
                    const selected = (systemData.bancoDados || []).includes(opt);
                    return (
                      <button key={opt} type="button" onClick={() => { const current = systemData.bancoDados || []; setSystemData({ ...systemData, bancoDados: selected ? current.filter(x => x !== opt) : [...current, opt] }); }} style={{ padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: selected ? '1.5px solid var(--accent-9)' : '1.5px solid var(--gray-6)', background: selected ? 'var(--accent-3)' : 'var(--gray-2)', color: selected ? 'var(--accent-11)' : 'var(--gray-11)', transition: 'all 0.15s' }}>{opt}</button>
                    );
                  })}
                </Flex>
              </Box>

            </div>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingSystem}>
                {savingSystem ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Edit/New Component Modal */}
      <Dialog.Root open={isComponentModalOpen} onOpenChange={setIsComponentModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{componentData.id ? 'Editar Componente' : 'Criar Novo Componente'}</Dialog.Title>
          <form onSubmit={handleSaveComponent}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome</Text>
                <TextField.Root 
                  value={componentData.name} 
                  onChange={(e) => setComponentData({...componentData, name: e.target.value})} 
                  placeholder="Ex: API, Frontend"
                  required 
                />
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingComponent}>
                {savingComponent ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Edit/New Custom Field Modal */}
      <Dialog.Root open={isCustomFieldModalOpen} onOpenChange={setIsCustomFieldModalOpen}>
        <Dialog.Content maxWidth="450px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{customFieldData.id ? 'Editar Campo Customizado' : 'Criar Campo Customizado'}</Dialog.Title>
          <form onSubmit={handleSaveCustomField}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome do Campo</Text>
                <TextField.Root 
                  value={customFieldData.name} 
                  onChange={(e) => setCustomFieldData({...customFieldData, name: e.target.value})} 
                  placeholder="Ex: Versão Afetada, Link do Figma..."
                  required 
                />
              </label>
              
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Tipo de Dado</Text>
                <Select.Root value={customFieldData.type} onValueChange={(val) => setCustomFieldData({...customFieldData, type: val})}>
                  <Select.Trigger style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="text">Texto Simples</Select.Item>
                    <Select.Item value="textarea">Texto Longo</Select.Item>
                    <Select.Item value="number">Número</Select.Item>
                    <Select.Item value="date">Data</Select.Item>
                    <Select.Item value="select">Lista de Seleção (Dropdown)</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              {customFieldData.type === 'select' && (
                <label>
                  <Text as="div" size="2" mb="1" weight="bold">Opções da Lista (separadas por vírgula)</Text>
                  <TextField.Root 
                    value={customFieldData.options} 
                    onChange={(e) => setCustomFieldData({...customFieldData, options: e.target.value})} 
                    placeholder="Opção 1, Opção 2, Opção 3"
                    required 
                  />
                </label>
              )}

              <label>
                <Text as="div" size="2" mb="1" weight="bold">Exibir apenas para o Tipo de Ticket:</Text>
                <Select.Root value={customFieldData.ticketTypeId} onValueChange={(val) => setCustomFieldData({...customFieldData, ticketTypeId: val})}>
                  <Select.Trigger style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="all">Exibir em Todos</Select.Item>
                    {ticketTypes.map(t => (
                      <Select.Item key={t.id} value={t.id}>{t.name}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingCustomField}>
                {savingCustomField ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* New Automation Modal */}
      <Dialog.Root open={isAutomationModalOpen} onOpenChange={setIsAutomationModalOpen}>
        <Dialog.Content maxWidth="450px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>Criar Automação</Dialog.Title>
          <form onSubmit={handleSaveAutomation}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome da Regra</Text>
                <TextField.Root 
                  value={automationData.name} 
                  onChange={(e) => setAutomationData({...automationData, name: e.target.value})} 
                  placeholder="Ex: Notificar Slack ao criar bug"
                  required 
                />
              </label>
              
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Gatilho (Quando...)</Text>
                <Select.Root value={automationData.trigger} onValueChange={(val) => setAutomationData({...automationData, trigger: val})}>
                  <Select.Trigger style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="on_create">Ticket Criado</Select.Item>
                    <Select.Item value="on_status_change">Status Alterado</Select.Item>
                    <Select.Item value="on_comment">Novo Comentário</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              <label>
                <Text as="div" size="2" mb="1" weight="bold">Ação (Então...)</Text>
                <Select.Root value={automationData.action} onValueChange={(val) => setAutomationData({...automationData, action: val})}>
                  <Select.Trigger style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="send_webhook">Disparar Webhook (POST)</Select.Item>
                    <Select.Item value="send_email">Enviar E-mail</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>

              <label>
                <Text as="div" size="2" mb="1" weight="bold">Alvo (URL ou Email)</Text>
                <TextField.Root 
                  value={automationData.target} 
                  onChange={(e) => setAutomationData({...automationData, target: e.target.value})} 
                  placeholder="https://hooks.slack.com/services/..."
                  required 
                />
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingAutomation}>
                {savingAutomation ? <Loader2 size={14} className="spinner-icon"/> : "Salvar Regra"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      <Card size="4">
        <Text as="h2" size="4" weight="bold" mb="2">Manutenção do Sistema (Avançado)</Text>
        <Text color="gray" mb="4" as="p">Utilize esta área apenas com orientação técnica.</Text>
        <Button color="orange" variant="soft" onClick={handleInjectHolidays}>
          <Database size={16} /> Injetar Feriados no Banco (JSON)
        </Button>
      </Card>

      {/* Edit/New Role Modal */}
      <Dialog.Root open={isRoleModalOpen} onOpenChange={setIsRoleModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{editingRoleData.id ? 'Editar Papel' : 'Criar Novo Papel'}</Dialog.Title>
          <form onSubmit={handleSaveRole}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome do Papel</Text>
                <TextField.Root 
                  required
                  value={editingRoleData.name} 
                  onChange={(e) => setEditingRoleData({...editingRoleData, name: e.target.value})} 
                  placeholder="Ex: Tech Lead, Desenvolvedor Senior" 
                />
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Descrição (Opcional)</Text>
                <TextArea 
                  value={editingRoleData.description} 
                  onChange={(e) => setEditingRoleData({...editingRoleData, description: e.target.value})} 
                  placeholder="Ex: Líder técnico da squad responsável pela arquitetura"
                  rows={4}
                />
              </label>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingRole}>
                {savingRole ? <Loader2 size={14} className="spinner-icon"/> : "Salvar"}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      {/* Param Modal (Equipe / Classificação / Tipo Atendimento / ARC-RRC) */}
      <Dialog.Root open={isParamModalOpen} onOpenChange={setIsParamModalOpen}>
        <Dialog.Content maxWidth="400px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>
            {paramModalConfig.data.id ? `Editar ${paramModalConfig.title}` : `Novo ${paramModalConfig.title}`}
          </Dialog.Title>
          <form onSubmit={handleSaveParam}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Nome <span style={{ color: 'red' }}>*</span></Text>
                <TextField.Root
                  required
                  autoFocus
                  value={paramModalConfig.data.nome}
                  onChange={(e) =>
                    setParamModalConfig(prev => ({
                      ...prev,
                      data: { ...prev.data, nome: e.target.value },
                    }))
                  }
                  placeholder={`Digite o nome do(a) ${paramModalConfig.title}...`}
                />
              </label>

              {/* Descrição — Equipe, Classificação, Tipo Atendimento */}
              {['equipes', 'classificacaoSistemas', 'tipoAtendimento'].includes(paramModalConfig.collection) && (
                <label>
                  <Text as="div" size="2" mb="1" weight="bold">Descrição</Text>
                  <TextArea
                    value={paramModalConfig.data.descricao || ''}
                    onChange={(e) => setParamModalConfig(prev => ({ ...prev, data: { ...prev.data, descricao: e.target.value } }))}
                    placeholder="Descrição opcional..."
                    rows={3}
                  />
                </label>
              )}

              {/* Preço + totais calculados — ARC/RRC */}
              {paramModalConfig.collection === 'arcRrc' && (() => {
                const preco = Number(paramModalConfig.data.preco) || 0;
                const totalSistemas = Number(paramModalConfig.data.totalSistemas) || 0;
                const valorMensal = preco * totalSistemas;
                const valorAnual = valorMensal * 12;
                const valorTotal = valorAnual * 3;
                const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                return (
                  <>
                    <label>
                      <Text as="div" size="2" mb="1" weight="bold">Preço (R$/sistema/mês)</Text>
                      <TextField.Root
                        type="number"
                        step="0.01"
                        min="0"
                        value={paramModalConfig.data.preco || ''}
                        onChange={(e) => setParamModalConfig(prev => ({ ...prev, data: { ...prev.data, preco: e.target.value } }))}
                        placeholder="Ex: 150.00"
                      />
                    </label>
                    <Box style={{ background: 'var(--gray-2)', borderRadius: 8, padding: '12px', border: '1px solid var(--gray-4)' }}>
                      <Text as="div" size="1" weight="bold" color="gray" mb="2" style={{ textTransform: 'uppercase', letterSpacing: '0.07em' }}>Totais Calculados</Text>
                      <Flex direction="column" gap="2">
                        <Flex justify="between">
                          <Text size="2" color="gray">Total de Sistemas vinculados:</Text>
                          <Badge color="indigo">{totalSistemas}</Badge>
                        </Flex>
                        <Flex justify="between">
                          <Text size="2" color="gray">Valor Mensal (Preço × Sistemas):</Text>
                          <Text size="2" weight="bold">{fmt(valorMensal)}</Text>
                        </Flex>
                        <Flex justify="between">
                          <Text size="2" color="gray">Valor Anual (× 12):</Text>
                          <Text size="2" weight="bold">{fmt(valorAnual)}</Text>
                        </Flex>
                        <Flex justify="between">
                          <Text size="2" color="gray">Valor Total (× 3 anos):</Text>
                          <Text size="2" weight="bold" color="indigo">{fmt(valorTotal)}</Text>
                        </Flex>
                      </Flex>
                    </Box>
                  </>
                );
              })()}
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingParam}>
                {savingParam ? <Loader2 size={14} className="spinner-icon" /> : 'Salvar'}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>

      <WorkflowStagesModal 
        isOpen={!!selectedWorkflowForStages} 
        onClose={() => setSelectedWorkflowForStages(null)} 
        workflow={selectedWorkflowForStages} 
      />

      {/* ── Unlock User Password Modal ── */}
      {unlockModal && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setUnlockModal(null); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <div style={{
            background: 'var(--color-panel-solid)',
            border: '1px solid var(--gray-5)',
            borderRadius: 14, width: 380,
            padding: '24px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
          }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--gray-12)', marginBottom: 6 }}>
                🔓 Desbloquear Usuário
              </div>
              <div style={{ fontSize: 13, color: 'var(--gray-10)' }}>
                Para desbloquear <strong>{unlockModal.userName}</strong>, informe a senha de autorização:
              </div>
            </div>
            <input
              type="password"
              value={unlockPassword}
              onChange={(e) => { setUnlockPassword(e.target.value); setUnlockError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleConfirmUnlock(); }}
              placeholder="Senha de autorização..."
              autoFocus
              style={{
                width: '100%', boxSizing: 'border-box',
                fontSize: 14, background: 'var(--gray-2)',
                border: `1px solid ${unlockError ? '#ef4444' : 'var(--gray-5)'}`,
                borderRadius: 8, padding: '9px 12px',
                color: 'var(--gray-12)', outline: 'none',
                marginBottom: unlockError ? 6 : 16,
              }}
            />
            {unlockError && (
              <div style={{ fontSize: 12, color: '#ef4444', marginBottom: 14 }}>{unlockError}</div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setUnlockModal(null)}
                style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid var(--gray-5)', background: 'var(--gray-3)', color: 'var(--gray-11)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmUnlock}
                style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#22c55e', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
              >
                Desbloquear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Classificação Modal */}
      <Dialog.Root open={isClassifModalOpen} onOpenChange={setIsClassifModalOpen}>
        <Dialog.Content maxWidth="460px" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <Dialog.Title>{classifData.id ? 'Editar Classificação' : 'Nova Classificação'}</Dialog.Title>
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!classifData.escopoRelacionado || !classifData.tipo || !classifData.classificacao.trim()) return;
            setSavingClassif(true);
            try {
              await saveTicketClassificacao(classifData);
              setIsClassifModalOpen(false);
            } catch { alert('Erro ao salvar classificação.'); }
            finally { setSavingClassif(false); }
          }}>
            <Flex direction="column" gap="3">
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Escopo Relacionado <span style={{ color: 'red' }}>*</span></Text>
                <Select.Root value={classifData.escopoRelacionado} onValueChange={(val) => setClassifData(d => ({ ...d, escopoRelacionado: val }))}>
                  <Select.Trigger placeholder="Selecione o escopo..." style={{ width: '100%' }} />
                  <Select.Content>
                    {['DEMANDA', 'DEMANDA FAST', 'PROBLEMA', 'INCIDENTE', 'SOLICITACOES'].map(e => (
                      <Select.Item key={e} value={e}>{e}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Tipo <span style={{ color: 'red' }}>*</span></Text>
                <Select.Root value={classifData.tipo} onValueChange={(val) => setClassifData(d => ({ ...d, tipo: val }))}>
                  <Select.Trigger placeholder="Selecione o tipo..." style={{ width: '100%' }} />
                  <Select.Content>
                    <Select.Item value="IMPEDIMENTO">IMPEDIMENTO</Select.Item>
                    <Select.Item value="FUNCIONAL">FUNCIONAL</Select.Item>
                  </Select.Content>
                </Select.Root>
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Classificação <span style={{ color: 'red' }}>*</span></Text>
                <TextField.Root
                  required
                  value={classifData.classificacao}
                  onChange={(e) => setClassifData(d => ({ ...d, classificacao: e.target.value }))}
                  placeholder="Ex: Falta de ambiente, Regra de negócio não mapeada..."
                />
              </label>
              <label>
                <Text as="div" size="2" mb="1" weight="bold">Responsável</Text>
                <Select.Root value={classifData.responsavel || ''} onValueChange={(val) => setClassifData(d => ({ ...d, responsavel: val }))}>
                  <Select.Trigger placeholder="Selecione o responsável..." style={{ width: '100%' }} />
                  <Select.Content>
                    {['NTT Data', ...[...new Set(projects.map(p => p.cliente).filter(Boolean))].sort()].map(opt => (
                      <Select.Item key={opt} value={opt}>{opt}</Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              </label>
              <div>
                <Text as="div" size="2" mb="1" weight="bold">Nível</Text>
                <Flex gap="2" wrap="wrap">
                  {[
                    { value: 'Pendente', color: '#9ca3af', border: 'rgba(156,163,175,0.5)' },
                    { value: 'Em Andamento', color: '#3b82f6', border: 'rgba(59,130,246,0.5)' },
                    { value: 'Concluído', color: '#22c55e', border: 'rgba(34,197,94,0.5)' },
                  ].map(({ value, color, border }) => {
                    const sel = classifData.nivel === value;
                    return (
                      <button key={value} type="button" onClick={() => setClassifData(d => ({ ...d, nivel: sel ? '' : value }))} style={{ padding: '3px 12px', borderRadius: 20, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: sel ? `1.5px solid ${border}` : '1.5px solid var(--gray-6)', background: sel ? color + '22' : 'var(--gray-2)', color: sel ? color : 'var(--gray-11)', transition: 'all 0.15s' }}>
                        {value}
                      </button>
                    );
                  })}
                </Flex>
              </div>
            </Flex>
            <Flex gap="3" mt="4" justify="end">
              <Dialog.Close>
                <Button variant="soft" color="gray" type="button">Cancelar</Button>
              </Dialog.Close>
              <Button type="submit" disabled={savingClassif}>
                {savingClassif ? <Loader2 size={14} className="spinner-icon" /> : 'Salvar'}
              </Button>
            </Flex>
          </form>
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
};

export default Settings;

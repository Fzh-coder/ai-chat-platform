import { create } from 'zustand';
import { useUserStore } from './useUserStore';
import { useChatStore } from './useChatStore';
import { decodeConversation, decodeMojibake } from '../utils/text';

const api = {
  getUserChats: async (token) => {
    const res = await fetch('http://localhost:3001/api/chat/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return res.json();
  },
  deleteChatById: async (token, id) => {
    const res = await fetch('http://localhost:3001/api/chat/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, conversationId: id }),
    });
    return res.json();
  },
  saveChat: async (token, payload) => {
    const res = await fetch('http://localhost:3001/api/chat/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, ...payload }),
    });
    return res.json();
  },

  // 新增：创建分享链接
  createShare: async (token, conversationId) => {
    const res = await fetch('http://localhost:3001/api/share/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, conversationId }),
    });
    return res.json();
  },

  getAgentTemplates: async () => {
    const res = await fetch('http://localhost:3001/api/agent/templates');
    return res.json();
  },
};

const getStoredAgent = () => {
  if (typeof window === 'undefined') return null; //判断window全局对象是否存在，再决定是否要浏览器缓存
  try {
    const raw = window.sessionStorage.getItem('currentAgentState');
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed) {
      return {
        ...parsed,
        name: decodeMojibake(parsed.name),
        description: decodeMojibake(parsed.description),
      };
    }

    const legacyPrompt = window.sessionStorage.getItem('currentAgent'); //旧版本里的agent提示词
    const legacyName = window.sessionStorage.getItem('currentAgentName');
    if (legacyPrompt) {
      return {
        id: 'legacy-agent',
        name: decodeMojibake(legacyName) || 'Agent',
        description: '',
        prompt: legacyPrompt,
      };
    }

    return null;
  } catch {
    return null;
  }
};

export const useConversationStore = create((set, get) => ({
  selectedId: null,
  conversations: [],
  agentTemplates: [],
  activeAgent: getStoredAgent(),
  loading: false,
  error: null,

  setSelectedId: (id) => set({ selectedId: id }),
  setActiveAgent: (agent) => {
    if (typeof window !== 'undefined') {
      if (agent) {
        window.sessionStorage.setItem('currentAgentState', JSON.stringify(agent));
        window.sessionStorage.removeItem('currentAgent');
        window.sessionStorage.removeItem('currentAgentName');
      } else {
        window.sessionStorage.removeItem('currentAgentState');
        window.sessionStorage.removeItem('currentAgent');
        window.sessionStorage.removeItem('currentAgentName');
      }
    }
    set({ activeAgent: agent });
  },
  clearActiveAgent: () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('currentAgentState');
      window.sessionStorage.removeItem('currentAgent');
      window.sessionStorage.removeItem('currentAgentName');
    }
    set({ activeAgent: null });
  },
  resetConversations: () =>
    set({ selectedId: null, conversations: [], loading: false, error: null }),

  fetchAgentTemplates: async () => {
    const res = await api.getAgentTemplates();
    if (res.success) {
      set({
        agentTemplates: (res.data || []).map((agent) => ({
          ...agent,
          name: decodeMojibake(agent.name),
          description: decodeMojibake(agent.description),
        })),
      });
    }
  },

  fetchConversations: async () => {
    const token = useUserStore.getState()?.token;
    if (!token) {
      set({ conversations: [], loading: false, error: null, selectedId: null });
      useChatStore.getState().resetMessages();
      return;
    }

    set({ loading: true, error: null });
    const res = await api.getUserChats(token);
    if (res.success) {
      const conversations = (res.data || []).map((item) => {
        const decoded = decodeConversation({
          id: item.conversationId,
          title: item.title || '\u65b0\u5efa\u5bf9\u8bdd',
          time: item.time,
          messages: item.messages || [],
        });
        return {
          id: decoded.id,
          title: decoded.title,
          time: decoded.time,
        };
      });

      set((state) => {
        const localOnlyConversations = state.conversations.filter(
          (conversation) => !conversations.some((item) => item.id === conversation.id) //保留的是后端列表中没有此id的项
        );
        const mergedConversations = [...conversations, ...localOnlyConversations];
        const nextSelectedId = mergedConversations.some(
          (conversation) => conversation.id === state.selectedId
        )
          ? state.selectedId
          : mergedConversations[0]?.id || null;

        return {
          conversations: mergedConversations,
          loading: false,
          selectedId: nextSelectedId,
        };
      });

      useChatStore.getState().hydrateMessages(res.data || []);
    } else {
      set({
        conversations: [],
        loading: false,
        error: res.msg || '\u83b7\u53d6\u4f1a\u8bdd\u5931\u8d25',
      });
      useChatStore.getState().resetMessages();
    }
  },

  addConversation: (conversation) => {
    set((state) => ({
      conversations: [
        conversation,
        ...state.conversations.filter((item) => item.id !== conversation.id),
      ],
      selectedId: conversation.id,
    }));
  },

  deleteConversation: async (id) => {
    const token = useUserStore.getState()?.token;
    if (!token || !id) return;
    const res = await api.deleteChatById(token, id);
    if (!res.success) return;

    const { selectedId, conversations } = get();
    const nextConversations = conversations.filter((item) => item.id !== id);
    set({
      conversations: nextConversations,
      selectedId: selectedId === id ? null : selectedId,
    });
    useChatStore.getState().deleteMessagesByConversationId(id);
  },

  // 新增：创建分享链接
  createConversationShare: async (conversationId) => {
    const token = useUserStore.getState()?.token;
    if (!token || !conversationId) return null;
    const res = await api.createShare(token, conversationId);
    if (res.success) {
      return res.shareUrl;
    }
    return null;
  },

  updateConversation: async (id, updates = {}) => {
    const token = useUserStore.getState()?.token;
    const messages = useChatStore.getState().messages.get(id) || [];
    const currentConversation = get().conversations.find((item) => item.id === id);
    const title =
      decodeMojibake(updates.title) || currentConversation?.title || '\u65b0\u5efa\u5bf9\u8bdd';

    if (!token || !id) return;

    const res = await api.saveChat(token, {
      conversationId: id,
      title,
      messages,
    });

    if (res.success) {
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id === id ? { ...item, ...updates, title } : item
        ),
      }));
    }
  },
}));

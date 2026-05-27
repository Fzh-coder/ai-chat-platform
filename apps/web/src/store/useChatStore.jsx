import { create } from 'zustand';
import { useConversationStore } from './useConversationStore';
import { decodeMessageContent } from '../utils/text';

export const useChatStore = create((set) => ({
  // 存储结构：键值映射（会话编号到消息数组）
  messages: new Map(),

  hydrateMessages: (conversationList = []) => {
    const nextMessages = new Map(useChatStore.getState().messages); //先复制已有的消息，避免直接改原对象
    conversationList.forEach((conversation) => {
      const conversationId = conversation.id || conversation.conversationId;
      if (!conversationId) return;
      nextMessages.set(
        conversationId,
        (conversation.messages || []).map((message) => ({
          ...message,
          content: decodeMessageContent(message.content),
        }))
      );
    });
    set({ messages: nextMessages });
  },

  resetMessages: () => set({ messages: new Map() }),

  deleteMessagesByConversationId: (conversationId) => {
    if (!conversationId) return;
    set((state) => {
      const nextMessages = new Map(state.messages);
      nextMessages.delete(conversationId);
      return { messages: nextMessages };
    });
  },

  // 添加完整消息
  addMessage: ({ content, role, conversationId }) => {
    const { selectedId } = useConversationStore.getState();
    const targetId = conversationId || selectedId;
    if (!targetId) return;

    set((state) => {
      const newMessages = new Map(state.messages);
      const currentArray = newMessages.get(targetId) || [];
      newMessages.set(targetId, [
        ...currentArray,
        {
          id: Date.now() + Math.random(),
          content,
          role,
          timestamp: Date.now(),
        },
      ]);
      return { messages: newMessages };
    });
  },

  // 追加流式回复（助手逐字输出）
  addChunkMessage: (chunk, conversationId) => {
    const { selectedId } = useConversationStore.getState();
    const targetId = conversationId || selectedId;
    if (!targetId) return;

    set((state) => {
      const newMessages = new Map(state.messages);
      const currentMessages = newMessages.get(targetId) || []; //取出当前会话的消息数组
      const lastMessage = currentMessages[currentMessages.length - 1];
      const nextMessages = [...currentMessages];

      if (lastMessage && lastMessage.role === 'system') {
        const updatedLast = { ...lastMessage };
        if (
          Array.isArray(updatedLast.content) &&
          updatedLast.content.length > 0 &&
          updatedLast.content[0].type === 'text'
        ) {
          updatedLast.content = [...updatedLast.content];
          updatedLast.content[0] = {
            ...updatedLast.content[0],
            content: (updatedLast.content[0].content || '') + chunk,
          };
        } else {
          updatedLast.content = [{ type: 'text', content: chunk }];
        }
        nextMessages[nextMessages.length - 1] = updatedLast;
      } else {
        //第一次收到流式回复时
        nextMessages.push({
          id: Date.now() + Math.random(),
          content: [{ type: 'text', content: chunk }],
          role: 'system',
          timestamp: Date.now(),
        });
      }

      newMessages.set(targetId, nextMessages);
      return { messages: newMessages };
    });
  },

  // 清空当前会话消息
  clearCurrentMessages: (id) => {
    const { selectedId } = useConversationStore.getState();
    const targetId = id || selectedId;
    if (!targetId) return;

    set((state) => {
      const newMessages = new Map(state.messages);
      newMessages.set(targetId, []);
      return { messages: newMessages };
    });
  },

  // 按用户消息编号删除对应问答（用户消息加其后一条助手消息）
  deleteMessagePairByUserId: (userMessageId) => {
    const { selectedId } = useConversationStore.getState();
    if (!selectedId || !userMessageId) return;

    set((state) => {
      const newMessages = new Map(state.messages);
      const currentMessages = newMessages.get(selectedId) || [];
      const userIndex = currentMessages.findIndex(
        (msg) => msg.id === userMessageId && msg.role === 'user'
      );

      if (userIndex === -1) {
        //没找到用户对应的索引，不删除
        return { messages: newMessages };
      }

      let removeCount = 1; //需要删除消息的数量，至少删除用户消息本身
      const nextMessage = currentMessages[userIndex + 1];
      if (nextMessage && nextMessage.role === 'system') {
        removeCount = 2; //有完整的问答消息，删除两条消息（用户和助手消息）
      }

      const next = [...currentMessages];
      next.splice(userIndex, removeCount);
      newMessages.set(selectedId, next);

      if (next.length === 0) {
        useConversationStore.getState().deleteConversation(selectedId);
      }

      return { messages: newMessages };
    });
  },
}));

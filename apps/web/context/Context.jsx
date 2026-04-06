import { useState } from 'react';
import { API_KEY } from '../config/Qianwen.mjs';
import { Context } from './appContext';
import { useConversationStore } from '../src/store/useConversationStore';
import { useChatStore } from '../src/store/useChatStore';
import { useUserStore } from '../src/store/useUserStore';
import { useLocaleStore } from '../src/store/useLocaleStore';
import { queryRagKnowledge } from '../src/upload/api';
import { streamChat } from '../src/utils/sse';

const ContextProvider = ({ children, selectedId }) => {
  const [input, setInput] = useState('');
  const [recentPrompt, setRecentPrompt] = useState('');
  const [showResult, setShowResult] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resultData, setResultData] = useState('');
  const [prePrompt, setPrePrompt] = useState([]);

  const conversations = useConversationStore((state) => state.conversations);
  const updateConversation = useConversationStore((state) => state.updateConversation);
  const deleteConversation = useConversationStore((state) => state.deleteConversation);
  const activeAgent = useConversationStore((state) => state.activeAgent);
  const { addMessage, addChunkMessage, clearCurrentMessages, messages } = useChatStore();
  const token = useUserStore((state) => state.token);
  const locale = useLocaleStore((state) => state.locale);

  const newChat = () => {
    setLoading(false);
    setShowResult(false);
    setResultData('');
  };

  const clearCurrentChat = async () => {
    const currentId = selectedId;
    if (currentId) {
      await deleteConversation(currentId);
    }
    clearCurrentMessages(currentId);
    setRecentPrompt('');
    setResultData('');
    setShowResult(false);
  };

  const formatResponse = (text) => {
    const cleanedText = text.replace(/\*\*/g, '').trim();
    const parts = cleanedText
      .split(/(?:\r?\n)+|(?<=[.!?])/)
      .map((seg) => seg.trim())
      .filter(Boolean)
      .map((seg) => `<p>${seg}</p>`);
    return parts.join('');
  };

  const onSent = async (prompt, isHistory = false) => {
    const activeConversationId =
      (typeof prompt === 'object' && prompt?.conversationId) || selectedId;

    if (!activeConversationId) {
      setResultData('Please select or create a conversation first.');
      setLoading(false);
      return;
    }
    const content = typeof prompt === 'object' ? prompt.content : prompt;
    const attachments =
      typeof prompt === 'object' && Array.isArray(prompt.attachments) ? prompt.attachments : [];
    const fileUrl = typeof prompt === 'object' ? prompt.fileUrl : null;
    const fileType = typeof prompt === 'object' ? prompt.fileType : '';
    const extractedText = typeof prompt === 'object' ? prompt.extractedText : '';
    const textNotice = typeof prompt === 'object' ? prompt.textNotice : '';
    const fileName = typeof prompt === 'object' ? prompt.fileName : '';
    const currentAgentPrompt = activeAgent?.prompt || '';

    const promptText = typeof content === 'string' ? content.trim() : '';
    const attachmentSummary = attachments
      .map((attachment) =>
        attachment?.type?.startsWith('image/')
          ? `\u5df2\u4e0a\u4f20\u56fe\u7247\uff1a${attachment?.name || fileName || ''}`
          : `\u5df2\u4e0a\u4f20\u6587\u4ef6\uff1a${attachment?.name || fileName || ''}`
      )
      .filter(Boolean)
      .join('\n');
    const userMsg = promptText || attachmentSummary || input;

    if (userMsg && !isHistory) {
      setRecentPrompt(userMsg);
      setPrePrompt((prev) => [...prev, userMsg]);
    }

    setResultData('');
    setLoading(true);
    setShowResult(true);

    if (!userMsg) {
      setLoading(false);
      return;
    }

    const currentMessages = messages.get(activeConversationId) || [];
    const historyMessages = currentMessages.map((msg) => {
      if (Array.isArray(msg.content) && msg.content.length > 0) {
        const hasImage = msg.content.some(
          (item) => item.type === 'image_url' || item.type === 'image'
        );
        if (hasImage) {
          return {
            role: msg.role,
            content: msg.content.map((item) => {
              if (item.type === 'image_url') {
                return item;
              }
              if (item.type === 'image' && item.url) {
                return {
                  type: 'image_url',
                  image_url: { url: item.url },
                };
              }
              return { type: 'text', text: item.content || '' };
            }),
          };
        }

        const firstContent = msg.content[0];
        if (firstContent.type === 'text') {
          return { role: msg.role, content: firstContent.content };
        }
        if (firstContent.type === 'file') {
          return {
            role: msg.role,
            content: `\u5df2\u4e0a\u4f20\u6587\u4ef6\uff1a${firstContent.content?.name || ''}`,
          };
        }
        if (firstContent.type === 'image') {
          return { role: msg.role, content: '\u5df2\u4e0a\u4f20\u56fe\u7247' };
        }
      }
      return { role: msg.role, content: msg.content || '' };
    });

    const hasImages = attachments.some((attachment) => attachment?.type?.startsWith('image/'));
    let finalPrompt = userMsg;

    if (attachments.length > 0) {
      if (hasImages) {
        finalPrompt = [
          {
            type: 'text',
            text: userMsg || fileName || '\u8bf7\u5206\u6790\u8fd9\u4e9b\u9644\u4ef6\u3002',
          },
          ...attachments.flatMap((attachment) => {
            if (attachment?.type?.startsWith('image/') && attachment.url) {
              return [{ type: 'image_url', image_url: { url: attachment.url } }];
            }

            const attachmentName = attachment?.name || fileName || '';
            const lines = [`\u5df2\u4e0a\u4f20\u6587\u4ef6\uff1a${attachmentName}`];
            if (attachment?.url) {
              lines.push(`\u6587\u4ef6\u5730\u5740\uff1a${attachment.url}`);
            }
            if (attachment?.extractedText) {
              lines.push(
                `--- ${attachmentName} \u5185\u5bb9\u5f00\u59cb ---\n${attachment.extractedText}\n--- ${attachmentName} \u5185\u5bb9\u7ed3\u675f ---`
              );
            } else if (attachment?.textNotice) {
              lines.push(attachment.textNotice);
            }

            return [
              {
                type: 'text',
                text: lines.join('\n'),
              },
            ];
          }),
        ];
      } else {
        const attachmentDetails = attachments
          .map((attachment) => {
            const attachmentName = attachment?.name || fileName || '';
            const lines = [`\u5df2\u4e0a\u4f20\u6587\u4ef6\uff1a${attachmentName}`];
            if (attachment?.url) {
              lines.push(`\u6587\u4ef6\u5730\u5740\uff1a${attachment.url}`);
            }
            if (attachment?.extractedText) {
              lines.push(
                `--- ${attachmentName} \u5185\u5bb9\u5f00\u59cb ---\n${attachment.extractedText}\n--- ${attachmentName} \u5185\u5bb9\u7ed3\u675f ---`
              );
            } else if (attachment?.textNotice) {
              lines.push(attachment.textNotice);
            }
            return lines.join('\n');
          })
          .join('\n\n');

        finalPrompt = `${userMsg}\n\n${attachmentDetails}`;
      }
    } else if (fileUrl && fileType?.startsWith('image/')) {
      finalPrompt = [
        {
          type: 'text',
          text: userMsg || fileName || '\u8bf7\u5206\u6790\u8fd9\u5f20\u56fe\u7247\u3002',
        },
        { type: 'image_url', image_url: { url: fileUrl } },
      ];
    } else if (fileUrl) {
      finalPrompt = `${userMsg}\n\u6587\u4ef6\u5730\u5740\uff1a${fileUrl}`;
    }

    if (extractedText && attachments.length === 0) {
      finalPrompt = `${typeof finalPrompt === 'string' ? finalPrompt : userMsg}\n\n\u4ee5\u4e0b\u662f\u6587\u4ef6\u5185\u5bb9\uff0c\u8bf7\u4f18\u5148\u57fa\u4e8e\u8be5\u5185\u5bb9\u56de\u7b54\uff1a\n--- \u6587\u4ef6\u5185\u5bb9\u5f00\u59cb ---\n${extractedText}\n--- \u6587\u4ef6\u5185\u5bb9\u7ed3\u675f ---`;
    } else if (textNotice && !hasImages && attachments.length === 0) {
      finalPrompt = `${typeof finalPrompt === 'string' ? finalPrompt : userMsg}\n\n${textNotice}`;
    }

    if (token) {
      try {
        const ragContext = await queryRagKnowledge({
          token,
          conversationId: activeConversationId,
          query: userMsg,
        });
        const ragContextText =
          typeof ragContext === 'string'
            ? ragContext
            : typeof ragContext?.data === 'string'
              ? ragContext.data
              : typeof ragContext?.content === 'string'
                ? ragContext.content
                : '';

        if (ragContextText.trim()) {
          finalPrompt = `${typeof finalPrompt === 'string' ? finalPrompt : userMsg}\n\n\u4ee5\u4e0b\u662f\u77e5\u8bc6\u5e93\u68c0\u7d22\u5230\u7684\u76f8\u5173\u5185\u5bb9\uff0c\u8bf7\u4f18\u5148\u7ed3\u5408\u8fd9\u4e9b\u5185\u5bb9\u56de\u7b54\uff1a\n--- \u77e5\u8bc6\u5e93\u5185\u5bb9\u5f00\u59cb ---\n${ragContextText}\n--- \u77e5\u8bc6\u5e93\u5185\u5bb9\u7ed3\u675f ---`;
        }
      } catch (ragError) {
        console.error('queryRagKnowledge failed', ragError);
      }
    }

    const languagePrompt =
      locale === 'en-US'
        ? "Hard requirement: respond only in English for this turn and all following turns. If the user writes Chinese, internally translate it and answer in English only. Never mirror the user's language unless they explicitly ask for another language."
        : '\u786c\u6027\u8981\u6c42\uff1a\u672c\u8f6e\u53ca\u540e\u7eed\u6240\u6709\u56de\u590d\u53ea\u80fd\u4f7f\u7528\u4e2d\u6587\u3002\u5982\u679c\u7528\u6237\u4f7f\u7528\u5176\u4ed6\u8bed\u8a00\uff0c\u8bf7\u5148\u5728\u5185\u90e8\u8f6c\u6362\u4e3a\u4e2d\u6587\u518d\u56de\u7b54\uff0c\u4e0d\u8981\u968f\u7528\u6237\u8bed\u8a00\u56de\u590d\u3002';

    const systemMessages = [];
    if (currentAgentPrompt) {
      systemMessages.push({ role: 'system', content: currentAgentPrompt });
    }
    systemMessages.push({ role: 'system', content: languagePrompt });

    const finalMessages = [
      ...systemMessages,
      ...historyMessages,
      { role: 'user', content: finalPrompt },
    ];

    addMessage({
      content:
        typeof finalPrompt === 'string'
          ? [
              {
                content: userMsg,
                type: 'text',
              },
              ...attachments.map((attachment) => ({
                type: attachment?.type?.startsWith('image/') ? 'image' : 'text',
                url: attachment?.type?.startsWith('image/') ? attachment.url : undefined,
                content: attachment?.type?.startsWith('image/')
                  ? undefined
                  : `已上传文件：${attachment?.name || fileName || ''}`,
              })),
            ]
          : [
              {
                content: userMsg || fileName || 'Uploaded image',
                type: 'text',
              },
              ...attachments.flatMap((attachment) =>
                attachment?.type?.startsWith('image/') && attachment.url
                  ? [{ type: 'image', url: attachment.url }]
                  : [
                      {
                        type: 'text',
                        content: `已上传文件：${attachment?.name || fileName || ''}`,
                      },
                    ]
              ),
            ],
      role: 'user',
      conversationId: activeConversationId,
    });

    const shouldUpdateTitle = currentMessages.length === 0;
    let streamedResult = '';
    try {
      await streamChat(
        finalMessages,
        API_KEY,
        (chunk) => {
          if (!streamedResult) {
            if (useConversationStore.getState().selectedId === activeConversationId) {
              setLoading(false);
            }
          }
          streamedResult += chunk;
          addChunkMessage(chunk, activeConversationId);
        },
        () => {
          const formatted = formatResponse(streamedResult);
          if (useConversationStore.getState().selectedId === activeConversationId) {
            setResultData(formatted);
            setLoading(false);
          }
          if (!isHistory) {
            const currentConversation = conversations.find(
              (item) => item.id === activeConversationId
            );
            const newTitle = userMsg.length > 10 ? `${userMsg.slice(0, 10)}...` : userMsg;
            updateConversation(activeConversationId, {
              title: shouldUpdateTitle ? newTitle : currentConversation?.title || newTitle,
            });
          }
        },
        (error) => {
          console.error('SSE error:', error);
          if (useConversationStore.getState().selectedId === activeConversationId) {
            setResultData('Request failed, please try again.');
            setLoading(false);
          }
        }
      );
    } catch (error) {
      console.error('streamChat failed', error);
      if (useConversationStore.getState().selectedId === activeConversationId) {
        setResultData('Request failed, please try again.');
        setLoading(false);
      }
    }

    setInput('');
  };

  const contextValue = {
    onSent,
    setRecentPrompt,
    recentPrompt,
    input,
    setInput,
    showResult,
    setShowResult,
    loading,
    setLoading,
    resultData,
    setResultData,
    newChat,
    prePrompt,
    setPrePrompt,
    selectedId,
    clearCurrentChat,
  };

  return <Context.Provider value={contextValue}>{children}</Context.Provider>;
};

export default ContextProvider;

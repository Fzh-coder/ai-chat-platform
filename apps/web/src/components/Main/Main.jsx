import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import './Main.css';
import { assets } from '../../assets/assets';
import { Context } from '../../../context/appContext';
import { uploadFile } from '../../upload/upload';
import { message, Progress } from 'antd';
import { useConversationStore } from '../../store/useConversationStore';
import { useChatStore } from '../../store/useChatStore';
import { useLocaleStore } from '../../store/useLocaleStore';
import { useUserStore } from '../../store/useUserStore';
import { zh } from '../../locales/zh';
import { en } from '../../locales/en';
import MessageBubble from '../Chat/MessageBubble';
import { registerRagKnowledge } from '../../upload/api';
import { decodeMojibake, getAgentDisplayInfo } from '../../utils/text';

const getLocalizedAgentInfo = (agent, t) => {
  if (!agent?.id) return { name: '', description: '' };

  const localizedMap = {
    poet: {
      name: t.agent_poet_name,
      description: t.agent_poet_desc,
    },
    xiaohongshu: {
      name: t.agent_xiaohongshu_name,
      description: t.agent_xiaohongshu_desc,
    },
    mbti: {
      name: t.agent_mbti_name,
      description: t.agent_mbti_desc,
    },
  };

  return localizedMap[agent.id] || getAgentDisplayInfo(agent);
};

const Main = () => {
  const {
    onSent,
    recentPrompt,
    showResult,
    setShowResult,
    loading,
    setLoading,
    resultData,
    setResultData,
    setInput,
    input,
  } = useContext(Context);
  const { messages, deleteMessagePairByUserId } = useChatStore();
  const { locale } = useLocaleStore();
  const t = locale === 'zh-CN' ? zh : en;
  const token = useUserStore((state) => state.token);
  const { selectedId, conversations, setSelectedId, addConversation } = useConversationStore();
  const { createConversationShare, activeAgent, clearActiveAgent } = useConversationStore();

  const conversationMessages = useMemo(
    () => messages.get(selectedId) || [],
    [messages, selectedId]
  );
  const messagePairs = [];
  for (let i = 0; i < conversationMessages.length; i += 1) {
    const current = conversationMessages[i];
    if (current.role !== 'user') continue;
    const next = conversationMessages[i + 1];
    messagePairs.push({
      userMessage: current,
      systemMessage: next?.role === 'system' ? next : null,
    });
  }

  const currentConversation = conversations.find((item) => item.id === selectedId);
  const conversationTitle = decodeMojibake(currentConversation?.title || recentPrompt);
  const activeAgentInfo = getLocalizedAgentInfo(activeAgent, t);
  const activeAgentName = activeAgentInfo.name;
  const activeAgentDescription = activeAgentInfo.description;
  const hasActiveAgent = Boolean(activeAgent?.id);
  const shouldShowResult =
    showResult || resultData.trim().length > 0 || conversationMessages.length > 0;
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const fileInputRef = useRef(null);
  const mainRef = useRef(null);
  const autoScrollRef = useRef(true);
  const hasAutoSelectedConversationRef = useRef(false);

  useEffect(() => {
    if (conversations.length > 0 && !selectedId && !hasAutoSelectedConversationRef.current) {
      setSelectedId(conversations[0].id);
      hasAutoSelectedConversationRef.current = true;
    }
  }, [conversations, selectedId, setSelectedId]);

  useEffect(() => {
    if (!selectedId || conversationMessages.length === 0) {
      setResultData('');
      setShowResult(false);
      setLoading(false);
    }
  }, [selectedId, conversationMessages.length, setResultData, setShowResult, setLoading]);

  useEffect(() => {
    const container = mainRef.current;
    if (!container) return;

    const onScroll = () => {
      const distanceToBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      autoScrollRef.current = distanceToBottom < 120;
    };

    container.addEventListener('scroll', onScroll);
    return () => container.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const container = mainRef.current;
    if (!container) return;

    if (!loading && !autoScrollRef.current) return;

    requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior: 'auto' });
    });
  }, [conversationMessages, loading, showResult]);

  const selectFileHandle = () => {
    //点击自定义图标也能弹出系统文件选择框
    setUploadError('');
    fileInputRef.current?.click();
  };

  const buildAttachmentLabel = (attachment) => {
    if (!attachment) return '';
    return attachment.type?.startsWith('image/')
      ? `已上传图片：${attachment.name}`
      : `已上传文件：${attachment.name}`;
  };

  const fileChangeHandle = async (e) => {
    const files = Array.from(e.target.files || []); //把FileList类数组转换成真正的数组，就可以使用数组操作方法进行操作
    if (files.length === 0) return;

    try {
      setUploading(true);
      setUploadProgress(0);
      const uploadedFiles = [];

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const uploadResult = await uploadFile(file, (progress) => {
          const totalProgress = ((index + progress / 100) / files.length) * 100;
          setUploadProgress(Math.round(totalProgress));
        });

        if (uploadResult.success && uploadResult.url) {
          uploadedFiles.push({
            id: `${Date.now()}-${index}-${Math.round(Math.random() * 1000)}`,
            name: file.name,
            size: file.size,
            url: uploadResult.url,
            type: file.type,
            extractedText: uploadResult.extractedText || '',
            textNotice: uploadResult.textNotice || '',
          });
          setUploadError('');
          setUploadProgress(Math.round(((index + 1) / files.length) * 100));
        } else {
          setUploadError(uploadResult.error || t.upload_failed);
        }
      }

      if (uploadedFiles.length > 0) {
        setSelectedFiles((prev) => [...prev, ...uploadedFiles]);
      }
    } catch (error) {
      setUploadError(t.upload_failed);
      setUploadProgress(0);
      console.error(error);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const delFileHandle = (attachmentId) => {
    if (!attachmentId) {
      setSelectedFiles([]);
      return;
    }

    setSelectedFiles((prev) => {
      const next = prev.filter((item) => item.id !== attachmentId);
      if (next.length === prev.length) {
        return prev.slice(1);
      }
      return next;
    });
  };

  const shareHandle = async () => {
    if (!selectedId) return;
    const shareUrl = await createConversationShare(selectedId);
    if (!shareUrl) {
      message.error('生成分享链接失败');
      return;
    }

    const fullUrl = /^https?:\/\//i.test(shareUrl)
      ? shareUrl
      : `${window.location.origin}${shareUrl}`;

    try {
      await navigator.clipboard.writeText(fullUrl);
      message.success('分享链接已复制，可直接打开');
    } catch {
      window.prompt('复制分享链接', fullUrl);
    }
  };

  const clearAgentHandle = () => {
    clearActiveAgent();
    message.success('已恢复默认模式');
  };

  const sendHandle = async () => {
    const promptText = input.trim();
    const attachments = selectedFiles;
    if (!promptText && attachments.length === 0) return;

    setUploadError('');

    const attachmentSummary = attachments.map(buildAttachmentLabel).join('、'); //把每个附件都转成一句话来描述
    const messageContent = promptText || attachmentSummary || '已上传附件';

    const targetConversationId = selectedId || conversations[0]?.id || null;

    const messageWithFiles = {
      content: messageContent,
      attachments,
      fileUrl: attachments[0]?.url || null,
      fileType: attachments[0]?.type || '',
      fileName: attachments[0]?.name || '',
      extractedText: attachments[0]?.extractedText || '',
      textNotice: attachments[0]?.textNotice || '',
      conversationId: targetConversationId,
    };

    const doSend = async (conversationId) => {
      autoScrollRef.current = true;
      if (token && conversationId) {
        const docs = attachments.filter((att) => /\.(pdf|txt|docx|doc|md)$/i.test(att.name || ''));

        if (docs.length > 0) {
          const failedDocs = [];
          await Promise.all(
            docs.map(async (item) => {
              try {
                const result = await registerRagKnowledge({
                  token,
                  conversationId,
                  filePath: item.url,
                  fileName: item.name,
                  extractedText: item.extractedText || '',
                });
                if (!result?.success) {
                  failedDocs.push(item.name);
                }
              } catch (error) {
                console.error('registerRagKnowledge failed', error);
                failedDocs.push(item.name);
              }
            })
          );

          if (failedDocs.length > 0) {
            setUploadError(`以下文档未成功进入知识库：${failedDocs.join('、')}`);
          }
        }
      }

      onSent({ ...messageWithFiles, conversationId });
      requestAnimationFrame(() => {
        if (mainRef.current) {
          mainRef.current.scrollTo({
            top: mainRef.current.scrollHeight,
            behavior: 'auto',
          });
        }
      });
      setSelectedFiles([]);
      setInput('');
    };

    if (!selectedId) {
      const newChatId =
        targetConversationId || `chat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      if (!targetConversationId) {
        addConversation({
          id: newChatId,
          title: promptText.slice(0, 10) || attachmentSummary.slice(0, 10) || t.new_chat,
        });
      }
      setSelectedId(newChatId);
      setTimeout(() => {
        void doSend(newChatId);
      }, 120);
      return;
    }

    await doSend(targetConversationId || selectedId);
  };

  return (
    <div className="main" ref={mainRef}>
      <div className="nav">
        <div className="nav-title-group">
          <p>{t.qianwen_title}</p>
          {hasActiveAgent ? (
            <div className="agent-status-pill">
              <span>
                {locale === 'zh-CN'
                  ? `已切换到 ${activeAgentName}，可直接让我按该助手风格处理：${
                      activeAgentDescription || t.agent_related_questions
                    }`
                  : `Switched to ${activeAgentName}. I can directly follow this assistant style for: ${
                      activeAgentDescription || t.agent_related_questions
                    }`}
              </span>
              <button type="button" onClick={clearAgentHandle}>
                {t.agent_cancel}
              </button>
            </div>
          ) : null}
        </div>
        <img src={assets.user_icon} alt="用户" />
      </div>

      <div className="main-container">
        {!shouldShowResult ? (
          <>
            <div className="greet">
              <p>
                <span>{t.hello}</span>
              </p>
              <p>{t.what_can_i_do}</p>
            </div>
            <div className="cards">
              <div className="card">
                <p>{t.recommend_place}</p>
                <img src={assets.compass_icon} alt="推荐" />
              </div>
              <div className="card">
                <p>{t.summarize_topic}</p>
                <img src={assets.bulb_icon} alt="总结" />
              </div>
              <div className="card">
                <p>{t.team_ideas}</p>
                <img src={assets.message_icon} alt="创意" />
              </div>
              <div className="card">
                <p>{t.optimize_code}</p>
                <img src={assets.code_icon} alt="代码" />
              </div>
            </div>
          </>
        ) : (
          <div className="result">
            <div className="result-title">
              <img src={assets.user_icon} alt="" />
              <p>{conversationTitle}</p>
              <button
                type="button"
                onClick={shareHandle}
                style={{
                  marginLeft: 'auto',
                  border: 'none',
                  background: 'transparent',
                  color: '#5672a6',
                  cursor: 'pointer',
                  fontSize: 13,
                  padding: '4px 8px',
                }}
              >
                分享
              </button>
            </div>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
              }}
            >
              <div className="result-chat-area">
                {messagePairs.map((pair) => (
                  <div key={pair.userMessage.id} className="message-pair">
                    <div className="message-pair-actions">
                      <button
                        className="message-pair-clear-btn"
                        onClick={() => deleteMessagePairByUserId(pair.userMessage.id)}
                      >
                        {t.clear_item}
                      </button>
                    </div>
                    <MessageBubble message={pair.userMessage} />
                    {pair.systemMessage ? <MessageBubble message={pair.systemMessage} /> : null}
                  </div>
                ))}
              </div>
              {loading && (
                <div className="loading-strip">
                  <div className="loading-strip-inner">
                    <span className="loading-strip-label">{t.generating}</span>
                    <span className="loading-strip-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {uploading && (
          <div style={{ padding: '0 20px', margin: '10px 0' }}>
            <p style={{ color: '#666', fontSize: '14px', margin: '0 0 5px 0' }}>{t.uploading}</p>
            <Progress
              percent={uploadProgress}
              status="active"
              strokeWidth={4}
              style={{ width: '100%' }}
            />
          </div>
        )}

        {uploadError && (
          <p style={{ color: '#ff4d4f', padding: '0 20px', fontSize: '14px' }}>{uploadError}</p>
        )}

        <div className="main-bottom">
          {selectedFiles.length > 0 && (
            <div className="selected-files-preview">
              {selectedFiles.map((file) => (
                <div key={file.id} className="selected-file-preview">
                  {file.type.startsWith('image/') ? (
                    <img src={file.url} alt="预览" className="selected-file-thumb" />
                  ) : (
                    <span className="selected-file-fallback">{t.uploaded_file}</span>
                  )}
                  <div className="selected-file-meta">
                    <p>{file.name}</p>
                    <p>{Math.round(file.size / 1024) + 'KB'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => delFileHandle(file.id)}
                    className="selected-file-remove-btn"
                  >
                    {t.remove}
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="search-box">
            <input
              type="file"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={fileChangeHandle}
              accept=".jpg,.jpeg,.png,.gif,.pdf,.doc,.docx,.txt"
              multiple
            />
            <input
              onChange={(e) => {
                setInput(e.target.value);
                if (uploadError) {
                  setUploadError('');
                }
              }}
              value={input}
              type="text"
              placeholder={t.input_placeholder}
            />
            <div>
              <img
                src={assets.gallery_icon}
                alt=""
                className="input-action-icon"
                onClick={selectFileHandle}
              />
              <img src={assets.mic_icon} alt="" className="input-action-icon" />
              {input.trim() || selectedFiles.length > 0 ? (
                <img
                  onClick={sendHandle}
                  src={assets.send_icon}
                  alt=""
                  className="input-action-icon"
                />
              ) : null}
            </div>
          </div>
          <p className="bottom-info">{t.model_notice}</p>
        </div>
      </div>
    </div>
  );
};

export default Main;

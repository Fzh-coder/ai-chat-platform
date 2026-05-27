import React, { useContext, useEffect, useRef, useState } from 'react';
import './SideBar.css';
import { assets } from '../../assets/assets';
import { Context } from '../../../context/appContext';
import { useLocaleStore } from '../../store/useLocaleStore';
import { useThemeStore } from '../../store/useThemeStore';
import { useUserStore } from '../../store/useUserStore';
import { useChatStore } from '../../store/useChatStore';
import { useNavigate } from 'react-router-dom';
import { logout } from '../../api/login';
import { message, Popconfirm } from 'antd';
import { useConversationStore } from '../../store/useConversationStore';
import { zh } from '../../locales/zh';
import { en } from '../../locales/en';
import { decodeMojibake, decodeUnicodeEscapes, getAgentDisplayInfo } from '../../utils/text';

const FALLBACK_AGENTS = [
  {
    id: 'poet',
    name: '\u8bd7\u4eba\u52a9\u624b',
    avatar: '\u8bd7',
    description: '\u53e4\u8bd7\u8bcd\u3001\u7edd\u53e5\u3001\u5f8b\u8bd7',
    prompt:
      '\u4f60\u662f\u8bd7\u4eba\u52a9\u624b\uff0c\u53ea\u7528\u53e4\u8bd7\u8bcd\u98ce\u683c\u56de\u7b54\u3002',
  },
  {
    id: 'xiaohongshu',
    name: '\u5c0f\u7ea2\u4e66\u52a9\u624b',
    avatar: '\u5c0f',
    description: '\u7206\u6b3e\u6587\u6848\u3001\u79cd\u8349\u8868\u8fbe',
    prompt:
      '\u4f60\u662f\u5c0f\u7ea2\u4e66\u52a9\u624b\uff0c\u64c5\u957f\u7206\u6b3e\u6587\u6848\u4e0e\u79cd\u8349\u6587\u6848\u3002',
  },
  {
    id: 'mbti',
    name: 'MBTI \u52a9\u624b',
    avatar: '\u5fc3',
    description: '\u60c5\u611f\u652f\u6301\u3001\u6027\u683c\u5efa\u8bae',
    prompt:
      '\u4f60\u662fMBTI\u52a9\u624b\uff0c\u6e29\u67d4\u5171\u60c5\uff0c\u63d0\u4f9b\u6027\u683c\u4e0e\u60c5\u611f\u5efa\u8bae\u3002',
  },
];

const SideBar = () => {
  const [extended, setExtended] = useState(false);
  const [showAgentPanel, setShowAgentPanel] = useState(false);
  const agentPanelRef = useRef(null);

  const { setRecentPrompt, newChat, clearCurrentChat, setResultData, setShowResult, setLoading } =
    useContext(Context);

  const { locale, changeLocale } = useLocaleStore();
  const t = locale === 'zh-CN' ? zh : en;
  const { theme, toggleTheme } = useThemeStore();
  const { logout: storeLogout } = useUserStore();
  const { resetMessages } = useChatStore();
  const navigate = useNavigate();
  const {
    selectedId,
    conversations,
    setSelectedId,
    fetchConversations,
    addConversation,
    deleteConversation,
    agentTemplates,
    activeAgent,
    setActiveAgent,
    fetchAgentTemplates,
  } = useConversationStore();

  useEffect(() => {
    fetchConversations();
    fetchAgentTemplates();
  }, [fetchConversations, fetchAgentTemplates]);

  useEffect(() => {
    if (!showAgentPanel) return;

    const onPointerDown = (event) => {
      if (agentPanelRef.current?.contains(event.target)) return;
      setShowAgentPanel(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [showAgentPanel]);

  const baseAgents = agentTemplates.length > 0 ? agentTemplates : FALLBACK_AGENTS;

  const getLocalizedAgentInfo = (agent) => {
    if (!agent?.id) {
      return { name: '', description: '' };
    }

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

  const renderAgents = baseAgents.map((agent) => {
    const localizedInfo = getLocalizedAgentInfo(agent);
    return {
      ...agent,
      name: localizedInfo.name || getAgentDisplayInfo(agent).name,
      description: localizedInfo.description || getAgentDisplayInfo(agent).description,
      prompt: agent.prompt || getAgentDisplayInfo(agent).prompt,
    };
  });

  const switchLangHandle = (lang) => {
    changeLocale(lang);
  };

  const logoutHandle = async () => {
    try {
      const res = await logout();
      if (res.success) {
        storeLogout();
        useConversationStore.getState().resetConversations();
        resetMessages();
        message.success(t.logout_success);
        navigate('/login');
      }
    } catch (error) {
      message.error(t.logout_failed);
      console.error('Logout error', error);
    }
  };

  const getDisplayTitle = (title) => {
    const decoded = decodeMojibake(title);
    if (!decoded) return t.new_chat;
    if (decoded === 'New Conversation') return t.new_chat;
    return decoded;
  };

  const getAgentName = (agent) =>
    decodeUnicodeEscapes(getLocalizedAgentInfo(agent)?.name || getAgentDisplayInfo(agent).name);
  const getAgentDescription = (agent) =>
    decodeUnicodeEscapes(
      getLocalizedAgentInfo(agent)?.description || getAgentDisplayInfo(agent).description
    );

  const getAgentAvatar = (agent) => {
    const name = getAgentName(agent);
    if (name) return name.slice(0, 1);
    return agent?.id ? agent.id.slice(0, 1).toUpperCase() : 'A';
  };

  const loadConversation = (conversation) => {
    //切换到某条历史对话信息
    setSelectedId(conversation.id);
    setRecentPrompt(getDisplayTitle(conversation.title));
    setResultData('');
    setShowResult(false);
    setLoading(false);
    setShowAgentPanel(false);
  };

  const selectAgent = (agent) => {
    const localizedInfo = getLocalizedAgentInfo(agent);
    const normalizedAgent = {
      ...getAgentDisplayInfo(agent),
      name: localizedInfo.name || getAgentDisplayInfo(agent).name,
      description: localizedInfo.description || getAgentDisplayInfo(agent).description,
      prompt: agent.prompt || getAgentDisplayInfo(agent).prompt,
    };
    setActiveAgent(normalizedAgent);
    setShowAgentPanel(false);
  };

  const newChatHandle = () => {
    if (!extended) {
      setExtended(true);
    }
    newChat();
    const newChatId = `chat-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    addConversation({
      id: newChatId,
      title: t.new_chat,
    });
    setSelectedId(newChatId);
  };

  const confirmDelete = async (id) => {
    if (id === selectedId) {
      await clearCurrentChat();
    } else {
      await deleteConversation(id);
    }
    message.success(t.delete_chat_success);
  };

  return (
    <div className={`sidebar ${extended ? 'extended' : ''}`}>
      <div className="top">
        <img
          onClick={() => setExtended((p) => !p)}
          className="menu"
          src={assets.menu_icon}
          alt="Toggle menu"
        />
        <div onClick={newChatHandle} className="new-chat">
          <img src={assets.plus_icon} alt="\u65b0\u5bf9\u8bdd" />
          <p>{extended ? t.new_chat : t.short_new_chat}</p>
        </div>

        {extended ? (
          <div className="recent">
            <p className="recent-title">{t.recent_chats}</p>
            <div className="recent-scroll">
              {conversations.length === 0 ? (
                <p style={{ color: '#999', fontSize: '12px', padding: '10px' }}>{t.no_chats}</p>
              ) : (
                conversations.map((item) => (
                  <div
                    key={item.id}
                    className={`recent-entry${selectedId === item.id ? ' active' : ''}`}
                    onClick={() => loadConversation(item)}
                  >
                    <img src={assets.message_icon} alt="" style={{ cursor: 'pointer' }} />
                    <p style={{ cursor: 'pointer', flex: 1 }}>{getDisplayTitle(item.title)}</p>
                    <Popconfirm
                      title={t.delete_this_chat}
                      onConfirm={() => confirmDelete(item.id)}
                      okText={t.delete}
                      cancelText={t.cancel}
                      placement="right"
                    >
                      <span className="delete-trigger" onClick={(e) => e.stopPropagation()}>
                        x
                      </span>
                    </Popconfirm>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="bottom">
        <div className="bottom-item">
          <img src={assets.question_icon} alt="\u5e2e\u52a9" />
          <p>{t.help}</p>
        </div>
        <div className="bottom-item">
          <img src={assets.history_icon} alt="\u6d3b\u52a8" />
          <p>{t.activity}</p>
        </div>
        <div className="bottom-item">
          <img src={assets.setting_icon} alt="\u8bbe\u7f6e" />
          <p>{t.settings}</p>
        </div>
        <div
          className="bottom-item"
          onClick={() => switchLangHandle(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
        >
          <img src={assets.compass_icon} alt="\u8bed\u8a00" style={{ width: 18, height: 18 }} />
          <p>{locale === 'zh-CN' ? t.switch_to_en : t.switch_to_zh}</p>
        </div>
        <div className="bottom-item" onClick={toggleTheme}>
          <img src={assets.bulb_icon} alt="\u4e3b\u9898" style={{ width: 18, height: 18 }} />
          <p>{theme === 'light' ? t.switch_to_dark : t.switch_to_light}</p>
        </div>
        <div className="agent-panel-anchor" ref={agentPanelRef}>
          <div
            className="bottom-item agent-toggle-item"
            onClick={() => setShowAgentPanel((prev) => !prev)}
          >
            <img src={assets.code_icon} alt="Agent" style={{ width: 18, height: 18 }} />
            <p>
              {getAgentName(activeAgent) ? `Agent: ${getAgentName(activeAgent)}` : t.agent_center}
            </p>
          </div>
          {showAgentPanel ? (
            <div className="agent-inline-panel">
              <div className="agent-inline-list">
                {renderAgents.map((agent) => (
                  <button
                    type="button"
                    key={agent.id}
                    className={`agent-inline-card${activeAgent?.id === agent.id ? ' active' : ''}`}
                    onClick={() => selectAgent(agent)}
                  >
                    <span className="agent-inline-avatar">{getAgentAvatar(agent)}</span>
                    <span className="agent-inline-body">
                      <span className="agent-inline-name">{getAgentName(agent)}</span>
                      <span className="agent-inline-desc">{getAgentDescription(agent)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="bottom-item" onClick={logoutHandle}>
          <img src={assets.send_icon} alt="\u9000\u51fa" style={{ width: 18, height: 18 }} />
          <p>{t.logout}</p>
        </div>
      </div>
    </div>
  );
};

export default SideBar;

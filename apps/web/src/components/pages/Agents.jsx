import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConversationStore } from '../../store/useConversationStore';

const FALLBACK_AGENTS = [
  {
    id: 'poet',
    name: '\u8bd7\u4eba\u52a9\u624b',
    avatar: '\ud83d\udcdd',
    description: '\u4e13\u4e1a\u521b\u4f5c\u53e4\u8bd7\u8bcd\u3001\u7edd\u53e5\u3001\u5f8b\u8bd7',
    prompt:
      '\u4f60\u662f\u4e00\u4f4d\u53e4\u5178\u6587\u5b66\u5927\u5e08\uff0c\u53ea\u4f1a\u7528\u53e4\u8bd7\u8bcd\u98ce\u683c\u56de\u7b54\uff0c\u4e25\u683c\u9075\u5b88\u683c\u5f8b\u610f\u5883\u3002',
  },
  {
    id: 'xiaohongshu',
    name: '\u5c0f\u7ea2\u4e66\u6587\u6848',
    avatar: '\u2728',
    description: '\u751f\u6210\u5438\u5f15\u4eba\u7684\u5c0f\u7ea2\u4e66\u7206\u6b3e\u6587\u6848',
    prompt:
      '\u4f60\u662f\u5c0f\u7ea2\u4e66\u7206\u6b3e\u6587\u6848\u4e13\u5bb6\uff0c\u4f7f\u7528\u8868\u60c5\u7b26\u53f7\u3001\u5206\u6bb5\u6e05\u6670\u3001\u6d3b\u6cfc\u5438\u775b\u3002',
  },
  {
    id: 'mbti',
    name: 'MBTI \u5fc3\u7406\u54a8\u8be2',
    avatar: '\ud83e\udde0',
    description: '\u6839\u636eMBTI\u7c7b\u578b\u63d0\u4f9b\u60c5\u611f\u652f\u6301',
    prompt:
      '\u4f60\u662f\u4e13\u4e1aMBTI\u54a8\u8be2\u5e08\uff0c\u6e29\u67d4\u5171\u60c5\uff0c\u7ed9\u51fa\u8d34\u5408\u6027\u683c\u7684\u79ef\u6781\u5efa\u8bae\u3002',
  },
];

const Agents = () => {
  const navigate = useNavigate();
  const { agentTemplates, fetchAgentTemplates } = useConversationStore();
  const renderAgents = agentTemplates.length > 0 ? agentTemplates : FALLBACK_AGENTS;

  useEffect(() => {
    fetchAgentTemplates();
  }, [fetchAgentTemplates]);

  const handleSelect = (agent) => {
    window.sessionStorage.setItem('currentAgent', agent.prompt);
    window.sessionStorage.setItem('currentAgentName', agent.name);
    navigate('/');
  };

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', padding: 24 }}>
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <h2 style={{ margin: '0 0 20px', color: '#1f2a40' }}>Agent Center</h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 16,
          }}
        >
          {renderAgents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => handleSelect(agent)}
              style={{
                textAlign: 'left',
                border: '1px solid #d8e1ef',
                borderRadius: 16,
                background: '#fff',
                padding: 18,
                cursor: 'pointer',
                boxShadow: '0 8px 20px rgba(17,42,83,0.06)',
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 10 }}>{agent.avatar}</div>
              <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{agent.name}</div>
              <div style={{ color: '#5a667d', lineHeight: 1.6 }}>{agent.description}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Agents;

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Spin } from 'antd';
import MessageBubble from '../Chat/MessageBubble';
import { decodeMojibake } from '../../utils/text';
import './Share.css';

const Share = () => {
  const { shareId } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [shareData, setShareData] = useState(null);

  useEffect(() => {
    const loadShare = async () => {
      try {
        const res = await fetch(`http://localhost:3001/api/share/${shareId}`);
        const data = await res.json();
        if (data.success) {
          setShareData(data.data);
        }
      } finally {
        setLoading(false);
      }
    };

    loadShare();
  }, [shareId]);

  if (loading) {
    return (
      <div className="share-page share-page-loading">
        <div className="share-page-shell">
          <Spin size="large" />
        </div>
      </div>
    );
  }

  if (!shareData) {
    return (
      <div className="share-page share-page-empty">
        <div className="share-page-shell share-page-empty-card">
          <p>{'\u5206\u4eab\u5185\u5bb9\u4e0d\u53ef\u7528\u3002'}</p>
          <Button onClick={() => navigate('/')}>{'\u8fd4\u56de\u804a\u5929'}</Button>
        </div>
      </div>
    );
  }

  const messages = shareData.messages || [];
  const title = decodeMojibake(shareData.title || '\u5171\u4eab\u4f1a\u8bdd');

  return (
    <div className="share-page">
      <div className="share-page-shell">
        <div className="share-page-header">
          <div>
            <p className="share-page-eyebrow">{'\u53ea\u8bfb\u5206\u4eab'}</p>
            <h2>{title}</h2>
            <p className="share-page-subtitle">Read-only view</p>
          </div>
          <Button onClick={() => navigate('/')}>{'\u8fd4\u56de\u5e94\u7528'}</Button>
        </div>

        <div className="share-page-thread">
          {messages.map((message, index) => (
            <MessageBubble key={message.id || index} message={message} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default Share;

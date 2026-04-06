import hljs from 'highlight.js';
import markdownit from 'markdown-it';
import { memo } from 'react';
import LazyImage from './LazyImage';
import { decodeMessageContent } from '../../utils/text';

const md = markdownit({
  html: true,
  breaks: true,
  highlight: (str, lang) => {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(str, { language: lang }).value;
      } catch {
        return '';
      }
    }
    try {
      return hljs.highlightAuto(str).value;
    } catch {
      return '';
    }
  },
});

const MessageBubble = memo(
  ({ message }) => {
    const renderText = (content) => {
      const decodedContent = decodeMessageContent(content);
      let textContent = '';
      if (typeof decodedContent === 'string') {
        textContent = decodedContent;
      } else if (Array.isArray(decodedContent)) {
        textContent = decodedContent.map((item) => item.content || '').join('');
      } else {
        textContent = String(decodedContent);
      }
      return (
        <div
          className="markdown-content"
          dangerouslySetInnerHTML={{ __html: md.render(textContent) }}
          style={{ lineHeight: 1.7 }}
        />
      );
    };

    const renderImage = (url) => (
      <LazyImage src={url} alt="image" style={{ maxWidth: '100%', marginTop: 8 }} />
    );

    return (
      <div className={`message-bubble ${message.role === 'user' ? 'user' : 'system'}`}>
        {message.content?.type === 'image' ? (
          <div className="message-image-wrapper">{renderImage(message.content.url)}</div>
        ) : (
          renderText(message.content)
        )}
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.message.id === nextProps.message.id &&
      prevProps.message.content === nextProps.message.content
    );
  }
);

export default MessageBubble;

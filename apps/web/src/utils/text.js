const mojibakePattern =
  /\uFFFD|\u00C3|\u00C2|\u00E6|\u00E7|\u00E8|\u00E9|\u00EA|\u00EB|\u00E5|\u00E4|\u00F6|\u00FC|\u00DF/;

export const decodeUnicodeEscapes = (value) => {
  if (typeof value !== 'string' || !value) return value;
  if (!/\\u[0-9a-fA-F]{4}/.test(value)) return value;

  try {
    return value.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
  } catch {
    return value;
  }
};

const agentDisplayMap = {
  poet: {
    name: '\u8bd7\u4eba\u52a9\u624b',
    description: '\u64c5\u957f\u53e4\u8bd7\u8bcd\u3001\u7edd\u53e5\u3001\u5f8b\u8bd7\u521b\u4f5c',
  },
  xiaohongshu: {
    name: '\u5c0f\u7ea2\u4e66\u52a9\u624b',
    description: '\u64c5\u957f\u7206\u6b3e\u6587\u6848\u3001\u79cd\u8349\u8868\u8fbe',
  },
  mbti: {
    name: 'MBTI \u52a9\u624b',
    description: '\u64c5\u957f\u60c5\u611f\u652f\u6301\u3001\u6027\u683c\u5efa\u8bae',
  },
};

export const decodeMojibake = (value) => {
  if (typeof value !== 'string' || !value) return value;
  const normalizedValue = decodeUnicodeEscapes(value);
  if (!mojibakePattern.test(normalizedValue)) return normalizedValue;

  try {
    const bytes = Uint8Array.from(normalizedValue, (char) => char.charCodeAt(0));
    const decoded = new TextDecoder('utf-8').decode(bytes);
    if (decoded && decoded !== normalizedValue && !decoded.includes('\uFFFD')) {
      return decoded;
    }
  } catch {
    // 继续尝试其他降级方案
  }

  try {
    const decoded = decodeURIComponent(escape(normalizedValue));
    if (decoded && decoded !== normalizedValue && !decoded.includes('\uFFFD')) {
      return decoded;
    }
  } catch {
    // 继续尝试其他降级方案
  }

  return normalizedValue;
};

export const decodeMessageContent = (content) => {
  if (typeof content === 'string') {
    return decodeMojibake(content);
  }

  if (Array.isArray(content)) {
    return content.map((item) => {
      if (!item || typeof item !== 'object') return item;
      if (item.type === 'image_url') return item;
      if (item.type === 'image') {
        return {
          ...item,
          url: decodeMojibake(item.url),
        };
      }
      if (item.content) {
        return {
          ...item,
          content: decodeMojibake(item.content),
        };
      }
      return item;
    });
  }

  if (content && typeof content === 'object') {
    const next = { ...content };
    Object.keys(next).forEach((key) => {
      if (typeof next[key] === 'string') {
        next[key] = decodeMojibake(next[key]);
      }
    });
    return next;
  }

  return content;
};

export const decodeConversation = (conversation) => {
  if (!conversation || typeof conversation !== 'object') return conversation;
  return {
    ...conversation,
    title: decodeMojibake(conversation.title),
    messages: Array.isArray(conversation.messages)
      ? conversation.messages.map((message) => ({
          ...message,
          content: decodeMessageContent(message.content),
        }))
      : conversation.messages,
  };
};

export const getAgentDisplayInfo = (agent) => {
  if (!agent || typeof agent !== 'object') {
    return { name: '', description: '' };
  }

  const canonical = agentDisplayMap[agent.id] || {};
  const resolvedName = canonical.name || decodeMojibake(agent.name) || '\u52a9\u624b';
  const resolvedDescription = canonical.description || decodeMojibake(agent.description) || '';

  return {
    ...agent,
    name: resolvedName.includes('\uFFFD') ? '\u52a9\u624b' : resolvedName,
    description: resolvedDescription.includes('\uFFFD') ? '' : resolvedDescription,
  };
};

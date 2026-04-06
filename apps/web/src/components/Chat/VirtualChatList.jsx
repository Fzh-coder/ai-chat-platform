import { useVirtualScroll } from '../../hooks/useVirtualScroll';
import { useEffect, useRef } from 'react';
import MessageBubble from './MessageBubble';

export default function VirtualChatList({ messages, containerHeight = 600, itemHeight = 80 }) {
  const { containerRef, totalHeight, offsetY, visibleList } = useVirtualScroll({
    list: messages,
    itemHeight,
    containerHeight,
    buffer: 5,
  });

  const listRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const timer = setTimeout(() => {
      if (containerRef.current) {
        containerRef.current.scrollTop = containerRef.current.scrollHeight;
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [messages.length, containerRef]);

  return (
    <div
      ref={containerRef}
      style={{
        height: containerHeight || '100%',
        overflowY: 'auto',
        position: 'relative',
        padding: '16px 8px',
        background: '#fafafa',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div
          ref={listRef}
          style={{
            position: 'absolute',
            top: offsetY,
            left: 0,
            right: 0,
            willChange: 'top',
          }}
        >
          {visibleList.map((msg) => (
            <MessageBubble key={msg.id} message={msg} />
          ))}
        </div>
      </div>
    </div>
  );
}

export const streamChat = async (messages, apiKey, onChunk, onFinish, onError) => {
  return new Promise((resolve, reject) => {
    (async () => {
      try {
        const response = await fetch('http://localhost:3001/api/chat/sse', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ messages, apiKey }),
        });

        if (!response.ok || !response.body) {
          throw new Error(`SSE request failed: ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let finished = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const evt of events) {
            const lines = evt.split('\n');
            const dataLine = lines.find((line) => line.startsWith('data:'));
            if (!dataLine) continue;

            const payload = dataLine.slice(5).trim();
            if (payload === '[DONE]') {
              finished = true;
              onFinish();
              resolve();
              return;
            }

            try {
              const data = JSON.parse(payload);
              if (data.content) {
                onChunk(data.content);
              }
            } catch (parseError) {
              console.error('Failed to parse chunk:', payload, parseError);
            }
          }
        }

        if (!finished) {
          onFinish();
        }
        resolve();
      } catch (error) {
        console.log('SSE connection error:', error);
        onError('SSE connection failed');
        reject(error);
      }
    })();
  });
};

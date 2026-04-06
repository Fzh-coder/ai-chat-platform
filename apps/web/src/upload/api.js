export async function registerRagKnowledge({
  token,
  conversationId,
  filePath,
  fileName,
  extractedText,
}) {
  return fetch('http://localhost:3001/api/rag/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token,
      conversationId,
      filePath,
      fileName,
      extractedText,
    }),
  }).then((res) => res.json());
}

export async function queryRagKnowledge({ token, conversationId, query }) {
  return fetch('http://localhost:3001/api/rag/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, conversationId, query }),
  }).then((res) => res.json());
}

export async function checkFile(fileId, fileName) {
  const params = new URLSearchParams({ fileId, fileName });
  return fetch(`http://localhost:3001/file/check?${params.toString()}`, {
    method: 'GET',
  }).then((res) => res.json());
}

export async function uploadChunck(formData) {
  return fetch('http://localhost:3001/file/upload', {
    method: 'POST',
    body: formData,
  }).then((res) => res.json());
}

export async function mergeChunck({ fileId, fileName, totalChuncks }) {
  return fetch('http://localhost:3001/file/merge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, fileName, totalChuncks }),
  }).then((res) => res.json());
}

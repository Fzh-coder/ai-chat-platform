import OpenAI from 'openai';

const MODEL_NAME = 'qwen-plus';
const API_KEY = import.meta.env.VITE_DASHSCOPE_API_KEY;

async function runChat(prompt) {
  try {
    const openai = new OpenAI({
      apiKey: API_KEY,
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      dangerouslyAllowBrowser: true,
    });

    const generationConfig = {
      temperature: 0.9,
      topK: 1,
      topP: 1,
      maxOutputTokens: 2048,
    };

    const completion = await openai.chat.completions.create({
      model: MODEL_NAME,
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: prompt },
      ],
      ...generationConfig,
    });

    const responseText = completion.choices[0].message.content;
    console.log('Response:', responseText);
    return responseText;
  } catch (error) {
    console.log(`Error: ${error}`);
    console.log('See: https://help.aliyun.com/model-studio/developer-reference/error-code');
    throw error;
  }
}

export default runChat;
export { API_KEY };

import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const PORT = 3000;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
  });
});

app.post('/api/critique', async (req, res) => {
  const { word, sentence, definition } = req.body as {
    word?: string;
    sentence?: string;
    definition?: string;
  };

  if (!word || typeof word !== 'string' || !sentence || typeof sentence !== 'string') {
    res.status(400).json({ error: 'لطفاً کلمه و جمله را به درستی وارد کنید.' });
    return;
  }

  const trimmedSentence = sentence.trim();
  if (trimmedSentence.length < 3 || trimmedSentence.length > 400) {
    res.status(400).json({ error: 'طول جمله باید بین ۳ تا ۴۰۰ کاراکتر باشد.' });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'سرویس تحلیل هوشمند روی سرور پیکربندی نشده است؛ جمله شما به‌صورت آفلاین ذخیره شد.',
      offlineFallback: true,
    });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Target English word: "${word}"${definition ? ` (Sense: ${definition})` : ''}\nLearner's sentence: "${trimmedSentence}"`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are a sharp, encouraging computational linguist coaching a native Persian speaker learning English. ' +
          'Critique the learner sentence strictly in 2 concise, natural Persian lines (no markdown, no bullet points, no English preamble): ' +
          'Line 1: Rate naturalness & accuracy of how the target word is used. ' +
          'Line 2: Provide either a slightly more native-sounding English rewrite (in quotes) or a brief grammar/collocation tip in Persian.',
      },
    });

    const feedback = response.text?.trim();
    if (!feedback) {
      res.status(502).json({ error: 'پاسخی از سرویس تحلیل دریافت نشد.' });
      return;
    }

    res.json({ feedback });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[LexiCore /api/critique]', message);
    res.status(502).json({
      error: 'خطا در ارتباط با سرویس تحلیل هوشمند. جمله شما به‌صورت آفلاین ذخیره شد.',
    });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LexiCore server running on http://localhost:${PORT}`);
  });
}

startServer();

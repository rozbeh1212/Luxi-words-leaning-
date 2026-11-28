export interface CritiqueResponse {
  feedback?: string;
  error?: string;
  offlineFallback?: boolean;
}

/**
 * Optional server-backed Gemini critique for the 30-Second Sentence Arena.
 * Gracefully bypasses when offline or disabled so LexiCore remains 100% offline-first.
 */
export async function critiqueSentence(params: {
  word: string;
  sentence: string;
  definition?: string;
  enabled: boolean;
}): Promise<CritiqueResponse> {
  if (!params.enabled) {
    return { offlineFallback: true };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      offlineFallback: true,
      error: 'اتصال اینترنت برقرار نیست؛ جمله به‌صورت آفلاین روی کارت کلمه ذخیره شد.',
    };
  }

  try {
    const response = await fetch('/api/critique', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word: params.word,
        sentence: params.sentence,
        definition: params.definition,
      }),
    });

    const data = (await response.json()) as CritiqueResponse;
    if (!response.ok) {
      return {
        error: data.error ?? 'تحلیل هوشمند در دسترس نیست؛ جمله به‌صورت آفلاین ذخیره شد.',
        offlineFallback: Boolean(data.offlineFallback),
      };
    }

    return { feedback: data.feedback };
  } catch {
    return {
      offlineFallback: true,
      error: 'ارتباط با سرور برقرار نشد؛ جمله به‌صورت آفلاین ذخیره شد.',
    };
  }
}

'use client';
import { useCallback, useEffect, useState } from 'react';
import { splitSentences } from '@/lib/text';

/** Browser speech synthesis. Speaks sentence by sentence because long utterances get cut off. */
export function useReadAloud() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    setSupported(true);
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load);
      window.speechSynthesis.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const voiceFor = useCallback(
    (lang: 'en' | 'ur') => voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null,
    [voices],
  );

  const speak = useCallback(
    (text: string, lang: 'en' | 'ur', rate = 1) => {
      stop();
      const parts = splitSentences(text);
      parts.forEach((part, i) => {
        const utterance = new SpeechSynthesisUtterance(part);
        utterance.rate = rate;
        utterance.lang = lang === 'ur' ? 'ur-PK' : 'en-US';
        const voice = voiceFor(lang);
        if (voice) utterance.voice = voice;
        if (i === parts.length - 1) utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utterance);
      });
      setSpeaking(parts.length > 0);
    },
    [stop, voiceFor],
  );

  return { supported, speaking, speak, stop, hasVoice: (lang: 'en' | 'ur') => !!voiceFor(lang) };
}

import React, { useState } from 'react';
import { Bot, Send, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export const AiAssistantView: React.FC = () => {
  const { user } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Hello! I am the MediCore Hospital Assistant. I can explain our hospital departments and services, clarify medical terminology, help you navigate MediCore modules, or summarize non-sensitive operational metrics for authorized staff. How can I help you today?',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const quickPrompts =
    user?.role === 'admin'
      ? [
          'Summarize today’s hospital operational readiness without any patient details.',
          'Which departments and physicians are available right now?',
          'Explain what an HbA1c test measures in plain language.',
        ]
      : user?.role === 'receptionist'
        ? [
            'Which doctors have open appointment slots today?',
            'Explain Cardiology and Neurology services for a caller.',
            'How do I verify a patient’s QR Identification badge?',
          ]
        : [
            'What departments and services does MediCore offer?',
            'Explain what a Complete Blood Count (CBC) measures.',
            'How do I download my invoice PDF or view lab results in MediCore?',
          ];

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    setError('');
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          prompt: trimmed,
          history: nextMessages.slice(-8),
        }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect to the AI Hospital Assistant.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-8.5rem)] max-w-4xl flex-col gap-4">
      {/* Mandatory Medical & Privacy Disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">
            Informational Assistant Only — Not a Substitute for Professional Medical Advice
          </p>
          <p className="mt-0.5">
            MediCore AI does not diagnose diseases, interpret personal symptoms, or prescribe
            medications. No patient-identifiable information (PII) is transmitted to the AI model.
          </p>
        </div>
      </div>

      {/* Chat Viewport */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-slate-900 text-white dark:bg-teal-600'
                    : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400">
                    <Bot className="h-3.5 w-3.5" />
                    <span>MediCore Assistant</span>
                  </div>
                )}
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                Thinking...
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-400">
              {error}
            </div>
          )}
        </div>

        {/* Quick Prompts */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-2.5 dark:border-slate-800">
          {quickPrompts.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void sendPrompt(q)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-teal-600 hover:text-teal-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-teal-500"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about departments, medical terms, navigation, or non-PII schedule availability..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs focus:border-teal-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-900"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};

import { useState, useRef, useEffect } from "react";
import { sendAnalyticsMessage, transcribeAudio } from "../../services/analytics";

// ─── Initial message ─────────────────────────────────────────────────────────
const INITIAL_MESSAGES = [
  {
    id: "init-1",
    role: "ai",
    content: "AI Analyst Ready",
    subText: "Ask a question about the products and inventory in your workspace.",
  },
];

// ─── Sub-components ──────────────────────────────────────────────────────────
function AiMessage({ content, subText }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
        ✦
      </div>
      <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl rounded-tl-none p-3.5 max-w-2xl text-gray-900 space-y-2">
        {content && (
          <div className="font-medium text-gray-900 text-xs whitespace-pre-line leading-relaxed">
            {content}
          </div>
        )}
        {subText && (
          <div className="text-xs text-gray-800 whitespace-pre-line leading-relaxed">
            {subText}
          </div>
        )}
      </div>
    </div>
  );
}

function UserMessage({ content }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
        SM
      </div>
      <div className="bg-gray-100 border border-gray-200 rounded-2xl rounded-tl-none p-3.5 max-w-2xl text-gray-900 font-medium text-xs">
        {content}
      </div>
    </div>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────
function AIAnalyst() {
  const [messages, setMessages]   = useState(INITIAL_MESSAGES);
  const [input, setInput]         = useState("");
  const [loading, setLoading]     = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const promptInputRef            = useRef(null);
  const chatBoxRef                = useRef(null);
  const mediaRecorderRef          = useRef(null);
  const mediaStreamRef            = useRef(null);
  const audioChunksRef            = useRef([]);

  // Auto-scroll to bottom whenever messages change
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const toggleVoiceInput = async () => {
    if (loading || transcribing) return;
    if (listening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setVoiceError("Audio recording is not supported in this browser.");
      return;
    }

    setVoiceError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data?.size) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        setVoiceError("Microphone recording failed. Please try again.");
        setListening(false);
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      };
      recorder.onstop = async () => {
        setListening(false);
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;

        const type = recorder.mimeType || "audio/webm";
        const recording = new Blob(audioChunksRef.current, { type });
        audioChunksRef.current = [];
        if (!recording.size) {
          setVoiceError("No audio was captured. Please try again.");
          return;
        }

        const extension = type.includes("mp4") ? "mp4" : "webm";
        const formData = new FormData();
        formData.append("audio", recording, `voice.${extension}`);
        setTranscribing(true);
        try {
          const result = await transcribeAudio(formData);
          const transcript = result.text?.trim();
          if (!transcript) {
            setVoiceError("No speech was detected. Please try again.");
            return;
          }
          setInput(transcript);
          submitMessage(transcript);
        } catch (error) {
          setVoiceError(error.message || "Unable to transcribe the recording.");
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch (error) {
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      setListening(false);
      setVoiceError(
        error?.name === "NotAllowedError"
          ? "Microphone permission was denied."
          : "Unable to access the microphone.",
      );
    }
  };

  // ── Core submit logic ─────────────────────────────────────────────────────
  const submitMessage = async (query) => {
    const trimmed = (query ?? input).trim();
    if (!trimmed || loading) return;

    // 1. Append user message
    const userMsg = { id: `user-${Date.now()}`, role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const result = await sendAnalyticsMessage(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${result.message.message_id ?? Date.now()}`,
          role: "ai",
          content: result.message.content,
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: "ai",
          content: "Analytics assistant error",
          subText: error.message || "Unable to reach the analytics assistant.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // ── Form submit handler ───────────────────────────────────────────────────
  const handleChatSubmit = (e) => {
    e.preventDefault();
    submitMessage(input);
  };

  // ── Clear chat log ────────────────────────────────────────────────────────
  const clearChatLog = () => {
    setMessages([
      {
        id: "cleared",
        role: "ai",
        content: "Chat log cleared.",
        subText: null,
      },
    ]);
  };

  // ── Focus prompt input ────────────────────────────────────────────────────
  const focusPrompt = () => promptInputRef.current?.focus();

  return (
    <div className="space-y-6">

      {/* ── PAGE HEADER ───────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Answer Engine Insights
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Read-Only Business Intelligence Chatbot. Controlled read tools execute tenant-scoped queries.
          </p>
        </div>

      </div>

      {/* ── MAIN CARD ─────────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 space-y-6 shadow-sm">

        {/* ── CHAT HEADER ───────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold text-gray-800">
              <div className="w-4 h-4 bg-indigo-600 rounded text-[10px] text-white flex items-center justify-center font-bold">
                W
              </div>
              <span>Wavespace OS</span>
            </div>
          </div>

          <button
            id="prompt-jump-btn"
            onClick={focusPrompt}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 shadow-sm transition-colors"
          >
            <span>Ask a question</span>
          </button>
        </div>

        {/* ── LIVE CHAT CONVERSATION LOG ─────────────────────────────────── */}
        <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 bg-indigo-600 text-white rounded flex items-center justify-center font-bold text-xs">
                🤖
              </div>
              <span className="font-bold text-xs text-gray-900">
                Live AI Conversation
              </span>
            </div>
            <button
              id="clear-chat-btn"
              onClick={clearChatLog}
              className="text-xs text-gray-500 hover:text-rose-600 font-medium"
            >
              Clear Chat Log
            </button>
          </div>

          {/* ── MESSAGES ────────────────────────────────────────────────── */}
          <div
            id="chat-messages"
            ref={chatBoxRef}
            className="space-y-4 max-h-[350px] overflow-y-auto pr-1 text-xs"
            style={{
              scrollbarWidth: "thin",
              scrollbarColor: "#cbd5e1 #f1f5f9",
            }}
          >
            {messages.map((msg) =>
              msg.role === "user" ? (
                <UserMessage key={msg.id} content={msg.content} />
              ) : (
                <AiMessage
                  key={msg.id}
                  content={msg.content}
                  subText={msg.subText}
                />
              )
            )}

            {/* Loading indicator */}
            {loading && (
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-[10px] shrink-0 animate-pulse">
                  ✦
                </div>
                <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl rounded-tl-none p-3.5 text-xs text-gray-500 italic">
                  Processing query…
                </div>
              </div>
            )}
          </div>

          {/* ── PROMPT INPUT FORM ────────────────────────────────────────── */}
          <form id="chat-form" onSubmit={handleChatSubmit} className="flex flex-wrap gap-2">
            <input
              ref={promptInputRef}
              id="prompt-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question about your products or inventory..."
              className="min-w-[180px] flex-1 px-4 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-indigo-600"
            />
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={loading || transcribing}
              className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {transcribing ? "Transcribing…" : listening ? "Stop recording" : "Use microphone"}
            </button>
            <button
              id="submit-prompt-btn"
              type="submit"
              disabled={loading || !input.trim()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Submit
            </button>
            {voiceError && (
              <p role="alert" className="w-full text-xs text-rose-600">{voiceError}</p>
            )}
          </form>
        </div>

      </div>
    </div>
  );
}

export default AIAnalyst;

import { useState, useRef, useEffect } from "react";
import api from "../../services/api";

/*If changing a value should update the UI → useState.



If you need to store a value without updating the UI → useRef.*/

// ─── Read tool names ──────────────────────────────────────────────────────────
const READ_TOOLS = [
  "get_sales_summary",
  "get_sales_by_period",
  "get_revenue_trend",
  "get_top_products",
  "get_product_sales",
  "get_inventory_summary",
  "get_low_stock_products",
  "get_customer_summary",
  "get_top_customers",
  "get_order_summary",
  "get_orders_by_status",
];

// ─── Branch options ──────────────────────────────────────────────────────────
const BRANCHES = [
  { value: "ALL",    label: "All Branches (Org-Wide)" },
  { value: "BR-001", label: "BR-001: Main HQ Central Depot" },
  { value: "BR-002", label: "BR-002: West Coast Fulfilment" },
  { value: "BR-003", label: "BR-003: Downtown Outlet" },
];

// ─── Initial message ─────────────────────────────────────────────────────────
const INITIAL_MESSAGES = [
  {
    id: "init-1",
    role: "ai",
    content: "AI Business Assistant Ready",
    subText: "Ask about your business, add products, or request a product deactivation. Removal requires explicit confirmation.",
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────
function guessToolFromQuery(query) {
  if (query.includes("low_stock"))      return "get_low_stock_products";
  if (query.includes("top_customers"))  return "get_top_customers";
  if (query.includes("top_products"))   return "get_top_products";
  if (query.includes("inventory"))      return "get_inventory_summary";
  return "get_sales_summary";
}

// ─── Sub-components ──────────────────────────────────────────────────────────
function AiMessage({ content, subText, toolCall }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-[10px] shrink-0">
        ✦
      </div>
      <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl rounded-tl-none p-3.5 max-w-2xl text-gray-900 space-y-2">
        {toolCall && (
          <div className="bg-slate-950 text-emerald-400 font-mono text-[11px] p-2.5 rounded-lg space-y-1">
            <div className="text-gray-400 text-[9px] uppercase font-bold">AI_TOOL_CALL Executed:</div>
            <div>
              ✓ tool:{" "}
              <span className="text-white font-bold">{toolCall}</span> → result:{" "}
              <span className="text-amber-300">
                {`{"status": "SUCCESS", "records_found": 14}`}
              </span>{" "}
              <span className="text-gray-500">[14ms]</span>
            </div>
          </div>
        )}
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
  const [branch, setBranch]         = useState("ALL");
  const [messages, setMessages]     = useState(INITIAL_MESSAGES);
  const [input, setInput]           = useState("");
  const [loading, setLoading]       = useState(false);
  const [listening, setListening]   = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const promptInputRef              = useRef(null);
  const chatBoxRef                  = useRef(null);
  const mediaRecorderRef            = useRef(null);
  const mediaStreamRef              = useRef(null);
  const audioChunksRef              = useRef([]);

  const voiceRecordingSupported =
    typeof window !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

  // Auto-scroll to bottom whenever messages change
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const stopRecordingTracks = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };

  const toggleVoiceInput = async () => {
    if (loading || transcribing) return;

    if (listening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    if (!voiceRecordingSupported) {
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
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setVoiceError("Microphone recording error. Please try again.");
        setListening(false);
        stopRecordingTracks();
      };

      recorder.onstop = async () => {
        setListening(false);
        stopRecordingTracks();

        const blobType = recorder.mimeType || "audio/webm";
        const audioBlob = new Blob(audioChunksRef.current, { type: blobType });
        audioChunksRef.current = [];

        if (audioBlob.size === 0) {
          setVoiceError("No audio was captured. Please try speaking again.");
          return;
        }

        const ext = blobType.includes("mp4") ? "mp4" : "webm";
        const formData = new FormData();
        formData.append("audio", audioBlob, `voice.${ext}`);

        setTranscribing(true);
        try {
          const { data } = await api.post("analytics/transcribe/", formData, {
            headers: { "Content-Type": "multipart/form-data" },
          });
          const transcript = (data?.text || "").trim();
          if (transcript) {
            setInput(transcript);
            submitMessage(transcript);
          } else {
            setVoiceError("Could not detect any speech. Please try again.");
          }
        } catch (error) {
          const detail = error.response
            ? error.response?.data?.detail ||
              `Whisper transcription failed (HTTP ${error.response.status}).`
            : "Cannot reach the Django backend on port 8000.";
          setVoiceError(detail);
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch (error) {
      stopRecordingTracks();
      setListening(false);
      if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
        setVoiceError("Microphone permission was denied.");
      } else {
        setVoiceError("Unable to access microphone.");
      }
    }
  };

  // ── Execute a read tool (pre-fills input and submits) ─────────────────────
  const executeTool = (toolName) => {
    const query = `/run ${toolName}(branch_id='${branch}')`;
    setInput(query);
    submitMessage(query);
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
      const response = await api.post("analytics/chat/", {
        message: trimmed,
        branch_id: branch,
      });
      const result = response.data;
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${result.message.message_id ?? Date.now()}`,
          role: "ai",
          content: result.message.content,
          toolCall: result.tool_call?.tool,
          subText: result.tool_call
            ? `${result.tool_call.records_found} records returned in ${result.tool_call.duration_ms}ms.`
            : null,
        },
      ]);
    } catch (error) {
      const detail = error.response?.data?.detail ?? "Unable to reach the analytics assistant.";
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: "ai",
          content: "Analytics assistant error",
          subText: detail,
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
            Tenant-scoped analytics and controlled product updates. Product removal requires explicit confirmation.
          </p>
        </div>

        {/* ── BRANCH SELECTOR & EXPORT ──────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 shadow-sm">
            <span className="text-gray-400">Branch:</span>
            <select
              id="branch-select"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="bg-transparent font-bold text-gray-900 focus:outline-none cursor-pointer"
            >
              {BRANCHES.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <button
            id="export-btn"
            onClick={() => alert("Exporting 959 prompt answers to CSV/JSON...")}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
          >
            <svg className="w-3.5 h-3.5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <span>Export 959 answers</span>
          </button>
        </div>
      </div>

      {/* ── MAIN CARD ─────────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 space-y-6 shadow-sm">

        {/* ── TOOLBAR & DATE FILTERS ────────────────────────────────────── */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold text-gray-800">
              <div className="w-4 h-4 bg-indigo-600 rounded text-[10px] text-white flex items-center justify-center font-bold">
                W
              </div>
              <span>Wavespace OS</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="filter-last4days"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <span>Last 4 Days</span>
              <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <button
              id="filter-daily"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <span>Daily</span>
              <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            <button
              id="prompt-jump-btn"
              onClick={focusPrompt}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 shadow-sm transition-colors"
            >
              <span>Prompt ↗</span>
            </button>
          </div>
        </div>

        {/* ── CONTROLLED READ TOOL BUTTONS (11 TOOLS) ───────────────────── */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">
            Execute Controlled Read Tools:
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {READ_TOOLS.map((tool) => (
              <button
                key={tool}
                id={`tool-${tool}`}
                onClick={() => executeTool(tool)}
                disabled={loading}
                className="px-2.5 py-1 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-300 rounded-lg text-gray-700 hover:text-indigo-700 font-mono text-[11px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {tool}
              </button>
            ))}
          </div>
        </div>

        {/* ── LIVE CHAT CONVERSATION LOG ─────────────────────────────────── */}
        <div className="bg-gray-50/70 border border-gray-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 bg-indigo-600 text-white rounded flex items-center justify-center font-bold text-xs">
                🤖
              </div>
              <span className="font-bold text-xs text-gray-900">
                Live AI Conversation Stream (#conv-88912)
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
                  toolCall={msg.toolCall}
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
          <div>
            <form id="chat-form" onSubmit={handleChatSubmit} className="flex gap-2">
              <input
                ref={promptInputRef}
                id="prompt-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type prompt or /run tool_name()..."
                className="flex-1 px-4 py-2 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-indigo-600"
              />
              <button
                id="voice-input-btn"
                type="button"
                onClick={toggleVoiceInput}
                disabled={loading || transcribing || !voiceRecordingSupported}
                aria-label={
                  listening
                    ? "Stop recording"
                    : transcribing
                    ? "Transcribing audio"
                    : "Start Whisper voice input"
                }
                title={
                  voiceRecordingSupported
                    ? listening
                      ? "Click to stop and transcribe with Whisper AI"
                      : "Click to record voice prompt (local Whisper AI)"
                    : "Audio recording is not supported in this browser"
                }
                className={`px-3 py-2 border rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  listening
                    ? "bg-rose-50 border-rose-300 text-rose-700 animate-pulse"
                    : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
                }`}
              >
                {listening ? "Stop ⏹" : transcribing ? "Transcribing…" : "🎤"}
              </button>
              <button
                id="submit-prompt-btn"
                type="submit"
                disabled={loading || !input.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Submit
              </button>
            </form>
            {voiceError && (
              <p role="status" className="mt-2 text-xs text-rose-600">
                {voiceError}
              </p>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

export default AIAnalyst;

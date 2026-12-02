import { useEffect, useRef, useState } from "react";
import { dlDrillsData } from "../data/drillsData";
import { passRushMoves } from "../data/passRushData";

const TOOLS = [
  { id: "freehand", label: "Trazo libre" },
  { id: "line", label: "Línea" },
  { id: "arrow", label: "Flecha" },
  { id: "circle", label: "Círculo" },
  { id: "angle", label: "Ángulo (°)" },
];

const COLORS = [
  { label: "Verde", value: "#00ff88" },
  { label: "Amarillo", value: "#ffd43b" },
  { label: "Rojo", value: "#ff6b6b" },
  { label: "Cian", value: "#38bdf8" },
];

const DIAGNOSTIC_TAGS = [
  {
    id: "high-hip-getoff",
    label: "Cadera alta / Pierde pad level al salir",
    matchIds: ["get-off-3pt"],
  },
  {
    id: "poor-bend",
    label: "Falta bend / Rigidez en el arco",
    matchIds: ["low-bag-footwork"],
  },
  {
    id: "ot-overcorrects",
    label: "OT sobrecorrige hacia el exterior",
    matchIds: ["speed-to-inside"],
  },
  {
    id: "ot-absorbs-extension",
    label: "OT frena extensión / carga peso adelante",
    matchIds: ["long-arm-to-spin"],
  },
  {
    id: "ot-high-hands",
    label: "OT con manos altas / busca golpear primero",
    matchIds: ["cross-chop-rip"],
  },
];

const QUICK_AI_QUESTIONS = [
  "¿Qué counter uso si el OT sobrecorrige afuera?",
  "¿Cómo corrijo la cadera/pad level en la salida?",
  "¿Qué drill me recomiendas enfocar hoy?",
];

function calculateAngleDegrees(vertex, p1, p2) {
  const v1 = { x: p1.x - vertex.x, y: p1.y - vertex.y };
  const v2 = { x: p2.x - vertex.x, y: p2.y - vertex.y };
  const mag1 = Math.hypot(v1.x, v1.y);
  const mag2 = Math.hypot(v2.x, v2.y);
  if (mag1 === 0 || mag2 === 0) return 0;
  const cosTheta = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (mag1 * mag2)));
  return Math.round((Math.acos(cosTheta) * 180) / Math.PI);
}

function drawArrowHead(ctx, from, to, lineWidth) {
  const headLength = Math.max(10, lineWidth * 3.5);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - headLength * Math.cos(angle - Math.PI / 6),
    to.y - headLength * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - headLength * Math.cos(angle + Math.PI / 6),
    to.y - headLength * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
}

function renderAnnotation(ctx, item) {
  if (!item) return;
  ctx.save();
  ctx.strokeStyle = item.color;
  ctx.fillStyle = item.color;
  ctx.lineWidth = item.lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (item.type === "freehand") {
    if (item.points.length < 2) {
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(item.points[0].x, item.points[0].y);
    for (let i = 1; i < item.points.length; i += 1) {
      ctx.lineTo(item.points[i].x, item.points[i].y);
    }
    ctx.stroke();
  }

  if (item.type === "line" && item.start && item.end) {
    ctx.beginPath();
    ctx.moveTo(item.start.x, item.start.y);
    ctx.lineTo(item.end.x, item.end.y);
    ctx.stroke();
  }

  if (item.type === "arrow" && item.start && item.end) {
    ctx.beginPath();
    ctx.moveTo(item.start.x, item.start.y);
    ctx.lineTo(item.end.x, item.end.y);
    ctx.stroke();
    drawArrowHead(ctx, item.start, item.end, item.lineWidth);
  }

  if (item.type === "circle" && item.start && item.end) {
    const radius = Math.hypot(item.end.x - item.start.x, item.end.y - item.start.y);
    ctx.beginPath();
    ctx.arc(item.start.x, item.start.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (item.type === "angle" && item.vertex && item.p1) {
    ctx.beginPath();
    ctx.moveTo(item.vertex.x, item.vertex.y);
    ctx.lineTo(item.p1.x, item.p1.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(item.vertex.x, item.vertex.y, Math.max(3, item.lineWidth * 1.2), 0, Math.PI * 2);
    ctx.fill();

    if (item.p2) {
      ctx.beginPath();
      ctx.moveTo(item.vertex.x, item.vertex.y);
      ctx.lineTo(item.p2.x, item.p2.y);
      ctx.stroke();

      const degrees = calculateAngleDegrees(item.vertex, item.p1, item.p2);
      const label = `${degrees}°`;
      ctx.font = "bold 14px sans-serif";
      const textWidth = ctx.measureText(label).width;
      const boxX = item.vertex.x + 10;
      const boxY = item.vertex.y - 24;

      ctx.fillStyle = "rgba(17, 17, 17, 0.85)";
      ctx.fillRect(boxX - 4, boxY - 14, textWidth + 8, 20);
      ctx.fillStyle = item.color;
      ctx.fillText(label, boxX, boxY);
    }
  }

  ctx.restore();
}

export default function FilmRoom({ isProUser }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const chatBottomRef = useRef(null);

  const [videoUrl, setVideoUrl] = useState("");
  const [speed, setSpeed] = useState(1);
  const [drawMode, setDrawMode] = useState(true);
  const [tool, setTool] = useState("line");
  const [strokeColor, setStrokeColor] = useState("#00ff88");
  const [lineWidth, setLineWidth] = useState(3);

  const [annotations, setAnnotations] = useState([]);
  const [draftAnnotation, setDraftAnnotation] = useState(null);
  const [angleStep, setAngleStep] = useState(0);

  const [selectedTags, setSelectedTags] = useState([]);
  const [noteText, setNoteText] = useState("");
  const [markers, setMarkers] = useState([]);
  const [aiSummaryCopied, setAiSummaryCopied] = useState(false);

  // Estado del chat interactivo con Gemini
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);

  const activeColor = isProUser ? strokeColor : "#00ff88";
  const activeWidth = isProUser ? lineWidth : 3;

  const catalogItems = [
    ...dlDrillsData.map((item) => ({ ...item, sourceType: "Drill", summary: item.goal })),
    ...passRushMoves.map((item) => ({ ...item, sourceType: "Pass Rush", summary: item.target })),
  ];

  const recommendedIds = new Set(
    DIAGNOSTIC_TAGS.filter((t) => selectedTags.includes(t.id)).flatMap((t) => t.matchIds)
  );

  const recommendedItems = catalogItems.filter((item) => recommendedIds.has(item.id));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    annotations.forEach((item) => renderAnnotation(ctx, item));
    if (draftAnnotation) {
      renderAnnotation(ctx, draftAnnotation);
    }
  }, [annotations, draftAnnotation]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isAiLoading]);

  const clearCanvas = () => {
    setDraftAnnotation(null);
    setAngleStep(0);
    setAnnotations([]);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setMarkers([]);
    clearCanvas();
  };

  const changeSpeed = (rate) => {
    setSpeed(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const stepFrame = (direction) => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    const frameDuration = 1 / 30;
    const nextTime = video.currentTime + direction * frameDuration;
    video.currentTime = Math.max(0, Math.min(video.duration || nextTime, nextTime));
  };

  const undoStroke = () => {
    if (draftAnnotation) {
      setDraftAnnotation(null);
      setAngleStep(0);
      return;
    }
    setAnnotations((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoStroke();
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepFrame(1);
      } else if (e.key === " " && videoRef.current && videoUrl) {
        e.preventDefault();
        if (videoRef.current.paused) {
          videoRef.current.play();
        } else {
          videoRef.current.pause();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    if (!drawMode) return;
    if (e.cancelable) e.preventDefault();
    const pt = getCoords(e);

    if (tool === "angle") {
      if (angleStep === 0) {
        setDraftAnnotation({
          type: "angle",
          vertex: pt,
          p1: pt,
          p2: null,
          color: activeColor,
          lineWidth: activeWidth,
        });
        setAngleStep(1);
      } else if (angleStep === 1 && draftAnnotation) {
        const finishedAngle = { ...draftAnnotation, p2: pt };
        setAnnotations((prev) => [...prev, finishedAngle]);
        setDraftAnnotation(null);
        setAngleStep(0);
      }
      return;
    }

    if (tool === "freehand") {
      setDraftAnnotation({
        type: "freehand",
        points: [pt],
        color: activeColor,
        lineWidth: activeWidth,
      });
    } else {
      setDraftAnnotation({
        type: tool,
        start: pt,
        end: pt,
        color: activeColor,
        lineWidth: activeWidth,
      });
    }
  };

  const draw = (e) => {
    if (!drawMode || !draftAnnotation) return;
    if (e.cancelable) e.preventDefault();
    const pt = getCoords(e);

    if (draftAnnotation.type === "angle") {
      if (angleStep === 1 && !draftAnnotation.p2) {
        setDraftAnnotation((prev) => ({ ...prev, p1: pt }));
      }
      return;
    }

    if (draftAnnotation.type === "freehand") {
      setDraftAnnotation((prev) => ({
        ...prev,
        points: [...prev.points, pt],
      }));
    } else {
      setDraftAnnotation((prev) => ({
        ...prev,
        end: pt,
      }));
    }
  };

  const stopDraw = () => {
    if (!draftAnnotation) return;
    if (draftAnnotation.type === "angle") return;

    setAnnotations((prev) => [...prev, draftAnnotation]);
    setDraftAnnotation(null);
  };

  const exportAnnotatedFrame = () => {
    const video = videoRef.current;
    const drawCanvas = canvasRef.current;
    if (!drawCanvas) return;

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = drawCanvas.width;
    exportCanvas.height = drawCanvas.height;
    const ctx = exportCanvas.getContext("2d");

    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    if (video && videoUrl) {
      ctx.drawImage(video, 0, 0, exportCanvas.width, exportCanvas.height);
    }

    ctx.drawImage(drawCanvas, 0, 0, exportCanvas.width, exportCanvas.height);

    const link = document.createElement("a");
    link.download = "dl-motion-lab-analisis.png";
    link.href = exportCanvas.toDataURL("image/png");
    link.click();
  };

  const toggleTag = (tagId) => {
    setSelectedTags((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const addTimestampMarker = () => {
    const currentTime = videoRef.current ? Number(videoRef.current.currentTime.toFixed(2)) : 0;
    const cleanNote = noteText.trim() || "Marca clave de jugada";
    setMarkers((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        time: currentTime,
        note: cleanNote,
      },
    ]);
    setNoteText("");
  };

  const jumpToMarker = (time) => {
    if (!videoRef.current) return;
    videoRef.current.pause();
    videoRef.current.currentTime = time;
  };

  const removeMarker = (id) => {
    setMarkers((prev) => prev.filter((m) => m.id !== id));
  };

  const buildAiPromptPayload = () => {
    const activeLabels = DIAGNOSTIC_TAGS.filter((t) => selectedTags.includes(t.id)).map(
      (t) => t.label
    );
    const markerLines = markers.map((m) => `- ${m.time}s: ${m.note}`).join("\n");
    const drillLines = recommendedItems
      .map((item) => `- [${item.sourceType}] ${item.name} (${item.category}): ${item.summary}`)
      .join("\n");
    const angleLines = annotations
      .filter((a) => a.type === "angle" && a.vertex && a.p1 && a.p2)
      .map((a, idx) => `- Ángulo #${idx + 1}: ${calculateAngleDegrees(a.vertex, a.p1, a.p2)}°`)
      .join("\n");

    return [
      "Diagnóstico técnico de Defensive End (FilmRoom):",
      `Velocidad de reproducción: ${speed}x | Trazos/anotaciones en lienzo: ${annotations.length}`,
      angleLines ? `Ángulos medidos:\n${angleLines}` : "Ángulos medidos: Ninguno",
      activeLabels.length ? `Fallos/observaciones: ${activeLabels.join(", ")}` : "Fallos: Sin marcar",
      markers.length ? `Marcas de tiempo:\n${markerLines}` : "Marcas de tiempo: Ninguna",
      recommendedItems.length
        ? `Drills/Moves candidatos del catálogo:\n${drillLines}`
        : "Drills/Moves candidatos: Ninguno seleccionado",
    ].join("\n\n");
  };

  const handleCopyAiContext = async () => {
    const payload = buildAiPromptPayload();
    try {
      await navigator.clipboard.writeText(payload);
      setAiSummaryCopied(true);
      setTimeout(() => setAiSummaryCopied(false), 2000);
    } catch {
      setAiSummaryCopied(false);
    }
  };

  const callGeminiChat = async (historyToSend) => {
    setIsAiLoading(true);
    try {
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
      if (!apiKey) {
        setChatMessages([
          ...historyToSend,
          {
            role: "model",
            text: "No encontré VITE_GEMINI_API_KEY en tu archivo .env. Agrégala y reinicia npm run dev.",
          },
        ]);
        return;
      }

      const contents = historyToSend.map((msg) => ({
        role: msg.role,
        parts: [{ text: msg.text }],
      }));

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: [
                    "Eres un coach especialista de línea defensiva (Defensive End) directo, práctico y exigente.",
                    "Responde en español claro y sin rodeos.",
                    "Analiza get-off, pad level/cadera, bend/ángulos, uso de manos/counters y marcas de tiempo.",
                    "En el diagnóstico inicial sé conciso y accionable; en preguntas de seguimiento responde conversando y manteniendo el contexto de la jugada.",
                  ].join(" "),
                },
              ],
            },
            contents,
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 450,
            },
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) {
        const apiError = data?.error?.message || `Error HTTP ${response.status}`;
        setChatMessages([
          ...historyToSend,
          { role: "model", text: `Error de Gemini API: ${apiError}` },
        ]);
        return;
      }

      const replyText =
        data?.candidates?.[0]?.content?.parts?.[0]?.text ||
        "No se obtuvo respuesta del modelo.";

      setChatMessages([...historyToSend, { role: "model", text: replyText }]);
    } catch (error) {
      console.error("Error al consultar Gemini:", error);
      setChatMessages([
        ...historyToSend,
        { role: "model", text: "Error de conexión al hablar con el coach IA." },
      ]);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleStartAiChat = () => {
    const initialPrompt = [
      "Analiza esta jugada con el siguiente contexto técnico:",
      buildAiPromptPayload(),
      "",
      "Dame el diagnóstico inicial y dime qué ajustar primero.",
    ].join("\n");

    const nextHistory = [{ role: "user", text: initialPrompt }];
    setChatMessages(nextHistory);
    callGeminiChat(nextHistory);
  };

  const handleSendChatMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || isAiLoading) return;

    const nextHistory = [
      ...chatMessages,
      { role: "user", text: chatInput.trim() },
    ];
    setChatMessages(nextHistory);
    setChatInput("");
    callGeminiChat(nextHistory);
  };

  return (
    <div style={{ fontFamily: "sans-serif", padding: "16px", maxWidth: "820px", margin: "0 auto" }}>
      <h2 style={{ marginBottom: "10px" }}>DL Motion Lab - FilmRoom</h2>

      {/* Carga de video */}
      <div style={{ marginBottom: "10px" }}>
        <input type="file" accept="video/*" onChange={handleFileChange} />
      </div>

      {/* Controles de reproducción y cuadro por cuadro */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
        <button
          type="button"
          onClick={() => setDrawMode((prev) => !prev)}
          style={{
            padding: "6px 12px",
            fontWeight: "bold",
            background: drawMode ? "#00ff88" : "#2a2a2a",
            color: drawMode ? "#111" : "#fff",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: "pointer",
          }}
        >
          {drawMode ? "Modo: Dibujar (clic para controlar video)" : "Modo: Video (clic para dibujar)"}
        </button>

        {[0.25, 0.5, 1].map((rate) => (
          <button
            key={rate}
            type="button"
            onClick={() => changeSpeed(rate)}
            style={{
              padding: "6px 10px",
              background: speed === rate ? "#00ff88" : "#222",
              color: speed === rate ? "#111" : "#fff",
              border: "1px solid #444",
              borderRadius: "6px",
              cursor: "pointer",
            }}
          >
            {rate === 1 ? "1x (Normal)" : `${rate}x`}
          </button>
        ))}

        <button
          type="button"
          onClick={() => stepFrame(-1)}
          style={{
            padding: "6px 10px",
            background: "#222",
            color: "#fff",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: "pointer",
          }}
        >
          ◀ -1 Frame
        </button>

        <button
          type="button"
          onClick={() => stepFrame(1)}
          style={{
            padding: "6px 10px",
            background: "#222",
            color: "#fff",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: "pointer",
          }}
        >
          +1 Frame ▶
        </button>
      </div>

      {/* Herramientas de precisión */}
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", marginBottom: "10px" }}>
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTool(item.id);
              setDraftAnnotation(null);
              setAngleStep(0);
              setDrawMode(true);
            }}
            style={{
              padding: "6px 10px",
              background: tool === item.id && drawMode ? "#38bdf8" : "#222",
              color: tool === item.id && drawMode ? "#111" : "#fff",
              fontWeight: tool === item.id && drawMode ? "bold" : "normal",
              border: "1px solid #444",
              borderRadius: "6px",
              cursor: "pointer",
            }}
          >
            {item.label}
          </button>
        ))}

        <button
          type="button"
          onClick={undoStroke}
          disabled={annotations.length === 0 && !draftAnnotation}
          style={{
            padding: "6px 10px",
            background: "#222",
            color: annotations.length === 0 && !draftAnnotation ? "#666" : "#fff",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: annotations.length === 0 && !draftAnnotation ? "not-allowed" : "pointer",
          }}
        >
          Deshacer
        </button>

        <button
          type="button"
          onClick={clearCanvas}
          style={{
            padding: "6px 10px",
            background: "#222",
            color: "#ff6b6b",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: "pointer",
          }}
        >
          Limpiar todo
        </button>

        <button
          type="button"
          onClick={exportAnnotatedFrame}
          disabled={!isProUser}
          style={{
            padding: "6px 10px",
            background: isProUser ? "#00ff88" : "#222",
            color: isProUser ? "#111" : "#777",
            fontWeight: "bold",
            border: "1px solid #444",
            borderRadius: "6px",
            cursor: isProUser ? "pointer" : "not-allowed",
          }}
        >
          Exportar PNG (PRO)
        </button>
      </div>

      {/* Color y grosor (PRO) */}
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "8px" }}>
        {COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            disabled={!isProUser}
            onClick={() => setStrokeColor(c.value)}
            style={{
              width: "24px",
              height: "24px",
              borderRadius: "50%",
              background: c.value,
              border: activeColor === c.value ? "2px solid #fff" : "1px solid #444",
              opacity: isProUser ? 1 : 0.4,
              cursor: isProUser ? "pointer" : "not-allowed",
            }}
            title={c.label}
          />
        ))}

        <label style={{ fontSize: "12px", color: "#ccc", display: "flex", alignItems: "center", gap: "6px" }}>
          Grosor:
          <input
            type="range"
            min="2"
            max="8"
            value={lineWidth}
            disabled={!isProUser}
            onChange={(e) => setLineWidth(Number(e.target.value))}
          />
        </label>
      </div>

      <p style={{ fontSize: "12px", color: "#aaa", marginBottom: "8px" }}>
        Velocidad: {speed}x | Herramienta: {TOOLS.find((t) => t.id === tool)?.label}
        {tool === "angle" && " (1° arrastra del vértice al primer punto, 2° clic/toque en el segundo punto)"}
        {" | Atajos: ←/→ frame, Espacio play/pausa, Ctrl+Z deshacer"}
        {!isProUser && " | Activa Plan: PRO arriba para elegir color, grosor y exportar PNG"}
      </p>

      {/* Visor 16:9 + Lienzo superpuesto */}
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#181818",
          border: "1px dashed #333",
          borderRadius: "8px",
          overflow: "hidden",
          touchAction: "none",
        }}
      >
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        ) : (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              color: "#777",
              textAlign: "center",
              padding: "16px",
              pointerEvents: "none",
            }}
          >
            <strong style={{ color: "#bbb", marginBottom: "4px" }}>
              Carga un video de entrenamiento o jugada
            </strong>
            <span style={{ fontSize: "13px" }}>
              Puedes probar líneas, flechas, círculos o ángulos sobre este pizarrón desde ahora
            </span>
          </div>
        )}

        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={stopDraw}
          onMouseLeave={stopDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={stopDraw}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: drawMode ? "auto" : "none",
            cursor: drawMode ? "crosshair" : "default",
          }}
        />
      </div>

      {/* Panel de Diagnóstico y Recomendación de Drills */}
      <div
        style={{
          marginTop: "16px",
          padding: "14px",
          background: "#161616",
          border: "1px solid #2c2c2c",
          borderRadius: "8px",
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: "8px", fontSize: "16px" }}>
          Diagnóstico Técnico y Recomendación
        </h3>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
          {DIAGNOSTIC_TAGS.map((tag) => {
            const active = selectedTags.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => toggleTag(tag.id)}
                style={{
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid #444",
                  background: active ? "#00ff88" : "#222",
                  color: active ? "#111" : "#eee",
                  fontWeight: active ? "bold" : "normal",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                {tag.label}
              </button>
            );
          })}
        </div>

        {/* Marcas de tiempo con nota */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Nota del frame (ej. Cadera sube al salir)..."
            style={{
              flex: "1 1 220px",
              padding: "6px 10px",
              borderRadius: "6px",
              border: "1px solid #444",
              background: "#111",
              color: "#fff",
              fontSize: "13px",
            }}
          />
          <button
            type="button"
            onClick={addTimestampMarker}
            style={{
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #38bdf8",
              background: "#1b2a33",
              color: "#38bdf8",
              fontWeight: "bold",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            + Guardar marca ({videoRef.current ? `${videoRef.current.currentTime.toFixed(1)}s` : "0.0s"})
          </button>
        </div>

        {markers.length > 0 && (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "12px" }}>
            {markers.map((m) => (
              <div
                key={m.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  borderRadius: "6px",
                  border: "1px solid #333",
                  background: "#202020",
                  overflow: "hidden",
                }}
              >
                <button
                  type="button"
                  onClick={() => jumpToMarker(m.time)}
                  style={{
                    padding: "4px 8px",
                    border: "none",
                    background: "transparent",
                    color: "#ddd",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  ⏱ {m.time}s — {m.note}
                </button>
                <button
                  type="button"
                  onClick={() => removeMarker(m.id)}
                  title="Eliminar marca"
                  style={{
                    padding: "4px 6px",
                    border: "none",
                    borderLeft: "1px solid #333",
                    background: "transparent",
                    color: "#ff6b6b",
                    fontSize: "11px",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Recomendaciones filtradas desde drillsData.js y passRushData.js */}
        {recommendedItems.length > 0 ? (
          <div style={{ display: "grid", gap: "8px", marginBottom: "12px" }}>
            {recommendedItems.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: "10px",
                  borderRadius: "6px",
                  background: "#1f1f1f",
                  borderLeft: "3px solid #00ff88",
                }}
              >
                <div style={{ fontWeight: "bold", fontSize: "14px" }}>
                  {item.name}{" "}
                  <span style={{ fontSize: "11px", color: "#00ff88", marginLeft: "6px" }}>
                    [{item.sourceType} · {item.category}]
                  </span>
                </div>
                <div style={{ fontSize: "12px", color: "#ccc", marginTop: "4px" }}>{item.summary}</div>
                {Array.isArray(item.keys) && item.keys.length > 0 && (
                  <ul style={{ margin: "6px 0 0 18px", padding: 0, fontSize: "12px", color: "#aaa" }}>
                    {item.keys.map((k, idx) => (
                      <li key={idx}>{k}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p style={{ fontSize: "12px", color: "#888", margin: "6px 0 12px" }}>
            Selecciona una etiqueta de observación para ver drills o movimientos recomendados de tu catálogo.
          </p>
        )}

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleCopyAiContext}
            style={{
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #555",
              background: "#262626",
              color: "#fff",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            {aiSummaryCopied ? "¡Resumen copiado para IA!" : "Copiar contexto listo para IA"}
          </button>

          <button
            type="button"
            onClick={handleStartAiChat}
            disabled={isAiLoading}
            style={{
              padding: "6px 14px",
              borderRadius: "6px",
              border: "1px solid #00ff88",
              background: "#00ff88",
              color: "#111",
              fontWeight: "bold",
              fontSize: "12px",
              cursor: isAiLoading ? "not-allowed" : "pointer",
              opacity: isAiLoading ? 0.65 : 1,
            }}
          >
            {isAiLoading ? "Analizando con Coach IA..." : "Chatear / Analizar con IA"}
          </button>
        </div>

        {/* Burbuja / Chat interactivo con el Coach IA */}
        {chatMessages.length > 0 && (
          <div
            style={{
              marginTop: "14px",
              borderRadius: "10px",
              border: "1px solid #2e473b",
              background: "#111514",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "8px 12px",
                background: "#17221d",
                borderBottom: "1px solid #25382f",
              }}
            >
              <strong style={{ fontSize: "12px", color: "#00ff88" }}>
                Coach DE · Sesión Interactiva
              </strong>
              <button
                type="button"
                onClick={() => setChatMessages([])}
                style={{
                  padding: "3px 8px",
                  borderRadius: "5px",
                  border: "1px solid #3a4640",
                  background: "#1b211e",
                  color: "#bbb",
                  fontSize: "11px",
                  cursor: "pointer",
                }}
              >
                Limpiar chat
              </button>
            </div>

            <div
              style={{
                maxHeight: "290px",
                overflowY: "auto",
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              {chatMessages.map((msg, idx) => {
                if (idx === 0) {
                  return (
                    <div
                      key={idx}
                      style={{
                        alignSelf: "flex-end",
                        background: "rgba(0, 255, 136, 0.12)",
                        border: "1px solid rgba(0, 255, 136, 0.35)",
                        color: "#9effd1",
                        borderRadius: "999px",
                        padding: "5px 12px",
                        fontSize: "11px",
                      }}
                    >
                      Contexto técnico de la jugada enviado al coach
                    </div>
                  );
                }

                const isUser = msg.role === "user";
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      justifyContent: isUser ? "flex-end" : "flex-start",
                      alignItems: "flex-end",
                      gap: "8px",
                    }}
                  >
                    {!isUser && (
                      <div
                        style={{
                          width: "26px",
                          height: "26px",
                          borderRadius: "50%",
                          background: "rgba(0, 255, 136, 0.16)",
                          border: "1px solid #00ff88",
                          color: "#00ff88",
                          fontSize: "11px",
                          fontWeight: "bold",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        DE
                      </div>
                    )}

                    <div
                      style={{
                        maxWidth: "82%",
                        padding: "9px 12px",
                        borderRadius: isUser ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                        background: isUser ? "#00ff88" : "#1d2220",
                        color: isUser ? "#111" : "#f1f5f9",
                        border: isUser ? "none" : "1px solid #2f3834",
                        fontWeight: isUser ? "bold" : "normal",
                        fontSize: "13px",
                        lineHeight: "1.45",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })}

              {isAiLoading && (
                <div style={{ fontSize: "12px", color: "#00ff88", paddingLeft: "34px" }}>
                  El coach está pensando...
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Preguntas rápidas */}
            <div
              style={{
                padding: "0 12px 8px",
                display: "flex",
                gap: "6px",
                flexWrap: "wrap",
              }}
            >
              {QUICK_AI_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isAiLoading}
                  onClick={() => {
                    const next = [...chatMessages, { role: "user", text: q }];
                    setChatMessages(next);
                    callGeminiChat(next);
                  }}
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    border: "1px solid #2e3b35",
                    background: "#181f1c",
                    color: "#cbd5e1",
                    fontSize: "11px",
                    cursor: isAiLoading ? "not-allowed" : "pointer",
                  }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Caja para contestarle o preguntarle */}
            <form
              onSubmit={handleSendChatMessage}
              style={{
                display: "flex",
                gap: "8px",
                padding: "10px 12px",
                background: "#0d100f",
                borderTop: "1px solid #222d28",
              }}
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Contéstale al coach o pregúntale sobre esta jugada..."
                style={{
                  flex: 1,
                  padding: "8px 12px",
                  borderRadius: "8px",
                  border: "1px solid #33403a",
                  background: "#161b19",
                  color: "#fff",
                  fontSize: "13px",
                }}
              />
              <button
                type="submit"
                disabled={isAiLoading || !chatInput.trim()}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#00ff88",
                  color: "#111",
                  fontWeight: "bold",
                  fontSize: "12px",
                  cursor: isAiLoading || !chatInput.trim() ? "not-allowed" : "pointer",
                  opacity: isAiLoading || !chatInput.trim() ? 0.5 : 1,
                }}
              >
                Enviar
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
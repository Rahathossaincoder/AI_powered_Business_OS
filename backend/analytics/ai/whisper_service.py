import os
import tempfile
from threading import Lock

import av
import numpy as np
from faster_whisper import WhisperModel

MODEL_SIZE = os.environ.get("WHISPER_MODEL_SIZE", "base")

_model: WhisperModel | None = None
_model_lock = Lock()


def _get_model() -> WhisperModel:
    """Lazily load and cache the local Whisper model."""
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                _model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
    return _model


def _decode_audio_to_float32(file_path: str) -> np.ndarray:
    """Decode an audio file to a 16 kHz mono float32 NumPy array (PyAV 19 compatible)."""
    resampler = av.audio.resampler.AudioResampler(
        format="fltp", layout="mono", rate=16000
    )
    chunks: list[np.ndarray] = []

    with av.open(file_path, mode="r") as container:
        for frame in container.decode(audio=0):
            for resampled in resampler.resample(frame):
                chunks.append(resampled.to_ndarray().reshape(-1))
        for resampled in resampler.resample(None):
            chunks.append(resampled.to_ndarray().reshape(-1))

    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32, copy=False)


def transcribe_audio(uploaded_file) -> str:
    """Transcribe an uploaded audio file locally using faster-whisper."""
    if uploaded_file is None:
        raise ValueError("An audio file is required.")

    filename = getattr(uploaded_file, "name", "") or "recording.webm"
    _, ext = os.path.splitext(filename)
    suffix = ext if ext else ".webm"

    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            for chunk in uploaded_file.chunks():
                tmp.write(chunk)
            temp_path = tmp.name

        audio = _decode_audio_to_float32(temp_path)
        if audio.size == 0:
            return ""

        model = _get_model()
        segments, _ = model.transcribe(audio, beam_size=1)
        text = " ".join(segment.text.strip() for segment in segments).strip()
        return text
    except Exception as error:
        raise RuntimeError(f"Whisper transcription failed: {error}") from error
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass

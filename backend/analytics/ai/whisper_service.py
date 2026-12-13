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
    """Decode audio to a 16 kHz mono float32 array."""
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

    try:
        with tempfile.TemporaryDirectory(prefix="wavespace-audio-") as temp_dir:
            file_path = os.path.join(temp_dir, "recording.audio")
            with open(file_path, "wb") as audio_file:
                for chunk in uploaded_file.chunks():
                    audio_file.write(chunk)

            try:
                audio = _decode_audio_to_float32(file_path)
            except av.error.FFmpegError as error:
                raise ValueError(
                    "The uploaded file is not a supported audio recording."
                ) from error
            except (IndexError, ValueError) as error:
                raise ValueError(
                    "The uploaded file does not contain a readable audio track."
                ) from error

            if audio.size == 0:
                return ""

            segments, _ = _get_model().transcribe(audio, beam_size=1)
            return " ".join(segment.text.strip() for segment in segments).strip()
    except OSError as error:
        raise RuntimeError("Unable to process the uploaded audio file.") from error

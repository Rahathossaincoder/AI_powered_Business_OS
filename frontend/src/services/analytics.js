import { request } from "./api/client";

export function sendAnalyticsMessage(message) {
  return request("/analytics/chat/", {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function transcribeAudio(audio) {
  return request("/analytics/transcribe/", {
    method: "POST",
    body: audio,
  });
}
